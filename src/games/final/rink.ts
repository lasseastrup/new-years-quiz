import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { FINALE_TEKST as T } from '../../content/spil/finale.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { box, Build, type Mats } from '../worlds/kit.ts';
import { ball, cyl, turned } from '../../figures/shapes.ts';
import { canvasTex, merge, stripeTex } from '../kit.ts';
import { BULBS, bulbs, type Lamp, shaft } from './bulbs.ts';
import { ADULTS, Ice, KIDS, rinkShape } from './ice.ts';
import { RINK, type Side, type Team } from './sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE RINK. A tray of ice on a wooden floor, with boards full of adverts, a
//  fat striped rail round the edge, and two goals that are really exits:
//  the old year has to go out through the door. All of it lies on one `deck`,
//  so somebody big enough can lift the whole thing.
//
//  The deck's own space: the ice is y = 0, x along it, z towards the viewers.
// ─────────────────────────────────────────────────────────────────────────────

const { HL, HW, R, GOAL, DEPTH, POST } = RINK;
/** How high the ice is above the ground. */
export const DECK = 1.15;
/** The boards: high on the far side (that's where one reads the adverts), low where the viewers look in. */
const FAR = 1.35;
const NEAR = 0.72;
/** The widest goal there is room for; the boards beside a smaller one slide in and out. */
const WIDE = HW - R;
const POST_H = 2.55;
const WOOD = '#8a5a3c';
const NIGHT = '#27306a';
const SNOW = '#e2eafa';
/** The rail's stripes, as on the tall poles outside. (Red and white is a candy cane, and Christmas is over.) */
const VIOLET = '#6238cf';
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export interface Step {
  x: number;
  z: number;
  /** Out of the rink. */
  nx: number;
  nz: number;
  s: number;
}

/** A walk along the boards from the left goal to the right one, on the far side (−1) or the near one (1). */
export function path(side: Side, step = 0.45): Step[] {
  const out: Step[] = [];
  let s = 0;
  const add = (x: number, z: number, nx: number, nz: number) => {
    const last = out[out.length - 1];
    if (last) s += Math.hypot(x - last.x, z - last.z);
    out.push({ x, z, nx, nz, s });
  };
  const turn = Math.ceil((R * Math.PI) / 2 / step);
  for (let i = 0; i <= turn; i++) {
    const a = ((i / turn) * Math.PI) / 2;
    add(-(HL - R) - Math.cos(a) * R, side * (HW - R + Math.sin(a) * R), -Math.cos(a), side * Math.sin(a));
  }
  const long = Math.ceil((2 * (HL - R)) / 1.6);
  for (let i = 1; i < long; i++) add(-(HL - R) + (i / long) * 2 * (HL - R), side * HW, 0, side);
  for (let i = 0; i <= turn; i++) {
    const a = ((i / turn) * Math.PI) / 2;
    add(HL - R + Math.sin(a) * R, side * (HW - R + Math.cos(a) * R), Math.sin(a), side * Math.cos(a));
  }
  return out;
}

/**
 * Drag a profile (out from the ice, up) along a path. What's on the left of the
 * profile as one walks along it is its outside; on the near side of the rink
 * everything is mirrored, so `flip` it there.
 */
