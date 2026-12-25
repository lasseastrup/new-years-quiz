import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { Fur } from '../../engine/gfx/fur.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cone, cyl, dome, plate, ring, star, taper, turned, type V3 } from '../../figures/shapes.ts';
import { canvasTex, lathe } from '../kit.ts';
import { Cat } from './cat.ts';
import { FarFireworks, flame, flameClock } from './fire.ts';
import { Build, box, fade, glow, heroGroup, pillow, shot, solidBox, stripes, type Ctx, type Hero, type Stage, type Theme, type WorldDef } from './kit.ts';
import { LAND_HEROES, landLight, finishRoom, isRoom } from './stue-land.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  STUEN – the living room at home on New Year's Eve, seen from the floor by
//  people the size of toys (1 unit is about 2.5 cm). Herringbone parquet, the
//  Christmas tree that nobody has thrown out yet, a fire in the fireplace,
//  fireworks behind the window – and Misser, the cat.
// ─────────────────────────────────────────────────────────────────────────────

const theme: Theme = {
  id: 'stue',
  name: 'Stuen',
  sky: { top: '#1a100a', mid: '#2a1a10', horizon: '#3b2415', below: '#1a0f08' },
  sun: { az: 128, el: 56, color: '#ffd6a0', strength: 2.3, softness: 4 },
  hemi: ['#ffd9b0', '#5a3018', 0.55],
  env: {
    strength: 0.5,
    ground: '#3a2010',
    lamps: [
      { dir: [-0.9, 0.35, -0.5], color: '#ffb060', strength: 7, size: 0.3 },
      { dir: [0.85, 0.2, -0.7], color: '#ff8a3a', strength: 6, size: 0.25 },
      { dir: [0, 0.6, -1], color: '#6f8cff', strength: 3.5, size: 0.45 },
      { dir: [-0.3, 1, 0.3], color: '#ffe2b8', strength: 5, size: 0.35 },
    ],
  },
  fog: ['#2a180d', 0.0022],
  exposure: 0.98,
  bloom: [0.42, 0.5, 1.15],
  grade: { contrast: 0.14, saturation: 1.12, vignette: 0.4, shadows: [0.006, 0, -0.004] },
  ao: [0.85, 1.2],
  rays: 0,
  gravity: 26,
  ground: ['#ffffff', '#ffffff'],
};

/** Herringbone: every plank has its own tone and its grain along it. One tile is 48 × 48 units. */
function parquet(): THREE.CanvasTexture {
  const n = 2048;
  const t = canvasTex(n, n, (c) => {
    c.fillStyle = '#2b1607';
    c.fillRect(0, 0, n, n);
    // planks of 1 × 4 in a pattern that repeats every 8 cells in both directions
    const u = n / 16;
    const plank = (x: number, y: number, along: boolean) => {
      const [w, h] = along ? [u * 4, u] : [u, u * 4];
      const v = Math.random();
      const base = [142 + v * 44, 84 + v * 32, 40 + v * 20];
      for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) {
        const X = x * u + dx;
        const Y = y * u + dy;
        if (X > n || Y > n || X + w < 0 || Y + h < 0) continue;
        c.save();
        c.beginPath();
        c.rect(X + 2, Y + 2, w - 4, h - 4);
        c.clip();
        c.fillStyle = `rgb(${base.map((b) => b.toFixed(0)).join(',')})`;
        c.fillRect(X, Y, w, h);
        c.restore();
      }
      // the grain, drawn once per plank (wrapped planks keep the plain colour at the seam)
      c.save();
      c.beginPath();
      c.rect(x * u + 2, y * u + 2, w - 4, h - 4);
      c.clip();
      for (let i = 0; i < 34; i++) {
        const q = Math.random();
        c.strokeStyle = q < 0.6 ? `rgba(70,34,10,${0.08 + Math.random() * 0.2})` : `rgba(255,205,140,${0.05 + Math.random() * 0.12})`;
        c.lineWidth = 0.8 + Math.random() * 2.6;
        c.beginPath();
        const o = Math.random() * u;
        const bow = (Math.random() - 0.5) * u * 0.35;
        if (along) {
          c.moveTo(x * u, y * u + o);
          c.bezierCurveTo(x * u + w * 0.33, y * u + o + bow, x * u + w * 0.66, y * u + o - bow, x * u + w, y * u + o);
        } else {
          c.moveTo(x * u + o, y * u);
          c.bezierCurveTo(x * u + o + bow, y * u + h * 0.33, x * u + o - bow, y * u + h * 0.66, x * u + o, y * u + h);
        }
        c.stroke();
      }
      // light along one edge, dark along the other
      c.fillStyle = 'rgba(255,220,170,0.16)';
      c.fillRect(x * u + 2, y * u + 2, along ? w - 4 : 3, along ? 3 : h - 4);
      c.fillStyle = 'rgba(30,12,0,0.3)';
      if (along) c.fillRect(x * u + 2, y * u + h - 5, w - 4, 3);
      else c.fillRect(x * u + w - 5, y * u + 2, 3, h - 4);
      c.restore();
    };
    // the herringbone: along the diagonal, a lying and a standing plank take turns
    for (let d = -16; d < 32; d++)
      for (let k = -4; k < 8; k++) {
        const x = d + k * 4;
        const y = d - k * 4;
        if (x > -5 && x < 17 && y > -5 && y < 17) plank(x, y, true);
        const x2 = d + k * 4 + 4;
        const y2 = d - k * 4 - 3;
        if (x2 > -5 && x2 < 17 && y2 > -5 && y2 < 17) plank(x2, y2, false);
      }
  }, { repeat: [1, 1] });
  t.anisotropy = 16;
  return t;
}

// ───────────────────────────── furniture ─────────────────────────────

const TEAL = '#2f5f68';
const TEAL2 = '#3f7580';

function sofa(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const cloth = ctx.mats.get('cloth', 2.2);
  const wood = ctx.mats.get('varnish', 3);
  const b = new Build();
  b.add(cloth, box(78, 11, 32, 3), TEAL, [0, 9.5, 0]);
  b.add(cloth, box(82, 26, 9, 4), TEAL, [0, 22, -13], [-0.1, 0, 0]);
  for (const s of [-1, 1]) {
    b.add(cloth, box(9, 19, 34, 4), TEAL, [s * 42, 14, 0]);
    b.add(cloth, cyl(4.8, 4.8, 34, 24), TEAL2, [s * 42, 23.4, 0], [Math.PI / 2, 0, 0]);
  }
  for (let i = 0; i < 3; i++) {
    b.add(cloth, pillow(25.4, 8, 27, 0.35), TEAL2, [-25.6 + i * 25.6, 18, 2.5]);
    b.add(cloth, pillow(25, 20, 9, 0.5).rotateX(0), TEAL2, [-25.6 + i * 25.6, 29, -8.5], [-0.16, 0, 0]);
  }
  const knit = ctx.mats.get('knit', 2.4);
  b.add(knit, pillow(15, 15, 5, 0.9), '#d9483b', [-31, 28, 2], [-0.35, 0.3, 0.14]);
  b.add(knit, pillow(14, 14, 5, 0.9), '#f0c04a', [-21, 27, 4], [-0.45, 0.05, -0.2]);
  b.add(knit, pillow(15, 15, 5, 0.9), '#f4efe2', [30, 28, 2], [-0.35, -0.25, -0.16]);
  // a blanket somebody forgot, over the arm
  b.add(knit, box(13, 1.4, 31, 0.6), stripes(['#f4efe2', '#d9483b', '#f4efe2', '#2f7a57'], 3.2, 'z'), [42, 28.6, 0.5], [0, 0, 0.02]);
  b.add(knit, box(1.4, 15, 30, 0.6), stripes(['#f4efe2', '#d9483b', '#f4efe2', '#2f7a57'], 3.2, 'z'), [47.6, 21.4, 0.5], [0, 0, 0.05]);
  for (const x of [-37, 37]) for (const z of [-12, 12]) b.add(wood, turned([[0.9, 0], [1.3, 1], [1.8, 5], [2.3, 5.4]], 16), '#6b3f1f', [x, 0, z]);
  b.into(g);
  solidBox(ctx, h, 46, 17, 30);
  ctx.spot(h.x, 0, h.z + 24);
}

