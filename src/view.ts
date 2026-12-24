import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { flightPath, type Aim } from "./ballistics";
import { FORT, RULES, WEAPONS, WORLD, type Side, type WeaponId } from "./config";
import { sideSign, toWorld } from "./layout";
import { buildPiece, buildTreasure, buildWeapon, setFindable, setGhost, type WeaponModel } from "./models";
import { buildRoom } from "./room";
import type { Match } from "./match";
import type { Figure } from "./sim";

const SWING_TIME = 0.35;
const GUIDE_DOTS = 40;
/** Point out the last few figures, once there are this many or fewer. */
const POINT_OUT = 2;
/** Power the aiming guide assumes before a weapon has been fired. */
const TYPICAL_PULL = 0.75;
const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];

export class View {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(44, 1, 0.1, 150);
  private readonly look = new THREE.Vector3();
  private readonly weapons: Record<WeaponId, WeaponModel>[];
  private readonly treasures: THREE.Object3D[];
  private readonly guide: THREE.InstancedMesh;
  private pieces = new THREE.Group();
  private fired: { side: Side; weapon: WeaponId; aim: Aim; age: number } | null = null;
  private cameraReady = false;
  private readonly calm = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.background = new THREE.Color("#3a2530");
    this.scene.fog = new THREE.Fog("#3a2530", 32, 75);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;

    const lamp = new THREE.DirectionalLight("#ffe2b8", 2.9);
    lamp.position.set(-7, 17, 11);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.radius = 4;
    lamp.shadow.normalBias = 0.03;
    Object.assign(lamp.shadow.camera, { left: -20, right: 20, top: 15, bottom: -15, near: 1, far: 45 });
    this.scene.add(lamp);
    buildRoom(this.scene);

    this.weapons = ([0, 1] as Side[]).map((side) => {
      const models = {} as Record<WeaponId, WeaponModel>;
      for (const id of WEAPON_IDS) {
        const model = buildWeapon(id, side);
        const at = toWorld(side, WEAPONS[id].forward, WEAPONS[id].across);
        model.root.position.set(at.x, 0, at.z);
        model.root.rotation.y = side === 0 ? 0 : Math.PI;
        this.scene.add(model.root);
        models[id] = model;
      }
      return models;
    });

    const { forward, across, size } = FORT.treasure;
    this.treasures = ([0, 1] as Side[]).map((side) => {
      const treasure = buildTreasure(size);
      const { x, z } = toWorld(side, forward, across);
      treasure.position.x = x;
      treasure.position.z = z;
      treasure.rotation.y = side === 0 ? Math.PI / 2 : -Math.PI / 2;
      this.scene.add(treasure);
      return treasure;
    });

