import RAPIER from "@dimforge/rapier3d-compat";
import { launch, STEP, type Aim, type Vec } from "./ballistics";
import { FORT, RULES, WEAPONS, WORLD, type FortSpec, type Side, type WeaponId } from "./config";
import { layoutFort, toWorld, type Shape } from "./layout";

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}
export type PieceShape = Shape | { kind: "bolt" | "boulder"; radius: number; length: number };

export interface Piece {
  side: Side;
  shape: PieceShape;
  trim: boolean;
  body: RAPIER.RigidBody;
  /** Pose before the latest step, for smooth drawing between steps. */
  last: { p: Vec; q: Quat };
}
export interface Figure extends Piece {
  /** Out for the rest of the game, even if a later shot stands it up again. */
  out: boolean;
}
interface Shot extends Piece {
  hasHit: boolean;
}

// Collision groups: (membership << 16) | filter. A shot passes through its own
// side's weapons, which it would otherwise start out touching.
const EVERYTHING = 0xffff;
const weaponBit = (side: Side) => 2 << side;
const groups = (member: number, filter: number) => ((member << 16) | filter) >>> 0;

/** The physical world: two forts, their figures and every shot fired. */
export class Sim {
  readonly pieces: Piece[] = [];
  readonly figures: Figure[] = [];
  /** Hardest knock the latest shot took during the last step. */
  impact = 0;
  private readonly world: RAPIER.World;
  private shot: Shot | null = null;

  /** Load the physics engine. Call once before creating a Sim. */
  static load = () => RAPIER.init();

