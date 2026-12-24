import RAPIER from "@dimforge/rapier3d-compat";
import { launch, STEP, type Aim, type Vec } from "./ballistics";
import { FORT, RULES, WEAPONS, WORLD, type FortSpec, type Side, type WeaponId } from "./config";
import { crown, layoutFort, studPositions, toWorld, type Shape } from "./layout";

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}
export type PieceShape = Shape | { kind: "disc" };

export interface Piece {
  side: Side;
  shape: PieceShape;
  body: RAPIER.RigidBody;
  /** Pose before the latest step, for smooth drawing between steps. */
  last: { p: Vec; q: Quat };
}
export interface Figure extends Piece {
  leader: boolean;
  /** Out for the rest of the game, even if a later shot stands it up again. */
  out: boolean;
}
interface Shot extends Piece {
  collider: RAPIER.Collider;
  /** Has struck something other than the floor. */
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
  /** Where each side's treasure lies, as a square on the floor. */
  readonly treasures: { x: number; z: number; size: number }[];
  /** The side whose shot has landed on the enemy's treasure. */
  treasureTakenBy: Side | null = null;
  /** Hardest knock the latest shot took during the last step. */
  impact = 0;
  private readonly world: RAPIER.World;
  private readonly floor: RAPIER.Collider;
  private shot: Shot | null = null;

  /** Load the physics engine. Call once before creating a Sim. */
  static load = () => RAPIER.init();

  constructor(fort: FortSpec = FORT) {
    this.world = new RAPIER.World({ x: 0, y: -WORLD.gravity, z: 0 });
    this.world.timestep = STEP;
    this.world.numSolverIterations = 8; // twice the default, so that stacks settle sooner
    this.floor = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(60, 1, 60).setTranslation(0, -1, 0).setFriction(0.9),
    );
    const { forward, across, size } = fort.treasure;
    this.treasures = ([0, 1] as Side[]).map((side) => ({ ...toWorld(side, forward, across), size }));
    for (const side of [0, 1] as Side[]) {
      this.buildFort(side, fort);
      this.buildWeapons(side);
    }
  }

  dispose() {
    this.world.free();
  }

  private addPiece(side: Side, shape: PieceShape, desc: RAPIER.RigidBodyDesc): Piece {
    const body = this.world.createRigidBody(desc);
    return { side, shape, body, last: { p: body.translation(), q: body.rotation() } };
  }

  private buildFort(side: Side, fort: FortSpec) {
    // Each side is the other turned half way round.
    const facing = side === 0 ? { x: 0, y: 0, z: 0, w: 1 } : { x: 0, y: 1, z: 0, w: 0 };
    for (const item of layoutFort(fort)) {
      const { x, z } = toWorld(side, item.forward, item.across);
      const desc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, item.y, z)
        .setRotation(facing)
        .setAngularDamping(2.5); // stops loose drums and figures rolling for ever
      const piece = this.addPiece(side, item.shape, desc);
      if (item.shape.kind === "figure") {
        this.addFigureColliders(piece.body);
        this.figures.push(Object.assign(piece, { leader: item.shape.leader, out: false }));
      } else {
        const { density, friction } = item.shape.kind === "block" ? WORLD.block : WORLD.tower;
        for (const collider of stoneColliders(item.shape)) {
          this.world.createCollider(collider.setDensity(density).setFriction(friction), piece.body);
        }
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
    const { radius, thickness, density, friction, bounce } = WORLD.disc;
    // Spin about its own axis keeps a flat disc level. A tumbling one turns
    // head over heels in the direction it is thrown.
    const flat = WEAPONS[weapon].flight === "flat";
    const spin = flat ? { x: 0, y: 25, z: 0 } : { x: v.z * 0.5, y: 0, z: -v.x * 0.5 };
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(p.x, p.y, p.z)
      .setLinvel(v.x, v.y, v.z)
      .setAngvel(spin)
      .setCcdEnabled(true);
    const piece = this.addPiece(side, { kind: "disc" }, desc);
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(thickness / 2, radius)
        .setDensity(density)
        .setFriction(friction)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(bounce)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
        .setCollisionGroups(groups(1, EVERYTHING & ~weaponBit(side))),
      piece.body,
    );
    this.shot = Object.assign(piece, { collider, hasHit: false });
    this.pieces.push(piece);
    return piece;
  }

  step() {
    for (const piece of this.pieces) {
      piece.last.p = piece.body.translation();
      piece.last.q = piece.body.rotation();
    }
    const shot = this.shot;
    const before = shot?.body.linvel();
    this.world.step();
    this.impact = 0;
    if (!shot || !before) return;

    const after = shot.body.linvel();
    const kick = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z);
    if (kick > 0.8) this.impact = kick;
    this.world.contactPairsWith(shot.collider, (other) => {
      const isFloor = other.handle === this.floor.handle;
      if (isFloor) this.checkTreasure(shot);
      if (shot.hasHit) return;
      // Damping stops a disc rolling for ever on its edge. It waits for the first
      // contact so that flight and skidding match the aiming guide.
      shot.body.setAngularDamping(3);
      if (isFloor) return;
      shot.hasHit = true;
      shot.body.setLinearDamping(0.8);
    });
  }

  /** Called while the shot is touching the floor. */
  private checkTreasure({ side, body }: Shot) {
    if (this.treasureTakenBy !== null) return;
    const { x, z, size } = this.treasures[1 - side];
    const p = body.translation();
    if (Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) > size / 2) return;
    this.treasureTakenBy = side;
    // The treasure holds on to the disc, so that everyone can see it there.
    body.setLinearDamping(12);
    body.setAngularDamping(12);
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

