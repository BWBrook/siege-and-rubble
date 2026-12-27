import "./style.css";
import { clamp, STEP } from "./ballistics";
import type { Side, WeaponId } from "./config";
import { Hud } from "./hud";
import { Input } from "./input";
import { Match } from "./match";
import { PadInput } from "./pad";
import { Sim } from "./sim";
import { Sound } from "./sound";
import { View } from "./view";

await Sim.load();

const canvas = document.getElementById("scene") as HTMLCanvasElement;
const view = new View(canvas);
const sound = new Sound();
let match = new Match();
let played = 0;
let looking = false;

const toggleLook = () => (looking = !looking);
const toggleSound = () => (sound.on = !sound.on);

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
  nudge(turn, tilt) {
    looking = false;
    match.setAim({ turn: match.aim.turn + turn, tilt: match.aim.tilt + tilt });
  },
  look: toggleLook,
  sound: toggleSound,
});

const input = new Input({
  canvas,
  power: hud.power,
  travel: () => hud.travel,
  match: () => match,
  panelOpen: () => hud.panelOpen,
  onTouch() {
    sound.wake();
    if (match.phase === "aiming") looking = false;
  },
  fire,
  explainPull: () => hud.explainPull(match),
  chooseWeapon,
  toggleLook,
});

const pad = new PadInput({
  pads: () => (document.hasFocus() ? gamepads() : null),
  match: () => match,
  panelOpen: () => hud.panelOpen,
  closePanel: () => hud.closePanel(),
  onUse() {
    sound.wake();
    hud.usePad(match);
  },
  onAim: () => (looking = false),
  fire,
  explainPull: () => hud.explainPull(match),
  chooseWeapon,
  toggleLook,
  toggleSound,
});

function gamepads() {
  try {
    return navigator.getGamepads();
  } catch {
    return []; // some sites that embed the game do not allow controllers
  }
}

function chooseWeapon(id: WeaponId) {
  match.chooseWeapon(id);
  looking = false;
}

function fire() {
  const { turn, weapon, aim } = match;
  const shotAim = { ...aim };
  if (!match.fire()) return;
  view.playFire(turn, weapon, shotAim);
  if (weapon === "crossbow") sound.twang();
  else sound.swing();
  hud.status("");
}

// Hand the keyboard back to the game once a control has been used by mouse.
addEventListener("click", (e) => {
  if (e.detail > 0 && (e.target as Element).closest("#controls")) (document.activeElement as HTMLElement).blur();
});

let previous = performance.now();
let owed = 0;
let lastKnock = 0;

function step(now: number) {
  const before = match.phase;
  const hadTreasure = match.sim.treasureTakenBy !== null;
  match.step();
  if (match.sim.impact && now - lastKnock > 45) {
    sound.knock(match.sim.impact);
    lastKnock = now;
  }
  if (!hadTreasure && match.sim.treasureTakenBy !== null) {
    sound.fanfare();
    hud.announceTreasure(match);
  }
  if (before !== "flying" || match.phase === "flying") return;
  looking = false;
  input.endTurn();
  if (match.phase === "over") {
    if (!hadTreasure) sound.fanfare();
    hud.showResult(match);
  } else {
    hud.announceTurn(match);
  }
}

function frame(now: number) {
  requestAnimationFrame(frame);
  // After a stall, slow the game down rather than jump ahead.
  const dt = clamp((now - previous) / 1000, 0, 0.1);
  previous = now;
  input.update(dt);
  pad.update(dt);
  for (owed += dt; owed >= STEP; owed -= STEP) step(now);
  hud.update(match, looking, sound.on);
  view.draw(match, owed / STEP, dt, looking);
}
requestAnimationFrame(frame);
