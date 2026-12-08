import * as THREE from 'three';
import type { WorldId } from '../content/questions.ts';
import { FONT_FUN, textCanvas } from '../engine/textures.ts';
import { glowTexture } from '../spectacle/common.ts';
import { Rng, Scatter, at, canvasTex, hexRgb, instance, lathe, merge, speckleTex, stripeTex, tube, type Part, type Placement } from './kit.ts';
import type { Theme } from './worlds.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Scenery for the five worlds. Everything is made of simple shapes and
//  canvas textures, instanced so that hundreds of trees/candies/rocks cost a
//  handful of draw calls.
// ─────────────────────────────────────────────────────────────────────────────

/** A landmark at a fixed place (chosen by the game, e.g. next to the track). */
export interface Hero {
  kind: string;
  x: number;
  z: number;
  rot?: number;
  scale?: number;
  /** Space it needs (keeps other scenery away). */
  r?: number;
  /** Height to stand on (default: the ground). */
  y?: number;
}

export interface PlaceOpts {
  gap?: number;
  scale?: [number, number];
  zone?: (x: number, z: number) => boolean;
  y?: number | ((x: number, z: number) => number);
  lift?: number;
  tilt?: number;
  /** Counts as an obstacle for walking (default true). */
  solid?: boolean;
  /** Something could hide next to it. */
  spot?: boolean;
  height?: number;
}

export interface Ctx {
  root: THREE.Group;
  rng: Rng;
  scatter: Scatter;
  extent: number;
  heightAt(x: number, z: number): number;
  heroes: Hero[];
  craters: { x: number; z: number; r: number }[];
  theme: Theme;
  place(n: number, r: number, o?: PlaceOpts): Placement[];
  add(obj: THREE.Object3D): void;
  animate(fn: (dt: number, t: number) => void): void;
  solid(x: number, z: number, r: number, h?: number): void;
  spot(x: number, y: number, z: number): void;
  light(l: THREE.Light): void;
}

interface WorldProps {
  groundMaterial(): THREE.MeshStandardMaterial;
  build(ctx: Ctx): void;
}

// ───────────────────────────── shared helpers ─────────────────────────────

function std(color: string, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...o });
}

function glowMat(color: string, opacity = 1): THREE.SpriteMaterial {
  return new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
}

function glow(color: string, size: number, opacity = 1): THREE.Sprite {
  const s = new THREE.Sprite(glowMat(color, opacity));
  s.scale.setScalar(size);
  return s;
}

/** A group positioned on a hero spot. */
function heroGroup(ctx: Ctx, h: Hero): THREE.Group {
  const g = new THREE.Group();
  g.position.set(h.x, h.y ?? ctx.heightAt(h.x, h.z), h.z);
  g.rotation.y = h.rot ?? 0;
  g.scale.setScalar(h.scale ?? 1);
  ctx.add(g);
  return g;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, parent?: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  parent?.add(m);
  return m;
}

/** A noisy rock (icosahedron with pushed vertices). */
function rockGeo(rng: Rng, r = 1, detail = 1, flat = 0.75): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const seed = rng.range(0, 100);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + Math.sin(v.x * 3.1 + seed) * 0.12 + Math.cos(v.z * 2.7 + seed * 1.3) * 0.12 + Math.sin(v.y * 4.3 + seed * 0.7) * 0.08;
    v.multiplyScalar(k);
    v.y *= flat;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Spiral lollipop texture. */
function spiralTex(colors: string[]): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    const cols = colors.map(hexRgb);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dx = x / w - 0.5;
        const dy = y / h - 0.5;
        const r = Math.hypot(dx, dy) * 2;
        const a = Math.atan2(dy, dx) / (Math.PI * 2) + 0.5;
        const k = Math.floor((a * 2 + r * 3.2) * cols.length) % cols.length;
        const c = cols[(k + cols.length) % cols.length];
        const edge = r > 0.96 ? 0.82 : 1;
        const i = (y * w + x) * 4;
        img.data[i] = c[0] * edge;
        img.data[i + 1] = c[1] * edge;
        img.data[i + 2] = c[2] * edge;
        img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
  });
}

/** White dots on a colour (mushroom caps, sprinkles …). */
function dotsTex(base: string, dot: string, n: number, rmin: number, rmax: number): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = dot;
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h * 0.75, rmin + Math.random() * (rmax - rmin), 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function textTex(text: string, o: Parameters<typeof textCanvas>[1] = {}): THREE.CanvasTexture {
  const c = textCanvas(text, o);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Dannebrog. */
function flagTex(): THREE.CanvasTexture {
  return canvasTex(185, 140, (ctx) => {
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(0, 0, 185, 140);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(60, 0, 20, 140);
    ctx.fillRect(0, 60, 185, 20);
  });
}

/** Cloud of soft puffs (merged spheres). */
function puffGeo(rng: Rng, n: number, spread: number, r: [number, number]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const s = rng.range(r[0], r[1]);
    parts.push(at(new THREE.IcosahedronGeometry(s, 2), rng.range(-spread, spread), rng.range(-spread * 0.25, spread * 0.3) + s * 0.4, rng.range(-spread * 0.5, spread * 0.5)));
  }
  return merge(...parts);
}

// ═════════════════════════════ SLIKLAND ═════════════════════════════

const slik: WorldProps = {
  groundMaterial() {
    const tex = canvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#9fe9c8';
        ctx.fillRect(0, 0, w, h);
        const cols = ['#ff4d8d', '#ffd23f', '#3ddcff', '#a66bff', '#ffffff', '#ff9f1c'];
        for (let i = 0; i < 260; i++) {
          ctx.save();
          ctx.translate(Math.random() * w, Math.random() * h);
          ctx.rotate(Math.random() * Math.PI);
          ctx.fillStyle = cols[i % cols.length];
          ctx.beginPath();
          ctx.roundRect(-5, -1.6, 10, 3.2, 1.6);
          ctx.fill();
          ctx.restore();
        }
      },
      { repeat: [70, 70] },
    );
    return std('#ffffff', { map: tex, roughness: 0.85 });
  },

  build(ctx) {
    const { rng } = ctx;
    const white = std('#ffffff', { roughness: 0.35 });

    // lollipops in three flavours
    for (const colors of [['#ff3d7f', '#ffffff'], ['#ffd23f', '#ff7a1a', '#ffffff'], ['#7a5cff', '#3ddcff', '#ffffff']]) {
      const candy = std('#ffffff', { map: spiralTex(colors), roughness: 0.22, metalness: 0.05 });
      const disc = at(new THREE.CylinderGeometry(1.5, 1.5, 0.45, 40), 0, 5.2, 0, Math.PI / 2);
      ctx.add(instance([{ geo: at(new THREE.CylinderGeometry(0.11, 0.11, 5, 8), 0, 2.5, 0), mat: white }, { geo: disc, mat: candy }], ctx.place(9, 1.6, { scale: [1.3, 2.6], spot: true, height: 6.5 }), rng));
    }

    // candy canes
    const caneTex = stripeTex(['#ff2d55', '#ffffff'], 3, 'd');
    caneTex.wrapS = caneTex.wrapT = THREE.RepeatWrapping;
    caneTex.repeat.set(14, 1);
    const cane = tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 4, 0), new THREE.Vector3(0, 6.2, 0), new THREE.Vector3(0.5, 7.3, 0), new THREE.Vector3(1.5, 7.6, 0), new THREE.Vector3(2.3, 7.0, 0), new THREE.Vector3(2.45, 6.1, 0)], 0.34, 64, 12);
    ctx.add(instance([{ geo: cane, mat: std('#ffffff', { map: caneTex, roughness: 0.25 }) }], ctx.place(22, 1.2, { scale: [0.9, 1.9], height: 7 }), rng));

    // gumdrops
    const sugar = speckleTex('#ffffff', [['#ffffff', 900], ['#f2f2f2', 600]], 128, 3);
    const drop = lathe([[1.0, 0], [1.04, 0.12], [0.98, 0.55], [0.8, 0.95], [0.5, 1.22], [0.18, 1.34], [0, 1.36]], 28);
    ctx.add(
      instance(
        [{ geo: drop, mat: std('#ffffff', { map: sugar, roughness: 0.42 }), colors: ['#ff3d6e', '#ffd23f', '#4ce07a', '#a66bff', '#ff9f1c', '#3ddcff'] }],
        ctx.place(46, 1.1, { scale: [1.0, 3.4], spot: true, height: 1.4 }),
        rng,
      ),
    );

    // cupcakes
    const wrapTex = stripeTex(['#ffffff', '#ff8fc2'], 10, 'v');
    const wrapper = lathe([[0.01, 0], [0.82, 0], [1.08, 1.05]], 32);
    const frosting = at(lathe([[1.12, 0], [1.18, 0.18], [1.0, 0.42], [0.86, 0.46], [0.92, 0.66], [0.66, 0.86], [0.72, 1.0], [0.42, 1.2], [0.22, 1.36], [0, 1.45]], 32), 0, 1.0, 0);
    const cherry = at(new THREE.SphereGeometry(0.3, 16, 12), 0, 2.6, 0);
    ctx.add(
      instance(
        [
          { geo: wrapper, mat: std('#ffffff', { map: wrapTex, roughness: 0.6 }) },
          { geo: frosting, mat: std('#ffffff', { roughness: 0.5 }), colors: ['#ffc2dd', '#fff4fb', '#c8f1ff', '#e6d0ff'] },
          { geo: cherry, mat: std('#e0102e', { roughness: 0.15, emissive: '#400008' }) },
        ],
        ctx.place(12, 1.2, { scale: [2.2, 4.2], spot: true, height: 2.8 }),
        rng,
      ),
    );

    // donuts (standing up, like wheels)
    const donutTex = canvasTex(256, 128, (c, w, h) => {
      c.fillStyle = '#d99a54';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ff7fb6';
      c.fillRect(0, h * 0.5, w, h * 0.5);
      const cols = ['#ffffff', '#ffd23f', '#3ddcff', '#4ce07a', '#a66bff'];
      for (let i = 0; i < 160; i++) {
        c.fillStyle = cols[i % cols.length];
        c.fillRect(Math.random() * w, h * 0.55 + Math.random() * h * 0.4, 4, 1.5);
      }
    });
    const donut = at(new THREE.TorusGeometry(1.0, 0.48, 18, 36), 0, 1.5, 0, 0, 0, 0);
    ctx.add(instance([{ geo: donut, mat: std('#ffffff', { map: donutTex, roughness: 0.55 }) }], ctx.place(12, 1.4, { scale: [1.4, 2.6], height: 3 }), rng));

    // cotton candy trees
    const puff = merge(
      at(new THREE.IcosahedronGeometry(1.5, 2), 0, 6.2, 0),
      at(new THREE.IcosahedronGeometry(1.1, 2), 1.0, 5.5, 0.4),
      at(new THREE.IcosahedronGeometry(1.0, 2), -0.9, 5.6, -0.3),
    );
    ctx.add(
      instance(
        [
          { geo: at(new THREE.CylinderGeometry(0.15, 0.2, 5.2, 8), 0, 2.6, 0), mat: std('#fff5e8', { roughness: 0.5 }) },
          { geo: puff, mat: std('#ffffff', { roughness: 0.95 }), colors: ['#ffb3d9', '#b3e5ff', '#e2c4ff', '#fff0a8'] },
        ],
        ctx.place(30, 1.6, { scale: [1.0, 2.2], spot: true, height: 7 }),
        rng,
      ),
    );

    // whipped-cream mountains around the edge
    const hill = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    const ring: Placement[] = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rng.range(-0.08, 0.08);
      const d = ctx.extent + rng.range(180, 280);
      const s = rng.range(40, 80);
      ring.push({ x: Math.cos(a) * d, y: 30, z: Math.sin(a) * d, rot: rng.range(0, 6), scale: s, sy: rng.range(0.6, 1.1) });
    }
    ctx.add(instance([{ geo: hill, mat: std('#ffffff', { roughness: 0.9 }), colors: ['#fff7fb', '#ffd9ec', '#d9f2ff', '#fff2cc'] }], ring, rng));

    // candy clouds drifting by
    const clouds = new THREE.Group();
    const cloudMat = std('#ffffff', { roughness: 1, emissive: '#ffe6f4', emissiveIntensity: 0.35 });
    for (let i = 0; i < 9; i++) {
      const m = mesh(puffGeo(rng, 6, 9, [3, 6]), cloudMat, clouds, rng.range(-260, 260), rng.range(55, 95), rng.range(-260, 260));
      m.scale.setScalar(rng.range(1, 1.8));
    }
    ctx.add(clouds);
    ctx.animate((dt) => {
      for (const c of clouds.children) {
        c.position.x += dt * 2.2;
        if (c.position.x > 320) c.position.x = -320;
      }
    });

    for (const h of ctx.heroes) {
      if (h.kind === 'cake') buildCake(ctx, h);
      else if (h.kind === 'rainbow') buildRainbow(ctx, h);
    }
  },
};

