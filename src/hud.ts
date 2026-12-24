import { TEAMS, WEAPONS, type Side, type WeaponId } from "./config";
import type { Match, ShotResult } from "./match";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const FIGURE =
  '<svg viewBox="0 0 22 30" aria-hidden="true"><circle cx="11" cy="6" r="4.5"/><path d="M5 5h12v1.6H5zM7 12h8l1.5 9H14v5h4v3H4v-3h4v-5H5.5zM18.5 3h1.5v23h-1.5z"/></svg>';
const LEADER =
  '<svg viewBox="0 0 22 30" aria-hidden="true"><path d="M5.5 0 8 2.5 11 0l3 2.5L16.5 0l-1 5h-9z"/><circle cx="11" cy="8" r="4"/><path d="M7 13h8l3 10h-4v3h4v3H4v-3h4v-3H4z"/></svg>';

export interface HudActions {
  start(): void;
  chooseWeapon(id: WeaponId): void;
  tilt(degrees: number): void;
  look(): void;
  sound(): void;
}

/** The controls and messages laid over the scene. */
export class Hud {
  private readonly weaponButtons = {} as Record<WeaponId, HTMLButtonElement>;
  private readonly tilt = $<HTMLInputElement>("tilt");
  private readonly panel = $<HTMLDialogElement>("panel");
  private standing = ["", ""];

  constructor(actions: HudActions) {
    TEAMS.forEach((team, side) => {
      document.documentElement.style.setProperty(side ? "--cobalt" : "--amber", team.color);
    });
    for (const id of Object.keys(WEAPONS) as WeaponId[]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = WEAPONS[id].name;
      button.onclick = () => actions.chooseWeapon(id);
      this.weaponButtons[id] = button;
      $("weapons").append(button);
    }
    this.tilt.oninput = () => actions.tilt(this.tilt.valueAsNumber);
    $("look").onclick = actions.look;
    $("sound").onclick = actions.sound;
    // Closing the panel starts the game, whether by the button or by Escape.
    $("start").onclick = () => this.panel.close();
    this.panel.onclose = actions.start;
    this.panel.showModal();
  }

  get panelOpen() {
    return this.panel.open;
  }

  begin() {
    $("top").hidden = $("controls").hidden = false;
  }

  update(match: Match, looking: boolean, soundOn: boolean) {
    const aiming = match.phase === "aiming";
    const { weapon, aim } = match;
    document.body.dataset.turn = String(match.turn);
    $("controls").inert = !aiming;
    for (const id of Object.keys(this.weaponButtons) as WeaponId[]) {
      this.weaponButtons[id].setAttribute("aria-pressed", String(id === weapon));
    }
    const { min, max } = WEAPONS[weapon].tilt;
    this.tilt.min = String(min);
    this.tilt.max = String(max);
    this.tilt.value = String(aim.tilt);
    $("tilt-value").textContent = `${aim.tilt.toFixed(1)}°`;
    $("pull-value").textContent = `${Math.round(aim.pull * 100)}%`;
    ($("pull").firstElementChild as HTMLElement).style.transform = `scaleX(${aim.pull})`;
    $("look").setAttribute("aria-pressed", String(looking));
    $("look").textContent = looking ? "Back to weapon" : "Look at enemy fort";
    $("sound").setAttribute("aria-pressed", String(soundOn));
    $("sound").textContent = soundOn ? "Sound on" : "Sound off";
    this.updateRosters(match);
  }

  private updateRosters(match: Match) {
    for (const side of [0, 1] as Side[]) {
      const figures = match.sim.figures.filter((f) => f.side === side);
      const state = figures.map((f) => (match.sim.isDown(f) ? "x" : "o")).join("");
      if (state === this.standing[side]) continue;
      this.standing[side] = state;
      const box = $(`roster-${side}`);
      if (box.querySelectorAll("li").length !== figures.length) {
        const icons = figures.map((f) => {
          const leader = f.shape.kind === "figure" && f.shape.leader;
          return `<li>${leader ? LEADER : FIGURE}</li>`;
        });
        box.innerHTML = `<h2></h2><ol>${icons.join("")}</ol>`;
        box.querySelector("h2")!.textContent = TEAMS[side].name;
      }
      box.querySelectorAll("li").forEach((li, i) => li.classList.toggle("down", state[i] === "x"));
      box.setAttribute("aria-label", `${TEAMS[side].name}: ${match.sim.standing(side)} of ${figures.length} standing`);
    }
  }

  announceTurn(match: Match) {
    const next = `${TEAMS[match.turn].name} to fire.`;
    this.status(match.lastShot ? `${describe(match.lastShot)} ${next}` : next);
  }

  /** Shown after a click that pulled nothing back. */
  explainPull(match: Match) {
    this.status(`${TEAMS[match.turn].name} to fire. Drag down to pull back, then let go.`);
  }

  status(text: string) {
    $("status").textContent = text;
  }

  showResult(match: Match) {
    this.status("");
    const { winner } = match;
    $("how").hidden = true;
    $("panel-text").hidden = false;
    $("panel-title").textContent = winner === null ? "Nobody left standing" : `${TEAMS[winner].name} wins`;
    const shots = `${match.shotsFired} ${match.shotsFired === 1 ? "shot" : "shots"}`;
    const left = winner === null ? 0 : match.sim.standing(winner);
    $("panel-text").textContent =
      winner === null
        ? `Both forts fell on the last of ${shots}. Call it a draw.`
        : `It took ${shots}, with ${left} ${left === 1 ? "figure" : "figures"} still on their feet.`;
    $("start").textContent = "Play again";
    this.panel.showModal();
  }
}

function describe({ shooter, fell }: ShotResult) {
  const parts = ([0, 1] as Side[])
    .filter((side) => fell[side])
    .map((side) => {
      const count = `${fell[side]} ${side === shooter ? "of their own" : TEAMS[side].name}`;
      return `${count} ${fell[side] === 1 ? "figure" : "figures"}`;
    });
  const name = TEAMS[shooter].name;
  return parts.length ? `${name} knocked over ${parts.join(" and ")}.` : `${name} knocked nobody over.`;
}