    this.guide = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.07, 10, 8),
      new THREE.MeshBasicMaterial({ color: "#ffffff" }),
      GUIDE_DOTS,
    );
    this.guide.frustumCulled = false;
    this.scene.add(this.guide, this.pieces);
    this.resize();
    addEventListener("resize", () => this.resize());
  }

  private resize() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    // Keep the width of a 16:10 view on narrower windows.
    const half = Math.tan((22 * Math.PI) / 180) * Math.max(1, 1.6 / this.camera.aspect);
    this.camera.fov = Math.min(75, (Math.atan(half) * 360) / Math.PI);
    // On a phone, centre the scene in the space left by the power handle and controls.
    if (innerWidth <= 760 && innerHeight > innerWidth) {
      this.camera.setViewOffset(innerWidth, innerHeight, 40, innerHeight * 0.09, innerWidth, innerHeight);
    } else {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
  }

  /** Clear the field for a new match. */
  reset() {
    this.scene.remove(this.pieces);
    this.pieces = new THREE.Group();
    this.scene.add(this.pieces);
    this.fired = null;
  }

  playFire(side: Side, weapon: WeaponId, aim: Aim) {
    this.fired = { side, weapon, aim: { ...aim }, age: 0 };
  }

  /** Draw the match. `blend` is how far we are into the next physics step. */
  draw(match: Match, blend: number, dt: number, lookAtEnemy: boolean) {
    this.syncPieces(match, blend);
    this.markTargets(match);
    this.poseWeapons(match, dt);
    this.drawGuide(match);
    this.moveCamera(match, dt, lookAtEnemy);
    this.clearSightLine(match, lookAtEnemy);
    this.renderer.render(this.scene, this.camera);
  }

  private syncPieces(match: Match, blend: number) {
    const { pieces } = match.sim;
    for (let i = this.pieces.children.length; i < pieces.length; i++) this.pieces.add(buildPiece(pieces[i], i));
    const q = new THREE.Quaternion();
    pieces.forEach((piece, i) => {
      const object = this.pieces.children[i];
      const p = piece.body.translation();
      const r = piece.body.rotation();
      object.position.copy(piece.last.p as THREE.Vector3).lerp(p as THREE.Vector3, blend);
      object.quaternion.copy(piece.last.q as THREE.Quaternion).slerp(q.set(r.x, r.y, r.z, r.w), blend);
    });
  }

  /** Let the player find what is left to aim at, even behind walls. */
  private markTargets(match: Match) {
    const { sim, turn, phase } = match;
    const playing = phase !== "over";
    const few = sim.standing((1 - turn) as Side) <= POINT_OUT;
    sim.pieces.forEach((piece, i) => {
      if (piece.shape.kind !== "figure") return;
      const target = playing && piece.side !== turn && !sim.isDown(piece as Figure);
      setFindable(this.pieces.children[i], target, target && few);
    });
    this.treasures.forEach((treasure, side) => (treasure.userData.outline.visible = playing && side !== turn));
  }

  private poseWeapons(match: Match, dt: number) {
    if (this.fired) this.fired.age += dt;
    for (const side of [0, 1] as Side[]) {
      for (const id of WEAPON_IDS) {
        const active = match.phase === "aiming" && match.turn === side && match.weapon === id;
        const f = this.fired;
        if (f && f.side === side && f.weapon === id && !active && match.phase !== "aiming") {
          const release = Math.max(0, 1 - f.age / SWING_TIME) ** 4;
          this.weapons[side][id].pose(f.aim.turn, f.aim.tilt, f.aim.pull * release, false);
        } else {
          const aim = active ? match.aim : { turn: 0, tilt: 6, pull: 0 };
          this.weapons[side][id].pose(aim.turn, aim.tilt, aim.pull, true);
        }
      }
    }
  }

  private drawGuide(match: Match) {
    this.guide.visible = match.phase === "aiming" && RULES.aimGuide > 0;
    if (!this.guide.visible) return;
    // While only aiming, show the direction at the power used last time.
    const pull = match.aim.pull || (match.lastPull ?? TYPICAL_PULL);
    const path = flightPath(match.turn, match.weapon, { ...match.aim, pull });
    const last = (path.length - 1) * RULES.aimGuide;
    const m = new THREE.Matrix4();
    for (let i = 0; i < GUIDE_DOTS; i++) {
      const p = path[Math.round((last * (i + 1)) / GUIDE_DOTS)];
      const size = 1 - (0.75 * i) / GUIDE_DOTS;
      m.makeScale(size, size, size).setPosition(p.x, p.y, p.z);
      this.guide.setMatrixAt(i, m);
    }
    this.guide.instanceMatrix.needsUpdate = true;
  }

  /** See through any part of the player's own fort that hides the weapon. */
  private clearSightLine(match: Match, lookAtEnemy: boolean) {
    const aiming = match.phase === "aiming" && !lookAtEnemy;
    const spec = WEAPONS[match.weapon];
    const at = toWorld(match.turn, spec.forward + 1, spec.across);
    const line = new THREE.Line3(this.camera.position, new THREE.Vector3(at.x, 0.3, at.z));
    const nearest = new THREE.Vector3();
    for (const object of this.pieces.children) {
      const { position } = object;
      const behindWeapon = sideSign(match.turn) * (position.x - at.x) > 2;
      const gap = line.closestPointToPoint(position, true, nearest).distanceTo(position);
      setGhost(object, aiming && behindWeapon && gap < 2.3);
    }
  }

  private moveCamera(match: Match, dt: number, lookAtEnemy: boolean) {
    const s = sideSign(match.turn);
    const eye = new THREE.Vector3();
    const target = new THREE.Vector3();
    if (match.phase === "aiming" && !lookAtEnemy) {
      const spec = WEAPONS[match.weapon];
      const at = toWorld(match.turn, spec.forward, spec.across);
      // The weapon sits just above the controls, and the enemy flag just below the status.
      eye.set(at.x + s * 9.5, 7.8, at.z);
      target.set(at.x - s * 2.5, 2.2, at.z * 0.75);
    } else if (match.phase === "over") {
      eye.set(0, 13, 24);
      target.set(0, 0, 0);
    } else if (match.phase === "aiming") {
      // Look down into the enemy's courtyard.
      eye.set(-s * 3, 13, 8);
      target.set(-s * (WORLD.fortDistance + 2), 0.5, 0);
    } else {
      // Watch from the side, in front of the fort under fire.
      eye.set(-s * 1.5, 7, 12.5);
      target.set(-s * (WORLD.fortDistance + 0.5), 0.6, 0);
    }
    const ease = this.cameraReady && !this.calm.matches ? 1 - Math.exp(-dt * 3.2) : 1;
    this.camera.position.lerp(eye, ease);
    this.look.lerp(target, ease);
    this.camera.lookAt(this.look);
    this.cameraReady = true;
  }
}
