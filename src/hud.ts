import { RULES, TEAMS, WEAPONS, type Side, type WeaponId } from "./config";
import type { Match, ShotResult } from "./match";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const FIGURE =
  '<svg viewBox="0 0 22 30" aria-hidden="true"><circle cx="11" cy="6" r="4.5"/><path d="M5 5h12v1.6H5zM7 12h8l1.5 9H14v5h4v3H4v-3h4v-5H5.5zM18.5 3h1.5v23h-1.5z"/></svg>';
const LEADER =
  '<svg viewBox="0 0 22 30" aria-hidden="true"><path d="M5.5 0 8 2.5 11 0l3 2.5L16.5 0l-1 5h-9z"/><circle cx="11" cy="8" r="4"/><path d="M7 13h8l3 10h-4v3h4v3H4v-3h4v-3H4z"/></svg>';

export interface HudActions {
  start(): void;
  chooseWeapon(id: WeaponId): void;
  /** Change the aim by a few degrees. */
  nudge(turn: number, tilt: number): void;
  look(): void;
  sound(): void;
}

/** The controls and messages laid over the scene. */
export class Hud {
  private readonly weaponButtons = {} as Record<WeaponId, HTMLButtonElement>;
  readonly power = $("power");
  private readonly panel = $<HTMLDialogElement>("panel");
  private standing = ["", ""];
  /** Whether a controller was the last thing used, so its buttons are shown. */
  private padInUse = false;

  constructor(actions: HudActions) {
    TEAMS.forEach((team, side) => {
      document.documentElement.style.setProperty(side ? "--cobalt" : "--amber", team.color);
    });
    for (const id of Object.keys(WEAPONS) as WeaponId[]) {
      const button = document.createElement("button");
      button.type = "button";
      button.innerHTML = `${WEAPONS[id].name}<kbd>${id === "crossbow" ? "LB" : "RB"}</kbd>`;
      button.onclick = () => actions.chooseWeapon(id);
      this.weaponButtons[id] = button;
      $("weapons").append(button);
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>(".step button")) {
      const { turn = "0", tilt = "0" } = button.dataset;
      repeatWhileHeld(button, () => actions.nudge(Number(turn), Number(tilt)));
    }
    const { soldier, leader, treasure } = RULES.points;
    $("scoring").textContent =
      `Each soldier you knock over scores ${soldier} and the leader ${leader}. The enemy's treasure is under their tower: ` +
      `land a disc on the gold square to score ${treasure} and end the game. The higher total wins.`;
    $("look").onclick = actions.look;
    $("sound").onclick = actions.sound;
    // Go back to showing the touch controls once somebody uses them.
    addEventListener("pointerdown", () => this.showPad(false));
    // Closing the panel starts the game, whether by the button, Escape or a controller.
    $("start").onclick = () => this.panel.close();
    this.panel.onclose = actions.start;
    this.panel.showModal();
  }

  get panelOpen() {
    return this.panel.open;
  }

  closePanel() {
    this.panel.close();
  }

  /** Show the controller's buttons beside the controls they work. */
  usePad(match: Match) {
    if (this.padInUse) return;
    this.showPad(true);
    if (!this.panelOpen && match.phase === "aiming" && match.shotsFired < 2) this.explainPull(match);
  }

  private showPad(show: boolean) {
    this.padInUse = show;
    document.body.classList.toggle("pad", show);
  }

  /** How far the power handle can move, in pixels. */
  get travel() {
    return $("track").clientHeight - $("handle").offsetHeight;
  }

  begin() {
    $("top").hidden = $("dock").hidden = false;
  }

  update(match: Match, looking: boolean, soundOn: boolean) {
    const aiming = match.phase === "aiming";
    const { weapon, aim } = match;
    document.body.dataset.turn = String(match.turn);
    $("controls").inert = !aiming;
    for (const id of Object.keys(this.weaponButtons) as WeaponId[]) {
      this.weaponButtons[id].setAttribute("aria-pressed", String(id === weapon));
    }
    this.power.classList.toggle("waiting", !aiming);
    this.power.style.setProperty("--pull", String(aim.pull));
    $("turn-value").textContent = degrees(aim.turn);
    $("tilt-value").textContent = degrees(aim.tilt);
    $("pull-value").textContent = `${Math.round(aim.pull * 100)}%`;
    // A mark on the track shows how hard this weapon was last fired.
    const last = aiming ? match.lastPull : undefined;
    $("last-pull").hidden = last === undefined;
    $("last-pull").style.setProperty("--at", String(last ?? 0));
    $("look").setAttribute("aria-pressed", String(looking));
    $("look-label").textContent = looking ? "Back to weapon" : "Look at enemy fort";
    $("sound").setAttribute("aria-pressed", String(soundOn));
    $("sound").textContent = soundOn ? "Sound on" : "Sound off";
    this.updateRosters(match);
  }

