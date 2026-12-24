import { WORLD, type FortSpec, type Side } from "./config";

export type Shape =
  /** Runs along z, or along x when `turned`. */
  | { kind: "block"; length: number; turned: boolean }
  | { kind: "drum"; radius: number; height: number }
  | { kind: "crown"; radius: number; height: number }
  | { kind: "figure"; leader: boolean };

export interface Placement {
  shape: Shape;
  /** Centre of the piece; for a figure, the point under its base. */
  forward: number;
  across: number;
  y: number;
}

export const sideSign = (side: Side) => (side === 0 ? -1 : 1);

/** Turn a player's local position into a world position. */
export function toWorld(side: Side, forward: number, across: number) {
  const s = sideSign(side);
  return { x: s * (WORLD.fortDistance - forward), z: -s * across };
}

/** Where the studs sit along a block, measured from its centre. */
export function studPositions(length: number) {
  const count = Math.max(1, Math.round(length));
  return Array.from({ length: count }, (_, i) => i - (count - 1) / 2);
}

/** Crown measurements shared by the physics and the model. */
export const crown = {
  topRadius: (radius: number) => radius * 1.25,
  /** Share of the height taken by the wide lip. */
  lip: 0.45,
  merlons: 8,
  merlon: { height: 0.34, width: 0.5, depth: 0.26 },
};

export function layoutFort(fort: FortSpec): Placement[] {
  const { length: L, height: H } = WORLD.block;
  const pieces: Placement[] = [];

  for (const wall of fort.walls) {
    const turned = wall.runs === "forward";
    const start = -wall.length / 2;
    for (let i = 0; i < wall.rows; i++) {
      const row = (wall.onRow ?? 0) + i;
      // Alternate rows start with a half block so that the joints overlap.
      let at = 0;
      let size = row % 2 ? L / 2 : L;
      while (at < wall.length - 1e-6) {
        size = Math.min(size, wall.length - at);
        const along = start + at + size / 2;
        pieces.push({
          shape: { kind: "block", length: size, turned },
          forward: wall.forward + (turned ? along : 0),
          across: wall.across + (turned ? 0 : along),
          y: H * (row + 0.5),
        });
        at += size;
        size = L;
      }
    }
  }

  for (const { forward, across, radius, drums, drumHeight, crownHeight } of fort.towers) {
    for (let i = 0; i < drums; i++) {
      pieces.push({ shape: { kind: "drum", radius, height: drumHeight }, forward, across, y: drumHeight * (i + 0.5) });
    }
    const y = drumHeight * drums + crownHeight / 2;
    pieces.push({ shape: { kind: "crown", radius, height: crownHeight }, forward, across, y });
  }

  const figures = fort.figures.map(({ forward, across, leader }): Placement => ({
    shape: { kind: "figure", leader: !!leader },
    forward,
    across,
    y: topAt(pieces, forward, across),
  }));
  return [...pieces, ...figures];
}

/** Height of the surface that a figure's base would rest on. */
function topAt(pieces: Placement[], forward: number, across: number) {
  const { depth, height, stud, studHeight } = WORLD.block;
  const base = WORLD.figure.baseRadius;
  let top = 0;
  for (const { shape, y, ...at } of pieces) {
    const df = forward - at.forward;
    const da = across - at.across;
    if (shape.kind === "block") {
      const [along, aside] = shape.turned ? [df, da] : [da, df];
      if (Math.abs(along) >= shape.length / 2 || Math.abs(aside) >= depth / 2) continue;
      top = Math.max(top, y + height / 2);
      const onStud = studPositions(shape.length).some((s) => {
        const gapAlong = Math.max(0, Math.abs(along - s) - stud / 2);
        return Math.hypot(gapAlong, Math.max(0, Math.abs(aside) - stud / 2)) < base;
      });
      if (onStud) top = Math.max(top, y + height / 2 + studHeight);
    } else if (shape.kind !== "figure" && Math.hypot(df, da) < shape.radius) {
      top = Math.max(top, y + shape.height / 2);
    }
  }
  return top;
}
