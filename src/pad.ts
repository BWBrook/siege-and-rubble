import { clamp } from "./ballistics";
import { WEAPONS, type WeaponId } from "./config";
import type { Match } from "./match";

const STICK_DEAD_ZONE = 0.16;
const STICK_SPEED = 22; // degrees a second with the stick right over
const TRIGGER_RANGE = [0.06, 0.96]; // so that worn triggers still rest at 0 and reach full power
const NUDGE = 0.5; // degrees for each press of the D-pad
const NUDGE_DELAY = 0.35; // seconds of holding the D-pad before it repeats
const NUDGE_EVERY = 0.07;
const HOLD_TIME = 1.6; // seconds of holding A for full power
const LEAST_PULL = 0.15; // a quicker tap of A than this is not a shot
const PANEL_DELAY = 0.7; // seconds, so that a late press can't skip the result

type Button = "fire" | "cancel" | "look" | "crossbow" | "catapult" | "sound" | "start" | "up" | "down" | "left" | "right";

export interface PadState {
  /** The left stick, from -1 to 1. Up is positive. */
  x: number;
  y: number;
  /** The right trigger, from 0 to 1. */
  trigger: number;
  held: Set<Button>;
}

/** The parts of the browser's Gamepad that we read. */
export type RawPad = Pick<Gamepad, "connected" | "mapping" | "axes"> & {
  buttons: readonly Pick<GamepadButton, "pressed" | "value">[];
};

const SHARED: [Button, number][] = [["fire", 0], ["cancel", 1], ["look", 3], ["crossbow", 4], ["catapult", 5]];
const STANDARD: [Button, number][] = [
  ...SHARED, ["sound", 8], ["start", 9], ["up", 12], ["down", 13], ["left", 14], ["right", 15],
];
// What Linux calls an Xbox controller when the browser doesn't recognise the model.
const UNKNOWN: [Button, number][] = [...SHARED, ["sound", 6], ["start", 7]];

/**
 * Merge every connected controller into one, so players can share a controller or
 * use one each. It also copes with Steam, which can show one controller as two.
 * Gives null when there is no controller.
 */
export function readPads(pads: readonly (RawPad | null)[]): PadState | null {
  const state: PadState = { x: 0, y: 0, trigger: 0, held: new Set() };
  let found = false;
  for (const pad of pads) {
    if (!pad?.connected) continue;
    found = true;
    const standard = pad.mapping === "standard";
    for (const [name, index] of standard ? STANDARD : UNKNOWN) if (pad.buttons[index]?.pressed) state.held.add(name);
    const [x = 0, y = 0] = pad.axes;
    if (Math.hypot(x, y) > Math.hypot(state.x, state.y)) Object.assign(state, { x, y: -y });
    if (standard) {
      state.trigger = Math.max(state.trigger, pad.buttons[7]?.value ?? 0);
    } else {
      // The trigger's axis can't be trusted here, but holding A still gives power.
      const [across = 0, down = 0] = pad.axes.slice(6, 8);
      if (Math.abs(across) > 0.5) state.held.add(across > 0 ? "right" : "left");
      if (Math.abs(down) > 0.5) state.held.add(down > 0 ? "down" : "up");
    }
  }
  return found ? state : null;
}

export interface PadTargets {
  /** The controllers, or null while the page should not listen to them. */
  pads(): readonly (RawPad | null)[] | null;
  match(): Match;
  panelOpen(): boolean;
  closePanel(): void;
  /** Any use of the controller. */
  onUse(): void;
  /** The player is aiming or pulling, so should be looking at the weapon. */
  onAim(): void;
  fire(): void;
  explainPull(): void;
  chooseWeapon(id: WeaponId): void;
  toggleLook(): void;
  toggleSound(): void;
}

/**
 * Game controller play. The left stick aims. Power is separate: either squeeze the
 * trigger and press A, or hold A and let go.
 */
export class PadInput {
  private before = new Set<Button>();
  private ignoring = false;
  private panelAge = 0;
  private nudgeAge = 0;
  /** A is being held to build up power. */
  private charging = false;
  private squeezing = false;
  /** False until the trigger is let go, so one squeeze can't carry into the next turn. */
  private triggerReady = false;

