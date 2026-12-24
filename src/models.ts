import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { TEAMS, WEAPONS, WORLD, type Side, type WeaponId } from "./config";
import type { Piece, PieceShape } from "./sim";

const plastic = (color: string, roughness = 0.42) => new THREE.MeshStandardMaterial({ color, roughness });
const teamPlastic = TEAMS.map((t) => plastic(t.color));
// A few close shades of stone keep the brick courses readable.
const stonePlastic = TEAMS.map((t) =>
  [0, -0.035, 0.03].map((shade) => {
    const m = plastic(t.stone, 0.6);
    m.color.offsetHSL(0, 0, shade);
    return m;
  }),
);
const wood = plastic("#8a5a34", 0.7);
const darkWood = plastic("#5d3a22", 0.7);
const iron = plastic("#3c3a44", 0.35);
const boulderPlastic = plastic("#77707a", 0.75);
const cord = plastic("#f3ead7", 0.9);

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const box = (x: number, y: number, z: number) => new RoundedBoxGeometry(x, y, z, 2, Math.min(x, y, z) * 0.12);
const tube = (r: number, h: number, top = r) => new THREE.CylinderGeometry(top, r, h, 24);

const geometryCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry) {
  let g = geometryCache.get(key);
  if (!g) geometryCache.set(key, (g = make()));
  return g;
}

/** A drum with a bevelled rim, so that stacked drums show a seam. */
function drumGeometry(radius: number, height: number) {
  const h = height / 2;
  const b = 0.05;
  const outline = [[0, -h], [radius - b, -h], [radius, -h + b], [radius, h - b], [radius - b, h], [0, h]];
  return new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 32);
}

export function buildPiece(piece: Piece, index: number): THREE.Object3D {
  const s: PieceShape = piece.shape;
  const team = teamPlastic[piece.side];
  const material = piece.trim ? team : stonePlastic[piece.side][(index * 7) % 3];
  switch (s.kind) {
    case "box":
      return mesh(cached(`box${s.x}/${s.y}/${s.z}`, () => box(s.x, s.y, s.z)), material);
    case "drum":
      return mesh(cached(`drum${s.radius}/${s.height}`, () => drumGeometry(s.radius, s.height)), material);
    case "figure":
      return buildFigure(piece.side, s.leader);
    case "boulder":
      return mesh(cached(`boulder${s.radius}`, () => new THREE.IcosahedronGeometry(s.radius, 2)), boulderPlastic);
    case "bolt":
      return buildBolt(s.radius, s.length, piece.side);
  }
}

function buildBolt(radius: number, length: number, side: Side) {
  const g = new THREE.Group();
  g.add(mesh(cached("bolt-shaft", () => tube(radius * 0.6, length * 0.8)), wood, 0, -length * 0.1));
  g.add(mesh(cached("bolt-head", () => tube(radius, length * 0.28, radius * 0.75)), iron, 0, length * 0.36));
  for (const turn of [0, Math.PI / 2]) {
    const fin = mesh(cached("bolt-fin", () => box(radius * 2, length * 0.25, 0.03)), teamPlastic[side], 0, -length * 0.36);
    fin.rotation.y = turn;
    g.add(fin);
  }
  return g;
}

