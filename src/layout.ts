import { WORLD, type FortSpec, type Side } from "./config";

export type Shape =
  | { kind: "box"; x: number; y: number; z: number }
  | { kind: "drum"; radius: number; height: number }
  | { kind: "figure"; leader: boolean };

export interface Placement {
  shape: Shape;
  /** Centre of the piece; for a figure, the point under its base. */
  forward: number;
  across: number;
  y: number;
  /** Top courses are moulded in the team colour. */
  trim: boolean;
}

export const sideSign = (side: Side) => (side === 0 ? -1 : 1);

/** Turn a player's local position into a world position. */
export function toWorld(side: Side, forward: number, across: number) {
  const s = sideSign(side);
  return { x: s * (WORLD.fortDistance - forward), z: -s * across };
}

const GAP = 0.01; // keeps neighbouring bricks from starting out in contact

export function layoutFort(fort: FortSpec): Placement[] {
  const { length: L, height: H, depth: D } = WORLD.brick;
  const out: Placement[] = [];

  for (const wall of fort.walls) {
    const place = (along: number, size: number, row: number, trim: boolean) => {
      const isAcross = wall.runs === "across";
      out.push({
        shape: {
          kind: "box",
          x: isAcross ? D : size - GAP,
          y: H,
          z: isAcross ? size - GAP : D,
        },
        forward: wall.forward + (isAcross ? 0 : along),
        across: wall.across + (isAcross ? along : 0),
        y: H * (row + 0.5),
        trim,
      });
    };
    const start = -wall.length / 2;
    for (let row = 0; row < wall.rows; row++) {
      // Alternate rows start with a half brick so that the joints overlap.
      let at = 0;
      let size = row % 2 ? L / 2 : L;
      while (at < wall.length - 1e-6) {
        size = Math.min(size, wall.length - at);
        place(start + at + size / 2, size, row, false);
        at += size;
        size = L;
      }
    }
    if (wall.battlements) {
      for (let at = L; at < wall.length; at += 2 * L) place(start + at, L / 2, wall.rows, true);
    }
  }

  for (const tower of fort.towers) {
    for (let i = 0; i < tower.drums; i++) {
      out.push({
        shape: { kind: "drum", radius: tower.radius, height: H },
        forward: tower.forward,
        across: tower.across,
        y: H * (i + 0.5),
        trim: i === tower.drums - 1,
      });
    }
  }

  const pieces = [...out];
  for (const figure of fort.figures) {
    out.push({
      shape: { kind: "figure", leader: !!figure.leader },
      forward: figure.forward,
      across: figure.across,
      y: topAt(pieces, figure.forward, figure.across),
      trim: true,
    });
  }
  return out;
}

function topAt(pieces: Placement[], forward: number, across: number) {
  let top = 0;
  for (const p of pieces) {
    const df = Math.abs(p.forward - forward);
    const da = Math.abs(p.across - across);
    if (p.shape.kind === "box" && df < p.shape.x / 2 && da < p.shape.z / 2) {
      top = Math.max(top, p.y + p.shape.y / 2);
    } else if (p.shape.kind === "drum" && Math.hypot(df, da) < p.shape.radius) {
      top = Math.max(top, p.y + p.shape.height / 2);
    }
  }
  return top;
}
