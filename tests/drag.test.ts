import { describe, expect, it } from "vitest";
import { AimDrag, PullDrag } from "../src/drag";

describe("pulling the power handle", () => {
  it.each([[300], [500], [650]])("can reach full power inside the window from y = %i", (startY) => {
    const drag = new PullDrag(1, startY, 200, 760);
    drag.moveTo(755);
    expect(drag.pull).toBe(1);
  });

  it("tells a tap from a pull that was put back", () => {
    const tap = new PullDrag(1, 300, 200, 760);
    expect(tap.pull).toBe(0);
    expect(tap.pulled).toBe(false);
    const putBack = new PullDrag(1, 300, 200, 760);
    putBack.moveTo(400);
    expect(putBack.pull).toBe(0.5);
    putBack.moveTo(300);
    expect(putBack.pull).toBe(0);
    expect(putBack.pulled).toBe(true);
  });
});

describe("dragging to aim", () => {
  it("moves from where the weapon pointed when aiming opened", () => {
    const drag = new AimDrag(1, 400, 300);
    drag.moveTo(500, 260); // moved before the turn started
    const aim = drag.aimFrom({ turn: 10, tilt: 40, pull: 0.3 }, 40);
    expect(aim).toEqual({ turn: 16, tilt: 45 });
    expect(drag.aimFrom({ ...aim, pull: 0 }, 40)).toEqual(aim); // and does not drift
  });
});