function buildCake(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const tiers: [number, number, string][] = [
    [10, 5, '#ffd1e6'],
    [7.2, 4.4, '#fff4fa'],
    [4.6, 3.8, '#c9efff'],
  ];
  let y = 0;
  const dripMat = std('#ffffff', { roughness: 0.35 });
  for (const [r, th, col] of tiers) {
    const tex = stripeTex([col, '#ffffff'], 12, 'v');
    mesh(new THREE.CylinderGeometry(r, r, th, 48), std('#ffffff', { map: tex, roughness: 0.55 }), g, 0, y + th / 2, 0);
    const drip = mesh(new THREE.TorusGeometry(r, 0.45, 10, 48), dripMat, g, 0, y + th, 0);
    drip.rotation.x = Math.PI / 2;
    // sprinkle dots of candy around each tier
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      mesh(new THREE.SphereGeometry(0.5, 12, 8), std(['#ff3d6e', '#ffd23f', '#4ce07a', '#3ddcff'][i % 4], { roughness: 0.3 }), g, Math.cos(a) * r, y + th * 0.45, Math.sin(a) * r);
    }
    y += th;
  }
  // "2027" in gold on top, and candles
  const tex = textTex('2027', { size: 120, color: '#ffd23f', stroke: '#b36b00', strokeWidth: 6, padding: 10 });
  const sign = mesh(new THREE.PlaneGeometry(7, 3), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false }), g, 0, y + 2.4, 0);
  ctx.animate((_dt, t) => (sign.rotation.y = t * 0.6));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 3.3;
    const z = Math.sin(a) * 3.3;
    mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.6, 8), std(i % 2 ? '#ff8fc2' : '#8fd8ff'), g, x, y + 0.8, z);
    const f = glow('#ffb347', 1.8, 0.95);
    f.position.set(x, y + 1.9, z);
    g.add(f);
    ctx.animate((_dt, t) => f.scale.setScalar(1.5 + Math.sin(t * 13 + i * 2.1) * 0.25));
  }
  const l = new THREE.PointLight('#ffb36b', 60, 40, 1.3);
  l.position.set(h.x, ctx.heightAt(h.x, h.z) + y + 3, h.z);
  ctx.light(l);
  ctx.solid(h.x, h.z, 10 * (h.scale ?? 1), 14);
}

function buildRainbow(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const cols = ['#ff3b3b', '#ff9f1c', '#ffd23f', '#4ce07a', '#3ddcff', '#7a5cff'];
  cols.forEach((c, i) => {
    const r = 22 - i * 1.3;
    const m = mesh(new THREE.TorusGeometry(r, 0.65, 10, 64, Math.PI), std(c, { emissive: c, emissiveIntensity: 0.45, roughness: 0.4 }), g);
    m.rotation.y = Math.PI / 2;
  });
  // fluffy clouds where it touches the ground
  const cm = std('#ffffff', { roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.2 });
  for (const s of [-1, 1]) mesh(puffGeo(ctx.rng, 7, 4, [2.2, 3.6]), cm, g, 0, 0.5, s * 18.5);
}

// ═════════════════════════════ STUEN ═════════════════════════════

