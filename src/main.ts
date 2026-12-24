import "./style.css";
import { clamp, STEP } from "./ballistics";
import type { Side, WeaponId } from "./config";
import { Hud } from "./hud";
import { Match } from "./match";
import { Sim } from "./sim";
import { Sound } from "./sound";
import { View } from "./view";

const FULL_PULL_PX = 260;
const TURN_PER_PX = 0.07;
const CANCEL_PULL = 0.05; // letting go below this puts the shot back
const KEY_PULL_TIME = 1.6; // seconds of holding Space for a full pull

await Sim.load();

const canvas = document.getElementById("scene") as HTMLCanvasElement;
const view = new View(canvas);
const sound = new Sound();
let match = new Match();
let played = 0;
let looking = false;
let drag: { id: number; x: number; y: number; turn: number } | null = null;
const held = new Set<string>();

const hud = new Hud({
  start() {
    sound.wake();
    if (played > 0) {
      match.dispose();
      // Players swap who goes first in each new game.
      match = new Match((played % 2) as Side);
      view.reset();
    }
    played++;
    hud.begin();
    hud.announceTurn(match);
  },
  chooseWeapon,
  tilt: (tilt) => match.setAim({ tilt }),
  look: () => (looking = !looking),
  sound: () => (sound.on = !sound.on),
});

const canAim = () => match.phase === "aiming" && !hud.panelOpen;

function chooseWeapon(id: WeaponId) {
  match.chooseWeapon(id);
  looking = false;
}

function release() {
  if (match.aim.pull < CANCEL_PULL) {
    match.setAim({ pull: 0 });
    return;
  }
  const { turn, weapon, aim } = match;
  const shotAim = { ...aim };
  if (!match.fire()) return;
  view.playFire(turn, weapon, shotAim);
  if (weapon === "crossbow") sound.twang();
  else sound.swing();
  hud.status("");
}

function cancelPull() {
  drag = null;
  held.clear();
  canvas.classList.remove("pulling");
  match.setAim({ pull: 0 });
}

canvas.addEventListener("pointerdown", (e) => {
  if (!canAim() || drag || e.button !== 0) return;
  sound.wake();
  held.delete(" ");
  looking = false;
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add("pulling");
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: match.aim.turn };
});
canvas.addEventListener("pointermove", (e) => {
  if (drag?.id !== e.pointerId) return;
  match.setAim({
    turn: drag.turn + (e.clientX - drag.x) * TURN_PER_PX,
    pull: (e.clientY - drag.y) / FULL_PULL_PX,
  });
});
canvas.addEventListener("pointerup", (e) => {
  if (drag?.id !== e.pointerId) return;
  drag = null;
  canvas.classList.remove("pulling");
  release();
});
canvas.addEventListener("pointercancel", cancelPull);
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (canAim()) match.setAim({ tilt: match.aim.tilt - Math.sign(e.deltaY) * 0.5 });
  },
  { passive: false },
);

addEventListener("keydown", (e) => {
  if (!canAim() || e.metaKey || e.ctrlKey || e.altKey) return;
  // Leave Space and the arrows alone while a button or the slider has focus.
  if ((e.target as Element).closest?.("button, input") && (e.key === " " || e.key.startsWith("Arrow"))) return;
  if (e.key === "Escape") return cancelPull();
  if (e.repeat) return;
  if (e.key === "1") chooseWeapon("crossbow");
  if (e.key === "2") chooseWeapon("catapult");
  if (e.key.toLowerCase() === "v") looking = !looking;
  if (e.key === " " || e.key.startsWith("Arrow")) {
    if (e.key === " " && drag) return;
    e.preventDefault();
    sound.wake();
    held.add(e.key);
    looking = false;
  }
});
addEventListener("keyup", (e) => {
  if (held.delete(e.key) && e.key === " " && canAim()) release();
});
addEventListener("blur", cancelPull);
// Hand the keyboard back to the game once a control has been used by mouse.
addEventListener("click", (e) => {
  if (e.detail > 0 && (e.target as Element).closest("#controls")) (document.activeElement as HTMLElement).blur();
});

function applyKeys(dt: number) {
  if (!canAim()) return;
  const axis = (minus: string, plus: string) => Number(held.has(plus)) - Number(held.has(minus));
  const turn = axis("ArrowLeft", "ArrowRight") * 12 * dt;
  const tilt = axis("ArrowDown", "ArrowUp") * 12 * dt;
  const pull = held.has(" ") ? dt / KEY_PULL_TIME : 0;
  if (!turn && !tilt && !pull) return;
  const { aim } = match;
  match.setAim({ turn: aim.turn + turn, tilt: aim.tilt + tilt, pull: aim.pull + pull });
}

let previous = performance.now();
let owed = 0;
let lastKnock = 0;

function frame(now: number) {
  requestAnimationFrame(frame);
  // After a stall, slow the game down rather than jump ahead.
  const dt = clamp((now - previous) / 1000, 0, 0.1);
  previous = now;
  applyKeys(dt);

  owed += dt;
  while (owed >= STEP) {
    owed -= STEP;
    const before = match.phase;
    match.step();
    if (match.sim.impact && now - lastKnock > 45) {
      sound.knock(match.sim.impact);
      lastKnock = now;
    }
    if (before === "flying" && match.phase !== "flying") {
      looking = false;
      held.clear();
      if (match.phase === "over") {
        sound.fanfare();
        hud.showResult(match);
      } else {
        hud.announceTurn(match);
      }
    }
  }
  hud.update(match, looking, sound.on);
  view.draw(match, owed / STEP, dt, looking);
}
requestAnimationFrame(frame);