  constructor(private readonly on: PadTargets) {}

  /** Call once a frame. */
  update(dt: number) {
    const { on } = this;
    // Counted with no controller too: browsers only reveal one at its first press.
    this.panelAge = on.panelOpen() ? this.panelAge + dt : 0;
    const pads = on.pads();
    const state = pads && readPads(pads);
    if (!state) {
      this.putBack();
      this.before.clear();
      // Buttons used in another window must not count when this one comes back.
      this.ignoring = !pads;
      return;
    }
    const { held } = state;
    const fresh = new Set(this.ignoring ? [] : [...held].filter((b) => !this.before.has(b)));
    this.ignoring = false;
    this.before = held;
    if (fresh.size) on.onUse();
    if (fresh.has("sound")) on.toggleSound();

    if (on.panelOpen()) {
      const go = fresh.has("fire") || fresh.has("start");
      if (go && this.panelAge > PANEL_DELAY) on.closePanel();
      return;
    }
    if (on.match().phase !== "aiming") {
      this.charging = this.squeezing = this.triggerReady = false;
      return;
    }
    for (const id of Object.keys(WEAPONS) as WeaponId[]) if (fresh.has(id)) on.chooseWeapon(id);
    if (fresh.has("look")) on.toggleLook();
    this.aim(state, fresh, dt);
    this.power(state, fresh, dt);
  }

  private aim({ x, y, held }: PadState, fresh: Set<Button>, dt: number) {
    const match = this.on.match();
    let turn = 0;
    let tilt = 0;
    const push = Math.hypot(x, y);
    if (push > STICK_DEAD_ZONE) {
      // Squared, so that a gentle push gives fine control.
      const speed = clamp((push - STICK_DEAD_ZONE) / (0.95 - STICK_DEAD_ZONE), 0, 1) ** 2 * STICK_SPEED;
      turn += (x / push) * speed * dt;
      tilt += (y / push) * speed * dt;
    }
    const across = Number(held.has("right")) - Number(held.has("left"));
    const up = Number(held.has("up")) - Number(held.has("down"));
    if (across || up) {
      const pressed = (["up", "down", "left", "right"] as const).some((b) => fresh.has(b));
      this.nudgeAge = pressed ? 0 : this.nudgeAge + dt;
      const repeat = this.nudgeAge > NUDGE_DELAY;
      if (repeat) this.nudgeAge -= NUDGE_EVERY;
      if (pressed || repeat) {
        turn += across * NUDGE;
        tilt += up * NUDGE;
      }
    }
    if (!turn && !tilt) return;
    this.on.onUse();
    this.on.onAim();
    match.setAim({ turn: match.aim.turn + turn, tilt: match.aim.tilt + tilt });
  }

  private power({ trigger, held }: PadState, fresh: Set<Button>, dt: number) {
    const { on } = this;
    const match = on.match();
    const [rest, full] = TRIGGER_RANGE;
    const squeeze = clamp((trigger - rest) / (full - rest), 0, 1);
    if (!squeeze) this.triggerReady = true;
    if (fresh.has("cancel")) {
      this.putBack();
      this.triggerReady = !squeeze;
      return;
    }
    if (this.charging) {
      if (held.has("fire")) return match.setAim({ pull: match.aim.pull + dt / HOLD_TIME });
      if (match.aim.pull >= LEAST_PULL) {
        this.charging = false;
        return on.fire();
      }
      this.putBack();
      return on.explainPull();
    }
    if (squeeze && this.triggerReady) {
      if (!this.squeezing) {
        on.onUse();
        on.onAim();
      }
      this.squeezing = true;
      match.setAim({ pull: squeeze });
      if (fresh.has("fire")) on.fire();
      return;
    }
    this.putBack();
    if (fresh.has("fire")) {
      this.charging = true;
      on.onAim();
    }
  }

  /** Undo a pull made with the controller. Leaves one made by hand alone. */
  private putBack() {
    if (this.charging || this.squeezing) this.on.match().setAim({ pull: 0 });
    this.charging = this.squeezing = false;
  }
}
