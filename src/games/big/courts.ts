import * as THREE from 'three';
import { surface } from '../../engine/gfx/surface.ts';
import { canvasTex, Rng } from '../kit.ts';
import { Build, box, pillow, type Mats } from '../worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The floors the figures play on, and the things they hide behind.
// ─────────────────────────────────────────────────────────────────────────────

export interface Court {
  root: THREE.Group;
  height(x: number, z: number): number;
}

type Pen = (g: CanvasRenderingContext2D, x: number, y: number, s: number, c: string) => void;

const heart: Pen = (g, x, y, s, c) => {
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(x, y + s * 0.55);
  g.bezierCurveTo(x - s * 1.1, y - s * 0.2, x - s * 0.5, y - s * 0.9, x, y - s * 0.3);
  g.bezierCurveTo(x + s * 0.5, y - s * 0.9, x + s * 1.1, y - s * 0.2, x, y + s * 0.55);
  g.fill();
};
const starPen: Pen = (g, x, y, s, c) => {
  g.fillStyle = c;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? s * 0.42 : s;
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  g.fill();
};

/** A patchwork quilt spread out on the floor: soft squares with stitched seams. */
export function quilt(cols: number, rows: number, size: number, seed = 3): Court {
  const w = cols * size;
  const h = rows * size;
  const rng = new Rng(seed);
  const COLORS: [string, string][] = [
    ['#efe0c8', '#d4574f'],
    ['#c9564f', '#f4dcc0'],
    ['#47707c', '#e7d9b8'],
    ['#e3ad4d', '#fff1d2'],
    ['#86a07a', '#f5ead2'],
    ['#8b5c80', '#efd3da'],
    ['#f1cdbc', '#b8504a'],
    ['#42557f', '#dfe6f2'],
  ];
  const pick: number[] = [];
  for (let i = 0; i < cols * rows; i++) {
    let k = 0;
    do k = Math.floor(rng.next() * COLORS.length);
    while ((i % cols && pick[i - 1] === k) || (i >= cols && pick[i - cols] === k));
    pick.push(k);
  }
  const PX = Math.min(160, Math.floor(2048 / cols));
  const map = canvasTex(cols * PX, rows * PX, (g) => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const [a, b] = COLORS[pick[r * cols + c]];
        const x = c * PX;
        const y = r * PX;
        g.save();
        g.beginPath();
        g.rect(x, y, PX, PX);
        g.clip();
        g.fillStyle = a;
        g.fillRect(x, y, PX, PX);
        const kind = Math.floor(rng.next() * 7);
        const u = PX / 8;
        if (kind === 1) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
          g.fillStyle = b;
          g.beginPath();
          g.arc(x + u * (1 + i * 2), y + u * (1 + j * 2), u * 0.42, 0, 7);
          g.fill();
        }
        if (kind === 2) {
          g.fillStyle = b;
          g.globalAlpha = 0.45;
          for (let i = 0; i < 4; i++) {
            g.fillRect(x + u * (i * 2 + 0.5), y, u, PX);
            g.fillRect(x, y + u * (i * 2 + 0.5), PX, u);
          }
        }
        if (kind === 3) {
          g.fillStyle = b;
          const up = rng.next() < 0.5;
          for (let i = 0; i < 5; i++) if (up) g.fillRect(x + u * (i * 1.75 + 0.25), y, u * 0.5, PX);
          else g.fillRect(x, y + u * (i * 1.75 + 0.25), PX, u * 0.5);
        }
        if (kind === 4) heart(g, x + PX / 2, y + PX / 2, PX * 0.28, b);
        if (kind === 5) starPen(g, x + PX / 2, y + PX / 2, PX * 0.32, b);
        if (kind === 6) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) heart(g, x + PX * (0.2 + i * 0.3), y + PX * (0.2 + j * 0.3), PX * 0.07, b);
        g.globalAlpha = 1;
        // darker towards the seams, and a row of stitches
        const e = g.createRadialGradient(x + PX / 2, y + PX / 2, PX * 0.3, x + PX / 2, y + PX / 2, PX * 0.74);
        e.addColorStop(0, 'rgba(40,15,5,0)');
        e.addColorStop(1, 'rgba(40,15,5,0.36)');
        g.fillStyle = e;
        g.fillRect(x, y, PX, PX);
        g.strokeStyle = 'rgba(255,250,236,0.75)';
        g.lineWidth = Math.max(1.5, PX * 0.014);
        g.setLineDash([PX * 0.045, PX * 0.035]);
        g.strokeRect(x + PX * 0.07, y + PX * 0.07, PX * 0.86, PX * 0.86);
        g.restore();
      }
    }
  });
  map.anisotropy = 8;
  const height = (x: number, z: number): number => {
    const u = (x / size + cols / 2) % 1;
    const v = (z / size + rows / 2) % 1;
    const a = Math.abs(u * 2 - 1);
    const b = Math.abs(v * 2 - 1);
    const puff = Math.pow(Math.max(0, 1 - a ** 3.4) * Math.max(0, 1 - b ** 3.4), 0.6);
    const edge = Math.min(1, (w / 2 - Math.abs(x)) / 0.5, (h / 2 - Math.abs(z)) / 0.5);
    return 0.2 + (0.2 + 0.24 * puff + Math.sin(x * 0.9 + z * 0.4) * 0.03) * Math.max(0, edge);
  };
  const geo = new THREE.PlaneGeometry(w, h, cols * 12, rows * 12).rotateX(-Math.PI / 2);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  const root = new THREE.Group();
  const cloth = surface(new THREE.MeshStandardMaterial({ map, color: '#c9c0b8', roughness: 0.95 }), { grain: 'cloth', size: 0.8, bump: 0.7, tint: 0.2, rim: '#ffdcb0', rimK: 0.2 });
  root.add(new THREE.Mesh(geo, cloth));
  // the thick edge around it
  const e = new THREE.CatmullRomCurve3(
    [
      [-1, -1], [0, -1.004], [1, -1], [1.003, 0], [1, 1], [0, 1.004], [-1, 1], [-1.003, 0],
    ].map(([x, z]) => new THREE.Vector3((x * w) / 2, 0.24, (z * h) / 2)),
    true,
    'catmullrom',
    0.02,
  );
  const edge = new THREE.TubeGeometry(e, 360, 0.3, 10, true);
  const q = edge.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(q.count * 3);
  // (twisted in violet and gold: red and white would be a candy cane)
  const A = new THREE.Color('#6a45a8');
  const B = new THREE.Color('#edbb55');
  for (let i = 0; i < q.count; i++) {
    const s = Math.sin((q.getX(i) + q.getZ(i)) * 5.2) > 0 ? A : B;
    col.set([s.r, s.g, s.b], i * 3);
  }
  edge.setAttribute('color', new THREE.BufferAttribute(col, 3));
  root.add(new THREE.Mesh(edge, surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { grain: 'cloth', size: 0.8, rim: '#ffdcb0', rimK: 0.25 })));
  return { root, height };
}