function armchair(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const cloth = ctx.mats.get('cloth', 2.2);
  const b = new Build();
  const A = '#a8452f';
  const B = '#bb5a40';
  b.add(cloth, box(32, 11, 30, 4), A, [0, 9.5, 0]);
  b.add(cloth, box(33, 30, 9, 4.4), A, [0, 24, -12], [-0.12, 0, 0]);
  for (const s of [-1, 1]) b.add(cloth, box(8, 18, 32, 3.9), B, [s * 17.5, 14, 0]);
  for (const s of [-1, 1]) b.add(cloth, box(6, 15, 8, 2.8), A, [s * 14.5, 34, -9], [-0.12, -s * 0.35, 0]);
  b.add(cloth, pillow(25, 8, 25, 0.4), B, [0, 18, 2]);
  b.add(ctx.mats.get('knit', 2.4), pillow(13, 13, 5, 0.9), '#f4efe2', [2, 27, -4], [-0.35, 0, 0.12]);
  for (const x of [-12, 12]) for (const z of [-11, 11]) b.add(ctx.mats.get('varnish', 3), turned([[0.9, 0], [1.3, 1], [1.9, 5]], 16), '#6b3f1f', [x, 0, z]);
  b.into(g);
  solidBox(ctx, h, 21, 17, 30);
}

/** One branch: a stem with needles all around, drooping a little. */
function branchGeo(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const v = new THREE.Vector3();
  const d = new THREE.Vector3();
  const s = new THREE.Vector3();
  const n = 210;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    // the main stem, and side twigs that get shorter outwards
    const side = i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : -1;
    const u = Math.random();
    const twig = (1 - t) * 0.42 * u;
    v.set(side * twig, -0.16 * t * t - twig * 0.12, t * 0.94 + twig * 0.55);
    const a = Math.random() * Math.PI * 2;
    d.set(Math.cos(a) * 0.8 + side * 0.4, Math.sin(a) * 0.6 + 0.2, 0.75).normalize();
    s.set(-d.z, 0.35, d.x).normalize().multiplyScalar(0.0085);
    const L = 0.1 + Math.random() * 0.05;
    const p = [v.clone().sub(s), v.clone().add(s), v.clone().addScaledVector(d, L)];
    const nn = new THREE.Vector3(d.x * 0.3, 0.9, d.z * 0.3).normalize();
    c.set(Math.random() < 0.2 ? '#3f7d45' : '#1f5730').multiplyScalar(0.6 + 0.55 * t + Math.random() * 0.2);
    for (let q = 0; q < 3; q++) {
      pos.push(p[q].x, p[q].y, p[q].z);
      nor.push(nn.x, nn.y, nn.z);
      const k = q === 2 ? 1.35 : 0.8;
      col.push(c.r * k, c.g * k, c.b * k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Danish paper heart, woven in red and white. */
function heartGeo(): THREE.BufferGeometry {
  return plate((s) => {
    s.moveTo(0, -1);
    s.bezierCurveTo(-1.5, 0.1, -1.05, 1.15, -0.45, 1.05);
    s.bezierCurveTo(-0.15, 1.0, 0, 0.75, 0, 0.6);
    s.bezierCurveTo(0, 0.75, 0.15, 1.0, 0.45, 1.05);
    s.bezierCurveTo(1.05, 1.15, 1.5, 0.1, 0, -1);
  }, 0.12, 0.03);
}

function xmasTree(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const { rng } = ctx;
  const H = 74;
  const needles = ctx.mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), { rimK: 0.25, wrap: 0.03 });
  const layers = 26;
  const list: THREE.Matrix4[] = [];
  const cols: THREE.Color[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    const R = 27 * Math.pow(1 - t, 0.92) + 2.2;
    const count = Math.round((9 + R * 0.62) * Math.min(1.2, 0.55 + ctx.density * 0.5));
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + i * 1.3 + rng.range(-0.15, 0.15);
      const r = R * rng.range(0.86, 1.1);
      e.set(0.16 + (1 - t) * 0.16 - t * 0.55 + rng.range(-0.08, 0.08), a, rng.range(-0.3, 0.3), 'YXZ');
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(0, 9 + t * (H - 11) + rng.range(-0.8, 0.8), 0), q.setFromEuler(e).clone(), new THREE.Vector3(r * 0.9, r * 0.9, r)));
      cols.push(new THREE.Color().setScalar(rng.range(0.75, 1.15)));
    }
  }
  const im = new THREE.InstancedMesh(branchGeo(), needles, list.length);
  list.forEach((m, i) => im.setMatrixAt(i, m));
  cols.forEach((c, i) => im.setColorAt(i, c));
  im.computeBoundingSphere();
  g.add(im);
  const b = new Build();
  b.add(ctx.mats.get('bark', 2), cyl(2, 0.5, H - 4, 12), '#4a2f1c', [0, H / 2, 0]);
  b.add(ctx.mats.get('wood', 3), lathe([[7, 0], [8.6, 1], [10, 8], [10.4, 8.6], [9.4, 8.6], [9, 7.6], [0, 7.6]], 28), '#8a3b22', [0, 0, 0]);
  // the star
  b.add(ctx.mats.get('gold'), plate((s) => star(s, 4.4, 0.46), 1, 0.25), '#ffc83a', [0, H + 2.6, 0]);
  b.into(g);
  const sg = glow('#ffd98a', 22, 0.75);
  sg.position.set(0, H + 2.6, 0);
  g.add(sg);

  // where things hang: on the tips of the branches
  const tip = (t: number, a: number, out = 1): V3 => {
    const R = (27 * Math.pow(1 - t, 0.92) + 2.2) * 0.93 * out;
    return [Math.sin(a) * R, 9 + t * (H - 11) - R * (0.24 + (1 - t) * 0.1) + t * R * 0.5, Math.cos(a) * R];
  };
  const deco = new Build();
  const gloss = ctx.mats.get('gloss');
  const gold = ctx.mats.get('gold');
  for (let i = 0; i < 46; i++) {
    const t = Math.pow((i + 0.5) / 46, 1.25) * 0.93;
    const p = tip(t, i * 2.39996 + 0.4, rng.range(0.9, 1.02));
    p[1] -= 1.9;
    const kind = i % 4;
    if (kind === 0) deco.add(gloss, ball(1.65, 20, 14), rng.pick(['#c81e2e', '#c81e2e', '#e9e4da']), p);
    else if (kind === 1) deco.add(gold, ball(1.4, 20, 14), '#ffcf5a', p);
    else if (kind === 2) deco.add(ctx.mats.get('matte'), heartGeo(), stripes(['#d8232f', '#fff8f0'], 0.42, i % 8 < 4 ? 'x' : 'y'), p, [0, i * 2.39996 + 0.4, 0], 1.75);
    else deco.add(gloss, lathe([[0, -1.9], [0.7, -1.1], [1.2, 0], [0.7, 1.1], [0, 1.7]], 14), rng.pick(['#2f8f6a', '#3a6fc4', '#ffcf5a']), p);
  }
  deco.into(g);

  // a string of little Danish flags, and the lights
  const flags = new Build();
  const N = 84;
  for (let i = 0; i < N; i++) {
    const t = 0.04 + (i / N) * 0.86;
    const a = i * 0.36;
    const p = tip(t, a, 1.03);
    const red = new THREE.Color('#d8101f');
    const white = new THREE.Color('#ffffff');
    const f = new THREE.PlaneGeometry(2.6, 2, 12, 8);
    const at = f.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < at.count; k++) at.setZ(k, Math.sin(at.getX(k) * 2.2) * 0.12);
    f.computeVertexNormals();
    const m = new THREE.Matrix4().makeRotationY(a + Math.PI / 2).setPosition(...p);
    const inv = m.clone().invert();
    const v = new THREE.Vector3();
    flags.add(
      ctx.mats.get('cloth', 1),
      f,
      (x, y, z, out) => {
        v.set(x, y, z).applyMatrix4(inv);
        out.copy(Math.abs(v.y) < 0.24 || Math.abs(v.x + 0.42) < 0.24 ? white : red);
      },
      p,
      [0, a + Math.PI / 2, 0],
    );
  }
  for (const m of flags.into(g)) (m.material as THREE.Material).side = THREE.DoubleSide;

  const L = 170;
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), L);
  const m4 = new THREE.Matrix4();
  const warm = new THREE.Color('#ffc46a').multiplyScalar(4.2);
  const tmp = new THREE.Color();
  for (let i = 0; i < L; i++) {
    const t = Math.pow(i / L, 1.15) * 0.95;
    const p = tip(t, i * 0.52 + 2, 0.98);
    bulbs.setMatrixAt(i, m4.makeTranslation(...p));
    bulbs.setColorAt(i, warm);
  }
  bulbs.computeBoundingSphere();
  bulbs.userData.noShadow = true;
  g.add(bulbs);
  ctx.animate((_dt, t) => {
    for (let i = 0; i < L; i++) bulbs.setColorAt(i, tmp.copy(warm).multiplyScalar(0.55 + 0.45 * Math.sin(t * 1.6 + i * 1.7)));
    bulbs.instanceColor!.needsUpdate = true;
  });
  const l = new THREE.PointLight('#ffbf70', 700 * (h.scale ?? 1) ** 2, 120, 1.7);
  l.position.set(h.x + 12, 20, h.z + 26);
  ctx.light(l);
  ctx.solid(h.x, h.z, 12 * (h.scale ?? 1), 60);
  ctx.spot(h.x + 24, 0, h.z + 8);
}