/** One-colour moulded soldier, facing +x before the body is turned. */
function buildFigure(side: Side, leader: boolean) {
  const { height: h, baseRadius } = WORLD.figure;
  const m = teamPlastic[side];
  const g = new THREE.Group();
  const add = (key: string, make: () => THREE.BufferGeometry, x: number, y: number, z: number) => {
    const part = mesh(cached(`figure-${key}`, make), m, x, y, z);
    g.add(part);
    return part;
  };
  add("base", () => tube(baseRadius, 0.1, baseRadius * 0.92), 0, 0.05, 0);
  add("leg", () => tube(0.07, 0.32), 0, 0.25, -0.08);
  add("leg", () => tube(0.07, 0.32), 0, 0.25, 0.08);
  add("tunic", () => tube(0.18, 0.36, 0.15), 0, 0.53, 0);
  add("head", () => new THREE.SphereGeometry(0.115, 20, 14), 0, h - 0.26, 0);
  if (leader) {
    // A crown and cape for the leader; a brimmed helmet for the rest.
    add("crown", () => new THREE.CylinderGeometry(0.16, 0.12, 0.13, 7, 1, true), 0, h - 0.13, 0).material = crownPlastic(side);
    add("cape", () => box(0.05, 0.5, 0.36), -0.17, 0.45, 0).rotation.z = -0.15;
    add("banner-pole", () => tube(0.025, 1.15), 0.08, 0.67, 0.25);
    add("banner", () => box(0.03, 0.26, 0.36), 0.08, 1.1, 0.42);
  } else {
    add("brim", () => tube(0.17, 0.03), 0, h - 0.23, 0);
    add("helmet", () => new THREE.SphereGeometry(0.13, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0, h - 0.22, 0);
    add("spear", () => tube(0.022, 1.05), 0.1, 0.6, 0.24);
    add("tip", () => tube(0.045, 0.14, 0), 0.1, 1.17, 0.24);
    const shield = add("shield", () => tube(0.18, 0.05), 0.16, 0.5, -0.12);
    shield.rotation.z = Math.PI / 2;
  }
  return g;
}
const crownPlastic = (side: Side) => {
  const m = teamPlastic[side].clone();
  m.side = THREE.DoubleSide;
  return m;
};

/** A weapon model that can be posed to match the player's aim. */
export interface WeaponModel {
  root: THREE.Group;
  /** Pull runs 0 to 1. Angles are in degrees, turn positive to the right. */
  pose(turn: number, tilt: number, pull: number, loaded: boolean): void;
}

const deg = Math.PI / 180;
const wheel = (r: number) => {
  const w = mesh(cached(`wheel${r}`, () => tube(r, 0.12)), darkWood);
  w.rotation.x = Math.PI / 2;
  return w;
};

/** Models point along +x; the view turns the Cobalt ones round. */
export function buildWeapon(id: WeaponId, side: Side): WeaponModel {
  return id === "crossbow" ? buildCrossbow(side) : buildCatapult(side);
}

function addWheels(root: THREE.Group, r: number, x: number, z: number) {
  for (const sx of [-x, x])
    for (const sz of [-z, z]) {
      const w = wheel(r);
      w.position.set(sx, r, sz);
      root.add(w);
    }
}

function buildCrossbow(side: Side): WeaponModel {
  const root = new THREE.Group();
  const spec = WEAPONS.crossbow;
  root.add(mesh(box(1, 0.18, 0.6), darkWood, 0, 0.3));
  root.add(mesh(tube(0.16, 0.42, 0.11), iron, 0, 0.55));
  addWheels(root, 0.2, 0.36, 0.38);

  const stock = new THREE.Group();
  stock.position.y = spec.muzzleHeight - 0.08;
  stock.add(mesh(box(1.6, 0.14, 0.2), wood, -0.1));
  const armLength = 0.85;
  const tips = [-1, 1].map((dir) => {
    const arm = mesh(box(0.13, 0.13, armLength), teamPlastic[side]);
    const angle = dir * 0.32;
    arm.rotation.y = -angle;
    arm.position.set(0.55 - Math.sin(0.32) * (armLength / 2), 0.02, (dir * Math.cos(angle) * armLength) / 2);
    stock.add(arm);
    return new THREE.Vector3(0.55 - Math.sin(0.32) * armLength, 0.1, dir * Math.cos(angle) * armLength);
  });
  const strings = tips.map(() => {
    const s = mesh(tube(0.018, 1), cord);
    stock.add(s);
    return s;
  });
  const bolt = buildBolt(spec.shot.radius, spec.shot.length, side);
  bolt.rotation.z = -Math.PI / 2;
  stock.add(bolt);
  root.add(stock);

  const up = new THREE.Vector3(0, 1, 0);
  return {
    root,
    pose(turn, tilt, pull, loaded) {
      stock.rotation.set(0, -turn * deg, tilt * deg, "YXZ");
      const nock = new THREE.Vector3(0.2 - pull * 0.85, 0.12, 0);
      tips.forEach((tip, i) => {
        const span = nock.clone().sub(tip);
        strings[i].position.copy(tip).addScaledVector(span, 0.5);
        strings[i].scale.y = span.length();
        strings[i].quaternion.setFromUnitVectors(up, span.normalize());
      });
      bolt.visible = loaded;
      bolt.position.set(nock.x + spec.shot.length / 2, 0.17, 0);
    },
  };
}

function buildCatapult(side: Side): WeaponModel {
  const root = new THREE.Group();
  const spec = WEAPONS.catapult;
  const frame = new THREE.Group();
  root.add(frame);
  for (const z of [-0.36, 0.36]) {
    frame.add(mesh(box(1.7, 0.16, 0.14), darkWood, 0, 0.3, z));
    frame.add(mesh(box(0.15, 1.05, 0.13), wood, 0.15, 0.85, z));
    const brace = mesh(box(0.9, 0.1, 0.1), wood, -0.2, 0.72, z);
    brace.rotation.z = 0.85;
    frame.add(brace);
  }
  frame.add(mesh(box(0.2, 0.2, 0.95), teamPlastic[side], 0.22, 1.38));
  addWheels(frame, 0.24, 0.6, 0.5);

  const arm = new THREE.Group();
  arm.position.set(-0.05, 0.42, 0);
  const reach = 1.55;
  arm.add(mesh(box(0.13, reach, 0.15), wood, 0, reach / 2));
  arm.add(mesh(cached("cup", () => tube(0.25, 0.16, 0.38)), teamPlastic[side], -0.12, reach));
  const boulder = mesh(new THREE.IcosahedronGeometry(spec.shot.radius * 0.85, 2), boulderPlastic, -0.32, reach);
  arm.children[1].rotation.z = Math.PI / 2;
  arm.add(boulder);
  frame.add(arm);

  return {
    root,
    pose(turn, _tilt, pull, loaded) {
      frame.rotation.y = -turn * deg;
      arm.rotation.z = loaded ? 0.35 + pull * 0.95 : 0;
      boulder.visible = loaded;
    },
  };
}
