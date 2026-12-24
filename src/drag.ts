import { clamp, type Aim } from "./ballistics";

const TURN_PER_PX = 0.06;
/** Dragging this far up or down covers a weapon's whole range of tilt. */
const TILT_RANGE_PX = 320;

/**
 * Pointing the weapon by dragging on the scene.
 *
 * Any drag may begin before the player's turn does, so it only learns the aim
 * it starts from when aiming opens.
 */
export class AimDrag {
  private x: number;
  private y: number;
  private start: { turn: number; tilt: number } | null = null;

  constructor(
    readonly pointerId: number,
    private readonly startX: number,
    private readonly startY: number,
  ) {
    this.x = startX;
    this.y = startY;
  }

  moveTo(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  aimFrom(current: Aim, tiltRange: number) {
    this.start ??= { turn: current.turn, tilt: current.tilt };
    return {
      turn: this.start.turn + (this.x - this.startX) * TURN_PER_PX,
      tilt: this.start.tilt - ((this.y - this.startY) * tiltRange) / TILT_RANGE_PX,
    };
  }
}

/** Pulling the power handle down. Letting go fires. */
export class PullDrag {
  /** Set once the handle has been pulled at all. */
  pulled = false;
  private y: number;
  private readonly fullPull: number;

  constructor(
    readonly pointerId: number,
    private readonly startY: number,
    travel: number,
    viewHeight: number,
  ) {
    this.y = startY;
    // A press near the bottom of the window shortens the pull, so that full
    // power is always within reach.
    this.fullPull = Math.min(travel, Math.max(80, viewHeight - startY - 10));
  }

  moveTo(y: number) {
    this.y = y;
  }

  get pull() {
    const pull = clamp((this.y - this.startY) / this.fullPull, 0, 1);
    if (pull > 0) this.pulled = true;
    return pull;
  }
}