/** A wrapped present: paper with a pattern, ribbon and a bow. */
function present(b: Build, ctx: Ctx, w: number, hh: number, d: number, paper: string, paper2: string, ribbon: string, pattern: number): void {
  const p1 = new THREE.Color(paper);
  const p2 = new THREE.Color(paper2);
  const seg = new THREE.BoxGeometry(w, hh, d, 16, 12, 16);
  seg.translate(0, hh / 2, 0);
  const s = Math.min(w, hh, d);
  b.add(
    ctx.mats.get('gloss'),
    box(w, hh, d, s * 0.05).translate(0, hh / 2, 0),
    paper,
  );
  seg.dispose();
  // the pattern lies on the paper as thin bands or dots
  const mat = ctx.mats.get('matte');
  if (pattern === 0) {
    for (let i = 1; i < 6; i++) b.add(mat, box(w + 0.06, hh * 0.05, d + 0.06, 0.01, 1), `#${p2.getHexString()}`, [0, (i / 6) * hh, 0]);
  } else if (pattern === 1) {
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const y = ((i * 0.37) % 1) * hh * 0.86 + hh * 0.07;
      const f = i % 4;
      const u = ((i * 0.618) % 1) - 0.5;
      const at: V3 = f === 0 ? [u * w * 0.9, y, d / 2] : f === 1 ? [w / 2, y, u * d * 0.9] : f === 2 ? [u * w * 0.9, hh, (((a * 0.31) % 1) - 0.5) * d * 0.9] : [-w / 2, y, u * d * 0.9];
      b.add(mat, ball(s * 0.055, 8, 6), `#${p2.getHexString()}`, at, [0, 0, 0], [f === 0 || f === 2 ? 1 : 0.15, f === 2 ? 0.15 : 1, f === 0 ? 0.15 : 1]);
    }
  } else {
    for (let i = 1; i < 6; i++) b.add(mat, box(w * 0.05, hh + 0.06, d + 0.06, 0.01, 1), `#${p2.getHexString()}`, [(i / 6 - 0.5) * w, hh / 2, 0]);
  }
  void p1;
  const satin = ctx.mats.get('gloss');
  b.add(satin, box(w * 0.13, hh + 0.24, d + 0.24, 0.05, 1), ribbon, [0, hh / 2, 0]);
  b.add(satin, box(w + 0.24, hh + 0.24, d * 0.13, 0.05, 1), ribbon, [0, hh / 2, 0]);
  for (const k of [-1, 1]) {
    b.add(satin, ring(s * 0.17, s * 0.05, 20, 8), ribbon, [k * s * 0.17, hh + s * 0.14, 0], [0, 0, k * 0.5], [1, 0.75, 2.2]);
    b.add(satin, box(s * 0.36, s * 0.03, s * 0.12, 0.02, 1), ribbon, [k * s * 0.24, hh + s * 0.05, s * 0.14], [0, -k * 0.7, -k * 0.12]);
  }
  b.add(satin, ball(s * 0.07, 12, 8), ribbon, [0, hh + s * 0.12, 0]);
}

const PAPERS: [string, string, string][] = [
  ['#c8242f', '#ffd9a0', '#ffd45a'],
  ['#1f6f5c', '#ffffff', '#e5323f'],
  ['#2a4f9e', '#ffd45a', '#ffffff'],
  ['#f4eee0', '#c8242f', '#c8242f'],
  ['#6a3fa0', '#ffb3e0', '#ffd45a'],
  ['#e28a2b', '#fff2d8', '#1f6f5c'],
];

function presents(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const { rng } = ctx;
  const b = new Build();
  const spots: [number, number, number, number, number][] = [
    [0, 0, 13, 11, 12],
    [12.5, 3, 9, 7, 10],
    [-11.5, 4, 10, 8.5, 8],
    [3, 11, 8, 5, 8],
    [-4, 10.5, 6, 6, 6],
  ];
  spots.forEach(([x, z, w, hh, d], i) => {
    const [p, p2, r] = PAPERS[(i + Math.floor(rng.next() * 2) * 3) % PAPERS.length];
    b.at([x, 0, z], [0, rng.range(-0.5, 0.5), 0]);
    present(b, ctx, w, hh, d, p, p2, r, i % 3);
  });
  b.at([1, 11, 0], [0, 0.6, 0]);
  present(b, ctx, 8, 6, 8, PAPERS[3][0], PAPERS[3][1], PAPERS[3][2], 1);
  b.into(g);
  ctx.solid(h.x, h.z + 3, 14 * (h.scale ?? 1), 12);
  ctx.spot(h.x + 14, 0, h.z + 12);
}