const stue: WorldProps = {
  groundMaterial() {
    const tex = canvasTex(
      512,
      512,
      (c, w, h) => {
        const n = 8;
        const pw = w / n;
        for (let i = 0; i < n; i++) {
          // each plank row is split into boards of random length
          let y = -Math.random() * h;
          while (y < h) {
            const len = h * (0.35 + Math.random() * 0.5);
            const tone = 0.82 + Math.random() * 0.3;
            c.fillStyle = `rgb(${Math.min(255, 168 * tone)}, ${Math.min(255, 112 * tone)}, ${Math.min(255, 66 * tone)})`;
            c.fillRect(i * pw, y, pw, len);
            c.strokeStyle = 'rgba(70,40,18,0.18)';
            c.lineWidth = 1;
            for (let k = 0; k < 7; k++) {
              c.beginPath();
              const gx = i * pw + Math.random() * pw;
              c.moveTo(gx, y);
              c.bezierCurveTo(gx + 6, y + len * 0.3, gx - 6, y + len * 0.6, gx + 2, y + len);
              c.stroke();
            }
            c.fillStyle = 'rgba(45,24,10,0.85)';
            c.fillRect(i * pw, y, pw, 2);
            y += len;
          }
          c.fillStyle = 'rgba(45,24,10,0.9)';
          c.fillRect(i * pw, 0, 2, h);
        }
      },
      { repeat: [26, 26] },
    );
    return std('#ffffff', { map: tex, roughness: 0.42, metalness: 0.02 });
  },

  build(ctx) {
    const { rng } = ctx;
    const E = ctx.extent + 70;
    const H = 170;

    // ── the room: walls, skirting, ceiling, windows, a clock at almost midnight ──
    const paper = canvasTex(
      256,
      256,
      (c, w, h) => {
        c.fillStyle = '#5f8a7a';
        c.fillRect(0, 0, w, h);
        c.fillStyle = 'rgba(255,255,255,0.08)';
        for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 10, h);
        c.fillStyle = 'rgba(255,240,200,0.18)';
        for (let y = 16; y < h; y += 32) for (let x = 21; x < w; x += 32) {
          c.beginPath();
          c.arc(x, y, 3, 0, Math.PI * 2);
          c.fill();
        }
      },
      { repeat: [18, 4] },
    );
    const wallMat = std('#ffffff', { map: paper, roughness: 0.9 });
    const skirt = std('#f3efe6', { roughness: 0.5 });
    for (let i = 0; i < 4; i++) {
      const wall = mesh(new THREE.PlaneGeometry(E * 2, H), wallMat, ctx.root);
      const a = (i * Math.PI) / 2;
      wall.position.set(Math.sin(a) * -E, H / 2, Math.cos(a) * -E);
      wall.rotation.y = a;
      const sk = mesh(new THREE.BoxGeometry(E * 2, 5, 1.2), skirt, ctx.root);
      sk.position.set(Math.sin(a) * -(E - 0.6), 2.5, Math.cos(a) * -(E - 0.6));
      sk.rotation.y = a;
    }
    const ceil = mesh(new THREE.PlaneGeometry(E * 2, E * 2), std('#3b2a20', { roughness: 1 }), ctx.root, 0, H, 0);
    ceil.rotation.x = Math.PI / 2;
    // ceiling lamp
    const lamp = mesh(new THREE.CylinderGeometry(16, 20, 4, 40), std('#fff3d6', { emissive: '#ffd9a0', emissiveIntensity: 1.6 }), ctx.root, 0, H - 4, 0);
    lamp.name = 'ceiling-lamp';
    const cl = new THREE.PointLight('#ffd7a8', 220, 420, 1.0);
    cl.position.set(0, H - 20, 0);
    ctx.light(cl);

    // windows in the back wall: snowy night with fireworks
    const night = canvasTex(256, 320, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#06082a');
      g.addColorStop(1, '#2a2468');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        c.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.7})`;
        c.fillRect(Math.random() * w, Math.random() * h * 0.8, 1.6, 1.6);
      }
      const burst = (x: number, y: number, col: string) => {
        c.strokeStyle = col;
        c.lineWidth = 2;
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * Math.PI * 2;
          c.beginPath();
          c.moveTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6);
          c.lineTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26);
          c.stroke();
        }
      };
      burst(70, 90, '#ff6ad5');
      burst(180, 60, '#ffd23f');
      burst(150, 150, '#5ef0ff');
      c.fillStyle = '#e8eefc';
      c.fillRect(0, h - 40, w, 40);
    });
    const winMat = new THREE.MeshBasicMaterial({ map: night, toneMapped: false });
    const frame = std('#f4f0e8', { roughness: 0.5 });
    const curtain = std('#9b1d2e', { roughness: 0.95 });
    for (const x of [-E * 0.45, 0, E * 0.45]) {
      const w0 = mesh(new THREE.PlaneGeometry(40, 52), winMat, ctx.root, x, 70, -E + 0.5);
      w0.renderOrder = 1;
      mesh(new THREE.BoxGeometry(44, 3, 2), frame, ctx.root, x, 97, -E + 1);
      mesh(new THREE.BoxGeometry(44, 3, 2), frame, ctx.root, x, 43, -E + 1);
      mesh(new THREE.BoxGeometry(3, 55, 2), frame, ctx.root, x - 21, 70, -E + 1);
      mesh(new THREE.BoxGeometry(3, 55, 2), frame, ctx.root, x + 21, 70, -E + 1);
      mesh(new THREE.BoxGeometry(2, 52, 2), frame, ctx.root, x, 70, -E + 1);
      for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(9, 80, 4), curtain, ctx.root, x + s * 27, 62, -E + 3);
    }

    // the wall clock says: almost midnight!
    const clockTex = canvasTex(512, 512, (c, w) => {
      const r = w / 2;
      c.fillStyle = '#fffaf0';
      c.beginPath();
      c.arc(r, r, r - 4, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 14;
      c.strokeStyle = '#3a2a1a';
      c.stroke();
      c.fillStyle = '#3a2a1a';
      c.font = `700 52px ${FONT_FUN}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (let i = 1; i <= 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        c.fillText(String(i), r + Math.sin(a) * (r - 64), r - Math.cos(a) * (r - 64));
      }
      const hand = (ang: number, len: number, wdt: number) => {
        c.lineWidth = wdt;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(r, r);
        c.lineTo(r + Math.sin(ang) * len, r - Math.cos(ang) * len);
        c.stroke();
      };
      hand((-0.5 / 60) * Math.PI * 2, r * 0.5, 16);
      hand((59 / 60) * Math.PI * 2, r * 0.78, 9);
      c.fillStyle = '#c8102e';
      c.beginPath();
      c.arc(r, r, 12, 0, Math.PI * 2);
      c.fill();
    });
    const clock = mesh(new THREE.CircleGeometry(22, 48), std('#ffffff', { map: clockTex, roughness: 0.6, emissive: '#3a2a10', emissiveIntensity: 0.25 }), ctx.root, -E + 0.6, 112, -E * 0.35);
    clock.rotation.y = Math.PI / 2;

    // a framed grey 2023 slide on the wall (sorry, Lasse)
    const slide = textTex('Nytårsquiz 2023\nSpørgsmål 1', { size: 54, color: '#ffffff', bg: '#8a8a8a', radius: 4, padding: 40, font: 'Arial, sans-serif', weight: 400 });
    const pic = mesh(new THREE.PlaneGeometry(36, 22), new THREE.MeshStandardMaterial({ map: slide, roughness: 0.8 }), ctx.root, E - 0.6, 88, E * 0.2);
    pic.rotation.y = -Math.PI / 2;
    const pf = mesh(new THREE.BoxGeometry(1, 25, 39), std('#b8892e', { metalness: 0.6, roughness: 0.35 }), ctx.root, E - 0.4, 88, E * 0.2);
    pf.renderOrder = -1;

    // ── scattered toys ──
    // letter blocks
    const blockMats = ['2', '0', '2', '7', 'K', 'U', 'R', 'T'].map((ch, i) => {
      const col = ['#ff4d6d', '#ffd23f', '#3ddcff', '#4ce07a', '#a66bff', '#ff9f1c'][i % 6];
      const t = canvasTex(128, 128, (c) => {
        c.fillStyle = '#fdf6e3';
        c.fillRect(0, 0, 128, 128);
        c.strokeStyle = col;
        c.lineWidth = 10;
        c.strokeRect(8, 8, 112, 112);
        c.fillStyle = col;
        c.font = `700 84px ${FONT_FUN}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(ch, 64, 70);
      });
      return std('#ffffff', { map: t, roughness: 0.6 });
    });
    for (const m of blockMats) ctx.add(instance([{ geo: at(new THREE.BoxGeometry(4, 4, 4), 0, 2, 0), mat: m }], ctx.place(3, 2.8, { scale: [0.9, 1.3], spot: true, height: 4 }), rng));

    // LEGO bricks
    const studs: THREE.BufferGeometry[] = [at(new THREE.BoxGeometry(6.4, 2.4, 3.2), 0, 1.2, 0)];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) studs.push(at(new THREE.CylinderGeometry(0.5, 0.5, 0.5, 14), -2.4 + i * 1.6, 2.65, -0.8 + j * 1.6));
    ctx.add(
      instance(
        [{ geo: merge(...studs), mat: std('#ffffff', { roughness: 0.25 }), colors: ['#e3000b', '#ffd500', '#006cb7', '#00af4d', '#ffffff', '#ff7f00'] }],
        ctx.place(26, 3.4, { scale: [0.8, 1.4], spot: true, height: 3 }),
        rng,
      ),
    );

    // stacks of books
    const books: THREE.BufferGeometry[] = [];
    let y = 0;
    for (let i = 0; i < 4; i++) {
      const th = 1.0 + (i % 2) * 0.4;
      books.push(at(new THREE.BoxGeometry(7 - i * 0.4, th, 5 - i * 0.3), (i % 2) * 0.4, y + th / 2, 0, 0, i * 0.18));
      y += th;
    }
    ctx.add(
      instance(
        [{ geo: merge(...books), mat: std('#ffffff', { roughness: 0.7 }), colors: ['#8e2c48', '#2c5d8e', '#2e7d4f', '#c9a227', '#6b3fa0'] }],
        ctx.place(10, 4.4, { scale: [1, 1.6], spot: true, height: 5 }),
        rng,
      ),
    );

    // presents
    const ribbon = canvasTex(128, 128, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 128, 128);
      c.fillStyle = '#ffd23f';
      c.fillRect(54, 0, 20, 128);
      c.fillRect(0, 54, 128, 20);
    });
    const giftParts: Part[] = [
      { geo: at(new THREE.BoxGeometry(4, 4, 4), 0, 2, 0), mat: std('#ffffff', { map: ribbon, roughness: 0.5 }), colors: ['#e63946', '#2a9d8f', '#7b2cbf', '#1d4ed8', '#f77f00'] },
      { geo: merge(at(new THREE.TorusGeometry(0.7, 0.22, 8, 16), -0.6, 4.35, 0, 0, 0, 0.6), at(new THREE.TorusGeometry(0.7, 0.22, 8, 16), 0.6, 4.35, 0, 0, 0, -0.6)), mat: std('#ffd23f', { roughness: 0.4, metalness: 0.3 }) },
    ];
    ctx.add(instance(giftParts, ctx.place(14, 3, { scale: [0.9, 2.0], spot: true, height: 4 }), rng));

    // crayons
    const crayon = merge(at(new THREE.CylinderGeometry(0.45, 0.45, 6, 12), 0, 0, 0), at(new THREE.ConeGeometry(0.45, 1.2, 12), 0, 3.6, 0));
    crayon.rotateZ(Math.PI / 2);
    crayon.translate(0, 0.45, 0);
    ctx.add(instance([{ geo: crayon, mat: std('#ffffff', { roughness: 0.5 }), colors: ['#e63946', '#ffd23f', '#2a9d8f', '#3a86ff', '#8338ec', '#ff006e'] }], ctx.place(20, 3, { scale: [1, 1], height: 1 }), rng));

    // party hats
    const hatTex = stripeTex(['#ff4d8d', '#ffd23f', '#3ddcff'], 4, 'd');
    ctx.add(instance([{ geo: at(new THREE.ConeGeometry(1.4, 3.6, 24), 0, 1.8, 0), mat: std('#ffffff', { map: hatTex, roughness: 0.5 }) }], ctx.place(12, 1.6, { scale: [0.9, 1.4], height: 3 }), rng));

    // confetti all over the floor
    const conf: Placement[] = [];
    for (let i = 0; i < 1600; i++) {
      const x = rng.range(-E, E);
      const z = rng.range(-E, E);
      conf.push({ x, y: 0.04 + rng.range(0, 0.02), z, rot: rng.range(0, 6), scale: rng.range(0.7, 1.3) });
    }
    ctx.add(instance([{ geo: at(new THREE.PlaneGeometry(0.9, 0.5), 0, 0, 0, -Math.PI / 2), mat: std('#ffffff', { roughness: 0.6, side: THREE.DoubleSide }), colors: ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce07a', '#a66bff', '#ff9f1c', '#ffffff'] }], conf, rng));

    // balloons floating around (and bobbing)
    const balloons = new THREE.InstancedMesh(merge(at(new THREE.SphereGeometry(2.6, 24, 16), 0, 0, 0, 0, 0, 0), at(new THREE.ConeGeometry(0.5, 0.8, 10), 0, -2.8, 0, Math.PI)), std('#ffffff', { roughness: 0.18, metalness: 0.05 }), 30);
    const bInfo: { x: number; y: number; z: number; ph: number }[] = [];
    const bc = new THREE.Color();
    const bcols = ['#ff3d6e', '#ffd23f', '#3ddcff', '#4ce07a', '#a66bff', '#ff9f1c', '#f4f4f4'];
    for (let i = 0; i < 30; i++) {
      const sp = ctx.scatter.take(1, 3, 1)[0] ?? { x: rng.range(-E, E), z: rng.range(-E, E) };
      bInfo.push({ x: sp.x, y: rng.range(14, 60), z: sp.z, ph: rng.range(0, 6) });
      balloons.setColorAt(i, bc.set(bcols[i % bcols.length]));
    }
    balloons.frustumCulled = false;
    ctx.add(balloons);
    const bm = new THREE.Matrix4();
    const bq = new THREE.Quaternion();
    const bs = new THREE.Vector3(1, 1.18, 1);
    const bp = new THREE.Vector3();
    const be = new THREE.Euler();
    ctx.animate((_dt, t) => {
      bInfo.forEach((b, i) => {
        bp.set(b.x + Math.sin(t * 0.3 + b.ph) * 1.5, b.y + Math.sin(t * 0.8 + b.ph) * 1.2, b.z);
        be.set(Math.sin(t * 0.7 + b.ph) * 0.12, 0, Math.cos(t * 0.6 + b.ph) * 0.12);
        bq.setFromEuler(be);
        balloons.setMatrixAt(i, bm.compose(bp, bq, bs));
      });
      balloons.instanceMatrix.needsUpdate = true;
    });

    for (const h of ctx.heroes) {
      if (h.kind === 'sofa') buildSofa(ctx, h);
      else if (h.kind === 'armchair') buildArmchair(ctx, h);
      else if (h.kind === 'tree') buildXmasTree(ctx, h);
      else if (h.kind === 'lamp') buildFloorLamp(ctx, h);
      else if (h.kind === 'tv') buildTv(ctx, h);
      else if (h.kind === 'rug') buildRug(ctx, h);
      else if (h.kind === 'table') buildTable(ctx, h);
    }
  },
};

const FABRIC = () =>
  speckleTex('#56708f', [['#4a6280', 2500], ['#6b86a6', 2500]], 256, 4);

function buildSofa(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const fab = std('#ffffff', { map: FABRIC(), roughness: 0.95 });
  const leg = std('#3a2414', { roughness: 0.5 });
  mesh(new THREE.BoxGeometry(56, 9, 24), fab, g, 0, 8, 0);
  mesh(new THREE.BoxGeometry(56, 22, 7), fab, g, 0, 20, -9);
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(7, 15, 24), fab, g, s * 28, 13, 0);
  for (let i = 0; i < 3; i++) {
    const c = mesh(new THREE.BoxGeometry(17, 4.5, 18), fab, g, -18 + i * 18, 14.5, 2);
    c.scale.y = 1;
  }
  for (let i = 0; i < 3; i++) mesh(new THREE.BoxGeometry(16, 13, 4), fab, g, -18 + i * 18, 22, -5);
  // a cushion with a heart
  const heart = std('#e63946', { roughness: 0.9 });
  const cush = mesh(new THREE.BoxGeometry(9, 9, 3), heart, g, 14, 21, -1);
  cush.rotation.z = 0.2;
  for (const x of [-25, 25]) for (const z of [-9, 9]) mesh(new THREE.CylinderGeometry(1, 0.7, 3.5, 10), leg, g, x, 1.75, z);
  ctx.solid(h.x, h.z, 30, 30);
  ctx.spot(h.x, 0, h.z + 16);
}

function buildArmchair(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const fab = std('#ffffff', { map: speckleTex('#b0563b', [['#9a4630', 2500], ['#c86a4c', 2500]], 256, 4), roughness: 0.95 });
  mesh(new THREE.BoxGeometry(26, 9, 24), fab, g, 0, 8, 0);
  mesh(new THREE.BoxGeometry(26, 22, 6), fab, g, 0, 20, -9);
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(5, 15, 24), fab, g, s * 13, 13, 0);
  mesh(new THREE.BoxGeometry(20, 4, 18), fab, g, 0, 14, 2);
  ctx.solid(h.x, h.z, 16, 30);
}

function buildXmasTree(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const needles = std('#1f5e3a', { roughness: 0.85 });
  mesh(new THREE.CylinderGeometry(9, 7, 9, 20), std('#a0472d', { roughness: 0.8 }), g, 0, 4.5, 0);
  mesh(new THREE.CylinderGeometry(1.6, 2, 8, 10), std('#5a3a22'), g, 0, 12, 0);
  const layers: [number, number, number][] = [
    [18, 18, 14],
    [15, 16, 24],
    [12, 14, 33],
    [9, 12, 41],
    [6, 10, 48],
  ];
  for (const [r, hh, yy] of layers) mesh(new THREE.ConeGeometry(r, hh, 24), needles, g, 0, yy, 0);
  // star on top
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 1.6 : 3.6;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const star = mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.8, bevelEnabled: false }), std('#ffd23f', { emissive: '#ffc400', emissiveIntensity: 1.6, metalness: 0.4 }), g, 0, 56.5, -0.4);
  const sg = glow('#ffe08a', 14, 0.8);
  sg.position.set(0, 56.5, 0);
  g.add(sg);
  ctx.animate((_dt, t) => (star.rotation.y = Math.sin(t * 0.8) * 0.5));
  // twinkling lights + baubles
  const bulbCols = ['#ff3b3b', '#ffd23f', '#3ddcff', '#4ce07a', '#ff7af0'];
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.55, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), 90);
  const m4 = new THREE.Matrix4();
  const cols: THREE.Color[] = [];
  for (let i = 0; i < 90; i++) {
    const t = i / 90;
    const yy = 10 + t * 42;
    const r = (1 - t) * 16.5 + 1.5;
    const a = i * 2.4;
    m4.makeTranslation(Math.cos(a) * r, yy, Math.sin(a) * r);
    bulbs.setMatrixAt(i, m4);
    cols.push(new THREE.Color(bulbCols[i % bulbCols.length]).multiplyScalar(2.2));
    bulbs.setColorAt(i, cols[i]);
  }
  g.add(bulbs);
  const tmp = new THREE.Color();
  ctx.animate((_dt, t) => {
    for (let i = 0; i < 90; i++) {
      const k = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.2 + i * 1.7));
      bulbs.setColorAt(i, tmp.copy(cols[i]).multiplyScalar(k));
    }
    bulbs.instanceColor!.needsUpdate = true;
  });
  const baubles = new THREE.InstancedMesh(new THREE.SphereGeometry(1.2, 16, 12), std('#ffffff', { metalness: 0.75, roughness: 0.18 }), 26);
  for (let i = 0; i < 26; i++) {
    const t = (i + 0.5) / 26;
    const yy = 12 + t * 36;
    const r = (1 - t) * 15 + 2;
    const a = i * 3.9 + 1;
    baubles.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * r, yy, Math.sin(a) * r));
    baubles.setColorAt(i, tmp.set(['#c8102e', '#d4af37', '#1d4ed8', '#e5e5e5'][i % 4]));
  }
  g.add(baubles);
  const l = new THREE.PointLight('#ffcf8a', 160, 140, 1.1);
  l.position.set(h.x, 30, h.z + 10);
  ctx.light(l);
  // presents under the tree
  const ribbon = std('#ffd23f', { roughness: 0.4 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    const s = 4 + (i % 3) * 1.5;
    const box = mesh(new THREE.BoxGeometry(s, s * 0.8, s), std(['#e63946', '#2a9d8f', '#7b2cbf', '#1d4ed8', '#f77f00'][i % 5], { roughness: 0.55 }), g, Math.cos(a) * 16, s * 0.4, Math.sin(a) * 16);
    box.rotation.y = a;
    mesh(new THREE.BoxGeometry(s + 0.1, s * 0.8 + 0.1, s * 0.2), ribbon, box);
    mesh(new THREE.BoxGeometry(s * 0.2, s * 0.8 + 0.1, s + 0.1), ribbon, box);
  }
  ctx.solid(h.x, h.z, 20, 60);
  ctx.spot(h.x + 18, 0, h.z + 6);
}

function buildFloorLamp(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const brass = std('#c9a227', { metalness: 0.8, roughness: 0.3 });
  mesh(new THREE.CylinderGeometry(5, 6, 1.2, 28), brass, g, 0, 0.6, 0);
  mesh(new THREE.CylinderGeometry(0.6, 0.6, 46, 10), brass, g, 0, 23.5, 0);
  const shade = mesh(new THREE.CylinderGeometry(6, 10, 10, 32, 1, true), std('#fff1d0', { emissive: '#ffcf80', emissiveIntensity: 1.1, side: THREE.DoubleSide, roughness: 0.9 }), g, 0, 48, 0);
  shade.name = 'shade';
  const gl = glow('#ffd28a', 30, 0.55);
  gl.position.y = 46;
  g.add(gl);
  const l = new THREE.PointLight('#ffcf8a', 200, 160, 1.0);
  l.position.set(h.x, 44, h.z);
  ctx.light(l);
  ctx.solid(h.x, h.z, 6, 50);
}

function buildTv(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const wood = std('#6b4428', { roughness: 0.6 });
  mesh(new THREE.BoxGeometry(46, 14, 14), wood, g, 0, 7, 0);
  mesh(new THREE.BoxGeometry(48, 1, 15), std('#4a2d18'), g, 0, 14.5, 0);
  mesh(new THREE.BoxGeometry(40, 24, 1.6), std('#101014', { roughness: 0.3, metalness: 0.4 }), g, 0, 28, -2);
  const screen = textTex('GODT NYTÅR\n2027', { size: 64, color: '#ffffff', bg: '#2a1a6e', padding: 30, radius: 0, shadow: '#ff4dd2', shadowBlur: 30 });
  const sc = mesh(new THREE.PlaneGeometry(37.5, 21.5), new THREE.MeshBasicMaterial({ map: screen, toneMapped: false }), g, 0, 28, -1.15);
  sc.renderOrder = 1;
  const l = new THREE.PointLight('#8c7bff', 60, 70, 1.2);
  l.position.copy(g.localToWorld(new THREE.Vector3(0, 28, 8)));
  ctx.light(l);
  ctx.animate((_dt, t) => (l.intensity = 50 + Math.sin(t * 9) * 6 + Math.sin(t * 3.7) * 8));
  ctx.solid(h.x, h.z, 24, 40);
}

function buildRug(ctx: Ctx, h: Hero): void {
  const tex = canvasTex(512, 512, (c, w) => {
    const r = w / 2;
    const rings = ['#8e2c48', '#d9a441', '#264653', '#e9c46a', '#8e2c48', '#2a9d8f', '#f4e9d8'];
    rings.forEach((col, i) => {
      c.fillStyle = col;
      c.beginPath();
      c.arc(r, r, r - i * 34, 0, Math.PI * 2);
      c.fill();
    });
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 3;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      c.beginPath();
      c.moveTo(r + Math.cos(a) * 60, r + Math.sin(a) * 60);
      c.lineTo(r + Math.cos(a) * (r - 10), r + Math.sin(a) * (r - 10));
      c.stroke();
    }
  });
  const rug = mesh(new THREE.CircleGeometry(h.scale ?? 60, 64), std('#ffffff', { map: tex, roughness: 1 }), ctx.root, h.x, 0.12, h.z);
  rug.rotation.x = -Math.PI / 2;
}

/** The coffee table: the track runs underneath, between its legs. */
function buildTable(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  g.scale.setScalar(1);
  const len = 34;
  const wid = (h.scale ?? 30) * 1;
  const top = std('#7a4a2a', { roughness: 0.35, metalness: 0.05 });
  mesh(new THREE.BoxGeometry(len, 2, wid), top, g, 0, 13, 0);
  mesh(new THREE.BoxGeometry(len - 4, 1.5, wid - 4), std('#5c361d'), g, 0, 11.4, 0);
  for (const x of [-len / 2 + 2, len / 2 - 2]) for (const z of [-wid / 2 + 2, wid / 2 - 2]) {
    mesh(new THREE.CylinderGeometry(1.2, 0.9, 12, 12), top, g, x, 6, z);
    const w = g.localToWorld(new THREE.Vector3(x, 0, z));
    ctx.solid(w.x, w.z, 1.6, 12);
  }
  // things on the table: a bowl of crisps and a glass of fizzy lemonade
  mesh(lathe([[0, 0], [3, 0.3], [4.4, 2.4], [4.6, 2.5]], 28), std('#f2f2f2', { roughness: 0.3, side: THREE.DoubleSide }), g, -6, 14, 2);
  for (let i = 0; i < 9; i++) mesh(new THREE.SphereGeometry(0.9, 8, 6), std('#e8b34a', { roughness: 0.8 }), g, -6 + Math.cos(i) * 2, 15.8 + (i % 3) * 0.4, 2 + Math.sin(i) * 2).scale.set(1, 0.35, 1);
  const glass = mesh(new THREE.CylinderGeometry(1.6, 1.3, 5, 20, 1, true), std('#ffffff', { transparent: true, opacity: 0.35, roughness: 0.05, side: THREE.DoubleSide }), g, 7, 16.5, -3);
  glass.renderOrder = 2;
  mesh(new THREE.CylinderGeometry(1.45, 1.2, 3.6, 20), std('#ffb43a', { transparent: true, opacity: 0.7, emissive: '#7a4a00', emissiveIntensity: 0.3 }), g, 7, 15.9, -3);
}

// ═════════════════════════════ MÅNEN ═════════════════════════════

const maane: WorldProps = {
  groundMaterial() {
    const tex = canvasTex(
      512,
      512,
      (c, w, h) => {
        c.fillStyle = '#c4c6cf';
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 9000; i++) {
          const v = 120 + Math.random() * 110;
          c.fillStyle = `rgba(${v},${v},${v + 6},${0.25 + Math.random() * 0.5})`;
          c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
        }
        // little craters
        for (let i = 0; i < 40; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          const r = 3 + Math.random() * 14;
          const g = c.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
          g.addColorStop(0, 'rgba(70,72,80,0.55)');
          g.addColorStop(0.75, 'rgba(110,112,120,0.25)');
          g.addColorStop(0.92, 'rgba(235,236,240,0.55)');
          g.addColorStop(1, 'rgba(235,236,240,0)');
          c.fillStyle = g;
          c.beginPath();
          c.arc(x, y, r, 0, Math.PI * 2);
          c.fill();
        }
      },
      { repeat: [22, 22] },
    );
    return std('#ffffff', { map: tex, roughness: 0.97 });
  },

  build(ctx) {
    const { rng } = ctx;

    // Earth hanging in the black sky (travels with the camera like the sky does)
    const earthTex = canvasTex(1024, 512, (c, w, h) => {
      c.fillStyle = '#1b5fb8';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) {
        const x = Math.random() * w;
        const y = h * 0.15 + Math.random() * h * 0.7;
        const r = 30 + Math.random() * 90;
        c.fillStyle = ['#3f8f3a', '#5aa04a', '#a68a4a', '#2f7a36'][i % 4];
        c.beginPath();
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          const rr = r * (0.6 + Math.random() * 0.5);
          if (k === 0) c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.7);
          else c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.7);
        }
        c.fill();
      }
      c.fillStyle = '#f2f6ff';
      c.fillRect(0, 0, w, 26);
      c.fillRect(0, h - 26, w, 26);
      for (let i = 0; i < 70; i++) {
        c.fillStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.45})`;
        c.beginPath();
        c.ellipse(Math.random() * w, Math.random() * h, 20 + Math.random() * 70, 6 + Math.random() * 12, Math.random(), 0, Math.PI * 2);
        c.fill();
      }
    });
    const earth = new THREE.Group();
    const e = mesh(new THREE.SphereGeometry(110, 48, 32), new THREE.MeshStandardMaterial({ map: earthTex, roughness: 0.8, emissive: '#0a1a3a', emissiveIntensity: 0.35, fog: false }), earth);
    e.rotation.z = 0.4;
    const atm = glow('#6fb6ff', 330, 0.55);
    (atm.material as THREE.SpriteMaterial).fog = false;
    earth.add(atm);
    const az = THREE.MathUtils.degToRad(115);
    const el = THREE.MathUtils.degToRad(20);
    earth.position.set(Math.sin(az) * Math.cos(el) * 1200, Math.sin(el) * 1200, -Math.cos(az) * Math.cos(el) * 1200);
    earth.name = 'earth';
    ctx.add(earth);
    ctx.animate((dt) => (e.rotation.y += dt * 0.02));

    // mountains on the horizon
    const mount: Placement[] = [];
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2 + rng.range(-0.1, 0.1);
      const d = ctx.extent + rng.range(240, 340);
      mount.push({ x: Math.cos(a) * d, y: 40, z: Math.sin(a) * d, rot: rng.range(0, 6), scale: rng.range(30, 70), sy: rng.range(0.7, 1.4) });
    }
    ctx.add(instance([{ geo: rockGeo(rng, 1, 2, 0.9), mat: std('#6d707c', { roughness: 1, flatShading: true }) }], mount, rng));

    // moon rocks
    for (let k = 0; k < 3; k++) {
      ctx.add(instance([{ geo: rockGeo(rng, 1, 1, 0.7), mat: std('#ffffff', { roughness: 0.95, flatShading: true }), colors: ['#8d8f99', '#a2a4ad', '#777a84', '#b6b8c0'] }], ctx.place(36, 1.6, { scale: [0.6, 3.6], spot: true, height: 2, lift: -0.3 }), rng));
    }

    // glowing crystals
    const crystal = merge(
      at(new THREE.OctahedronGeometry(1, 0), 0, 1.6, 0, 0, 0, 0, 1).scale(0.6, 1.8, 0.6),
      at(new THREE.OctahedronGeometry(1, 0).scale(0.4, 1.3, 0.4), 0.7, 1.0, 0.2, 0, 0, -0.5),
      at(new THREE.OctahedronGeometry(1, 0).scale(0.35, 1.1, 0.35), -0.6, 0.9, -0.3, 0.3, 0, 0.6),
    );
    for (const col of ['#33e1ff', '#c03dff', '#ff4fd8']) {
      const places = ctx.place(9, 1.4, { scale: [0.8, 2.2], spot: true, height: 3 });
      ctx.add(instance([{ geo: crystal, mat: std(col, { emissive: col, emissiveIntensity: 1.5, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.9 }) }], places, rng));
      for (const p of places) {
        const s = glow(col, 9 * p.scale, 0.35);
        s.position.set(p.x, p.y + 2 * p.scale, p.z);
        ctx.add(s);
      }
    }

    for (const h of ctx.heroes) {
      if (h.kind === 'lander') buildLander(ctx, h);
      else if (h.kind === 'rocket') buildRocket(ctx, h);
      else if (h.kind === 'base') buildMoonBase(ctx, h);
      else if (h.kind === 'flag') buildFlag(ctx, h);
      else if (h.kind === 'ufo') buildUfo(ctx, h);
    }
  },
};

