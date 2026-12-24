import { describe, expect, it } from "vitest";
import { Drag } from "../src/drag";

describe("a pull with the mouse", () => {
  it.each([[100], [500], [650]])("can reach full strength inside the window when it starts at y = %i", (startY) => {
    const drag = new Drag(1, 400, startY, 800);
    drag.moveTo(400, 795);
    expect(drag.aimFrom(0).pull).toBe(1);
  });

  it("turns from where the weapon pointed when aiming opened", () => {
    const drag = new Drag(1, 400, 100, 800);
    drag.moveTo(500, 220); // moved before the turn started
    expect(drag.aimFrom(12)).toEqual({ turn: 19, pull: 0.5 });
    expect(drag.aimFrom(19)).toEqual({ turn: 19, pull: 0.5 }); // and does not drift
  });

  it("tells a click from a pull that was put back", () => {
    const click = new Drag(1, 400, 100, 800);
    click.aimFrom(0);
    expect(click.pulled).toBe(false);
    const putBack = new Drag(1, 400, 100, 800);
    putBack.moveTo(400, 200);
    putBack.aimFrom(0);
    putBack.moveTo(400, 100);
    expect(putBack.aimFrom(0).pull).toBe(0);
    expect(putBack.pulled).toBe(true);
  });
});