function fireplace(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const b = new Build();
  const white = ctx.mats.get('plaster', 3);
  const stone = ctx.mats.get('stone', 3);
  const dark = ctx.mats.get('stone', 2);
  b.add(white, box(13, 40, 14, 1), '#efe7da', [-24, 20, 0]);
  b.add(white, box(13, 40, 14, 1), '#efe7da', [24, 20, 0]);
  b.add(white, box(61, 12, 14, 1), '#efe7da', [0, 41, 0]);
  b.add(white, box(68, 3, 19, 1), '#f7f1e6', [0, 48.5, 1]);
  b.add(white, box(48, 60, 12, 1), '#e9e0d2', [0, 80, -3]);
  b.add(stone, box(74, 2.4, 26, 0.8), '#6d6a68', [0, 1.2, 9]);
  b.add(dark, box(37, 34, 1, 0.2), fade('#0c0604', '#2a1408', 0, 34), [0, 18, -6.4]);
  for (const s of [-1, 1]) b.add(dark, box(1, 34, 13, 0.2), '#241006', [s * 18, 18, 0], [0, s * 0.2, 0]);
  // logs on an iron grate
  const bark = ctx.mats.get('bark', 1.6);
  for (const [x, y, z, r, a] of [[-4, 4.6, 1, 2.1, 0.2], [4, 4.6, -1, 2.3, -0.15], [0, 8, 0, 2, 0.5]] as const) b.add(bark, cyl(r, r * 0.92, 22, 14), fade('#1a0c06', '#5a3520', 3, 10), [x, y, z], [0, a, Math.PI / 2]);
  const iron = ctx.mats.get('metal', 1);
  for (let i = -3; i <= 3; i++) b.add(iron, box(0.6, 0.6, 9, 0.2), '#2a2a2e', [i * 3.4, 3, 0.5]);
  // stockings, candles and a clock on the mantelpiece
  const knit = ctx.mats.get('knit', 1.4);
  for (const [x, c] of [[-22, '#c8242f'], [-12, '#2f7a57'], [12, '#c8242f'], [22, '#3a5fa8']] as const) {
    b.add(knit, cyl(1.9, 2.4, 9, 16), c, [x, 41, 8.6]);
    b.add(knit, ball(2.2, 16, 12), c, [x + 1.4, 36, 9.4], [0, 0, 0], [1.5, 0.95, 1]);
    b.add(ctx.mats.get('cloth', 1), cyl(2.7, 2.7, 2, 16), '#fffaf0', [x, 46, 8.6]);
  }
  const wax = ctx.mats.get('wax');
  for (const [x, hh] of [[-28, 8], [-24, 5.5], [27, 7]] as const) {
    b.add(wax, cyl(1.2, 1.2, hh, 14), '#f7ecd4', [x, 50 + hh / 2, 1]);
    const f = flame(1.5, 3.4, { calm: 1, power: 3 });
    f.position.set(x, 50 + hh, 1);
    g.add(f);
  }
  b.into(g);
  const f1 = flame(24, 24, { power: 1.9 });
  f1.position.set(0, 6, 2);
  const f2 = flame(15, 17, { power: 2.4 });
  f2.position.set(-5, 6, 4);
  const f3 = flame(13, 15, { power: 2.4 });
  f3.position.set(6, 6, 4.4);
  g.add(f1, f2, f3);
  const embers = new THREE.Mesh(new THREE.PlaneGeometry(30, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff5a14').multiplyScalar(1.6), toneMapped: false }));
  embers.rotation.x = -Math.PI / 2;
  embers.position.set(0, 2.6, 0.5);
  embers.userData.noShadow = true;
  g.add(embers);
  const l = new THREE.PointLight('#ff8a3a', 900, 130, 1.7);
  l.position.copy(g.localToWorld(new THREE.Vector3(0, 13, 16)));
  ctx.light(l);
  ctx.animate((_dt, t) => {
    flameClock(t);
    l.intensity = 850 + Math.sin(t * 11) * 130 + Math.sin(t * 6.3) * 160 + Math.sin(t * 23) * 60;
  });
  solidBox(ctx, h, 32, 9, 50);
}

function floorLamp(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const b = new Build();
  const gold = ctx.mats.get('gold');
  b.add(gold, lathe([[0, 0], [7, 0], [7.2, 0.6], [6, 1.4], [1.2, 2.2], [0.7, 4]], 36), '#d9a441');
  b.add(gold, cyl(0.6, 0.6, 58, 12), '#d9a441', [0, 31, 0]);
  b.into(g);
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 11, 13, 40, 1, true),
    new THREE.MeshStandardMaterial({ color: '#f7dcae', emissive: '#ffb050', emissiveIntensity: 1.1, side: THREE.DoubleSide, roughness: 0.9 }),
  );
  shade.position.y = 60;
  shade.userData.noCast = true;
  g.add(shade);
  const gl = glow('#ffc980', 60, 0.28);
  gl.position.y = 58;
  g.add(gl);
  const l = new THREE.PointLight('#ffc27a', 1000, 190, 1.7);
  l.position.set(h.x, 50, h.z);
  ctx.light(l);
  ctx.solid(h.x, h.z, 7, 50);
}

/** The slide the evening began with – it's still on. */
function slideTex(): THREE.CanvasTexture {
  return canvasTex(960, 540, (c, w, hh) => {
    c.fillStyle = '#e9e9ec';
    c.fillRect(0, 0, w, hh);
    c.fillStyle = '#3c5a86';
    c.fillRect(0, 0, w, 90);
    c.fillStyle = '#ffffff';
    c.font = `600 46px ${FONT_FUN}`;
    c.fillText('Nytårsquiz 2023', 40, 62);
    c.fillStyle = '#444a55';
    c.font = `500 38px ${FONT_FUN}`;
    ['•  Hvem er med?', '•  Regler', '•  Flere regler', '•  Pause (15 min.)'].forEach((s, i) => c.fillText(s, 70, 180 + i * 74));
    c.fillStyle = '#9aa0ad';
    c.font = `400 26px ${FONT_FUN}`;
    c.fillText('Side 1 af 64', w - 200, hh - 28);
  });
}

function tv(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const b = new Build();
  const wood = ctx.mats.get('varnish', 3);
  b.add(wood, box(66, 13, 18, 0.6), '#7a4a26', [0, 8.5, 0]);
  b.add(wood, box(68, 1.2, 19, 0.4), '#8f5a30', [0, 15.4, 0]);
  for (const x of [-16.5, 16.5]) b.add(wood, box(31, 10.5, 0.8, 0.3), '#8f5a30', [x, 8.6, 9]);
  for (const x of [-3, 3]) b.add(ctx.mats.get('gold'), ball(0.8, 12, 8), '#d9a441', [x, 8.6, 9.8]);
  const black = ctx.mats.get('gloss');
  b.add(black, box(52, 30.5, 1.8, 0.6), '#0c0c10', [0, 33.5, -2]);
  b.add(black, box(20, 0.8, 8, 0.3), '#0c0c10', [0, 16.4, -1]);
  b.add(black, box(3, 3, 1.4, 0.3), '#0c0c10', [0, 17.8, -2]);
  b.into(g);
  const sc = new THREE.Mesh(new THREE.PlaneGeometry(50, 28.2), new THREE.MeshBasicMaterial({ map: slideTex(), toneMapped: false, color: '#8d97ab' }));
  sc.position.set(0, 33.6, -1.04);
  g.add(sc);
  const l = new THREE.PointLight('#b9cdf5', 420, 90, 1.7);
  l.position.copy(g.localToWorld(new THREE.Vector3(0, 32, 14)));
  ctx.light(l);
  solidBox(ctx, h, 33, 10, 46);
}

