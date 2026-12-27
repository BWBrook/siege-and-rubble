import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Match } from "../src/match";
import { PadInput, readPads, type RawPad } from "../src/pad";
import { Sim } from "../src/sim";

const A = 0, B = 1, RB = 5, RT = 7, UP = 12;

function rawPad(mapping: GamepadMappingType = "standard") {
  return {
    connected: true,
    mapping,
    axes: [0, 0, 0, 0, 0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, (): { pressed: boolean; value: number } => ({ pressed: false, value: 0 })),
  } satisfies RawPad;
}

beforeAll(() => Sim.load());

describe("playing with a controller", () => {
  let pad: ReturnType<typeof rawPad>;
  let match: Match;
  let input: PadInput;
  let panel: boolean;
  let focused: boolean;
  let connected: boolean;
  let explained: number;

  const set = (button: number, value: number) => (pad.buttons[button] = { pressed: value > 0.1, value });
  const run = (seconds: number) => {
    for (let i = Math.round(seconds * 60); i > 0; i--) input.update(1 / 60);
  };

  beforeEach(() => {
    pad = rawPad();
    match = new Match();
    [panel, focused, connected, explained] = [false, true, true, 0];
    input = new PadInput({
      pads: () => (focused ? (connected ? [null, pad] : []) : null),
      match: () => match,
      panelOpen: () => panel,
      closePanel: () => (panel = false),
      onUse() {},
      onAim() {},
      fire: () => match.fire(),
      explainPull: () => explained++,
      chooseWeapon: (id) => match.chooseWeapon(id),
      toggleLook() {},
      toggleSound() {},
    });
    run(0.1);
  });

  it("aims with the stick without changing the power, and ignores a worn stick's drift", () => {
    const { turn, tilt } = match.aim;
    pad.axes[0] = 0.1;
    run(1);
    expect(match.aim.turn).toBe(turn);
    pad.axes[0] = 0.7;
    pad.axes[1] = -0.7; // up
    run(0.5);
    expect(match.aim.turn).toBeGreaterThan(turn + 2);
    expect(match.aim.tilt).toBeGreaterThan(tilt + 2);
    expect(match.aim.pull).toBe(0);
  });

  it("moves half a degree for a tap of the D-pad", () => {
    set(UP, 1);
    run(0.1);
    set(UP, 0);
    run(0.1);
    expect(match.aim.tilt).toBe(0.5);
  });

  it("fires at the power of the trigger", () => {
    set(RT, 0.51);
    run(0.2);
    expect(match.aim.pull).toBeCloseTo(0.5);
    set(A, 1);
    run(0.02);
    expect(match.phase).toBe("flying");
  });

  it("puts the shot back when the trigger is let go or B is pressed", () => {
    set(RT, 0.8);
    run(0.1);
    set(RT, 0);
    run(0.1);
    expect(match.aim.pull).toBe(0);
    set(RT, 0.8);
    run(0.1);
    set(B, 1);
    run(0.1);
    expect(match.aim.pull).toBe(0);
    expect(match.phase).toBe("aiming");
  });

  it("does not carry a held trigger or button into the next turn", () => {
    set(RT, 1);
    run(0.1);
    set(A, 1);
    run(0.1);
    while (match.phase === "flying") {
      match.step();
      input.update(1 / 60);
    }
    expect(match.phase).toBe("aiming");
    run(1);
    expect(match.aim.pull).toBe(0);
    set(RT, 0);
    run(0.1);
    set(RT, 1);
    run(0.1);
    expect(match.aim.pull).toBe(1);
  });

  it("builds power while A is held, and only explains after a quick tap", () => {
    set(A, 1);
    run(0.1);
    set(A, 0);
    run(0.1);
    expect([match.phase, match.aim.pull, explained]).toEqual(["aiming", 0, 1]);
    set(A, 1);
    run(0.8);
    expect(match.aim.pull).toBeCloseTo(0.5, 1);
    set(A, 0);
    run(0.02);
    expect(match.phase).toBe("flying");
  });

  it.each(["unplugged", "in another window"])("does not fire when the controller is %s mid-pull", (how) => {
    set(A, 1);
    run(0.8);
    if (how === "unplugged") connected = false;
    else focused = false;
    run(0.1);
    expect([match.phase, match.aim.pull]).toEqual(["aiming", 0]);
  });

  it("ignores a button already down when the window comes back", () => {
    focused = false;
    run(0.1);
    set(RB, 1);
    focused = true;
    run(0.1);
    expect(match.weapon).toBe("crossbow");
  });

  it("starts the game with the press that first reveals the controller", () => {
    panel = true;
    connected = false;
    run(1);
    connected = true;
    set(A, 1);
    run(0.1);
    expect(panel).toBe(false);
  });

  it("closes the result with a new press, but not one made as it appears", () => {
    panel = true;
    set(A, 1);
    run(1);
    expect(panel).toBe(true);
    set(A, 0);
    run(0.1);
    set(A, 1);
    run(0.5);
    expect(panel).toBe(false);
    expect(match.aim.pull).toBe(0); // the same press must not start a shot
  });
});

describe("reading controllers", () => {
  it("merges the same controller reported twice", () => {
    const one = rawPad();
    one.axes[0] = 0.5;
    expect(readPads([one, one])).toEqual(readPads([one]));
  });

  it("never fires by itself with a controller the browser does not recognise", () => {
    const pad = rawPad("");
    pad.axes[2] = pad.axes[5] = -1; // resting triggers
    pad.axes[7] = 1;
    expect(readPads([pad])).toEqual({ x: 0, y: 0, trigger: 0, held: new Set(["down"]) });
  });

  it("notices when there is none", () => {
    expect(readPads([null, null])).toBeNull();
  });
});
