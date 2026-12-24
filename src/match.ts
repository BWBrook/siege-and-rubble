import { clampAim, STEP, type Aim } from "./ballistics";
import { RULES, WEAPONS, type Side, type WeaponId } from "./config";
import { Sim, type Piece } from "./sim";

export type Phase = "aiming" | "flying" | "over";
/** Figures of each side that the latest shot knocked over. */
export type ShotResult = { shooter: Side; fell: [number, number] };

const QUIET_STEPS = 45;
const MIN_FLIGHT_STEPS = 60;

/** Turns, aiming and the win rule, on top of the physics. */
export class Match {
  readonly sim = new Sim();
  phase: Phase = "aiming";
  turn: Side;
  /** The side that won, or null for a draw. Only meaningful once over. */
  winner: Side | null = null;
  lastShot: ShotResult | null = null;
  shotsFired = 0;
  private flightSteps = 0;
  private quietSteps = 0;
  private readonly weapons: [WeaponId, WeaponId] = ["crossbow", "crossbow"];
  // Each weapon keeps its last aim, so players can correct from shot to shot.
  private readonly aims: Record<WeaponId, Aim>[];

  constructor(first: Side = 0) {
    this.turn = first;
    const fresh = (id: WeaponId): Aim => ({ turn: 0, tilt: WEAPONS[id].tilt.start, pull: 0 });
    this.aims = [0, 1].map(() => ({ crossbow: fresh("crossbow"), catapult: fresh("catapult") }));
  }

  get weapon() {
    return this.weapons[this.turn];
  }
  get aim(): Aim {
    return this.aims[this.turn][this.weapon];
  }

  chooseWeapon(weapon: WeaponId) {
    if (this.phase !== "aiming") return;
    this.aim.pull = 0;
    this.weapons[this.turn] = weapon;
  }

  setAim(change: Partial<Aim>) {
    if (this.phase !== "aiming") return;
    this.aims[this.turn][this.weapon] = clampAim(this.weapon, { ...this.aim, ...change });
  }

  fire(): Piece | null {
    if (this.phase !== "aiming") return null;
    const shot = this.sim.fire(this.turn, this.weapon, this.aim);
    this.aim.pull = 0;
    this.phase = "flying";
    this.shotsFired++;
    this.flightSteps = 0;
    this.quietSteps = 0;
    return shot;
  }

  /** Advance one physics step. */
  step() {
    this.sim.step();
    if (this.phase !== "flying") return;
    this.flightSteps++;
    this.quietSteps = this.sim.isStill() ? this.quietSteps + 1 : 0;
    const settled = this.flightSteps > MIN_FLIGHT_STEPS && this.quietSteps >= QUIET_STEPS;
    if (settled || this.flightSteps * STEP > RULES.settleTimeout) this.endTurn();
  }

  private endTurn() {
    this.sim.rest();
    const fell: [number, number] = [0, 0];
    for (const figure of this.sim.figures) {
      if (!figure.out && this.sim.isDown(figure)) {
        figure.out = true;
        fell[figure.side]++;
      }
    }
    this.lastShot = { shooter: this.turn, fell };
    const left = [this.sim.standing(0), this.sim.standing(1)];
    if (left[0] && left[1]) {
      this.turn = this.turn === 0 ? 1 : 0;
      this.phase = "aiming";
      return;
    }
    this.phase = "over";
    this.winner = left[0] ? 0 : left[1] ? 1 : null;
  }

  dispose() {
    this.sim.dispose();
  }
}