/** The big window with the garden and the fireworks behind it, in a wall. */
function windowWall(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const W = 460;
  const T = 130;
  const paper = canvasTex(256, 256, (c, w, hh) => {
    c.fillStyle = '#4a5a4e';
    c.fillRect(0, 0, w, hh);
    c.strokeStyle = 'rgba(220,205,160,0.22)';
    c.lineWidth = 3;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const x = 64 + i * 128;
      const y = 64 + j * 128 + (i ? 64 : 0);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        c.beginPath();
        c.ellipse(x + Math.cos(a) * 22, y + Math.sin(a) * 22, 20, 9, a, 0, Math.PI * 2);
        c.stroke();
      }
    }
  }, { repeat: [W / 26, T / 26] });
  const wall = new THREE.MeshStandardMaterial({ map: paper, roughness: 0.95 });
  // the wall around the hole: x −58 … 58, y 6 … 92
  const [x0, x1, y0, y1] = [-58, 58, 5, 94];
  const s = new THREE.Shape();
  s.moveTo(-W / 2, 0);
  s.lineTo(W / 2, 0);
  s.lineTo(W / 2, T);
  s.lineTo(-W / 2, T);
  const hole = new THREE.Path();
  hole.moveTo(x0, y0);
  hole.lineTo(x0, y1);
  hole.lineTo(x1, y1);
  hole.lineTo(x1, y0);
  s.holes.push(hole);
  const wg = new THREE.ShapeGeometry(s);
  const uv = wg.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / W + 0.5, uv.getY(i) / T);
  const wm = new THREE.Mesh(wg, wall);
  wm.userData.noCast = true;
  g.add(wm);
  const b = new Build();
  const paint = ctx.mats.get('plaster', 3);
  const bar = (w: number, hh: number, x: number, y: number, d = 4) => b.add(paint, box(w, hh, d, 0.6), '#f4efe6', [x, y, 0.8]);
  bar(x1 - x0 + 8, 5, 0, y1 + 1, 6);
  bar(x1 - x0 + 14, 3, 0, y0 - 1, 9);
  for (const x of [x0, 0, x1]) bar(x === 0 ? 5 : 5, y1 - y0, x, (y0 + y1) / 2, 5);
  for (const x of [x0 / 2, x1 / 2]) bar(1.6, y1 - y0, x, (y0 + y1) / 2, 2.4);
  for (const y of [y0 + (y1 - y0) * 0.33, y0 + (y1 - y0) * 0.67]) bar(x1 - x0, 1.6, 0, y, 2.4);
  b.add(paint, box(W, 5, 2.4, 0.6), '#f4efe6', [0, 2.5, 1]);
  // curtains, falling in folds
  const cloth = ctx.mats.get('cloth', 2.6);
  for (const k of [-1, 1]) {
    const cg = new THREE.PlaneGeometry(30, 104, 60, 14);
    const p = cg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 30 + 0.5;
      const v = p.getY(i) / 104 + 0.5;
      const gather = 1 - 0.45 * Math.exp(-Math.pow((v - 0.36) * 5, 2));
      p.setXYZ(i, (k > 0 ? u : u - 1) * 30 * gather * 1 + (k > 0 ? 0 : 0), p.getY(i), Math.sin(u * 26) * 1.8 * gather);
    }
    cg.computeVertexNormals();
    b.add(cloth, cg, fade('#6e1a22', '#8d2530', 0, 100), [k > 0 ? x1 - 6 : x0 + 6, 52, 6]);
  }
  b.add(ctx.mats.get('gold'), cyl(1, 1, 150, 12), '#d9a441', [0, 104, 6], [0, 0, Math.PI / 2]);
  for (const m of b.into(g)) if ((m.material as THREE.Material).name === 'cloth') (m.material as THREE.Material).side = THREE.DoubleSide;

  // outside: night, snow on the lawn, the neighbours' roofs
  const out = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 420),
    new THREE.MeshBasicMaterial({
      fog: false,
      toneMapped: false,
      map: canvasTex(1024, 512, (c, w, hh) => {
        const gr = c.createLinearGradient(0, 0, 0, hh);
        gr.addColorStop(0, '#04060f');
        gr.addColorStop(0.62, '#141b3a');
        gr.addColorStop(0.72, '#2a2c52');
        c.fillStyle = gr;
        c.fillRect(0, 0, w, hh);
        for (let i = 0; i < 240; i++) {
          c.fillStyle = `rgba(255,255,255,${Math.random() * 0.7})`;
          c.fillRect(Math.random() * w, Math.random() * hh * 0.6, 1.5, 1.5);
        }
        const H = hh * 0.74;
        for (let i = 0; i < 9; i++) {
          const x = 20 + i * 116 + (i % 2) * 24;
          const wd = 78 + (i % 3) * 18;
          const y = H - 26 - (i % 3) * 10;
          c.fillStyle = '#0c1024';
          c.fillRect(x, y, wd, 60);
          c.beginPath();
          c.moveTo(x - 8, y);
          c.lineTo(x + wd / 2, y - 34);
          c.lineTo(x + wd + 8, y);
          c.fill();
          c.strokeStyle = '#8f9cc8';
          c.lineWidth = 5;
          c.beginPath();
          c.moveTo(x - 8, y);
          c.lineTo(x + wd / 2, y - 34);
          c.lineTo(x + wd + 8, y);
          c.stroke();
          c.fillStyle = '#ffc56a';
          for (let k = 0; k < 3; k++) if ((i + k) % 4) c.fillRect(x + 12 + k * 22, y + 10, 10, 13);
        }
        const sn = c.createLinearGradient(0, H, 0, hh);
        sn.addColorStop(0, '#5d6a9a');
        sn.addColorStop(1, '#8794c4');
        c.fillStyle = sn;
        c.beginPath();
        c.moveTo(0, H + 14);
        for (let x = 0; x <= w; x += 32) c.lineTo(x, H + 12 + Math.sin(x * 0.02) * 6);
        c.lineTo(w, hh);
        c.lineTo(0, hh);
        c.fill();
      }),
    }),
  );
  out.position.set(0, 110, -150);
  out.userData.noShadow = true;
  g.add(out);
  const fw = new FarFireworks(new THREE.Vector3(0, 105, -130), new THREE.Vector3(120, 45, 10), 34, 10);
  g.add(fw.points);
  // each rocket lights up the floor for a moment
  const flash = new THREE.PointLight('#ffffff', 0, 260, 1.2);
  flash.position.copy(g.localToWorld(new THREE.Vector3(0, 74, 44)));
  ctx.light(flash);
  fw.onBurst = (_p, c) => {
    flash.color.copy(c).lerp(new THREE.Color('#ffffff'), 0.25);
    flash.intensity = 420;
  };
  ctx.animate((dt) => {
    fw.update(dt);
    flash.intensity *= Math.exp(-dt * 2.6);
  });
  for (let i = -7; i <= 7; i++) ctx.solid(h.x + Math.cos(h.rot ?? 0) * i * 30, h.z - Math.sin(h.rot ?? 0) * i * 30, 16, 100);
}

function rug(ctx: Ctx, h: Hero): void {
  const tex = canvasTex(1024, 1024, (c, w) => {
    const r = w / 2;
    c.fillStyle = '#7d2338';
    c.fillRect(0, 0, w, w);
    const rings: [number, string][] = [[1, '#7d2338'], [0.94, '#d9a441'], [0.9, '#1f3f52'], [0.7, '#d9a441'], [0.67, '#8e2c44'], [0.42, '#e8d8b8'], [0.38, '#1f3f52'], [0.2, '#d9a441'], [0.16, '#7d2338']];
    for (const [k, col] of rings) {
      c.fillStyle = col;
      c.beginPath();
      c.arc(r, r, r * k, 0, Math.PI * 2);
      c.fill();
    }
    const petals = (n: number, k: number, a: number, b: number, col: string) => {
      c.fillStyle = col;
      for (let i = 0; i < n; i++) {
        const q = (i / n) * Math.PI * 2;
        c.beginPath();
        c.ellipse(r + Math.cos(q) * r * k, r + Math.sin(q) * r * k, a, b, q, 0, Math.PI * 2);
        c.fill();
      }
    };
    petals(24, 0.8, 34, 13, '#e8d8b8');
    petals(24, 0.8, 18, 6, '#b8324a');
    petals(12, 0.54, 44, 18, '#d9a441');
    petals(12, 0.54, 24, 9, '#1f3f52');
    petals(8, 0.28, 28, 12, '#e8d8b8');
  });
  tex.anisotropy = 16;
  const R = h.scale ?? 60;
  const mat = ctx.mats.dress(new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }), { grain: 'knit', size: 1.1, bump: 1.6, tint: 0.5 });
  const g = new THREE.CylinderGeometry(R, R + 0.3, 0.5, 96);
  const m = new THREE.Mesh(g, mat);
  m.position.set(h.x, (h.y ?? 0) + 0.2, h.z);
  m.rotation.y = h.rot ?? 0;
  ctx.add(m);
  // fringes
  const f = new Build();
  f.add(ctx.mats.get('cloth', 1), new THREE.BoxGeometry(0.22, 0.1, 2.2).translate(0, 0, 1.1), '#e8d8b8');
  const n = Math.round(R * 7);
  ctx.add(f.many([...Array(n).keys()].map((i) => {
    const a = (i / n) * Math.PI * 2;
    return { x: h.x + Math.sin(a) * R, y: (h.y ?? 0) + 0.12, z: h.z + Math.cos(a) * R, rot: a + ctx.rng.range(-0.25, 0.25), scale: ctx.rng.range(0.8, 1.2) };
  }), ctx.rng));
}