  constructor(fort: FortSpec = FORT) {
    this.world = new RAPIER.World({ x: 0, y: -WORLD.gravity, z: 0 });
    this.world.timestep = STEP;
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(60, 1, 60).setTranslation(0, -1, 0).setFriction(0.9),
    );
    for (const side of [0, 1] as Side[]) {
      this.buildFort(side, fort);
      this.buildWeapons(side);
    }
  }

  dispose() {
    this.world.free();
  }

  private addPiece(side: Side, shape: PieceShape, trim: boolean, desc: RAPIER.RigidBodyDesc): Piece {
    const body = this.world.createRigidBody(desc);
    return { side, shape, trim, body, last: { p: body.translation(), q: body.rotation() } };
  }

  private buildFort(side: Side, fort: FortSpec) {
    const { density, friction } = WORLD.brick;
    // Each side is the other turned half way round.
    const facing = side === 0 ? { x: 0, y: 0, z: 0, w: 1 } : { x: 0, y: 1, z: 0, w: 0 };
    for (const item of layoutFort(fort)) {
      const { x, z } = toWorld(side, item.forward, item.across);
      const desc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, item.y, z)
        .setRotation(facing)
        .setAngularDamping(2.5); // stops loose drums and figures rolling for ever
      const piece = this.addPiece(side, item.shape, item.trim, desc);
      const shape = item.shape;
      if (shape.kind === "figure") {
        this.addFigureColliders(piece.body);
        const figure = Object.assign(piece, { out: false });
        this.figures.push(figure);
      } else {
        const collider =
          shape.kind === "box"
            ? RAPIER.ColliderDesc.cuboid(shape.x / 2, shape.y / 2, shape.z / 2)
            : RAPIER.ColliderDesc.cylinder(shape.height / 2, shape.radius);
        this.world.createCollider(collider.setDensity(density).setFriction(friction), piece.body);
      }
      this.pieces.push(piece);
    }
  }

  private addFigureColliders(body: RAPIER.RigidBody) {
    const { height, baseRadius, density } = WORLD.figure;
    const base = RAPIER.ColliderDesc.cylinder(0.05, baseRadius).setTranslation(0, 0.05, 0);
    const trunk = RAPIER.ColliderDesc.cylinder((height - 0.1) / 2, 0.15).setTranslation(0, (height + 0.1) / 2, 0);
    this.world.createCollider(base.setDensity(density * 3).setFriction(0.7), body);
    this.world.createCollider(trunk.setDensity(density).setFriction(0.5), body);
  }

  private buildWeapons(side: Side) {
    for (const spec of Object.values(WEAPONS)) {
      const { x, z } = toWorld(side, spec.forward, spec.across);
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.7, 0.35, 0.45)
          .setTranslation(x, 0.35, z)
          .setCollisionGroups(groups(weaponBit(side), EVERYTHING)),
      );
    }
  }

  fire(side: Side, weapon: WeaponId, aim: Aim): Piece {
    const { position: p, velocity: v } = launch(side, weapon, aim);
    const { shape, radius, length, density } = WEAPONS[weapon].shot;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(p.x, p.y, p.z)
      .setLinvel(v.x, v.y, v.z)
      .setCcdEnabled(true);
    if (shape === "bolt") desc.setRotation(pointAlong(v));
    const piece = this.addPiece(side, { kind: shape, radius, length }, true, desc);
    const collider =
      shape === "bolt" ? RAPIER.ColliderDesc.cylinder(length / 2, radius) : RAPIER.ColliderDesc.ball(radius);
    this.world.createCollider(
      collider
        .setDensity(density)
        .setFriction(0.6)
        .setRestitution(0.1)
        .setCollisionGroups(groups(1, EVERYTHING & ~weaponBit(side))),
      piece.body,
    );
    this.shot = Object.assign(piece, { hasHit: false });
    this.pieces.push(piece);
    return piece;
  }

  step() {
    for (const piece of this.pieces) {
      piece.last.p = piece.body.translation();
      piece.last.q = piece.body.rotation();
    }
    const before = this.shot?.body.linvel();
    this.world.step();
    this.impact = 0;
    if (!this.shot || !before) return;

    const after = this.shot.body.linvel();
    const kick = Math.hypot(
      after.x - before.x,
      after.y - before.y + (this.shot.hasHit ? 0 : WORLD.gravity * STEP),
      after.z - before.z,
    );
    if (kick > 0.8) this.impact = kick;
    if (this.shot.hasHit) return;
    if (kick > 0.05) {
      // Damping only starts on contact, so flight matches the aiming guide.
      this.shot.hasHit = true;
      this.shot.body.setAngularDamping(10);
      this.shot.body.setLinearDamping(0.8);
    } else if (this.shot.shape.kind === "bolt") {
      this.shot.body.setRotation(pointAlong(after), true);
    }
  }

  /** Whether a figure is lying down, or leaning too far to count as standing. */
  isDown(figure: Figure) {
    if (figure.out) return true;
    const q = figure.body.rotation();
    const upright = 1 - 2 * (q.x * q.x + q.z * q.z);
    return upright < Math.cos((RULES.downAngle * Math.PI) / 180);
  }

  /** Nothing is moving, bar the slow creep of figures and bolts on their sides. */
  isStill() {
    return this.pieces.every(isSlow);
  }

  /** Stop that creep, which could otherwise go on for ever. The next hit wakes things up. */
  rest() {
    for (const piece of this.pieces) if (isSlow(piece)) piece.body.sleep();
  }

  standing(side: Side) {
    return this.figures.filter((f) => f.side === side && !this.isDown(f)).length;
  }
}

function isSlow({ body }: Piece) {
  if (body.isSleeping()) return true;
  const v = body.linvel();
  const w = body.angvel();
  return Math.hypot(v.x, v.y, v.z) < 0.25 && Math.hypot(w.x, w.y, w.z) < 0.7;
}

/** Rotation that takes the y axis, which a bolt lies along, to a direction. */
function pointAlong(v: Vec): Quat {
  const n = Math.hypot(v.x, v.y, v.z) || 1;
  const q = { x: v.z / n, y: 0, z: -v.x / n, w: 1 + v.y / n };
  const m = Math.hypot(q.x, q.z, q.w);
  if (m < 1e-6) return { x: 1, y: 0, z: 0, w: 0 };
  return { x: q.x / m, y: 0, z: q.z / m, w: q.w / m };
}

