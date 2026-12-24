import { clamp } from "./ballistics";

/** Mouse travel for a full pull, where there is room for it. */
const FULL_PULL_PX = 240;
const LEAST_PULL_PX = 80;
const TURN_PER_PX = 0.07;

/**
 * One pull-back with the mouse or a finger, from press to release.
 *
 * It may begin before the player's turn does, so it only learns the turn it
 * starts from when aiming opens.
 */
export class Drag {
  /** Set once the shot has been pulled back at all. */
  pulled = false;
  private x: number;
  private y: number;
  private readonly fullPull: number;
  private startTurn: number | null = null;

  constructor(
    readonly pointerId: number,
    private readonly startX: number,
    private readonly startY: number,
    viewHeight: number,
  ) {
    this.x = startX;
    this.y = startY;
    // Starting low in the window shortens the pull, so that a full one always
    // fits above the bottom edge.
    this.fullPull = clamp(viewHeight - startY - 10, LEAST_PULL_PX, FULL_PULL_PX);
  }

  moveTo(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  aimFrom(currentTurn: number) {
    this.startTurn ??= currentTurn;
    const pull = clamp((this.y - this.startY) / this.fullPull, 0, 1);
    if (pull > 0) this.pulled = true;
    return { turn: this.startTurn + (this.x - this.startX) * TURN_PER_PX, pull };
  }
}
