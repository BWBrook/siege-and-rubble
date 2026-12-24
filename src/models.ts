import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { TEAMS, WEAPONS, WORLD, type Emblem, type Side, type WeaponId } from "./config";
import { crown, studPositions } from "./layout";
import type { Piece } from "./sim";

const plastic = (color: string, roughness = 0.42) => new THREE.MeshStandardMaterial({ color, roughness });
const teamPlastic = TEAMS.map((t) => plastic(t.color));
const accentPlastic = TEAMS.map((t) => plastic(t.accent));
// A few close shades of stone keep the blocks readable.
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
const shadow = plastic("#2a1a2e", 0.9);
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

function lathe(outline: [number, number][]) {
  return new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 48);
}

/** Bevelled rims and a groove half way up, so the stack reads as stonework. */
function drumGeometry(radius: number, height: number) {
  const h = height / 2;
  const b = 0.06;
  return lathe([
    [0, -h], [radius - b, -h], [radius, -h + b], [radius, -b], [radius - b, 0], [radius, b],
    [radius, h - b], [radius - b, h], [0, h],
  ]);
}

/** A wall block: studs on top, and a channel beneath that fits over them. */
function blockGeometry(length: number, turned: boolean) {
  const { height: H, depth: D, stud, studHeight } = WORLD.block;
  const recess = studHeight + 0.03;
  const skirt = (D - stud) / 2 - 0.04;
  const L = length - 0.02;
  const part = (x: number, y: number, z: number, px: number, py: number, pz: number, r: number) =>
    new RoundedBoxGeometry(x, y, z, 2, r).translate(px, py, pz);
  const parts = [part(D, H - recess, L, 0, recess / 2, 0, 0.06)];
  for (const s of [-1, 1]) {
    parts.push(part(skirt, recess, L, (s * (D - skirt)) / 2, (recess - H) / 2, 0, 0.035));
    parts.push(part(D * 0.6, recess, 0.06, 0, (recess - H) / 2, (s * (L - 0.1)) / 2, 0.01));
  }
  for (const at of studPositions(length)) parts.push(part(stud, studHeight + 0.1, stud, 0, (H + studHeight - 0.1) / 2, at, 0.05));
  const merged = mergeGeometries(parts);
  return turned ? merged.rotateY(Math.PI / 2) : merged;
}

/** Each side's badge, about one unit across and facing +z. */
function emblemShapes(emblem: Emblem): THREE.Shape[] {
  if (emblem === "sun") {
    const rays = new THREE.Shape();
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const r = i % 2 ? 0.3 : 0.5;
      rays[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
    }
    rays.holes.push(new THREE.Path().absarc(0, 0, 0.17, 0, Math.PI * 2, true));
    return [rays];
  }
  return [-0.22, 0.12].map((y) => {
    const wave = new THREE.Shape();
    const curve = (x: number) => y + Math.sin(x * Math.PI * 4) * 0.09;
    for (let i = 0; i <= 24; i++) wave[i ? "lineTo" : "moveTo"](i / 24 - 0.5, curve(i / 24 - 0.5));
    for (let i = 24; i >= 0; i--) wave.lineTo(i / 24 - 0.5, curve(i / 24 - 0.5) + 0.15);
    return wave;
  });
}
const emblemGeometry = (side: Side) =>
  cached(`emblem${side}`, () =>
    new THREE.ExtrudeGeometry(emblemShapes(TEAMS[side].emblem), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5),
  );

export function buildPiece(piece: Piece, index: number): THREE.Object3D {
  const s = piece.shape;
  const stone = stonePlastic[piece.side][(index * 7) % 3];
  switch (s.kind) {
    case "block":
      return mesh(cached(`block${s.length}${s.turned}`, () => blockGeometry(s.length, s.turned)), stone);
    case "drum":
      return buildDrum(s.radius, s.height, stone);
    case "crown":
      return buildCrown(s.radius, s.height, piece.side, stone);
    case "figure":
      return buildFigure(piece.side, s.leader);
    case "disc":
      return buildDisc(piece.side);
  }
}

/**
 * Flat colour that shows only where something else is in front, so that whatever
 * wears it can be seen through walls and rubble. See the drawing order below.
 */
