import { beforeAll, describe, expect, it } from "vitest";
import { flightPath } from "../src/ballistics";
import { FORT, type Side, type WeaponId } from "../src/config";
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

  it("fly towards the enemy, and to the player's right when turned right", () => {
    const amber = flightPath(0, "catapult", { turn: 15, tilt: 45, pull: 0.5 }).at(-1)!;
    const cobalt = flightPath(1, "catapult", { turn: 15, tilt: 45, pull: 0.5 }).at(-1)!;
    expect(amber.x).toBeGreaterThan(0);
    expect(cobalt.x).toBeLessThan(0);
    expect(amber.z).toBeCloseTo(-cobalt.z);
  });

  it.each<WeaponId>(["crossbow", "catapult"])("%s can reach past the enemy fort", (weapon) => {
    const end = flightPath(0, weapon, { turn: 0, tilt: weapon === "crossbow" ? 10 : 45, pull: 1 }).at(-1)!;
    expect(end.x).toBeGreaterThan(14);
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
    expect(steps).toBeLessThan(6 * 60);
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
    expect(match.aim).toEqual({ pull: 1, turn: -32, tilt: 20 });
  });

  it("ends when one side has no figures standing", () => {
    const match = new Match();
    for (const f of match.sim.figures) if (f.side === 1) f.out = true;
    match.fire();
    playOut(match);
    expect(match.phase).toBe("over");
    expect(match.winner).toBe(0);
  });
});
