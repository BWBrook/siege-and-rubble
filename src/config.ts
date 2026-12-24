/**
 * Everything you are likely to want to change about the game lives here.
 *
 * Units: a whole wall block is 2 long and 1 high. Fort coordinates are local to each player:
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
  /** Rows are made of whole and half blocks, so use whole numbers. */
  length: number;
  rows: number;
  /** Rows already below this one, for a stretch built on top of another wall. */
  onRow?: number;
}
/** A tower is a stack of drums with a flared crown and a flag on top. */
export interface TowerSpec {
  forward: number;
  across: number;
  radius: number;
  drums: number;
  drumHeight: number;
  crownHeight: number;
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
  /** A gold square on the rug. Size is the length of its sides. */
  treasure: { forward: number; across: number; size: number };
}
export interface WeaponSpec {
  name: string;
  forward: number;
  across: number;
  /** Height the disc leaves from. */
  muzzleHeight: number;
  /** Launch speed at the lightest and the fullest pull. */
  speed: [number, number];
  /** Upward tilt in degrees. */
  tilt: { min: number; max: number; start: number };
  /** Whether the disc leaves lying flat and spinning, or tumbling end over end. */
  flight: "flat" | "tumbling";
}

export type Emblem = "sun" | "wave";

/** `hidden` is the colour of a figure's outline when something is in front of it. */
export const TEAMS: { name: string; color: string; accent: string; stone: string; hidden: string; emblem: Emblem }[] = [
  { name: "Amber", color: "#f2a516", accent: "#7a2348", stone: "#d8c9a8", hidden: "#ff7a1a", emblem: "sun" },
  { name: "Cobalt", color: "#2c5fd6", accent: "#f4f1e6", stone: "#8f9bab", hidden: "#1fd3ff", emblem: "wave" },
];

export const FORT: FortSpec = {
  walls: [
    { forward: 0, across: 0, runs: "across", length: 8, rows: 2 },
    { forward: 0, across: -3, runs: "across", length: 2, rows: 1, onRow: 2 },
    { forward: 0, across: 3, runs: "across", length: 2, rows: 1, onRow: 2 },
    { forward: -1.5, across: -4.52, runs: "forward", length: 4, rows: 2 },
    { forward: -1.5, across: 4.52, runs: "forward", length: 4, rows: 2 },
  ],
  towers: [{ forward: -3, across: 0, radius: 1.2, drums: 2, drumHeight: 1.2, crownHeight: 0.9 }],
  figures: [
    { forward: -3, across: 0, leader: true },
    { forward: 0, across: 0 },
    { forward: 0, across: -3 },
    { forward: 0, across: 3 },
    { forward: -2, across: -2.6 },
    { forward: -2, across: 2.6 },
  ],
  treasure: { forward: -3, across: 0, size: 2 },
};

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  crossbow: {
    name: "Crossbow",
    forward: 4,
    across: -3.2,
    muzzleHeight: 0.3,
    speed: [8, 36],
    tilt: { min: 0, max: 18, start: 0 },
    flight: "flat",
  },
  catapult: {
    name: "Catapult",
    forward: 4,
    across: 3.2,
    muzzleHeight: 2.1,
    speed: [9, 19],
    tilt: { min: 25, max: 65, start: 42 },
    flight: "tumbling",
  },
};

export const RULES = {
  /**
   * What each side earns. A disc on the enemy's treasure also ends the game, and
   * the higher total wins, so the bonus is worth less than a good lead.
   */
  points: { soldier: 10, leader: 20, treasure: 30 },
  /** How far a figure can lean before it counts as knocked over, in degrees. */
  downAngle: 35,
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
  /** A whole wall block. Its studs fit the channel under the block above. */
  block: { length: 2, height: 1, depth: 1, stud: 0.4, studHeight: 0.2, density: 0.45, friction: 0.55 },
  /** Heavy enough that it takes a few good hits to clear one off its treasure. */
  tower: { density: 1, friction: 0.55 },
  /** The ammunition both weapons fire. Low friction lets it skid. */
  disc: { radius: 0.5, thickness: 0.24, density: 14, friction: 0.12, bounce: 0.35 },
  figure: { height: 1.05, baseRadius: 0.27, density: 0.7 },
};