export function sweep(p: Step[], profile: [number, number][], o: { u?: [number, number]; flip?: boolean; v?: number[] } = {}): THREE.BufferGeometry {
  const total = p[p.length - 1].s;
  const [u0, u1] = o.u ?? [0, 1];
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = profile.length;
  p.forEach((q, i) => {
    profile.forEach(([out, y], j) => {
      pos.push(q.x + q.nx * out, y, q.z + q.nz * out);
      uv.push(u0 + (q.s / total) * (u1 - u0), o.v ? o.v[j] : j / (n - 1));
    });
    if (i === 0) return;
    for (let j = 0; j < n - 1; j++) {
      const a = (i - 1) * n + j;
      const b = i * n + j;
      if (o.flip) idx.push(a, a + 1, b, b, a + 1, b + 1);
      else idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const round = (cx: number, cy: number, r: number, from: number, to: number, n: number): [number, number][] =>
  [...Array(n + 1).keys()].map((i) => {
    const a = from + ((to - from) * i) / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });

// ───────────────────────────── adverts ─────────────────────────────

const LOOKS: [string, string, string][] = [
  ['#c8202f', '#fff6e0', '#ffd23e'],
  ['#fff3d6', '#22306e', '#ff5a3c'],
  ['#7a1530', '#ffe9ef', '#ff9fc0'],
  ['#8d95a6', '#f2f4f8', '#c3cad8'],
  ['#1e7a4c', '#fdfbe8', '#ffd23e'],
  ['#1f2c74', '#ffe07a', '#ffffff'],
  ['#ff8a1f', '#2b1403', '#ffffff'],
  ['#e9eef8', '#c2243a', '#2a4fc0'],
  ['#5a2a8c', '#ffe3ff', '#7ef0e0'],
  ['#0f7f94', '#eafdff', '#ffe14d'],
  ['#101532', '#8dff6a', '#ffffff'],
  ['#6b3a1c', '#ffedc4', '#ffb14a'],
];

/** Two rows of adverts: the upper one for the far side, the lower one for the near side. */
function adverts(): THREE.CanvasTexture {
  const per = Math.ceil(T.ads.length / 2);
  return canvasTex(4096, 256, (c, w, h) => {
    const cw = w / per;
    const ch = h / 2;
    for (let i = 0; i < per * 2; i++) {
      const text = T.ads[i % T.ads.length];
      const [bg, ink, mark] = LOOKS[i % LOOKS.length];
      const x = (i % per) * cw;
      const y = Math.floor(i / per) * ch;
      c.save();
      c.beginPath();
      c.rect(x, y, cw, ch);
      c.clip();
      c.fillStyle = bg;
      c.fillRect(x, y, cw, ch);
      // a bit of old-fashioned poster behind it
      c.globalAlpha = 0.16;
      c.fillStyle = mark;
      if (i % 3 === 0) for (let k = -2; k < 14; k++) c.fillRect(x + k * 64 + (k % 2) * 6, y, 30, ch);
      else if (i % 3 === 1) for (let k = 0; k < 40; k++) { c.beginPath(); c.arc(x + ((k * 97) % cw), y + ((k * 53) % ch), 9 + (k % 4) * 5, 0, 7); c.fill(); }
      else { c.beginPath(); c.moveTo(x, y + ch); c.lineTo(x + cw * 0.3, y); c.lineTo(x + cw * 0.62, y); c.lineTo(x + cw * 0.32, y + ch); c.fill(); }
      c.globalAlpha = 1;
      const [first, rest] = text.split(/ [·–] |: /);
      const big = rest ? 60 : 72;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = ink;
      const fit = (s: string, size: number, yy: number) => {
        let z = size;
        do c.font = `700 ${z}px ${FONT_FUN}`;
        while (c.measureText(s).width > cw - 56 && (z -= 3) > 20);
        c.fillText(s, x + cw / 2, yy);
      };
      fit(first, big, y + ch * (rest ? 0.4 : 0.53));
      if (rest) {
        c.fillStyle = mark;
        fit(rest, 34, y + ch * 0.79);
      }
      c.fillStyle = 'rgba(10,14,50,.55)';
      c.fillRect(x, y, 5, ch);
      c.restore();
    }
  });
}

function exitSign(): THREE.CanvasTexture {
  return canvasTex(512, 160, (c, w, h) => {
    c.fillStyle = '#03512c';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#12b45c';
    c.beginPath();
    c.roundRect(8, 8, w - 16, h - 16, 18);
    c.fill();
    c.fillStyle = '#f5fff8';
    c.font = `700 74px ${FONT_FUN}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(T.exit, w * 0.62, h * 0.54);
    // the little man who's always leaving – here it's a ball with a party hat
    c.beginPath();
    c.arc(w * 0.15, h * 0.52, 26, 0, 7);
    c.fill();
    c.lineWidth = 10;
    c.lineCap = 'round';
    c.strokeStyle = '#f5fff8';
    c.beginPath();
    c.moveTo(w * 0.13, h * 0.68);
    c.lineTo(w * 0.085, h * 0.84);
    c.moveTo(w * 0.17, h * 0.68);
    c.lineTo(w * 0.215, h * 0.8);
    c.stroke();
    c.beginPath();
    c.moveTo(w * 0.108, h * 0.38);
    c.lineTo(w * 0.142, h * 0.09);
    c.lineTo(w * 0.186, h * 0.36);
    c.fill();
  });
}

function netTex(): THREE.CanvasTexture {
  const t = canvasTex(64, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 9;
    c.strokeRect(0, 0, w, h);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ───────────────────────────── a goal ─────────────────────────────

const NU = 12;
const NV = 7;

/** What goals are made of, apart from the usual. */
export function goalMaterials(): { net: THREE.MeshStandardMaterial; beam: THREE.ShaderMaterial; map: THREE.Texture } {
  const map = netTex();
  const net = new THREE.MeshStandardMaterial({ map, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9, emissive: '#c9d8ff', emissiveIntensity: 0.12 });
  return { net, beam: shaft('#ff2430', 0.85), map };
}

/** One of the two exits. Its own space: x = 0 on the line, outwards = +x (the other one is turned round). */
export class Goal {
  readonly root = new THREE.Group();
  half = GOAL;
  private readonly posts: THREE.Group[] = [];
  private readonly bar: THREE.Mesh;
  private readonly net: THREE.Mesh<THREE.BufferGeometry>;
  private readonly lamp: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly beam: THREE.Mesh;
  private readonly push = new Float32Array((NU + 1) * (NV + 1));
  private readonly speed = new Float32Array((NU + 1) * (NV + 1));
  private calm = true;
  private alarm = 0;
  private spin = 0;
  private shown = 0;
  private wobble = 0;
  private wobbleV = 0;

  constructor(mats: Mats, net: THREE.Material, color: string, beam: THREE.Material) {
    const gloss = mats.get('gloss');
    const tone = new THREE.Color(color);
    const white = new THREE.Color('#ffffff');
    const candy = (_x: number, y: number, z: number, out: THREE.Color) => out.copy(Math.floor(y * 2.2 + z * 0.9 + 50) % 2 ? tone : white);
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      const b = new Build();
      b.add(gloss, cyl(POST, POST, POST_H, 18), (x, y, z, o) => candy(x, y + Math.atan2(z, x) * 0.32, 0, o), [0, POST_H / 2, 0]);
      b.add(gloss, ball(POST * 1.45, 18, 12), color, [0, POST_H + 0.08, 0]);
      b.add(gloss, turned([[POST * 1.9, 0], [POST * 1.8, 0.16], [POST * 1.1, 0.24]], 20), '#ffffff', [0, 0, 0]);
      // the frame at the back
      b.add(gloss, cyl(0.1, 0.1, DEPTH * 1.02, 10), '#dfe7fb', [DEPTH / 2, 0.1, 0], [0, 0, Math.PI / 2]);
      b.into(g);
      g.position.z = s * (GOAL + POST);
      this.posts.push(g);
      this.root.add(g);
    }
    const bb = new Build();
    // (one unit long: it's stretched to the goal's width)
    bb.add(gloss, new THREE.CylinderGeometry(POST * 0.92, POST * 0.92, 1, 16, 24).rotateX(Math.PI / 2), (_x, _y, z, o) => o.copy(Math.floor((z + 0.5) * 12) % 2 ? tone : white), [0, POST_H, 0]);
    bb.add(gloss, new THREE.CylinderGeometry(0.1, 0.1, 1, 10, 1).rotateX(Math.PI / 2), '#dfe7fb', [DEPTH, 0.1, 0]);
    this.bar = bb.into(this.root)[0];

    // the net: a curtain from the bar down to the back, stitched to two triangles at the sides
    const n = new THREE.BufferGeometry();
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) uv.push((i / NU) * 15, (j / NV) * 10);
    for (let j = 0; j < NV; j++)
      for (let i = 0; i < NU; i++) {
        const a = j * (NU + 1) + i;
        idx.push(a, a + 1, a + NU + 1, a + 1, a + NU + 2, a + NU + 1);
      }
    const base = (NU + 1) * (NV + 1);
    for (let k = 0; k < 2; k++) {
      // side pieces: bar corner, foot at the front, foot at the back
      for (let j = 0; j <= NV; j++) {
        const t = j / NV;
        uv.push(0, t * 10, t * 9, t * 10);
        if (j < NV) {
          const a = base + k * (NV + 1) * 2 + j * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
    }
    n.setAttribute('position', new THREE.BufferAttribute(new Float32Array((base + (NV + 1) * 4) * 3), 3).setUsage(THREE.DynamicDrawUsage));
    n.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    n.setIndex(idx);
    this.net = new THREE.Mesh(n, net);
    this.net.frustumCulled = false;
    this.net.userData.noCast = true;
    this.root.add(this.net);

    // the lamp that turns when it's in
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), new THREE.MeshBasicMaterial({ color: '#5a0d14' }));
    this.lamp.position.set(0.1, POST_H + 1.28, 0);
    this.lamp.userData.noShadow = true;
    this.beam = new THREE.Mesh(new THREE.ConeGeometry(2.1, 11, 28, 1, true).translate(0, -5.5, 0).rotateZ(-Math.PI / 2), beam);
    this.beam.position.copy(this.lamp.position);
    this.beam.visible = false;
    this.beam.userData.noShadow = true;
    this.root.add(this.lamp, this.beam);
    this.weave(0);
  }

  /** A ball in the net (z and height in the deck's space, how hard 0–1). */
  hit(z: number, y: number, k: number): void {
    for (let j = 0; j <= NV; j++)
      for (let i = 0; i <= NU; i++) {
        const pz = (i / NU - 0.5) * 2 * this.half;
        const py = (1 - j / NV) * POST_H;
        const d = Math.hypot(pz - z, (py - y) * 0.8);
        this.speed[j * (NU + 1) + i] += Math.exp(-(d * d) / 2.2) * 17 * k;
      }
    this.calm = false;
  }

  /** The post rings. */
  ring(k: number): void {
    this.wobbleV += 5 * k;
  }

  goal(): void {
    this.alarm = 3.4;
  }
  calmDown(): void {
    this.alarm = 0;
  }

  /** Everything follows the goal's width. */
  private weave(dt: number): void {
    const p = this.net.geometry.attributes.position as THREE.BufferAttribute;
    let most = 0;
    for (let j = 0; j <= NV; j++) {
      const t = j / NV;
      for (let i = 0; i <= NU; i++) {
        const q = j * (NU + 1) + i;
        const edge = i === 0 || i === NU || j === 0 || j === NV ? 0 : 1;
        if (dt > 0 && edge) {
          const pull = this.push[q - 1] + this.push[q + 1] + this.push[q - NU - 1] + this.push[q + NU + 1] - 4 * this.push[q];
          this.speed[q] += (pull * 190 - this.push[q] * 70 - this.speed[q] * 5.5) * dt;
        }
        if (!edge) this.speed[q] = this.push[q] = 0;
      }
      for (let i = 0; i <= NU; i++) {
        const q = j * (NU + 1) + i;
        this.push[q] = Math.max(-0.5, Math.min(1.5, this.push[q] + this.speed[q] * dt));
        most = Math.max(most, Math.abs(this.push[q]) + Math.abs(this.speed[q]) * 0.05);
        const z = (i / NU - 0.5) * 2 * (this.half + POST * 0.6);
        // it hangs in a soft bow
        const x = 0.35 + (DEPTH - 0.35) * Math.pow(t, 0.62) - Math.sin(t * Math.PI) * 0.16;
        p.setXYZ(q, x + this.push[q], POST_H * (1 - t) * (1 - 0.03 * Math.sin((i / NU) * Math.PI)) + 0.06, z);
      }
    }
    const base = (NU + 1) * (NV + 1);
    for (let k = 0; k < 2; k++) {
      const z = (k ? 1 : -1) * (this.half + POST * 0.6);
      for (let j = 0; j <= NV; j++) {
        const t = j / NV;
        const y = POST_H * (1 - t) + 0.06;
        p.setXYZ(base + k * (NV + 1) * 2 + j * 2, 0.05, y, z);
        p.setXYZ(base + k * (NV + 1) * 2 + j * 2 + 1, 0.35 + (DEPTH - 0.35) * Math.pow(t, 0.62) - Math.sin(t * Math.PI) * 0.16, y, z);
      }
    }
    p.needsUpdate = true;
    if (dt > 0) this.net.geometry.computeVertexNormals();
    if (most < 0.004) {
      this.calm = true;
      this.push.fill(0);
      this.speed.fill(0);
    }
  }

  update(dt: number, half: number, time: number): void {
    this.half += (half - this.half) * (1 - Math.exp(-dt * 6));
    if (Math.abs(this.half - this.shown) > 0.004) {
      this.shown = this.half;
      this.posts[0].position.z = -(this.half + POST);
      this.posts[1].position.z = this.half + POST;
      this.bar.scale.z = 2 * (this.half + POST);
      this.calm = false;
    }
    if (!this.calm && dt > 0) {
      const n = Math.max(1, Math.ceil(dt * 120));
      for (let i = 0; i < n; i++) this.weave(dt / n);
    }
    if (this.wobbleV || this.wobble) {
      this.wobbleV += (-this.wobble * 900 - this.wobbleV * 5) * dt;
      this.wobble += this.wobbleV * dt;
      if (Math.abs(this.wobble) + Math.abs(this.wobbleV) < 0.002) this.wobble = this.wobbleV = 0;
      this.root.rotation.z = this.wobble * 0.5;
    }
    this.alarm = Math.max(0, this.alarm - dt);
    const on = this.alarm > 0;
    this.beam.visible = on;
    if (on) {
      this.spin += dt * 4;
      this.beam.rotation.y = this.spin;
      this.lamp.material.color.set('#ff2a30').multiplyScalar(1.5 + Math.sin(time * 5) * 0.2);
    } else this.lamp.material.color.set('#5a0d14');
  }
}

// ───────────────────────────── all of it ─────────────────────────────

export class Rink {
  /** Lift this, and everything on it comes along. */
  readonly deck = new THREE.Group();
  readonly ice = new Ice();
  readonly goals: [Goal, Goal];
  /** The four boards beside the goals: one mesh, moved point by point when a goal grows. */
  private readonly slides: THREE.Mesh;
  private readonly slideT: Float32Array;
  private readonly wide = [0, 0];
  private readonly textures: THREE.Texture[] = [];
  private t = 0;
  private tiltX = 0;
  private tiltZ = 0;
  /** How it's lying (radians), wanted. */
  wantX = 0;
  wantZ = 0;
  private quake = 0;

  constructor(mats: Mats) {
    this.deck.position.y = DECK;
    this.deck.add(this.ice.mesh);
    const far = path(-1);
    const near = path(1);

    // ── the adverts, on the inside of both long sides and on the outside of the near one ──
    const ads = adverts();
    const adM = new THREE.MeshStandardMaterial({ map: ads, roughness: 0.42, emissiveMap: ads, emissive: '#ffffff', emissiveIntensity: 0.16 });
    const adV = (row: number) => [row ? 0.5 : 1, row ? 0 : 0.5].map((v, i) => (i ? v + 0.02 : v - 0.02)).reverse();
    const boards = new THREE.Mesh(
      merge(
        sweep(far, [[0.02, 0.1], [0.02, FAR - 0.1]], { v: adV(0), flip: false }),
        sweep(near, [[0.02, 0.06], [0.02, NEAR - 0.06]], { v: adV(1), u: [1, 0], flip: true }),
        sweep(near, [[0.56, -0.98], [0.56, 0.28]], { v: adV(1), flip: false }),
      ),
      adM,
    );
    boards.name = 'adverts';
    boards.receiveShadow = true;

    // ── a kick strip, the backs, and the wooden floor round it all ──
    const wood = mats.get('wood', 1.6);
    const b = new Build();
    const planks = (x: number, y: number, z: number, c: THREE.Color) => {
      const k = Math.floor((Math.abs(x) + Math.abs(z)) * 1.1);
      return c.set(k % 2 ? '#7d5136' : WOOD).multiplyScalar(0.92 + 0.08 * Math.sin(k * 5.1) + (y < -0.6 ? -0.12 : 0));
    };
    b.add(wood, sweep(far, [[0, 0], [0, 0.12]], {}), '#f3c52c');
    b.add(wood, sweep(near, [[0, 0], [0, 0.09]], { flip: true }), '#f3c52c');
    b.add(wood, sweep(far, [[0.46, FAR], [0.52, FAR - 0.3], [0.52, 0.02]], { flip: false }), NIGHT);
    b.add(wood, sweep(near, [[0.46, NEAR], [0.55, NEAR - 0.16], [0.55, 0.3]], { flip: true }), NIGHT);
    // the floor and the skirting. (The deck gets lifted: it has a bottom as well.)
    const floor = new THREE.ExtrudeGeometry(rinkShape(2.1), { depth: 0.26, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2, curveSegments: 14 });
    b.add(wood, floor, planks, [0, -0.36, 0], [-Math.PI / 2, 0, 0]);
    const skirt = new THREE.ExtrudeGeometry(rinkShape(1.2), { depth: 0.75, bevelEnabled: false, curveSegments: 14 });
    b.add(wood, skirt, (x, y, z, c) => planks(x, y, z, c).multiplyScalar(0.6), [0, -1.1, 0], [-Math.PI / 2, 0, 0]);
    // behind the goals
    for (const s of [-1, 1]) {
      const [from, to] = [HL + 1.7, HL + DEPTH + 1.0];
      b.add(wood, box(to - from, 0.34, WIDE * 2 + 1.5, 0.1), planks, [s * (from + to) * 0.5, -0.2, 0]);
      b.add(wood, box(to - from - 0.3, 0.62, WIDE * 2 + 0.4, 0.05), (x, y, z, c) => planks(x, y, z, c).multiplyScalar(0.6), [s * (from + to) * 0.5, -0.62, 0]);
      // (a low board, so the ball has to go over it to get out)
      b.add(wood, box(0.36, 0.74, WIDE * 2 + 1.5, 0.12), (_x, y, z, c) => c.set(y > 0.42 ? '#ffffff' : Math.floor(z * 0.72 + 20) % 2 ? NIGHT : s < 0 ? KIDS : ADULTS), [s * (to - 0.18), 0.12, 0]);
    }
    const shell = b.into(this.deck);
    shell[0].name = 'shell';
    this.deck.add(boards);

    // ── the rail: fat and soft, striped like a paper straw ──
    const stripes = stripeTex(['#fff1d6', VIOLET], 1, 'd');
    stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
    stripes.repeat.set(26, 1);
    const pipe = (y: number, r: number) => round(0.24, y, r, -Math.PI * 0.5, Math.PI * 1.5, 11).reverse();
    const railM = new THREE.MeshPhysicalMaterial({ map: stripes, roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.2 });
    const rail = new THREE.Mesh(merge(sweep(far, pipe(FAR + 0.08, 0.25)), sweep(near, pipe(NEAR + 0.06, 0.24), { flip: true })), railM);
    rail.name = 'rail';
    this.deck.add(rail);
    this.textures.push(ads, stripes);

    // ── the boards beside the goals: they slide in and out with the width ──
    const panel = new Build();
    const gloss = mats.get('gloss');
    for (let i = 0; i < 4; i++) {
      const left = i < 2;
      const tone = new THREE.Color(left ? KIDS : ADULTS).lerp(new THREE.Color('#ffffff'), 0.12);
      // one unit long; its thickness always points out of the rink
      panel.at([left ? -HL : HL, 0, 0], [0, left ? Math.PI : 0, 0]);
      panel.add(gloss, new THREE.BoxGeometry(0.44, FAR * 0.86, 1).translate(0.24, FAR * 0.43, 0.5), tone);
      panel.add(gloss, new THREE.CylinderGeometry(0.24, 0.24, 1, 12).rotateX(Math.PI / 2).translate(0.24, FAR * 0.86, 0.5), VIOLET);
    }
    this.slides = panel.into(this.deck)[0];
    this.slides.frustumCulled = false;
    const at = this.slides.geometry.attributes.position as THREE.BufferAttribute;
    at.setUsage(THREE.DynamicDrawUsage);
    this.slideT = Float32Array.from({ length: at.count }, (_, i) => Math.abs(at.getZ(i)));

    // ── the goals ──
    const { net, beam, map } = goalMaterials();
    this.textures.push(map);
    this.goals = [new Goal(mats, net, KIDS, beam), new Goal(mats, net, ADULTS, beam)];
    this.goals[0].root.position.x = -HL;
    this.goals[0].root.rotation.y = Math.PI;
    this.goals[1].root.position.x = HL;
    this.deck.add(this.goals[0].root, this.goals[1].root);
    // EXIT signs over both (one thing to draw: they never move)
    const sign = exitSign();
    this.textures.push(sign);
    const plate = (s: Side) => {
      const f = new THREE.PlaneGeometry(2.7, 0.84);
      f.rotateY(-s * Math.PI * 0.5);
      // tipped a little towards the viewers, or nobody could read it
      f.rotateY(s * 0.62);
      f.translate(s * HL - s * 0.18, POST_H + 0.76, 0.1);
      return f;
    };
    const signs = new THREE.Mesh(merge(plate(-1), plate(1)), new THREE.MeshBasicMaterial({ map: sign }));
    signs.material.color.setScalar(1.25);
    signs.userData.noShadow = true;
    this.deck.add(signs);
    const sb = new Build();
    for (const s of [-1, 1] as Side[]) {
      sb.at([s * HL, POST_H + 0.76, 0.1], [0, (-s * Math.PI) / 2 + s * 0.62, 0]);
      sb.add(gloss, box(2.94, 1.06, 0.26, 0.1), '#20304a', [0, 0, -0.02]);
      sb.add(gloss, cyl(0.06, 0.06, 0.5, 8), '#8a96b8', [-0.9, -0.6, 0]);
      sb.add(gloss, cyl(0.06, 0.06, 0.5, 8), '#8a96b8', [0.9, -0.6, 0]);
    }
    sb.into(this.deck);

    // ── bulbs along the floor's edge ──
    const lamps: Lamp[] = [];
    let n = 0;
    for (const p of [near, far]) {
      let next = 0;
      for (let i = 1; i < p.length; i++) {
        while (next <= p[i].s) {
          const k = (next - p[i - 1].s) / (p[i].s - p[i - 1].s || 1);
          const q = (a: number, c: number) => a + (c - a) * k;
          lamps.push({ x: q(p[i - 1].x, p[i].x) + q(p[i - 1].nx, p[i].nx) * 2.12, y: -0.12, z: q(p[i - 1].z, p[i].z) + q(p[i - 1].nz, p[i].nz) * 2.12, n: n++ });
          next += 0.85;
        }
      }
    }
    this.deck.add(bulbs(lamps, 0.12));
    // some snow has settled on the floor along the boards
    const s = new Build();
    const drift = mats.get('matte');
    for (const p of [far, near]) {
      const g = sweep(p, [[0.6, -0.06], [0.78, 0.1], [1.02, 0.17], [1.3, 0.1], [1.62, -0.06]], { flip: p === near });
      // (the wind has been at it: here a heap, there hardly any)
      const q = g.attributes.position as THREE.BufferAttribute;
      p.forEach((e, i) => {
        const k = clamp01(0.45 + 0.42 * Math.sin(e.s * 0.83 + (p === near ? 2 : 0)) + 0.34 * Math.sin(e.s * 2.17 + 1));
        for (let j = 0; j < 5; j++) {
          const o = 0.6 + [0, 0.18, 0.42, 0.7, 1.02][j] * (0.72 + 0.4 * k);
          q.setXYZ(i * 5 + j, e.x + e.nx * o, -0.13 + (q.getY(i * 5 + j) + 0.13) * (0.7 + 1.2 * k), e.z + e.nz * o);
        }
      });
      g.computeVertexNormals();
      s.add(drift, g, SNOW);
    }
    s.into(this.deck)[0].name = 'drift';
    for (const o of [rail, boards, ...shell]) o.receiveShadow = true;
    this.widths();
  }

  /** The boards beside the goals close the rest of the end. */
  private widths(): void {
    if (this.goals.every((g, i) => Math.abs(g.half - this.wide[i]) < 1e-3)) return;
    const at = this.slides.geometry.attributes.position as THREE.BufferAttribute;
    const per = at.count / 4;
    for (let i = 0; i < 4; i++) {
      const g = this.goals[i < 2 ? 0 : 1];
      this.wide[i < 2 ? 0 : 1] = g.half;
      const from = g.half + POST * 2 + 0.02;
      const len = Math.max(0.02, WIDE + 0.12 - from);
      // (on the left they've been turned half round, so there they run the other way)
      const dir = i < 2 ? -1 : 1;
      const begin = i % 2 ? (dir > 0 ? from : from + len) : dir > 0 ? -from - len : -from;
      for (let k = i * per; k < (i + 1) * per; k++) at.setZ(k, begin + dir * len * this.slideT[k]);
    }
    at.needsUpdate = true;
  }

  goalOf(end: Side): Goal {
    return this.goals[end < 0 ? 0 : 1];
  }

  /** Somebody jerks at it. */
  shake(k: number): void {
    this.quake = Math.max(this.quake, k * (0.25 + 0.75 * CONFIG.look.shake));
  }

  /** A point on the deck, in the world. */
  toWorld(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return this.deck.localToWorld(out.set(x, y, z));
  }

  get tilted(): number {
    return this.tiltZ;
  }

  update(dt: number, half: readonly [number, number], park: readonly [number, number]): void {
    this.t += dt;
    BULBS.uTime.value = this.t;
    const k = 1 - Math.exp(-dt * 2.6);
    this.tiltZ += (this.wantZ - this.tiltZ) * k;
    this.tiltX += (this.wantX - this.tiltX) * k;
    this.quake *= Math.exp(-dt * 3);
    const q = this.quake;
    this.deck.rotation.set(this.tiltX + Math.sin(this.t * 31) * q * 0.006, 0, this.tiltZ + Math.sin(this.t * 27) * q * 0.012);
    // it pivots on the end that isn't lifted
    this.deck.position.y = DECK + Math.abs(Math.sin(this.tiltZ)) * (HL + 1.5) + Math.abs(Math.sin(this.tiltX)) * (HW + 1.5) + Math.abs(Math.sin(this.t * 24)) * q * 0.35;
    this.deck.position.x = -Math.sin(this.tiltZ) * 0.6;
    this.deck.updateMatrixWorld();
    this.goals.forEach((g, i) => g.update(dt, half[i as Team], this.t));
    this.widths();
    this.ice.park(park[0], park[1]);
    this.ice.update(dt);
  }

  dispose(): void {
    this.ice.dispose();
    for (const t of this.textures) t.dispose();
  }
}
