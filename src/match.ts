import { clampAim, startingAim, STEP, type Aim } from "./ballistics";
import { RULES, type Side, type WeaponId } from "./config";
import { Sim, type Piece } from "./sim";

export type Phase = "aiming" | "flying" | "over";
/** What the latest shot did: figures of each side knocked over, and points each side gained. */
export interface ShotResult {
  shooter: Side;
  fell: [number, number];
  gained: [number, number];
}

const QUIET_STEPS = 45;
const MIN_FLIGHT_STEPS = 60;

/** Turns, aiming and the win rule, on top of the physics. */
export class Match {
  readonly sim = new Sim();
  phase: Phase = "aiming";
  turn: Side;
  /** The side with more points, or null for a draw. Only meaningful once over. */
  winner: Side | null = null;
  lastShot: ShotResult | null = null;
  shotsFired = 0;
  private pointsBefore = [0, 0];
  private flightSteps = 0;
  private quietSteps = 0;
  private readonly weapons: [WeaponId, WeaponId] = ["crossbow", "crossbow"];
  // Each weapon keeps its last aim, so players can correct from shot to shot.
  private readonly aims: Record<WeaponId, Aim>[];
  private readonly pulls: Partial<Record<WeaponId, number>>[] = [{}, {}];

  constructor(first: Side = 0) {
    this.turn = first;
    this.aims = [0, 1].map(() => ({ crossbow: startingAim("crossbow"), catapult: startingAim("catapult") }));
  }

  get weapon() {
    return this.weapons[this.turn];
  }
  get aim(): Aim {
    return this.aims[this.turn][this.weapon];
  }

  /** How far this player last pulled this weapon back, if they have fired it. */
  get lastPull(): number | undefined {
    return this.pulls[this.turn][this.weapon];
  }

  /** Points for enemy figures lying down, whoever knocked them over, plus any treasure. */
  points(side: Side) {
    const { points } = RULES;
    let total = this.sim.treasureTakenBy === side ? points.treasure : 0;
    for (const figure of this.sim.figures) {
      if (figure.side !== side && this.sim.isDown(figure)) total += figure.leader ? points.leader : points.soldier;
    }
    return total;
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
    this.pointsBefore = [this.points(0), this.points(1)];
    this.pulls[this.turn][this.weapon] = this.aim.pull;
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
    const points = [this.points(0), this.points(1)];
    this.lastShot = {
      shooter: this.turn,
      fell,
      gained: [points[0] - this.pointsBefore[0], points[1] - this.pointsBefore[1]],
    };
    const wipedOut = !this.sim.standing(0) || !this.sim.standing(1);
    if (this.sim.treasureTakenBy === null && !wipedOut) {
      this.turn = this.turn === 0 ? 1 : 0;
      this.phase = "aiming";
      return;
    }
    this.phase = "over";
    this.winner = points[0] > points[1] ? 0 : points[1] > points[0] ? 1 : null;
  }

  dispose() {
    this.sim.dispose();
  }
}