const behindWalls = (color: string) =>
  new THREE.MeshBasicMaterial({ color, depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false });
const hiddenTeam = TEAMS.map((t) => behindWalls(t.hidden));

// Walls draw first, then the see-through outlines, then figures and treasure,
// which cover their own outlines wherever they are in plain view.
const OUTLINE_ORDER = 1;
const SUBJECT_ORDER = 2;

/** Show or hide the outline of a figure behind walls, and the pointer above it. */
export function setFindable(figure: THREE.Object3D, outline: boolean, pointer: boolean) {
  figure.userData.outline.visible = outline;
  figure.userData.pointer.visible = pointer;
}

const ghosts = new Map<THREE.Material, THREE.Material>();

/** Make a piece see-through, or solid again. */
export function setGhost(object: THREE.Object3D, ghost: boolean) {
  if (!!object.userData.ghost === ghost) return;
  object.userData.ghost = ghost;
  object.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const solid: THREE.Material = (part.userData.solid ??= part.material);
    if (!ghosts.has(solid)) {
      const clear = solid.clone();
      Object.assign(clear, { transparent: true, opacity: 0.16, depthWrite: false });
      ghosts.set(solid, clear);
    }
    part.material = ghost ? ghosts.get(solid)! : solid;
  });
}

function buildDrum(radius: number, height: number, stone: THREE.Material) {
  const g = new THREE.Group();
  g.add(mesh(cached(`drum${radius}/${height}`, () => drumGeometry(radius, height)), stone));
  for (let i = 0; i < 4; i++) {
    const slit = mesh(cached("slit", () => box(0.06, 0.5, 0.13)), shadow);
    const a = (i * Math.PI) / 2;
    slit.position.set(Math.cos(a) * (radius - 0.01), 0, Math.sin(a) * (radius - 0.01));
    slit.rotation.y = -a;
    g.add(slit);
  }
  return g;
}

/** The flared top of a tower, with its battlements and flag. */
function buildCrown(radius: number, height: number, side: Side, stone: THREE.Material) {
  const g = new THREE.Group();
  const top = crown.topRadius(radius);
  const h = height / 2;
  const lipBase = h - height * crown.lip;
  g.add(mesh(lathe([[0, -h], [radius - 0.06, -h], [radius, -h + 0.06], [radius, lipBase - 0.25], [top - 0.05, lipBase]]), stone));
  g.add(mesh(lathe([[top - 0.05, lipBase], [top, lipBase + 0.05], [top, h - 0.05], [top - 0.05, h], [0, h]]), teamPlastic[side]));
  const m = crown.merlon;
  for (let i = 0; i < crown.merlons; i++) {
    const a = ((i + 0.5) / crown.merlons) * Math.PI * 2;
    const r = top - m.depth / 2;
    const merlon = mesh(cached("merlon", () => box(m.depth, m.height, m.width)), teamPlastic[side]);
    merlon.position.set(Math.cos(a) * r, h + m.height / 2, Math.sin(a) * r);
    merlon.rotation.y = -a;
    g.add(merlon);
  }
  // The flag has no collider: a pole would prop the fallen crown up oddly.
  const pole = 1.7;
  g.add(mesh(tube(0.045, pole), darkWood, -radius * 0.6, h + pole / 2));
  g.add(mesh(new THREE.SphereGeometry(0.09, 16, 12), accentPlastic[side], -radius * 0.6, h + pole));
  const pennant = new THREE.Shape([[0, 0], [1.25, 0.32], [0, 0.72]].map(([x, y]) => new THREE.Vector2(x, y)));
  const flag = new THREE.Group();
  flag.add(mesh(new THREE.ExtrudeGeometry(pennant, { depth: 0.04, bevelEnabled: false }), teamPlastic[side]));
  const badge = mesh(emblemGeometry(side), accentPlastic[side], 0.31, 0.35, 0.02);
  badge.scale.set(0.42, 0.42, 0.07);
  flag.add(badge);
  flag.position.set(-radius * 0.6, h + pole - 0.86, 0);
  flag.rotation.y = -Math.PI / 2 - 0.25;
  g.add(flag);
  return g;
}