/** The coffee table: things drive and walk underneath, between its legs. */
function table(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, { ...h, scale: 1 });
  const len = 40;
  const wid = h.scale ?? 30;
  const b = new Build();
  const wood = ctx.mats.get('varnish', 3);
  b.add(wood, box(len, 2, wid, 0.9), '#9a6234', [0, 17, 0]);
  b.add(wood, box(len - 5, 2.4, wid - 5, 0.4), '#7a4a26', [0, 15, 0]);
  for (const x of [-len / 2 + 2.6, len / 2 - 2.6]) for (const z of [-wid / 2 + 2.6, wid / 2 - 2.6]) {
    b.add(wood, turned([[0.9, 0], [1.2, 3], [1.7, 14]], 16), '#8f5a30', [x, 0, z]);
    const w = g.localToWorld(new THREE.Vector3(x, 0, z));
    ctx.solid(w.x, w.z, 1.8, 14);
  }
  // kransekage, and a bottle in its cooler
  const white = ctx.mats.get('gloss');
  b.add(white, lathe([[0, 0], [6.4, 0], [7.4, 0.8], [7.2, 1], [0, 0.5]], 32), '#fbfaf6', [-8, 18, 1]);
  const cake = ctx.mats.get('sugar', 1);
  for (let i = 0; i < 9; i++) {
    b.add(cake, ring(5.2 - i * 0.52, 0.85, 32, 10), '#e0a95a', [-8, 19.4 + i * 1.35, 1], [Math.PI / 2, 0, 0], [1, 1, 0.95]);
    for (let k = 0; k < 14 - i; k++) {
      const a = (k / (14 - i)) * Math.PI * 2;
      const r = 5.2 - i * 0.52 + 0.55;
      b.add(white, ball(0.24, 6, 5), '#ffffff', [-8 + Math.cos(a) * r, 19.6 + i * 1.35 + (k % 2) * 0.35, 1 + Math.sin(a) * r]);
    }
  }
  b.add(ctx.mats.get('metal', 1), lathe([[0, 0], [4, 0], [5, 8], [5.4, 8.4], [4.7, 8.4], [4.4, 7.6], [0, 7]], 28), '#d7dbe4', [9, 18, -3]);
  b.add(ctx.mats.get('gloss'), lathe([[1.9, 0], [2, 7], [1.7, 9], [0.75, 11.6], [0.75, 14]], 20), '#1d4a2c', [9.6, 20, -3], [0, 0, -0.22]);
  b.add(ctx.mats.get('gold'), lathe([[0.85, 0], [0.9, 3.4], [1.05, 3.6], [1, 4.8], [0, 5]], 16), '#ffcf5a', [11.9, 30.4, -3], [0, 0, -0.22]);
  b.into(g);
}

/** Wooden building blocks, stacked into a castle. */
function blocks(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const b = new Build();
  const wood = ctx.mats.get('wood', 1.4);
  const C = ['#d8433b', '#f0b83a', '#3f8f5f', '#3a78c0', '#e8c79a', '#d98a3a'];
  const cube = (x: number, y: number, z: number, w: number, hh: number, d: number, c: number, r = 0) => b.add(wood, box(w, hh, d, 0.22), C[c % C.length], [x, y + hh / 2, z], [0, r, 0]);
  for (const s of [-1, 1]) {
    cube(s * 8, 0, 0, 4.4, 4.4, 4.4, s > 0 ? 0 : 3, 0.06 * s);
    cube(s * 8, 4.4, 0, 4, 4, 4, s > 0 ? 1 : 2, -0.1);
    cube(s * 8.1, 8.4, 0.1, 3.7, 2.4, 3.7, 4, 0.14);
    b.add(wood, cone(3.1, 4.6, 24), s > 0 ? '#3a78c0' : '#d8433b', [s * 8.1, 13.1, 0.1]);
  }
  cube(-3.1, 0, 0, 2.4, 6, 3.6, 4);
  cube(3.1, 0, 0, 2.4, 6, 3.6, 4);
  cube(0, 6, 0, 10.6, 2, 3.6, 5);
  // the arch
  b.add(wood, plate((s) => {
    s.moveTo(-3.6, 0);
    s.lineTo(3.6, 0);
    s.lineTo(3.6, 0);
    s.absarc(0, 0, 3.6, 0, Math.PI, false);
  }, 3.2, 0.12), '#d8433b', [0, 8.1, 0]);
  cube(14.5, 0, 4, 3.4, 3.4, 3.4, 1, 0.5);
  cube(-13.5, 0, 5, 3.4, 3.4, 3.4, 2, -0.3);
  cube(-11.6, 0, 8.6, 2.8, 2.8, 2.8, 0, 0.8);
  b.add(wood, cyl(1.4, 1.4, 5.4, 20), '#f0b83a', [12, 1.4, 8.4], [0, 0.5, Math.PI / 2]);
  b.into(g);
  solidBox(ctx, h, 11, 3, 14);
}

/** A nutcracker standing guard. */
function nutcracker(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const b = new Build();
  const L = ctx.mats.get('gloss');
  const gold = ctx.mats.get('gold');
  const red = '#c4202c';
  const black = '#17171c';
  b.add(L, box(6, 1.2, 5, 0.3), '#1f6f5c', [0, 0.6, 0]);
  for (const s of [-1, 1]) {
    b.add(L, cyl(0.85, 0.9, 4.2, 16), black, [s * 1.05, 3.2, 0]);
    b.add(L, box(1.7, 0.9, 2.6, 0.35), black, [s * 1.05, 1.6, 0.4]);
    b.add(L, cyl(0.62, 0.62, 4.2, 14), red, [s * 2.75, 8, 0], [0, 0, s * 0.1]);
    b.add(L, ball(0.72, 14, 10), '#f3c9a0', [s * 2.95, 5.7, 0]);
    b.add(gold, dome(1.05, 1.3, 18, 8), '#ffcf5a', [s * 2.5, 9.9, 0]);
  }
  b.add(L, cyl(1.8, 2.1, 5, 24), red, [0, 7.7, 0]);
  b.add(gold, cyl(1.95, 1.95, 0.6, 24), '#ffcf5a', [0, 6.1, 0]);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) b.add(gold, ball(0.2, 8, 6), '#ffcf5a', [s * 0.75, 7 + i * 1.1, 1.95]);
  b.add(L, box(3.5, 3.4, 3.2, 1), '#f3c9a0', [0, 12, 0]);
  b.add(L, box(2.3, 0.7, 0.3, 0.1), '#ffffff', [0, 11.4, 1.6]);
  b.add(ctx.mats.get('cloth', 0.6), box(2.4, 2.2, 0.7, 0.3), '#ffffff', [0, 9.9, 1.6]);
  b.add(ctx.mats.get('cloth', 0.6), taper([[-1.5, 11.6, 1.7], [-0.6, 11.95, 1.9], [0, 12.05, 1.9], [0.6, 11.95, 1.9], [1.5, 11.6, 1.7]], [0.08, 0.26, 0.24, 0.26, 0.08], 10, 16), '#ffffff');
  for (const s of [-1, 1]) {
    b.add(L, ball(0.3, 12, 8), black, [s * 0.75, 12.8, 1.5]);
    b.add(L, ball(0.45, 12, 8), '#f29a90', [s * 1.3, 12.1, 1.35], [0, 0, 0], [1, 0.8, 0.4]);
  }
  b.add(L, ball(0.36, 12, 8), '#eda98a', [0, 12.35, 1.75]);
  b.add(L, cyl(1.8, 2.1, 3.2, 24), black, [0, 15.2, 0]);
  b.add(gold, cyl(1.9, 1.9, 0.5, 24), '#ffcf5a', [0, 13.9, 0]);
  b.add(gold, plate((s) => star(s, 0.85), 0.2, 0.05), '#ffcf5a', [0, 15.4, 2]);
  b.into(g);
  ctx.solid(h.x, h.z, 3.4 * (h.scale ?? 1), 16);
}

