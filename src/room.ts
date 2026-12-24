import * as THREE from "three";

/** The rug that serves as the battlefield, drawn rather than loaded. */
function rugTexture() {
  const [w, h] = [2048, 1280];
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const bands: [number, string][] = [
    [0, "#5b2a3c"], [44, "#e8d3a2"], [62, "#c8552d"], [104, "#5b2a3c"], [122, "#4f7a4c"],
  ];
  for (const [inset, color] of bands) {
    g.fillStyle = color;
    g.fillRect(inset, inset, w - inset * 2, h - inset * 2);
  }
  // Rounded-square rings on the centre line, in the manner of a 1980s rug.
  const ring = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x - r, y - r, r * 2, r * 2, r * 0.45);
    g.fill();
  };
  for (const y of [h * 0.2, h * 0.5, h * 0.8]) {
    ring(w / 2, y, 150, "#416a40");
    ring(w / 2, y, 112, "#5b8a55");
    ring(w / 2, y, 68, "#416a40");
  }
  // Tufts: many short strokes of light and dark.
  for (let i = 0; i < 90000; i++) {
    g.fillStyle = i % 2 ? "rgba(255,245,215,0.07)" : "rgba(30,10,30,0.09)";
    g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 5 + Math.random() * 6);
  }
  return finish(c);
}

function floorTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  const board = 128;
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 2; col++) {
      const x = col * 640 + (row % 2) * 320;
      g.fillStyle = `hsl(${22 + ((row * 5 + col * 3) % 4)} 38% ${31 + ((row * 3 + col * 7 + 9) % 5) * 1.6}%)`;
      g.fillRect(x, row * board, 640, board);
      g.strokeStyle = "rgba(30,12,8,0.55)";
      g.lineWidth = 3;
      g.strokeRect(x, row * board, 640, board);
    }
    for (let i = 0; i < 14; i++) {
      g.fillStyle = "rgba(40,16,8,0.10)";
      g.fillRect(0, row * board + Math.random() * board, 1024, 1.5);
    }
  }
  const t = finish(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 9);
  return t;
}

function finish(canvas: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildRoom(scene: THREE.Scene) {
  const flat = (w: number, d: number, map: THREE.Texture, y: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ map, roughness: 0.95, envMapIntensity: 0.4 }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.receiveShadow = true;
    scene.add(m);
  };
  flat(120, 120, floorTexture(), -0.04);
  flat(35, 21.9, rugTexture(), 0);
}
