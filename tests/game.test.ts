import { beforeAll, describe, expect, it } from "vitest";
import { flightPath, STEP } from "../src/ballistics";
import { FORT, RULES, type Side, type WeaponId } from "../src/config";
import { Match } from "../src/match";
import { Sim } from "../src/sim";

beforeAll(() => Sim.load());

const playOut = (match: Match) => {
  for (let i = 0; i < 1000 && match.phase === "flying"; i++) match.step();
};

describe("forts", () => {
  it("stand still on their own", () => {
    const sim = new Sim();
    const start = sim.pieces.map((p) => p.body.translation());
    for (let i = 0; i < 1200; i++) sim.step();
    const drift = sim.pieces.map((p, i) => {
      const t = p.body.translation();
      return Math.hypot(t.x - start[i].x, t.y - start[i].y, t.z - start[i].z);
    });
    expect(Math.max(...drift)).toBeLessThan(0.05);
    expect(sim.standing(0)).toBe(FORT.figures.length);
    expect(sim.standing(1)).toBe(FORT.figures.length);
    expect(sim.isStill()).toBe(true);
  });
});

describe("shots", () => {
  it.each<[Side, WeaponId]>([[0, "crossbow"], [1, "crossbow"], [0, "catapult"], [1, "catapult"]])(
    "follow the aiming guide (side %i, %s)",
    (side, weapon) => {
      const sim = new Sim();
      const aim = { turn: 10, tilt: 30, pull: 0.2 };
      const path = flightPath(side, weapon, aim);
      const shot = sim.fire(side, weapon, aim);
      const steps = Math.floor(path.length / 2);
      for (let i = 0; i < steps; i++) sim.step();
      const t = shot.body.translation();
      expect(Math.hypot(t.x - path[steps].x, t.y - path[steps].y, t.z - path[steps].z)).toBeLessThan(0.1);
    },
  );

  it("skid level from the crossbow all the way to the enemy's wall", () => {
    const sim = new Sim();
    const aim = { turn: 14, tilt: 0, pull: 0.8 };
    const path = flightPath(0, "crossbow", aim);
    const shot = sim.fire(0, "crossbow", aim);
    let highest = 0;
    for (let i = 0; i < path.length - 6; i++) {
      sim.step();
      highest = Math.max(highest, shot.body.translation().y);
    }
    const t = shot.body.translation();
    expect(path.at(-1)!.x).toBeGreaterThan(9);
    expect(highest).toBeLessThan(0.5);
    expect(Math.hypot(t.x - path.at(-6)!.x, t.z - path.at(-6)!.z)).toBeLessThan(0.3);
  });

  it("fly towards the enemy, and to the player's right when turned right", () => {
    const amber = flightPath(0, "catapult", { turn: 15, tilt: 45, pull: 0.5 }).at(-1)!;
    const cobalt = flightPath(1, "catapult", { turn: 15, tilt: 45, pull: 0.5 }).at(-1)!;
    expect(amber.x).toBeGreaterThan(0);
    expect(cobalt.x).toBeLessThan(0);
    expect(amber.z).toBeCloseTo(-cobalt.z);
  });

  it.each<WeaponId>(["crossbow", "catapult"])("%s can reach the enemy fort", (weapon) => {
    const path = flightPath(0, weapon, { turn: 0, tilt: weapon === "crossbow" ? 0 : 45, pull: 1 });
    expect(path.at(-1)!.x).toBeGreaterThan(9);
  });
});

describe("a match", () => {
  it("passes the turn and ignores input while a shot is in flight", () => {
    const match = new Match();
    match.setAim({ pull: 0.3, turn: 30 });
    expect(match.fire()).not.toBeNull();
    expect(match.fire()).toBeNull();
    match.chooseWeapon("catapult");
    expect(match.weapon).toBe("crossbow");
    playOut(match);
    expect(match.phase).toBe("aiming");
    expect(match.turn).toBe(1);
  });

  it("moves on promptly, and leaves the field at rest for the next player", () => {
    const match = new Match();
    match.setAim({ tilt: 5, pull: 0.8 }); // leaves figures lying where they would creep
    match.fire();
    let steps = 0;
    for (; match.phase === "flying"; steps++) match.step();
    expect(steps * STEP).toBeLessThan(RULES.settleTimeout);
    const before = match.sim.pieces.map((p) => p.body.translation());
    for (let i = 0; i < 300; i++) match.step();
    match.sim.pieces.forEach((p, i) => {
      const t = p.body.translation();
      expect(Math.hypot(t.x - before[i].x, t.y - before[i].y, t.z - before[i].z)).toBeLessThan(0.05);
    });
  });

  it("keeps aim within the weapon's limits", () => {
    const match = new Match();
    match.setAim({ pull: 9, turn: -500, tilt: 90 });
    expect(match.aim).toEqual({ pull: 1, turn: -32, tilt: 18 });
  });

  const fell = (match: Match, side: Side, count: number) =>
    match.sim.figures.filter((f) => f.side === side).slice(0, count).forEach((f) => (f.out = true));

  it("scores a leader above a soldier, and ends when one side has nobody standing", () => {
    const match = new Match();
    fell(match, 0, 1); // the leader comes first in the layout
    fell(match, 1, 6);
    expect(match.points(1)).toBe(RULES.points.leader);
    expect(match.points(0)).toBe(RULES.points.leader + 5 * RULES.points.soldier);
    match.fire();
    playOut(match);
    expect(match.phase).toBe("over");
    expect(match.winner).toBe(0);
  });

  /** Clear the enemy fort away, then lob a disc on to the bare treasure. */
  const lobOnTreasure = (match: Match) => {
    const { treasure } = FORT;
    for (const p of match.sim.pieces) {
      if (p.side === 1 && p.shape.kind !== "figure") p.body.setTranslation({ x: 40, y: 1, z: p.body.translation().z }, true);
    }
    match.chooseWeapon("catapult");
    let best = { miss: Infinity, pull: 0 };
    for (let pull = 0.3; pull < 1; pull += 0.005) {
      const aim = { ...match.aim, turn: -11, tilt: 45, pull };
      const end = flightPath(0, "catapult", aim).at(-1)!;
      const miss = Math.hypot(end.x - (9 - treasure.forward), end.z);
      if (miss < best.miss) best = { miss, pull };
    }
    match.setAim({ turn: -11, tilt: 45, pull: best.pull });
    match.fire();
    playOut(match);
  };

  it("ends as soon as a disc lands on the treasure, for a bonus", () => {
    const match = new Match();
    lobOnTreasure(match);
    expect(match.phase).toBe("over");
    expect(match.sim.treasureTakenBy).toBe(0);
    expect(match.lastShot!.gained[0]).toBeGreaterThanOrEqual(RULES.points.treasure);
  });

  it("lets a big enough lead in figures beat the treasure", () => {
    const match = new Match();
    fell(match, 0, 5);
    lobOnTreasure(match);
    expect(match.sim.treasureTakenBy).toBe(0);
    expect(match.points(1)).toBeGreaterThan(match.points(0));
    expect(match.winner).toBe(1);
  });
});