/** A little wooden train that runs in a circle. */
function train(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, { ...h, scale: 1 });
  const R = h.scale ?? 22;
  const wood = ctx.mats.get('wood', 1);
  const b = new Build();
  for (const [r, w, y, c] of [[R, 3.6, 0.35, '#d9b27a'], [R - 1.15, 0.5, 0.75, '#c89a60'], [R + 1.15, 0.5, 0.75, '#c89a60']] as const) {
    b.add(wood, new THREE.TorusGeometry(r, w / 2, 6, 120), c, [0, y, 0], [Math.PI / 2, 0, 0], [1, 1, (w > 1 ? 0.7 : 0.6) / w]);
  }
  b.into(g);
  const L = ctx.mats.get('gloss');
  const cars: THREE.Group[] = [];
  const wheel = (q: Build, x: number, z: number, r: number) => q.add(L, cyl(r, r, 0.4, 18), '#22222a', [x, r + 0.7, z], [0, 0, Math.PI / 2]);
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Group();
    const q = new Build();
    for (const x of [-1.2, 1.2]) for (const z of [-1.3, 1.3]) wheel(q, x, z, 0.62);
    if (i === 0) {
      q.add(L, box(2.2, 0.6, 4.8, 0.2), '#1f1f26', [0, 1.5, 0]);
      q.add(L, cyl(1.05, 1.05, 3, 24), '#d8433b', [0, 2.8, 0.7], [Math.PI / 2, 0, 0]);
      q.add(ctx.mats.get('gold'), cyl(1.12, 1.12, 0.3, 24), '#ffcf5a', [0, 2.8, 2.2], [Math.PI / 2, 0, 0]);
      q.add(L, box(2.3, 2.6, 1.8, 0.25), '#3a78c0', [0, 3, -1.5]);
      q.add(L, box(2.8, 0.35, 2.3, 0.15), '#d8433b', [0, 4.5, -1.5]);
      q.add(L, turned([[0.35, 0], [0.35, 1], [0.6, 1.6], [0.6, 1.8], [0, 1.8]], 18), '#f0b83a', [0, 3.6, 1.6]);
    } else {
      const col = ['#3f8f5f', '#f0b83a', '#3a78c0'][i - 1];
      q.add(L, box(2.3, 1.3, 4.2, 0.25), col, [0, 2, 0]);
      for (let k = 0; k < 3; k++) q.add(ctx.mats.get('gloss'), ball(0.8, 14, 10), ['#d8433b', '#f0b83a', '#e8e4da'][(k + i) % 3], [0, 2.9, -1.3 + k * 1.3]);
    }
    q.into(c);
    g.add(c);
    cars.push(c);
  }
  const smoke = [...Array(5).keys()].map(() => {
    const s = glow('#ffffff', 1.6, 0.18);
    g.add(s);
    return s;
  });
  ctx.animate((_dt, t) => {
    const a = t * 0.42;
    cars.forEach((c, i) => {
      const q = a - (i * 5) / R;
      c.position.set(Math.sin(q) * R, 0.2 + Math.abs(Math.sin(t * 9 + i)) * 0.05, Math.cos(q) * R);
      c.rotation.y = q + Math.PI / 2;
    });
    smoke.forEach((s, i) => {
      const k = (t * 0.7 + i / 5) % 1;
      const q = a + 1.6 / R - k * 0.12;
      s.position.set(Math.sin(q) * R, 5.4 + k * 4, Math.cos(q) * R);
      s.scale.setScalar(1 + k * 3);
      s.material.opacity = 0.22 * (1 - k);
    });
  });
}

/** THE tiger-skin rug: mind the head. "The same procedure as every year!" */
function tiger(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  g.add(tigerRug().root);
  ctx.solid(h.x, h.z, 1.8 * (h.scale ?? 1), 2.4);
}

let tigerGeo: { rug: THREE.BufferGeometry; head: THREE.BufferGeometry } | null = null;
/** The rug on its own (its head is at the origin and looks towards +z). */
export function tigerRug(): { root: THREE.Group; head: THREE.Group } {
  const O = '#e08a2e';
  const D = '#2a1508';
  const W = '#fff3df';
  if (!tigerGeo) {
    const dark = new THREE.Color(D);
    const white = new THREE.Color(W);
    const sm = THREE.MathUtils.smoothstep;
    const r = new Clay([-9, -0.5, -21], [9, 1.2, 2.6], 0.2);
    r.egg([0, 0, -7.5], [3.7, 0.42, 7.6], O, 0);
    r.egg([0, 0, -2], [2.7, 0.42, 2.8], O, 0.8);
    for (const s of [-1, 1]) {
      r.limb([s * 2, 0, -3.2], [s * 6.6, 0, -0.6], 1.35, 1.1, O, 0.8);
      r.limb([s * 2.2, 0, -12], [s * 6.6, 0, -14.8], 1.5, 1.1, O, 0.8);
      r.ball(s * 6.9, 0, -0.5, 1.25, W, 0.3);
      r.ball(s * 6.9, 0, -14.9, 1.25, W, 0.3);
    }
    r.limb([0, 0, -14], [1.2, 0, -20], 0.75, 0.6, O, 0.6);
    // flat as a rug, and on the floor
    r.warp((d, _x, y) => Math.max(d, Math.abs(y - 0.14) - 0.24));
    r.tint((c, x, y, z) => {
      const rim = Math.abs(x) - 2.9 + Math.abs(z + 7.5) * 0.02;
      if (Math.abs(x) < 4) c.lerp(white, sm(rim, 0.1, 0.8) * 0.7);
      const w = Math.sin(z * 2.5 + Math.abs(x) * 1.1 + Math.sin(x * 2.1 + z) * 0.7);
      c.lerp(dark, sm(w, 0.4, 0.72) * sm(Math.abs(x), 0.15, 0.6) * 0.95);
      void y;
    });
    const k = new Clay([-2.6, -0.3, -2.4], [2.6, 3.9, 2.9], 0.085);
    k.egg([0, 1.5, -0.2], [1.75, 1.45, 1.6], O, 0);
    for (const s of [-1, 1]) {
      k.egg([s * 1.05, 1.05, 0.3], [0.95, 0.85, 0.9], W, 0.4);
      k.ball(s * 1.25, 2.8, -0.35, 0.52, O, 0.2, 0.6);
      k.scoop([s * 1.27, 2.85, 0.05], [0.3, 0.32, 0.25], W, 0.08);
      k.egg([s * 0.42, 0.98, 1.38], [0.56, 0.45, 0.5], W, 0.22, [0, 0, 0], 0.4);
      k.scoop([s * 0.72, 1.85, 1.22], [0.42, 0.36, 0.36], null, 0.12);
    }
    // the open mouth
    k.egg([0, 0.35, 0.95], [0.75, 0.32, 0.95], W, 0.25, [0, 0, 0], 0.4);
    k.scoop([0, 0.62, 1.55], [0.55, 0.26, 0.75], '#8d2a34', 0.08);
    k.egg([0, 1.32, 1.78], [0.3, 0.2, 0.18], '#e58a8a', 0.06, [0, 0, 0], 0);
    k.dab([0, 1.75, 1.2], [0.4, 0.6, 0.6], O, 0.4, 0.4);
    k.tint((c, x, y, z) => {
      if (y < 0.75) return;
      const top = sm(y, 1.9, 2.5);
      c.lerp(dark, top * sm(Math.sin(Math.abs(x) * 7 + z * 2.2), 0.4, 0.75) * 0.9);
      c.lerp(dark, sm(Math.abs(x), 1.15, 1.5) * sm(Math.sin(y * 7.5 + z), 0.42, 0.75) * 0.9);
    });
    for (const s of [-1, 1]) k.dab([s * 0.72, 1.85, 1.25], [0.5, 0.44, 0.4], '#1c0d05', 0.1, 0);
    k.warp((d, _x, y) => Math.max(d, 0.02 - y));
    tigerGeo = { rug: r.skin(), head: k.skin() };
  }
  const root = new THREE.Group();
  root.add(new Fur(tigerGeo.rug, { length: 0.32, density: 11, droop: new THREE.Vector3(0, -0.3, -0.5), clumps: 0.4, rim: '#ffd9a8' }).root);
  const head = new THREE.Group();
  head.add(new Fur(tigerGeo.head, { length: 0.26, density: 14, droop: new THREE.Vector3(0, -0.4, -0.2), clumps: 0.4, rim: '#ffd9a8' }).root);
  const eye = new THREE.MeshPhysicalMaterial({ color: '#d9a21a', roughness: 0.15, clearcoat: 1, emissive: '#5a3a00', emissiveIntensity: 0.6 });
  const pupil = new THREE.MeshStandardMaterial({ color: '#0a0504', roughness: 0.2 });
  const tooth = new THREE.MeshStandardMaterial({ color: '#fffbea', roughness: 0.3 });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14), eye);
    e.position.set(s * 0.72, 1.85, 1.08);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), pupil);
    p.position.set(s * 0.66, 1.86, 1.36);
    p.scale.set(1, 1, 0.5);
    head.add(e, p);
    for (const [y, up] of [[0.86, -1], [0.5, 1]] as const) {
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.1, up < 0 ? 0.42 : 0.3, 10), tooth);
      t.position.set(s * (up < 0 ? 0.34 : 0.28), y, 1.72);
      t.rotation.x = up < 0 ? Math.PI : 0;
      head.add(t);
    }
  }
  root.add(head);
  return { root, head };
}