function buildLander(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const gold = std('#e0b04a', { metalness: 0.9, roughness: 0.35 });
  const silver = std('#d6d9e0', { metalness: 0.8, roughness: 0.3 });
  mesh(new THREE.CylinderGeometry(3.6, 3.6, 3.4, 8), gold, g, 0, 4.8, 0);
  mesh(new THREE.CylinderGeometry(2.4, 2.9, 3.0, 8), silver, g, 0, 8, 0);
  const win = mesh(new THREE.CircleGeometry(0.7, 16), new THREE.MeshBasicMaterial({ color: '#7fe3ff', toneMapped: false }), g, 0, 8.3, 2.66);
  win.rotation.x = -0.15;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const legGeo = tube([new THREE.Vector3(Math.cos(a) * 3, 4.5, Math.sin(a) * 3), new THREE.Vector3(Math.cos(a) * 5.4, 1.2, Math.sin(a) * 5.4), new THREE.Vector3(Math.cos(a) * 5.6, 0.3, Math.sin(a) * 5.6)], 0.22, 12, 6);
    mesh(legGeo, silver, g);
    mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.3, 12), silver, g, Math.cos(a) * 5.6, 0.15, Math.sin(a) * 5.6);
  }
  mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 6), silver, g, 1.2, 10.8, 0);
  const dish = mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), silver, g, 1.2, 12.4, 0);
  dish.rotation.x = Math.PI;
  ctx.solid(h.x, h.z, 6, 12);
  ctx.spot(h.x + 5, 0, h.z);
}