/** A big sofa cushion standing on its edge. */
export function cushion(mats: Mats, w: number, h: number, d: number, color: string, piping: string): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('knit', 1), pillow(w, d * 1.5, h, 0.72, 20), color, [0, h / 2, 0], [Math.PI / 2, 0, 0]);
  const r = 0.09;
  const [x, y] = [w / 2 - 0.05, h / 2 - 0.05];
  const c = new THREE.CatmullRomCurve3([[-x, -y], [0, -y * 0.97], [x, -y], [x * 0.97, 0], [x, y], [0, y * 0.97], [-x, y], [-x * 0.97, 0]].map(([a, k]) => new THREE.Vector3(a, k + h / 2, 0)), true, 'catmullrom', 0.12);
  b.add(mats.get('cloth', 0.6), new THREE.TubeGeometry(c, 120, r, 8, true), piping);
  b.into(g);
  return g;
}

/** One wooden toy block with a letter on its sides. */
export function letterBlock(mats: Mats, size: number, color: string, letter: string): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('wood', 0.9), box(size, size, size, size * 0.1), '#d9b985');
  for (let i = 0; i < 6; i++) {
    const rot: [number, number, number] = i < 4 ? [0, (i * Math.PI) / 2, 0] : [i === 4 ? -Math.PI / 2 : Math.PI / 2, 0, 0];
    const n = new THREE.Vector3(0, 0, size / 2 + 0.005).applyEuler(new THREE.Euler(...rot));
    b.add(mats.get('matte'), new THREE.RingGeometry(size * 0.36, size * 0.42, 4, 1, Math.PI / 4), color, [n.x, n.y, n.z], rot);
  }
  b.into(g);
  const tex = canvasTex(128, 128, (c) => {
    c.clearRect(0, 0, 128, 128);
    c.fillStyle = color;
    c.font = '700 104px Fredoka, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(letter, 64, 70);
  });
  const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
  const face = new THREE.PlaneGeometry(size * 0.62, size * 0.62);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(face, m);
    f.rotation.y = (i * Math.PI) / 2;
    f.position.set(Math.sin(f.rotation.y) * (size / 2 + 0.008), 0, Math.cos(f.rotation.y) * (size / 2 + 0.008));
    f.userData.noCast = true;
    g.add(f);
  }
  return g;
}
