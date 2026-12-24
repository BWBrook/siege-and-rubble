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

/** The flight path to the ground, one point per physics step. */
export function flightPath(side: Side, weapon: WeaponId, aim: Aim): Vec[] {
  const { position: p, velocity: v } = launch(side, weapon, aim);
  const path = [{ ...p }];
  while (p.y > 0 && path.length < 600) {
    v.y -= WORLD.gravity * STEP;
    p.x += v.x * STEP;
    p.y += v.y * STEP;
    p.z += v.z * STEP;
    path.push({ ...p });
  }
  return path;
}