function buildRocket(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const white = std('#f4f6fb', { roughness: 0.35, metalness: 0.2 });
  const red = std('#e63946', { roughness: 0.35 });
  mesh(new THREE.CylinderGeometry(8, 9, 2, 24), std('#5b5f6b', { metalness: 0.6, roughness: 0.5 }), g, 0, 1, 0);
  const body = lathe([[0, 0], [3.2, 0], [3.4, 2], [3.4, 22], [3.0, 26], [1.8, 30], [0.6, 33], [0, 34]], 32);
  mesh(body, white, g, 0, 4, 0);
  mesh(lathe([[3.42, 25], [3.02, 26.1], [1.82, 30], [0.62, 33], [0, 34.02]], 32), red, g, 0, 4, 0);
  for (let i = 0; i < 3; i++) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(4, -2);
    shape.lineTo(4, 3);
    shape.lineTo(0, 9);
    const fin = mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false }), red, g);
    fin.position.set(0, 4, 0);
    fin.rotation.y = (i / 3) * Math.PI * 2;
    fin.translateX(3.2);
    fin.translateZ(-0.25);
  }
  for (let i = 0; i < 3; i++) {
    const w = mesh(new THREE.CircleGeometry(0.9, 20), new THREE.MeshBasicMaterial({ color: '#8ff0ff', toneMapped: false }), g, 0, 18 + i * 3.2, 3.42);
    w.rotation.y = 0;
  }
  // launch tower
  const steel = std('#c84b31', { metalness: 0.5, roughness: 0.5 });
  for (const [x, z] of [[-8, -3], [-8, 3], [-13, -3], [-13, 3]]) mesh(new THREE.BoxGeometry(0.6, 34, 0.6), steel, g, x, 17, z);
  for (let y = 4; y < 34; y += 5) {
    mesh(new THREE.BoxGeometry(5.6, 0.4, 0.4), steel, g, -10.5, y, -3);
    mesh(new THREE.BoxGeometry(5.6, 0.4, 0.4), steel, g, -10.5, y, 3);
    mesh(new THREE.BoxGeometry(0.4, 0.4, 6.4), steel, g, -8, y, 0);
  }
  const beacon = glow('#ff3b3b', 6, 1);
  beacon.position.set(-10.5, 35, 0);
  g.add(beacon);
  ctx.animate((_dt, t) => ((beacon.material as THREE.SpriteMaterial).opacity = Math.sin(t * 4) > 0 ? 1 : 0.15));
  ctx.solid(h.x, h.z, 10, 38);
}

