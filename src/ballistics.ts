import { RULES, WEAPONS, WORLD, type Side, type WeaponId } from "./config";
import { sideSign, toWorld } from "./layout";

export const STEP = 1 / 60;

export interface Vec {
  x: number;
  y: number;
  z: number;
}
/** Turn is in degrees, positive to the player's right. Pull runs from 0 to 1. */
export interface Aim {
  turn: number;
  tilt: number;
  pull: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function clampAim(weapon: WeaponId, aim: Aim): Aim {
  const { min, max } = WEAPONS[weapon].tilt;
  return {
    turn: clamp(aim.turn, -RULES.maxTurn, RULES.maxTurn),
    tilt: clamp(aim.tilt, min, max),
    pull: clamp(aim.pull, 0, 1),
  };
}

/** A weapon starts out pointing at the middle of the enemy's front wall. */
export function startingAim(weapon: WeaponId): Aim {
  const { forward, across, tilt } = WEAPONS[weapon];
  const turn = (Math.atan2(-across, WORLD.fortDistance * 2 - forward) * 180) / Math.PI;
  return { turn, tilt: tilt.start, pull: 0 };
}

/** Where a shot starts and how fast it is going. */
export function launch(side: Side, weapon: WeaponId, aim: Aim): { position: Vec; velocity: Vec } {
  const spec = WEAPONS[weapon];
  const s = sideSign(side);
  const flat = Math.cos(rad(aim.tilt));
  const dir = {
    x: -s * flat * Math.cos(rad(aim.turn)),
    y: Math.sin(rad(aim.tilt)),
    z: -s * flat * Math.sin(rad(aim.turn)),
  };
  const speed = spec.speed[0] + (spec.speed[1] - spec.speed[0]) * aim.pull;
  const base = toWorld(side, spec.forward, spec.across);
  return {
    position: { x: base.x + dir.x * 0.6, y: spec.muzzleHeight + dir.y * 0.6, z: base.z + dir.z * 0.6 },
    velocity: { x: dir.x * speed, y: dir.y * speed, z: dir.z * speed },
  };
}

/**
 * The path over open ground, one point per physics step. A tumbling disc is
 * followed until it lands. A flat one skips and skids on, as far as the enemy's
 * front wall or until it stops.
 */
export function flightPath(side: Side, weapon: WeaponId, aim: Aim): Vec[] {
  const { position: p, velocity: v } = launch(side, weapon, aim);
  const { thickness, friction, bounce } = WORLD.disc;
  const flat = WEAPONS[weapon].flight === "flat";
  const floor = flat ? thickness / 2 : 0;
  const path = [{ ...p }];
  while (path.length < 600) {
    v.y -= WORLD.gravity * STEP;
    if (p.y + v.y * STEP < floor) {
      if (!flat) break;
      const landing = -v.y;
      v.y = landing > 1 ? landing * bounce : 0;
      p.y = floor;
      // Friction takes its share of however hard the floor pushed back.
      const speed = Math.hypot(v.x, v.z);
      const left = Math.max(0, speed - friction * (landing + v.y)) / speed;
      v.x *= left;
      v.z *= left;
      if (left === 0) break;
    } else {
      p.y += v.y * STEP;
    }
    p.x += v.x * STEP;
    p.z += v.z * STEP;
    path.push({ ...p });
    if (flat && -sideSign(side) * p.x > WORLD.fortDistance) break;
  }
  return path;
}