/** Colliders for a wall block or a tower part, centred on the piece. */
function stoneColliders(shape: Shape): RAPIER.ColliderDesc[] {
  if (shape.kind === "drum") return [RAPIER.ColliderDesc.cylinder(shape.height / 2, shape.radius)];
  if (shape.kind === "crown") return crownColliders(shape.radius, shape.height);
  if (shape.kind === "figure") return [];

  const { height: H, depth: D, stud, studHeight } = WORLD.block;
  // The studs of the block below fit between two skirts, with a little play.
  const recess = studHeight + 0.03;
  const skirt = (D - stud) / 2 - 0.04;
  const boxAt = (along: number, y: number, aside: number, sizeAlong: number, sizeY: number, sizeAside: number) => {
    const [x, z, w, d] = shape.turned ? [along, aside, sizeAlong, sizeAside] : [aside, along, sizeAside, sizeAlong];
    return RAPIER.ColliderDesc.cuboid(w / 2, sizeY / 2, d / 2).setTranslation(x, y, z);
  };
  const L = shape.length - 0.01; // keeps neighbours from starting out in contact
  return [
    boxAt(0, recess / 2, 0, L, H - recess, D),
    ...[-1, 1].map((s) => boxAt(0, (recess - H) / 2, (s * (D - skirt)) / 2, L, recess, skirt)),
    ...studPositions(shape.length).map((at) => boxAt(at, (H + studHeight) / 2, 0, stud, studHeight, stud)),
  ];
}

function crownColliders(radius: number, height: number) {
  const top = crown.topRadius(radius);
  const lip = height * crown.lip;
  const { height: h, width, depth } = crown.merlon;
  const merlons = Array.from({ length: crown.merlons }, (_, i) => {
    const a = ((i + 0.5) / crown.merlons) * Math.PI * 2;
    const r = top - depth / 2;
    return RAPIER.ColliderDesc.cuboid(depth / 2, h / 2, width / 2)
      .setTranslation(Math.cos(a) * r, (height + h) / 2, Math.sin(a) * r)
      .setRotation({ x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(a / 2) });
  });
  return [
    RAPIER.ColliderDesc.cylinder((height - lip) / 2, radius).setTranslation(0, -lip / 2, 0),
    RAPIER.ColliderDesc.cylinder(lip / 2, top).setTranslation(0, (height - lip) / 2, 0),
    ...merlons,
  ];
}