  private updateRosters(match: Match) {
    for (const side of [0, 1] as Side[]) {
      const figures = match.sim.figures.filter((f) => f.side === side);
      const points = match.points(side);
      const state = `${figures.map((f) => (match.sim.isDown(f) ? "x" : "o")).join("")} ${points}`;
      if (state === this.standing[side]) continue;
      this.standing[side] = state;
      const box = $(`roster-${side}`);
      if (box.querySelectorAll("li").length !== figures.length) {
        const icons = figures.map((f) => `<li>${f.leader ? LEADER : FIGURE}</li>`);
        box.innerHTML = `<h2><span></span><output></output></h2><ol>${icons.join("")}</ol>`;
        box.querySelector("span")!.textContent = TEAMS[side].name;
      }
      box.querySelector("output")!.textContent = String(points);
      box.querySelectorAll("li").forEach((li, i) => li.classList.toggle("down", state[i] === "x"));
      box.setAttribute("aria-label", `${TEAMS[side].name}: ${points} points, ${match.sim.standing(side)} of ${figures.length} standing`);
    }
  }

  announceTurn(match: Match) {
    // A game that starts with a controller comes with a reminder.
    if (this.padInUse && !match.shotsFired) return this.explainPull(match);
    const next = `${TEAMS[match.turn].name} to fire.`;
    this.status(match.lastShot ? `${describe(match.lastShot)} ${next}` : next);
  }

  /** Shown after a tap that pulled nothing back, and when a controller is first used. */
  explainPull(match: Match) {
    const how = this.padInUse
      ? "Aim with the left stick. Squeeze RT for power, then press A."
      : "Pull the power handle down, then let go.";
    this.status(`${TEAMS[match.turn].name} to fire. ${how}`);
  }

  status(text: string) {
    $("status").textContent = text;
  }

  announceTreasure(match: Match) {
    this.status(`${TEAMS[match.turn].name} landed on the treasure!`);
  }

  showResult(match: Match) {
    this.status("");
    const { winner } = match;
    const { treasureTakenBy, figures } = match.sim;
    $("how").hidden = true;
    $("tally").hidden = false;
    $("panel-title").textContent = winner === null ? "It's a draw" : `${TEAMS[winner].name} wins`;
    const loser = match.sim.standing(0) ? 1 : 0;
    const ending =
      treasureTakenBy === null
        ? `${TEAMS[loser].name} had nobody left standing`
        : `${TEAMS[treasureTakenBy].name} landed on the treasure`;
    $("panel-text").textContent = `${ending} on shot ${match.shotsFired}.`;

    const { points } = RULES;
    const count = (side: number, leader: boolean) =>
      figures.filter((f) => f.side !== side && f.leader === leader && match.sim.isDown(f)).length;
    const sides = [0, 1] as Side[];
    const rows: [string, number[]][] = [
      ["Soldiers", sides.map((s) => count(s, false) * points.soldier)],
      ["Leader", sides.map((s) => count(s, true) * points.leader)],
      ["Treasure", sides.map((s) => (treasureTakenBy === s ? points.treasure : 0))],
      ["Total", sides.map((s) => match.points(s))],
    ];
    const table = $("tally").querySelector("table")!;
    table.querySelectorAll("thead th").forEach((th, side) => (th.textContent = TEAMS[side].name));
    table.tBodies[0].innerHTML = rows
      .map(([name, scores]) => `<tr><th scope="row">${name}</th>${scores.map((n) => `<td>${n}</td>`).join("")}</tr>`)
      .join("");
    $("start-label").textContent = "Play again";
    this.panel.showModal();
  }
}

const degrees = (value: number) => `${(Math.abs(value) < 0.05 ? 0 : value).toFixed(1)}°`;

/** Act once on a tap or key press, and keep going while the button is held. */
function repeatWhileHeld(button: HTMLButtonElement, act: () => void) {
  let timer = 0;
  let repeated = false;
  const stop = () => clearInterval(timer);
  button.addEventListener("pointerdown", () => {
    repeated = false;
    stop();
    const started = performance.now();
    timer = window.setInterval(() => {
      if (performance.now() - started < 350) return;
      repeated = true;
      act();
    }, 70);
  });
  for (const type of ["pointerup", "pointerleave", "pointercancel"]) button.addEventListener(type, stop);
  button.addEventListener("click", () => {
    if (!repeated) act();
    repeated = false;
  });
}

function describe({ shooter, fell, gained }: ShotResult) {
  const other = (1 - shooter) as Side;
  const name = TEAMS[shooter].name;
  const figures = (n: number) => `${n} ${n === 1 ? "figure" : "figures"}`;
  const parts = [];
  if (fell[other]) parts.push(`${name} knocked over ${figures(fell[other])} for ${gained[shooter]} points.`);
  if (fell[shooter]) parts.push(`${name} lost ${figures(fell[shooter])} of their own, giving ${TEAMS[other].name} ${gained[other]}.`);
  return parts.join(" ") || `${name} knocked nobody over.`;
}
