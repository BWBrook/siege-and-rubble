import "./style.css";
import { clamp, STEP } from "./ballistics";
import type { Side, WeaponId } from "./config";
import { Drag } from "./drag";
import { Hud } from "./hud";
import { Match } from "./match";
import { Sim } from "./sim";
import { Sound } from "./sound";
import { View } from "./view";

const CANCEL_PULL = 0.05; // letting go below this puts the shot back
const SCROLL_PER_NOTCH = 20; // pixels of scrolling for half a degree of tilt
const KEY_PULL_TIME = 1.6; // seconds of holding Space for a full pull

await Sim.load();

const canvas = document.getElementById("scene") as HTMLCanvasElement;
const view = new View(canvas);
const sound = new Sound();
let match = new Match();
let played = 0;
let looking = false;
let drag: Drag | null = null;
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

function endDrag() {
  drag = null;
  canvas.classList.remove("pulling");
}

function cancelPull() {
  endDrag();
  held.clear();
  match.setAim({ pull: 0 });
}

function applyDrag() {
  if (drag && canAim()) match.setAim(drag.aimFrom(match.aim.turn));
}

function letGo() {
  if (!drag) return;
  applyDrag();
  const { pulled } = drag;
  endDrag();
  if (!canAim()) return;
  if (pulled) release();
  else hud.explainPull(match);
}

// A press counts even while the last shot is settling. The pull then takes hold
// as soon as the turn starts.
canvas.addEventListener("pointerdown", (e) => {
  if (hud.panelOpen || drag || e.button !== 0) return;
  sound.wake();
  held.delete(" ");
  if (canAim()) looking = false;
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add("pulling");
  drag = new Drag(e.pointerId, e.clientX, e.clientY, innerHeight);
});
// These listen on the window, so that a pull carries on over the controls.
addEventListener("pointermove", (e) => {
  if (drag?.pointerId !== e.pointerId) return;
  // No button is down, so the release happened somewhere we could not see it.
  if (e.pointerType === "mouse" && !(e.buttons & 1)) return letGo();
  drag.moveTo(e.clientX, e.clientY);
});
addEventListener("pointerup", (e) => {
  if (drag?.pointerId !== e.pointerId) return;
  drag.moveTo(e.clientX, e.clientY);
  letGo();
});
addEventListener("pointercancel", (e) => {
  if (drag?.pointerId === e.pointerId) cancelPull();
});
canvas.addEventListener("dragstart", (e) => e.preventDefault());

// A mouse wheel sends a few large steps and a trackpad many tiny ones, so add
// them up and move half a degree at a time.
let scrolled = 0;
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    // Ignored during a pull, when a finger resting on the mouse can scroll it.
    if (!canAim() || drag) return;
    scrolled += clamp(e.deltaY, -SCROLL_PER_NOTCH, SCROLL_PER_NOTCH);
    const notches = Math.trunc(scrolled / SCROLL_PER_NOTCH);
    scrolled -= notches * SCROLL_PER_NOTCH;
    if (notches) match.setAim({ tilt: match.aim.tilt - notches * 0.5 });
  },
  { passive: false },
);

addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !hud.panelOpen) return cancelPull();
  if (!canAim() || e.metaKey || e.ctrlKey || e.altKey) return;
  // Leave Space and the arrows alone while a button or the slider has focus.
  if ((e.target as Element).closest?.("button, input") && (e.key === " " || e.key.startsWith("Arrow"))) return;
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
// Key releases are lost once focus goes, so let go of the keys. A mouse pull
// carries on, because its release still arrives.
addEventListener("blur", () => {
  if (held.has(" ") && !drag) match.setAim({ pull: 0 });
  held.clear();
});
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
  applyDrag();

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