function buildMoonBase(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const shell = std('#e9edf5', { roughness: 0.4, metalness: 0.2 });
  const glass = std('#9fe8ff', { emissive: '#4fd6ff', emissiveIntensity: 0.9, transparent: true, opacity: 0.55, roughness: 0.05 });
  const domes: [number, number, number][] = [
    [0, 0, 9],
    [-16, 6, 6],
    [14, 8, 5],
  ];
  for (const [x, z, r] of domes) {
    mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), r > 8 ? glass : shell, g, x, 0, z);
    mesh(new THREE.TorusGeometry(r, 0.5, 8, 40), std('#ffb23f', { emissive: '#ff9a1a', emissiveIntensity: 1.4 }), g, x, 0.3, z).rotation.x = Math.PI / 2;
    ctx.solid(h.x + x, h.z + z, r, r);
  }
  // little trees inside the glass dome
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    mesh(new THREE.ConeGeometry(1.2, 4, 10), std('#3fbf5f', { emissive: '#0d4a1a' }), g, Math.cos(a) * 4, 2, Math.sin(a) * 4);
  }
  const tubeMat = std('#cfd5df', { metalness: 0.5, roughness: 0.4 });
  mesh(new THREE.CylinderGeometry(1.4, 1.4, 12, 16), tubeMat, g, -10, 1.4, 3).rotation.z = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(1.2, 1.2, 10, 16), tubeMat, g, 9, 1.2, 4.5).rotation.z = Math.PI / 2;
  const l = new THREE.PointLight('#7fdcff', 50, 50, 1.3);
  l.position.set(h.x, 6, h.z);
  ctx.light(l);
}

function buildFlag(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  mesh(new THREE.CylinderGeometry(0.12, 0.12, 9, 8), std('#e8e8e8', { metalness: 0.8, roughness: 0.3 }), g, 0, 4.5, 0);
  const f = mesh(new THREE.PlaneGeometry(4.6, 3.4, 12, 4), std('#ffffff', { map: flagTex(), side: THREE.DoubleSide, roughness: 0.7 }), g, 2.35, 7.2, 0);
  // stiff like a real moon flag, with a little wave
  const pos = (f.geometry as THREE.PlaneGeometry).attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) + 2.3) * 1.4) * 0.25);
  pos.needsUpdate = true;
  f.geometry.computeVertexNormals();
}