/** The ammunition: a heavy puck with a raised rim and its side's badge. */
function buildDisc(side: Side) {
  const g = new THREE.Group();
  const { radius: r, thickness } = WORLD.disc;
  const h = thickness / 2;
  const dish = h * 0.5;
  const rim = r * 0.74;
  const profile: [number, number][] = [
    [0, -dish], [rim, -dish], [rim + 0.03, -h], [r - 0.04, -h], [r, -h + 0.04],
    [r, h - 0.04], [r - 0.04, h], [rim + 0.03, h], [rim, dish], [0, dish],
  ];
  g.add(mesh(cached("disc", () => lathe(profile)), teamPlastic[side]));
  const badge = mesh(emblemGeometry(side), accentPlastic[side]);
  badge.scale.set(rim * 1.75, rim * 1.75, h * 1.7);
  badge.rotation.x = Math.PI / 2;
  g.add(badge);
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
    // A crown, cape and sword for the leader; a brimmed helmet and spear for the rest.
    add("crown", () => new THREE.CylinderGeometry(0.16, 0.12, 0.13, 7, 1, true), 0, h - 0.13, 0).material = crownPlastic(side);
    add("cape", () => box(0.05, 0.5, 0.36), -0.17, 0.45, 0).rotation.z = -0.15;
    add("sword", () => box(0.05, 0.62, 0.09), 0.16, 0.74, 0.22).rotation.z = -0.3;
  } else {
    add("brim", () => tube(0.17, 0.03), 0, h - 0.23, 0);
    add("helmet", () => new THREE.SphereGeometry(0.13, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0, h - 0.22, 0);
    add("spear", () => tube(0.022, 1.05), 0.1, 0.6, 0.24);
    add("tip", () => tube(0.045, 0.14, 0), 0.1, 1.17, 0.24);
    const shield = add("shield", () => tube(0.18, 0.05), 0.16, 0.5, -0.12);
    shield.rotation.z = Math.PI / 2;
  }

  const outline = new THREE.Group();
  for (const part of [...g.children] as THREE.Mesh[]) {
    part.renderOrder = SUBJECT_ORDER;
    const hidden = new THREE.Mesh(part.geometry, hiddenTeam[side]);
    hidden.position.copy(part.position);
    hidden.rotation.copy(part.rotation);
    hidden.renderOrder = OUTLINE_ORDER;
    outline.add(hidden);
  }
  const pointer = new THREE.Mesh(cached("pointer", () => new THREE.ConeGeometry(0.28, 0.5, 4).rotateX(Math.PI)), pointerMaterial);
  pointer.position.y = h + 0.75;
  pointer.renderOrder = SUBJECT_ORDER;
  g.add(outline, pointer);
  g.userData = { outline, pointer };
  setFindable(g, false, false);
  return g;
}
const crownPlastic = (side: Side) => {
  const m = teamPlastic[side].clone();
  m.side = THREE.DoubleSide;
  return m;
};

const pointerMaterial = new THREE.MeshBasicMaterial({ color: "#ffffff", depthTest: false, fog: false });

/** The gold square under a tower. Its outline shows while it is still covered. */
export function buildTreasure(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffc928";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#7a2348";
  g.fillRect(18, 18, 220, 220);
  // A heap of coins, back row first.
  for (const [row, count] of [2, 3, 4].entries()) {
    for (let i = 0; i < count; i++) {
      const x = 128 + (i - (count - 1) / 2) * 48;
      const y = 82 + row * 44;
      g.beginPath();
      g.arc(x, y, 27, 0, Math.PI * 2);
      g.fillStyle = "#ffd95a";
      g.fill();
      g.lineWidth = 6;
      g.strokeStyle = "#c98a00";
      g.stroke();
      g.fillStyle = "#c98a00";
      g.fillRect(x - 4, y - 12, 8, 24);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const square = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
  const face = new THREE.Mesh(square, new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissive: "#ffc928", emissiveIntensity: 0.12 }));
  face.receiveShadow = true;
  face.renderOrder = SUBJECT_ORDER;
  const half = size / 2;
  const frame = new THREE.Shape([[-half, -half], [half, -half], [half, half], [-half, half]].map(([x, y]) => new THREE.Vector2(x, y)));
  const inner = half - 0.13;
  frame.holes.push(new THREE.Path([[-inner, -inner], [-inner, inner], [inner, inner], [inner, -inner]].map(([x, y]) => new THREE.Vector2(x, y))));
  const outline = new THREE.Mesh(new THREE.ShapeGeometry(frame).rotateX(-Math.PI / 2), behindWalls("#ffc928"));
  outline.renderOrder = OUTLINE_ORDER;
  const group = new THREE.Group();
  group.add(face, outline);
  group.position.y = 0.015;
  group.userData.outline = outline;
  return group;
}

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

