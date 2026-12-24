/**
 * Everything you are likely to want to change about the game lives here.
 *
 * Units: one brick is 1 long. Fort coordinates are local to each player:
 * `forward` points at the enemy and `across` runs along the front wall, so a
 * single layout serves both sides.
 */

export type Side = 0 | 1;
export type WeaponId = "crossbow" | "catapult";

export interface WallSpec {
  forward: number;
  across: number;
  /** Direction the wall runs in. The position above is its centre. */
  runs: "across" | "forward";
  length: number;
  rows: number;
  battlements?: boolean;
}
export interface TowerSpec {
  forward: number;
  across: number;
  radius: number;
  drums: number;
}
/** Figures stand on whatever is highest at their position. */
export interface FigureSpec {
  forward: number;
  across: number;
  leader?: boolean;
}
export interface FortSpec {
  walls: WallSpec[];
  towers: TowerSpec[];
  figures: FigureSpec[];
}
export interface WeaponSpec {
  name: string;
  forward: number;
  across: number;
  /** Height the shot leaves from. */
  muzzleHeight: number;
  /** Launch speed at the lightest and the fullest pull. */
  speed: [number, number];
  /** Upward tilt in degrees. */
  tilt: { min: number; max: number; start: number };
  shot: { shape: "bolt" | "boulder"; radius: number; length: number; density: number };
}

export const TEAMS: { name: string; color: string; stone: string }[] = [
  { name: "Amber", color: "#f2a516", stone: "#c9c0ae" },
  { name: "Cobalt", color: "#2c5fd6", stone: "#9fabb8" },
];

export const FORT: FortSpec = {
  walls: [
    { forward: 0, across: 0, runs: "across", length: 8, rows: 4, battlements: true },
    { forward: -2.5, across: -4.9, runs: "forward", length: 3, rows: 3 },
    { forward: -2.5, across: 4.9, runs: "forward", length: 3, rows: 3 },
  ],
  towers: [
    { forward: 0, across: -4.9, radius: 0.8, drums: 5 },
    { forward: 0, across: 4.9, radius: 0.8, drums: 5 },
    { forward: -3.4, across: 0, radius: 1, drums: 6 },
  ],
  figures: [
    { forward: -3.4, across: 0, leader: true },
    { forward: 0, across: -4.9 },
    { forward: 0, across: 4.9 },
    { forward: 0, across: 0 },
    { forward: -1.6, across: -2.4 },
    { forward: -1.6, across: 2.4 },
  ],
};

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  crossbow: {
    name: "Crossbow",
    forward: 3,
    across: -2,
    muzzleHeight: 0.85,
    speed: [14, 42],
    tilt: { min: -2, max: 20, start: 6 },
    shot: { shape: "bolt", radius: 0.11, length: 0.9, density: 30 },
  },
  catapult: {
    name: "Catapult",
    forward: 3,
    across: 2,
    muzzleHeight: 2.1,
    speed: [9, 19],
    tilt: { min: 25, max: 65, start: 42 },
    shot: { shape: "boulder", radius: 0.42, length: 0, density: 12 },
  },
};

export const RULES = {
  /** How far a figure can lean before it counts as knocked over, in degrees. */
  downAngle: 50,
  /** Furthest a weapon turns to either side, in degrees. */
  maxTurn: 32,
  /** Share of the flight path shown while aiming. 0 hides it, 1 shows it all. */
  aimGuide: 0.4,
  /** Longest wait for the rubble to settle before the turn passes, in seconds. */
  settleTimeout: 8,
};

export const WORLD = {
  gravity: 20,
  /** Distance from the centre line to each front wall. */
  fortDistance: 9,
  brick: { length: 1, height: 0.5, depth: 0.6, density: 0.6, friction: 0.6 },
  figure: { height: 1.05, baseRadius: 0.27, density: 0.7 },
};