function buildUfo(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const y0 = g.position.y + 26;
  g.position.y = y0;
  const hull = std('#b9c2d6', { metalness: 0.9, roughness: 0.25 });
  mesh(lathe([[0, -1.2], [5, -0.6], [9, 0], [5, 0.9], [0, 1.2]], 40), hull, g);
  mesh(new THREE.SphereGeometry(3.4, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), std('#8fffd2', { emissive: '#3dffb0', emissiveIntensity: 0.7, transparent: true, opacity: 0.6 }), g, 0, 0.9, 0);
  const lights: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    lights.push(mesh(new THREE.SphereGeometry(0.45, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? '#ffd23f' : '#ff4fd8').multiplyScalar(2), toneMapped: false }), g, Math.cos(a) * 7.2, 0, Math.sin(a) * 7.2));
  }
  const beam = mesh(new THREE.ConeGeometry(6, 26, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#7dffcf', transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), g, 0, -13.5, 0);
  beam.renderOrder = 3;
  ctx.animate((_dt, t) => {
    g.position.y = y0 + Math.sin(t * 0.9) * 2;
    g.rotation.y = t * 0.8;
    g.rotation.z = Math.sin(t * 0.7) * 0.06;
    lights.forEach((m, i) => (m.visible = Math.floor(t * 6 + i) % 3 !== 0));
  });
}

// ═════════════════════════════ SKOVEN ═════════════════════════════

const skov: WorldProps = {
  groundMaterial() {
    const tex = canvasTex(
      256,
      256,
      (c, w, h) => {
        c.fillStyle = '#4f8f3e';
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 5000; i++) {
          const g = 100 + Math.random() * 80;
          c.fillStyle = `rgba(${g * 0.45},${g},${g * 0.35},${0.3 + Math.random() * 0.5})`;
          c.fillRect(Math.random() * w, Math.random() * h, 1.2, 2.5 + Math.random() * 3);
        }
        const fl = ['#ffffff', '#ffe066', '#c77dff', '#ff8fab'];
        for (let i = 0; i < 70; i++) {
          c.fillStyle = fl[i % fl.length];
          c.beginPath();
          c.arc(Math.random() * w, Math.random() * h, 1.4, 0, Math.PI * 2);
          c.fill();
        }
      },
      { repeat: [60, 60] },
    );
    return std('#ffffff', { map: tex, roughness: 0.95 });
  },

  build(ctx) {
    const { rng } = ctx;
    const bark = std('#5a3d24', { roughness: 0.95 });

    // pine trees
    const pine = merge(
      at(new THREE.ConeGeometry(3.4, 5.5, 9), 0, 4.6, 0),
      at(new THREE.ConeGeometry(2.7, 4.8, 9), 0, 7.4, 0),
      at(new THREE.ConeGeometry(1.9, 4.2, 9), 0, 10.0, 0),
    );
    for (let k = 0; k < 2; k++) {
      ctx.add(
        instance(
          [
            { geo: at(new THREE.CylinderGeometry(0.4, 0.6, 3, 7), 0, 1.5, 0), mat: bark },
            { geo: pine, mat: std('#ffffff', { roughness: 0.9, flatShading: true }), colors: ['#1f5a35', '#2b6e3f', '#24543a', '#336b2e'] },
          ],
          ctx.place(80, 3.4, { scale: [0.9, 2.1], gap: 0.5, spot: true, height: 12 }),
          rng,
        ),
      );
    }

    // birches with autumn leaves
    const birchTex = canvasTex(64, 256, (c, w, h) => {
      c.fillStyle = '#f2efe6';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#2b2b2b';
      for (let i = 0; i < 30; i++) c.fillRect(Math.random() * w, Math.random() * h, 6 + Math.random() * 14, 2 + Math.random() * 3);
    });
    const crown = puffGeo(rng, 6, 2.6, [1.6, 2.6]);
    crown.translate(0, 8.5, 0);
    ctx.add(
      instance(
        [
          { geo: at(new THREE.CylinderGeometry(0.32, 0.45, 9, 8), 0, 4.5, 0), mat: std('#ffffff', { map: birchTex, roughness: 0.8 }) },
          { geo: crown, mat: std('#ffffff', { roughness: 0.9, flatShading: true }), colors: ['#e9a23b', '#d9682b', '#f2c94c', '#9cbf3b'] },
        ],
        ctx.place(36, 2.8, { scale: [0.9, 1.6], spot: true, height: 11 }),
        rng,
      ),
    );

    // giant toadstools – some glow a little in the dusk
    const capTex = dotsTex('#d7263d', '#fff6e8', 30, 7, 15);
    const cap = lathe([[0.01, 0], [2.6, 0], [2.7, 0.35], [2.3, 1.2], [1.4, 1.9], [0, 2.15]], 28);
    cap.translate(0, 3.2, 0);
    const stem = lathe([[0.75, 0], [0.62, 1.4], [0.55, 2.6], [0.7, 3.3]], 16);
    const shroomParts: Part[] = [
      { geo: stem, mat: std('#fff4e0', { roughness: 0.8 }) },
      { geo: cap, mat: std('#ffffff', { map: capTex, roughness: 0.55, emissive: '#ff2a3d', emissiveIntensity: 0.12 }) },
    ];
    ctx.add(instance(shroomParts, ctx.place(22, 2.6, { scale: [0.8, 2.6], spot: true, height: 5 }), rng));
    // tiny ones in clusters
    ctx.add(instance(shroomParts, ctx.place(60, 0.8, { scale: [0.22, 0.4], solid: false }), rng));

    // mossy rocks
    ctx.add(instance([{ geo: rockGeo(rng, 1, 1, 0.65), mat: std('#ffffff', { roughness: 0.95, flatShading: true }), colors: ['#6f7a6a', '#5f6d5c', '#7d8a72'] }], ctx.place(46, 1.8, { scale: [0.7, 3], spot: true, lift: -0.2, height: 2 }), rng));

    // bushes and ferns
    ctx.add(instance([{ geo: puffGeo(rng, 5, 1.6, [0.9, 1.5]), mat: std('#ffffff', { roughness: 0.9, flatShading: true }), colors: ['#2f6b34', '#3d7f3a', '#285c2f'] }], ctx.place(110, 1.6, { scale: [0.8, 1.8], gap: 0.3, solid: false, spot: true }), rng));

    // fallen logs
    const log = merge(at(new THREE.CylinderGeometry(0.9, 0.9, 7, 12), 0, 0.85, 0, 0, 0, Math.PI / 2));
    ctx.add(instance([{ geo: log, mat: bark }], ctx.place(14, 3.6, { scale: [0.8, 1.4], spot: true, height: 1.8 }), rng));

    // fireflies: one cheap shader, hundreds of little glowing dots
    const n = 600;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const sp = ctx.scatter.take(1, 0.1, 0, undefined, 6)[0] ?? { x: rng.range(-ctx.extent, ctx.extent), z: rng.range(-ctx.extent, ctx.extent) };
      pos.set([sp.x, ctx.heightAt(sp.x, sp.z) + rng.range(0.8, 6), sp.z], i * 3);
      seed[i] = rng.next();
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    fg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const fireflyMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float seed; uniform float uTime; varying float vA;
        void main() {
          vec3 p = position + vec3(sin(uTime * 0.6 + seed * 30.0), sin(uTime * 0.9 + seed * 17.0) * 0.6, cos(uTime * 0.5 + seed * 23.0)) * 1.4;
          vA = smoothstep(0.2, 1.0, sin(uTime * (1.2 + seed) + seed * 50.0));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = 260.0 / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5) discard;
          gl_FragColor = vec4(vec3(1.0, 0.95, 0.45) * 2.0, vA * smoothstep(0.5, 0.0, r));
        }`,
    });
    const flies = new THREE.Points(fg, fireflyMat);
    flies.frustumCulled = false;
    ctx.add(flies);
    ctx.animate((_dt, t) => (fireflyMat.uniforms.uTime.value = t));

    for (const h of ctx.heroes) {
      if (h.kind === 'cottage') buildCottage(ctx, h);
      else if (h.kind === 'oak') buildOak(ctx, h);
      else if (h.kind === 'campfire') buildCampfire(ctx, h);
    }
  },
};

function buildCottage(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const wallTex = canvasTex(256, 128, (c, w, hh) => {
    c.fillStyle = '#a1262b';
    c.fillRect(0, 0, w, hh);
    c.fillStyle = 'rgba(0,0,0,0.18)';
    for (let x = 0; x < w; x += 16) c.fillRect(x, 0, 2, hh);
  });
  mesh(new THREE.BoxGeometry(16, 8, 11), std('#ffffff', { map: wallTex, roughness: 0.85 }), g, 0, 4, 0);
  const roof = new THREE.Shape();
  roof.moveTo(-9.5, 0);
  roof.lineTo(0, 6.5);
  roof.lineTo(9.5, 0);
  roof.lineTo(-9.5, 0);
  const r = mesh(new THREE.ExtrudeGeometry(roof, { depth: 13, bevelEnabled: false }), std('#2a2a2e', { roughness: 0.8 }), g, 0, 8, -6.5);
  r.castShadow = false;
  mesh(new THREE.BoxGeometry(1.6, 4, 1.6), std('#7a2a24'), g, 4.5, 13, 0);
  const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc66b').multiplyScalar(1.6), toneMapped: false });
  const frame = std('#ffffff', { roughness: 0.5 });
  for (const x of [-4.5, 4.5]) {
    mesh(new THREE.PlaneGeometry(2.6, 2.4), winMat, g, x, 4.5, 5.52);
    mesh(new THREE.BoxGeometry(3.0, 0.3, 0.2), frame, g, x, 4.5, 5.6);
    mesh(new THREE.BoxGeometry(0.3, 2.8, 0.2), frame, g, x, 4.5, 5.6);
  }
  mesh(new THREE.PlaneGeometry(2.2, 4.2), std('#3b5f8a', { roughness: 0.6 }), g, 0, 2.1, 5.52);
  const l = new THREE.PointLight('#ffb35c', 40, 30, 1.4);
  l.position.copy(g.localToWorld(new THREE.Vector3(0, 4, 9)));
  ctx.light(l);
  ctx.solid(h.x, h.z, 10, 14);
  ctx.spot(h.x + 9, 0, h.z + 4);
}

function buildOak(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const bark = std('#4a3220', { roughness: 0.95 });
  mesh(new THREE.CylinderGeometry(2, 3.2, 14, 12), bark, g, 0, 7, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const b = mesh(new THREE.CylinderGeometry(0.8, 1.4, 9, 8), bark, g, Math.cos(a) * 3, 15, Math.sin(a) * 3);
    b.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
  }
  const crown = puffGeo(ctx.rng, 14, 9, [4, 7]);
  mesh(crown, std('#3f7d32', { roughness: 0.9, flatShading: true }), g, 0, 20, 0);
  ctx.solid(h.x, h.z, 4, 30);
}

function buildCampfire(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const bark = std('#5a3d24');
  for (let i = 0; i < 5; i++) {
    const l = mesh(new THREE.CylinderGeometry(0.25, 0.25, 3, 8), bark, g, 0, 0.4, 0);
    l.rotation.set(Math.PI / 2 - 0.35, (i / 5) * Math.PI * 2, 0);
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    mesh(rockGeo(ctx.rng, 0.5, 0), std('#777777', { flatShading: true }), g, Math.cos(a) * 2, 0.2, Math.sin(a) * 2);
  }
  const flames: THREE.Sprite[] = [];
  for (let i = 0; i < 4; i++) {
    const f = glow(['#ff7a1a', '#ffb347', '#ffd23f', '#ff4500'][i], 3 - i * 0.4, 0.9);
    f.position.y = 1 + i * 0.5;
    g.add(f);
    flames.push(f);
  }
  const l = new THREE.PointLight('#ff8a3d', 50, 35, 1.4);
  l.position.set(h.x, ctx.heightAt(h.x, h.z) + 2.5, h.z);
  ctx.light(l);
  ctx.animate((_dt, t) => {
    flames.forEach((f, i) => f.scale.setScalar((3 - i * 0.4) * (0.85 + Math.sin(t * 11 + i * 2) * 0.15)));
    l.intensity = 44 + Math.sin(t * 13) * 6 + Math.sin(t * 7.3) * 5;
  });
  // logs to sit on
  for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.6, 0.6, 5, 10), bark, g, s * 5, 0.6, 0).rotation.x = Math.PI / 2;
}

// ═════════════════════════════ HAVET ═════════════════════════════

const hav: WorldProps = {
  groundMaterial() {
    const tex = speckleTex('#f4ddb0', [['#e6c48e', 3000], ['#fff4dc', 2600], ['#c9a46a', 600], ['#ffffff', 300]], 256, 50, 30);
    return std('#ffffff', { map: tex, roughness: 0.95 });
  },

  build(ctx) {
    const { rng } = ctx;
    const level = ctx.theme.water?.level ?? -0.9;
    const land = (x: number, z: number) => ctx.heightAt(x, z) > level + 0.6;
    const sea = (x: number, z: number) => ctx.heightAt(x, z) < level - 1.5;
    const shore = (x: number, z: number) => {
      const y = ctx.heightAt(x, z);
      return y > level - 0.6 && y < level + 0.9;
    };

    // palm trees
    const trunkTex = stripeTex(['#8a6a43', '#a5845a'], 10, 'h');
    trunkTex.wrapS = trunkTex.wrapT = THREE.RepeatWrapping;
    trunkTex.repeat.set(1, 3);
    const trunk = tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.4, 3, 0), new THREE.Vector3(1.4, 6.5, 0), new THREE.Vector3(2.8, 9.4, 0)], 0.42, 24, 8);
    const fronds: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const leaf = new THREE.PlaneGeometry(5.5, 1.3, 8, 1);
      const p = leaf.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k) + 2.75;
        p.setXYZ(k, x, -0.09 * x * x, p.getY(k) * (1 - x / 6.2));
      }
      leaf.rotateY(a);
      leaf.translate(2.8, 9.4, 0);
      fronds.push(leaf);
    }
    const crown = merge(...fronds, at(new THREE.SphereGeometry(0.55, 10, 8), 2.6, 9.0, 0.5), at(new THREE.SphereGeometry(0.55, 10, 8), 3.1, 9.0, -0.3));
    crown.computeVertexNormals();
    ctx.add(
      instance(
        [
          { geo: trunk, mat: std('#ffffff', { map: trunkTex, roughness: 0.9 }) },
          { geo: crown, mat: std('#ffffff', { roughness: 0.75, side: THREE.DoubleSide }), colors: ['#2f9e44', '#37b24d', '#2b8a3e', '#5c940d'] },
        ],
        ctx.place(46, 2.4, { scale: [1.0, 1.8], zone: land, spot: true, height: 10 }),
        rng,
      ),
    );

    // beach umbrellas (three colour schemes) with towels
    for (const cols of [['#ff4d6d', '#ffffff'], ['#3a86ff', '#ffffff'], ['#ffbe0b', '#fb5607']]) {
      const canopy = lathe([[0.01, 0], [4.2, 0], [3.0, 0.8], [0.3, 1.6], [0, 1.65]], 16);
      canopy.translate(0, 5.2, 0);
      const places = ctx.place(6, 4, { zone: land, spot: true, height: 6 });
      ctx.add(
        instance(
          [
            { geo: at(new THREE.CylinderGeometry(0.12, 0.12, 6.4, 8), 0, 3.2, 0), mat: std('#f4f4f4', { metalness: 0.4, roughness: 0.4 }) },
            { geo: canopy, mat: std('#ffffff', { map: stripeTex(cols, 8, 'v'), roughness: 0.7, side: THREE.DoubleSide }) },
            { geo: at(new THREE.BoxGeometry(2.4, 0.08, 5), 2.2, 0.06, 0.5), mat: std('#ffffff', { map: stripeTex(cols, 6, 'h'), roughness: 0.9 }) },
          ],
          places,
          rng,
        ),
      );
    }

    // beach balls
    const ballTex = stripeTex(['#ff3b3b', '#ffffff', '#3a86ff', '#ffd23f', '#ffffff', '#2fb344'], 1, 'v');
    ctx.add(instance([{ geo: at(new THREE.SphereGeometry(1, 24, 16), 0, 1, 0), mat: std('#ffffff', { map: ballTex, roughness: 0.3 }) }], ctx.place(10, 1, { zone: land, scale: [0.8, 1.4], height: 2 }), rng));

    // sandcastles
    const sand = std('#e9cf9c', { roughness: 0.95, flatShading: true });
    const castle = merge(
      at(new THREE.BoxGeometry(5, 2, 5), 0, 1, 0),
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => at(new THREE.CylinderGeometry(0.9, 1.1, 3.4, 8), sx * 2.5, 1.7, sz * 2.5))),
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => at(new THREE.ConeGeometry(1.1, 1.6, 8), sx * 2.5, 4.2, sz * 2.5))),
      at(new THREE.CylinderGeometry(1.3, 1.6, 4.5, 8), 0, 2.25, 0),
      at(new THREE.ConeGeometry(1.6, 2.4, 8), 0, 5.7, 0),
    );
    ctx.add(instance([{ geo: castle, mat: sand }], ctx.place(8, 4, { zone: land, scale: [0.7, 1.3], spot: true, height: 6 }), rng));

    // starfish
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r = i % 2 ? 0.45 : 1.2;
      if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.25, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 2 });
    starGeo.rotateX(-Math.PI / 2);
    ctx.add(instance([{ geo: starGeo, mat: std('#ffffff', { roughness: 0.7 }), colors: ['#ff7b54', '#ff4d8d', '#ffb347', '#e85d75'] }], ctx.place(26, 1, { zone: (x, z) => land(x, z) || shore(x, z), scale: [0.7, 1.3], solid: false, lift: 0.05 }), rng));

    // rocks along the shore
    ctx.add(instance([{ geo: rockGeo(rng, 1, 1, 0.7), mat: std('#ffffff', { roughness: 0.9, flatShading: true }), colors: ['#6c6f7a', '#7d7466', '#8a8178'] }], ctx.place(40, 2, { zone: shore, scale: [0.8, 3.2], height: 2 }), rng));

    // boats bobbing on the sea
    const hull = lathe([[0, 0], [1.6, 0.2], [2.0, 1.0], [2.1, 1.6]], 14);
    hull.scale(1, 1, 2.6);
    const boats: THREE.Group[] = [];
    const boatSpots = ctx.scatter.take(7, 6, 6, sea);
    for (const sp of boatSpots) {
      const b = new THREE.Group();
      mesh(hull, std(rng.pick(['#ffffff', '#e63946', '#1d4ed8', '#f4a261']), { roughness: 0.5, side: THREE.DoubleSide }), b);
      mesh(new THREE.CylinderGeometry(0.12, 0.12, 8, 6), std('#7a5230'), b, 0, 5, 0);
      const sail = new THREE.Shape();
      sail.moveTo(0, 0);
      sail.lineTo(0, 6.5);
      sail.lineTo(3.4, 0.4);
      mesh(new THREE.ShapeGeometry(sail), std('#fffaf0', { side: THREE.DoubleSide, roughness: 0.9 }), b, 0.15, 1.6, 0).rotation.y = -Math.PI / 2;
      b.position.set(sp.x, level, sp.z);
      b.rotation.y = rng.range(0, 6);
      b.userData.ph = rng.range(0, 6);
      ctx.add(b);
      boats.push(b);
    }
    // buoys
    const buoys = ctx.scatter.take(16, 1.5, 3, sea);
    const buoyMeshes: THREE.Mesh[] = [];
    const buoyMat = std('#ffffff', { map: stripeTex(['#e63946', '#ffffff'], 2, 'h'), roughness: 0.4 });
    for (const sp of buoys) buoyMeshes.push(mesh(new THREE.SphereGeometry(0.9, 16, 12), buoyMat, ctx.root, sp.x, level, sp.z));
    ctx.animate((_dt, t) => {
      for (const b of boats) {
        const ph = b.userData.ph as number;
        b.position.y = level + Math.sin(t * 1.1 + ph) * 0.35;
        b.rotation.z = Math.sin(t * 0.9 + ph) * 0.06;
        b.rotation.x = Math.cos(t * 0.8 + ph) * 0.05;
      }
      buoyMeshes.forEach((m, i) => (m.position.y = level + 0.2 + Math.sin(t * 1.6 + i) * 0.25));
    });

    // seagulls circling high up
    const gullGeo = new THREE.BufferGeometry();
    gullGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1.6, 0.5, 0, 0, 0, 0.3, 0, 0, -0.3, 1.6, 0.5, 0, 0, 0, 0.3, 0, 0, -0.3]), 3));
    gullGeo.computeVertexNormals();
    const gullMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
    const gulls: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const m = mesh(gullGeo, gullMat, ctx.root);
      m.userData = { r: rng.range(30, 120), y: rng.range(28, 55), ph: rng.range(0, 6), sp: rng.range(0.1, 0.25), cx: rng.range(-60, 60), cz: rng.range(-60, 60) };
      gulls.push(m);
    }
    ctx.animate((_dt, t) => {
      for (const m of gulls) {
        const u = m.userData as { r: number; y: number; ph: number; sp: number; cx: number; cz: number };
        const a = t * u.sp + u.ph;
        m.position.set(u.cx + Math.cos(a) * u.r, u.y + Math.sin(t * 2 + u.ph) * 1.5, u.cz + Math.sin(a) * u.r);
        m.rotation.y = -a;
        m.scale.y = 0.6 + Math.sin(t * 6 + u.ph) * 0.4;
      }
    });

    for (const h of ctx.heroes) {
      if (h.kind === 'lighthouse') buildLighthouse(ctx, h);
      else if (h.kind === 'duck') buildDuck(ctx, h, level);
      else if (h.kind === 'hut') buildHut(ctx, h);
    }
  },
};

function buildLighthouse(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const tex = stripeTex(['#e63946', '#ffffff'], 3, 'h');
  mesh(new THREE.CylinderGeometry(7, 8, 3, 24), std('#7d7466', { roughness: 0.9, flatShading: true }), g, 0, 1.5, 0);
  mesh(new THREE.CylinderGeometry(3.2, 5.2, 30, 32), std('#ffffff', { map: tex, roughness: 0.6 }), g, 0, 18, 0);
  mesh(new THREE.CylinderGeometry(4.6, 4.6, 0.8, 24), std('#2b2d42', { metalness: 0.5 }), g, 0, 33.4, 0);
  mesh(new THREE.CylinderGeometry(2.6, 2.6, 4, 16), std('#fff4c2', { emissive: '#ffd96b', emissiveIntensity: 2.4, transparent: true, opacity: 0.85 }), g, 0, 35.8, 0);
  mesh(new THREE.ConeGeometry(3.4, 3, 16), std('#e63946', { roughness: 0.5 }), g, 0, 39.3, 0);
  const halo = glow('#fff1b0', 22, 0.75);
  halo.position.y = 35.8;
  g.add(halo);
  // the rotating beam
  const beamGeo = new THREE.ConeGeometry(5, 90, 24, 1, true);
  beamGeo.translate(0, -45, 0);
  beamGeo.rotateZ(Math.PI / 2);
  // fades out along its length (v = 1 at the lamp)
  const fade = canvasTex(4, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#000000');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }, { srgb: false });
  const beamMat = new THREE.MeshBasicMaterial({ color: '#fff3c4', alphaMap: fade, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beam = new THREE.Group();
  beam.position.y = 35.8;
  const b1 = mesh(beamGeo, beamMat, beam);
  const b2 = mesh(beamGeo, beamMat, beam);
  b2.rotation.y = Math.PI;
  b1.renderOrder = b2.renderOrder = 3;
  g.add(beam);
  ctx.animate((dt) => (beam.rotation.y += dt * 0.9));
  const l = new THREE.PointLight('#ffe7a0', 60, 80, 1.2);
  l.position.set(h.x, g.position.y + 36, h.z);
  ctx.light(l);
  ctx.solid(h.x, h.z, 8, 40);
}

function buildDuck(ctx: Ctx, h: Hero, level: number): void {
  const g = heroGroup(ctx, h);
  g.position.y = level;
  const yellow = std('#ffd23f', { roughness: 0.35 });
  const body = mesh(new THREE.SphereGeometry(5, 32, 20), yellow, g, 0, 2.2, 0);
  body.scale.set(1.25, 0.8, 1);
  mesh(new THREE.SphereGeometry(3, 28, 18), yellow, g, 3.8, 6.4, 0);
  const beak = mesh(new THREE.SphereGeometry(1.4, 16, 10), std('#ff7a1a', { roughness: 0.4 }), g, 6.6, 6.0, 0);
  beak.scale.set(1.2, 0.45, 0.9);
  for (const s of [-1, 1]) {
    mesh(new THREE.SphereGeometry(0.5, 12, 8), std('#111111', { roughness: 0.2 }), g, 5.6, 7.3, s * 1.4);
  }
  const tail = mesh(new THREE.ConeGeometry(1.8, 3, 12), yellow, g, -6.2, 3.8, 0);
  tail.rotation.z = 0.9;
  ctx.animate((_dt, t) => {
    g.position.y = level + Math.sin(t * 1.2) * 0.4;
    g.rotation.z = Math.sin(t * 0.9) * 0.05;
  });
}

function buildHut(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const wood = std('#a07444', { roughness: 0.85 });
  for (const [x, z] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) mesh(new THREE.CylinderGeometry(0.3, 0.3, 6, 8), wood, g, x, 3, z);
  mesh(new THREE.BoxGeometry(9, 2.6, 1), std('#2a9d8f'), g, 0, 1.3, 3);
  mesh(new THREE.BoxGeometry(9.6, 0.3, 1.6), wood, g, 0, 2.75, 3.1);
  const roof = mesh(new THREE.ConeGeometry(7.5, 3.5, 4), std('#d9b26a', { roughness: 1, flatShading: true }), g, 0, 7.6, 0);
  roof.rotation.y = Math.PI / 4;
  const sign = textTex('ISBAR', { size: 60, color: '#ffffff', bg: '#ff4d8d', padding: 14 });
  mesh(new THREE.PlaneGeometry(4, 1.6), new THREE.MeshBasicMaterial({ map: sign, transparent: true, toneMapped: false }), g, 0, 5.4, 3.7);
  ctx.solid(h.x, h.z, 6, 9);
  ctx.spot(h.x, 0, h.z + 6);
}

export const PROPS: Record<WorldId, WorldProps> = { slik, stue, maane, skov, hav };