function cat(ctx: Ctx, h: Hero): void {
  const c = new Cat();
  c.root.position.set(h.x, h.y ?? 0, h.z);
  c.root.rotation.y = h.rot ?? 0;
  c.root.scale.setScalar(h.scale ?? 1);
  c.reach *= h.scale ?? 1;
  ctx.resident(c);
  ctx.solid(h.x, h.z - 9, 9, 10);
}

const stage: Stage = {
  heroes: [
    { kind: 'cat', x: 0, z: -15.6, scale: 0.84 },
    { kind: 'sofa', x: 4, z: -62 },
    { kind: 'tree', x: -50, z: -48 },
    { kind: 'train', x: -50, z: -48, scale: 25 },
    { kind: 'presents', x: -30, z: -24, rot: 0.3 },
    { kind: 'fireplace', x: 74, z: -46, rot: -0.75 },
    { kind: 'blocks', x: 25, z: -21, rot: -0.25 },
    { kind: 'nutcracker', x: -18.5, z: -13, rot: 0.35 },
    { kind: 'nutcracker', x: 37, z: -30, rot: -0.4 },
    { kind: 'lamp', x: 52, z: -72 },
    { kind: 'window', x: 0, z: -104 },
    { kind: 'tv', x: -112, z: -20, rot: 1.35 },
    // (sunk into the floor: what stands on this stage stands at height 0, and the rug is half a unit thick)
    { kind: 'rug', x: 0, z: -2, y: -0.43, scale: 40 },
  ],
  tour: [
    shot([-86, 34, 26], [-40, 28, -60], 52),
    shot([-34, 26, 34], [-20, 20, -60], 50),
    shot([16, 15, 24], [16, 12, -46], 48),
    shot([15, 7, 6], [0, 6, -18], 42),
  ],
};

export const STUE: WorldDef = {
  theme,
  get land() {
    return landLight();
  },
  height: () => 0,
  ground(mats) {
    const t = parquet();
    const m = mats.dress(new THREE.MeshPhysicalMaterial({ map: t, vertexColors: true, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.22 }), { grain: 'plaster', size: 2.6, world: true, bump: 0.22, tint: 0.22, shine: 0.5 });
    // the pattern lies on the floor itself (the grid of the ground isn't even)
    const inner = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => {
      inner.call(m, s, r);
      s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = position.xz / 48.0;');
    };
    const key = m.customProgramCacheKey();
    m.customProgramCacheKey = () => `${key}|floor`;
    return m;
  },
  build(ctx) {
    if (!ctx.stage && isRoom(ctx)) return finishRoom(ctx);
    const { rng } = ctx;
    // what a New Year's Eve leaves on a floor: confetti, streamers, corks and party hats
    const bits = new Build();
    bits.add(ctx.mats.get('matte'), new THREE.CircleGeometry(0.28, 10).rotateX(-Math.PI / 2), '#ffffff');
    const n = Math.round((ctx.stage ? 420 : 900) * ctx.density);
    const cols = ['#ff4d6d', '#ffd23f', '#3ddcff', '#7dff6a', '#c77dff', '#ffffff', '#ff9e3d'];
    const E = ctx.stage ? 46 : ctx.extent;
    ctx.add(
      bits.many(
        [...Array(n).keys()].map(() => ({ x: rng.range(-E, E), y: 0.03 + rng.next() * 0.02, z: rng.range(-E, E), rot: rng.range(0, 6), scale: rng.range(0.6, 1.3), tilt: rng.range(0, 0.12) })).filter((p) => !ctx.stage || Math.abs(p.x) > 15 || Math.abs(p.z) > 9),
        rng,
        cols,
      ),
    );
    if (ctx.stage) return;

    // a whole room to walk around in: toys and presents all over the floor
    const wood = ctx.mats.get('wood', 1.2);
    for (const [k, c] of ['#d8433b', '#f0b83a', '#3f8f5f', '#3a78c0'].entries()) {
      const b = new Build();
      if (k % 2) b.add(wood, box(3.6, 3.6, 3.6, 0.25), c, [0, 1.8, 0]);
      else b.add(wood, cyl(1.7, 1.7, 4.4, 24), c, [0, 2.2, 0]);
      ctx.add(b.many(ctx.place(7, 2.6, { scale: [0.7, 1.7], spot: true, height: 3.6 }), rng));
    }
    for (let k = 0; k < 4; k++) {
      const b = new Build();
      const [p, p2, r] = PAPERS[k];
      present(b, ctx, 7, 5.6, 7, p, p2, r, k % 3);
      ctx.add(b.many(ctx.place(4, 5, { scale: [0.7, 1.5], spot: true, height: 6 }), rng));
    }
    const hat = new Build();
    const HAT = ['#ff4d6d', '#ffd23f', '#3a78c0'];
    hat.add(ctx.mats.get('gloss'), cone(2.4, 6, 28), stripes(HAT, 0.9, 'y'), [0, 3, 0]);
    hat.add(ctx.mats.get('cloth', 0.6), ball(0.8, 12, 9), '#ffffff', [0, 6.1, 0]);
    ctx.add(hat.many(ctx.place(8, 2.6, { scale: [0.8, 1.3], spot: true, height: 6 }), rng));
  },
  heroes: { sofa, armchair, tree: xmasTree, presents, fireplace, lamp: floorLamp, tv, window: windowWall, rug, table, blocks, nutcracker, train, tiger, cat, ...LAND_HEROES },
  stage,
};