/** A low sled, so that a level shot skims straight on to the rug. */
function buildCrossbow(side: Side): WeaponModel {
  const root = new THREE.Group();
  const { radius, thickness } = WORLD.disc;
  const height = WEAPONS.crossbow.muzzleHeight;

  // Everything that tilts hangs off a hinge near the back.
  const hinge = 0.7;
  const turntable = new THREE.Group();
  const stock = new THREE.Group();
  stock.position.set(-hinge, height, 0);
  turntable.add(stock);
  root.add(turntable);
  for (const z of [-0.52, 0.52]) {
    turntable.add(mesh(box(1.5, 0.12, 0.12), darkWood, -0.15, 0.2, z));
    for (const x of [-0.7, 0.4]) {
      const w = wheel(0.2);
      w.position.set(x, 0.2, z * 1.22);
      turntable.add(w);
    }
  }
  turntable.add(mesh(box(0.12, 0.1, 1.2), darkWood, -hinge, 0.14));

  const railY = -thickness / 2 - 0.05;
  for (const z of [-0.22, 0.22]) stock.add(mesh(box(2, 0.1, 0.18), wood, 0.65, railY, z));
  const armLength = 1;
  const sweep = 0.35;
  const front = 1.35;
  const tips = [-1, 1].map((dir) => {
    const arm = mesh(box(0.17, 0.13, armLength), teamPlastic[side]);
    arm.rotation.y = -dir * sweep;
    arm.position.set(front - (Math.sin(sweep) * armLength) / 2, railY - 0.02, (dir * Math.cos(sweep) * armLength) / 2);
    stock.add(arm);
    const tip = new THREE.Vector3(front - Math.sin(sweep) * armLength, 0, dir * Math.cos(sweep) * armLength);
    stock.add(mesh(cached("post", () => tube(0.06, 0.3)), iron, tip.x, -0.04, tip.z));
    return tip;
  });
  const strings = tips.map(() => {
    const s = mesh(tube(0.025, 1), cord);
    stock.add(s);
    return s;
  });
  const disc = buildDisc(side);
  stock.add(disc);

  const up = new THREE.Vector3(0, 1, 0);
  return {
    root,
    pose(turn, tilt, pull, loaded) {
      turntable.rotation.y = -turn * deg;
      stock.rotation.z = tilt * deg;
      const nock = new THREE.Vector3(0.85 - pull * 0.85, 0, 0);
      tips.forEach((tip, i) => {
        const span = nock.clone().sub(tip);
        strings[i].position.copy(tip).addScaledVector(span, 0.5);
        strings[i].scale.y = span.length();
        strings[i].quaternion.setFromUnitVectors(up, span.normalize());
      });
      disc.visible = loaded;
      disc.position.set(nock.x + radius, 0, 0);
    },
  };
}

function buildCatapult(side: Side): WeaponModel {
  const root = new THREE.Group();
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
  // A tray that the disc rests in, face on to the throw.
  const { radius, thickness } = WORLD.disc;
  arm.add(mesh(box(0.08, radius * 1.5, radius * 1.5), teamPlastic[side], -0.08, reach));
  arm.add(mesh(box(0.34, 0.1, radius * 1.3), teamPlastic[side], -0.2, reach - radius - 0.06));
  const disc = buildDisc(side);
  disc.rotation.z = Math.PI / 2;
  disc.position.set(-0.13 - thickness / 2, reach, 0);
  arm.add(disc);
  frame.add(arm);

  return {
    root,
    pose(turn, _tilt, pull, loaded) {
      frame.rotation.y = -turn * deg;
      arm.rotation.z = loaded ? 0.35 + pull * 0.95 : 0;
      disc.visible = loaded;
    },
  };
}
