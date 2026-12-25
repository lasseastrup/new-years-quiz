import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { letters } from '../../engine/gfx/letters.ts';
import { Mirror } from '../../engine/gfx/mirror.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { clamp } from '../../engine/util.ts';
import { cabinet, carpetTexture, SCREEN_FRAG, SCREEN_VERT } from '../../games/arcade/hall.ts';
import { BULBS, bulbs, forgetBulbs, string, type Lamp } from '../../games/final/bulbs.ts';
import { canvasTex, lathe, Rng } from '../../games/kit.ts';
import { box, Build, type Mats } from '../../games/worlds/kit.ts';
import { ribbon } from '../../spectacle/common.ts';
import { kransekage } from '../gala/cake.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURTS SPILLEHAL, FROM THE INSIDE: a hall as big as a railway station, with a
//  carpet nobody ever forgets, rows of small old machines along the walls, neon,
//  and everything that belongs to the last night of the year: balloons under the
//  ceiling, flags, paper streamers, and a table for those who get hungry.
//
//  The five giants aren't here (machine.ts); the floor only knows where they
//  stand, because they shine on it.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const PINK = '#ff3d9a';
const BLUE = '#2bd4ff';
const GOLD = '#ffc24d';
const VIOLET = '#8d5cff';
/** What paper and balloons come in. (No red and green together: that was last week.) */
const PARTY = ['#ff4d8d', '#ffd23f', '#3ddcff', '#a66bff', '#ff9f1c', '#fff3dc', '#4d7dff'];

/** Half its width, the wall behind the machines, the wall with the doors, and the ceiling. */
export const ROOM = { x: 31, back: -17.5, front: 33, h: 25 } as const;
/** The machines stand on an arc: this far from the middle of it, which is this far out in the hall. */
export const ARC = { r: 38, z: 31.4 } as const;
/** The polished floor under them and in front of them: its radius, and where its middle is. */
export const RING = { r: 15.8, z: 1 } as const;

/** One of the giants, as the floor sees it. */
export interface Glow {
  x: number;
  z: number;
  color: THREE.Color;
  /** How much it shines right now. */
  power: number;
}

/** A lamp that comes on when the hall does. */
interface Neon {
  m: THREE.MeshBasicMaterial;
  on: THREE.Color;
  /** When it comes on (0–0.7 on the way from dark to light), and where it is in its own slow breath. */
  at: number;
  p: number;
}

export class Decor {
  readonly root = new THREE.Group();
  readonly floor: Mirror;
  private readonly neon: Neon[] = [];
  private readonly rng = new Rng(2026);
  private readonly tubes = new Map<string, THREE.MeshBasicMaterial>();
  private readonly small: THREE.ShaderMaterial;
  private readonly carpet: THREE.Texture;
  private readonly glow: { uPool: { value: THREE.Vector4[] }; uAt: { value: THREE.Vector2[] }; uLit: { value: number }; tCarpet: { value: THREE.Texture } };
  private readonly swaying: { o: THREE.Object3D; p: number; k: number }[] = [];
  private readonly walls: THREE.MeshStandardMaterial;
  private readonly wood: THREE.InstancedMesh[] = [];
  private names: THREE.Texture | null = null;
  private t = 0;

  constructor(
    private readonly mats: Mats,
    private readonly glows: readonly Glow[],
  ) {
    this.carpet = carpetTexture(PINK, BLUE);
    this.carpet.wrapS = this.carpet.wrapT = THREE.RepeatWrapping;
    this.glow = {
      uPool: { value: glows.map((g) => new THREE.Vector4(g.color.r, g.color.g, g.color.b, 0)) },
      uAt: { value: glows.map((g) => new THREE.Vector2(g.x, g.z)) },
      uLit: { value: 0 },
      tCarpet: { value: this.carpet },
    };
    this.floor = this.ground();
    this.walls = this.shell();
    this.small = new THREE.ShaderMaterial({ name: 'SmallScreens', vertexShader: SCREEN_VERT, fragmentShader: SCREEN_FRAG, uniforms: { uTime: { value: 0 }, uOn: { value: 0 } } });
    this.rows();
    this.sign();
    this.shapes();
    this.ceiling();
    this.party();
    this.table();
  }

  // ───────────────────────────── floor and walls ─────────────────────────────

  private ground(): Mirror {
    const n = this.glows.length;
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });
    const floor = new Mirror(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.front - ROOM.back), m, {
      straight: 0.1,
      along: 0.72,
      blur: 7,
      key: 'arcade',
      uniforms: this.glow,
      head: `uniform sampler2D tCarpet; uniform vec4 uPool[${n}]; uniform vec2 uAt[${n}]; uniform float uLit;`,
      paint: /* glsl */ `
        vec2 w = vMw.xz;
        // carpet all over …
        vec3 carpet = texture2D(tCarpet, w * 0.083).rgb;
        // … except in the middle: a round floor of black tiles that somebody has polished for the occasion
        float r = length(w - vec2(0.0, ${RING.z.toFixed(1)}));
        float e = fwidth(r) + 0.003;
        vec2 arm = w - vec2(0.0, ${ARC.z.toFixed(2)});
        vec2 q = vec2(atan(arm.x, -arm.y) * ${ARC.r.toFixed(1)}, ${ARC.r.toFixed(1)} - length(arm)) / 1.24;
        vec2 f = abs(fract(q) - 0.5);
        vec2 g = fwidth(q);
        float gap = max(smoothstep(0.487 - g.x, 0.487 + g.x, f.x), smoothstep(0.487 - g.y, 0.487 + g.y, f.y));
        float odd = mod(floor(q.x) + floor(q.y), 2.0);
        vec3 tile = mix(vec3(0.016, 0.011, 0.038), vec3(0.05, 0.036, 0.11), odd) * (1.0 - 0.75 * gap);
        float on = smoothstep(${RING.r.toFixed(1)} - e, ${RING.r.toFixed(1)} + e, r);
        // (with two rings of brass and a dark one between them along the edge)
        float in_ = ${RING.r.toFixed(1)} - r;
        float dark = smoothstep(-e, e, in_) * (1.0 - smoothstep(0.85 - e, 0.85 + e, in_));
        float brass = smoothstep(-e, e, in_) * (1.0 - smoothstep(0.14 - e, 0.14 + e, in_)) + smoothstep(0.78 - e, 0.78 + e, in_) * (1.0 - smoothstep(0.86 - e, 0.86 + e, in_));
        tile = mix(tile, vec3(0.03, 0.016, 0.075), dark);
        diffuseColor.rgb = mix(tile, carpet * carpet * 0.55 + carpet * 0.5, on);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.6, 0.26), brass);
        mShine = mix(1.0 - 0.6 * gap * (1.0 - dark), 0.0, on);
        totalEmissiveRadiance += diffuseColor.rgb * on * 0.2 * uLit;
        // what the machines throw on it
        for (int i = 0; i < ${n}; i++) {
          vec2 p = w - uAt[i];
          float k = uPool[i].a * exp(-dot(p, p) * 0.052);
          totalEmissiveRadiance += (diffuseColor.rgb * 1.1 + vec3(0.012)) * uPool[i].rgb * k;
        }
      `,
    });
    floor.mesh.rotation.x = -PI / 2;
    floor.mesh.position.set(0, 0, (ROOM.front + ROOM.back) / 2);
    this.root.add(floor.mesh);
    return floor;
  }

  /** A lamp in this colour. The same one twice is the same lamp, unless it's `alone`. */
  private lamp(color: THREE.ColorRepresentation, at = 0.3, k = 1.9, alone = false): THREE.MeshBasicMaterial {
    const key = `${new THREE.Color(color).getHexString()}|${at.toFixed(2)}|${k}`;
    const old = alone ? undefined : this.tubes.get(key);
    if (old) return old;
    const m = new THREE.MeshBasicMaterial({ color: '#000000' });
    this.neon.push({ m, on: new THREE.Color(color).multiplyScalar(k), at, p: this.neon.length * 1.9 });
    if (!alone) this.tubes.set(key, m);
    return m;
  }

  private tube(points: THREE.Vector3[], color: string, at = 0.3, r = 0.11, closed = false, k = 1.9): THREE.Mesh {
    const c = new THREE.CatmullRomCurve3(points, closed, 'catmullrom', 0.12);
    const m = new THREE.Mesh(new THREE.TubeGeometry(c, Math.round(clamp(c.getLength() * 3.2, 24, 420)), r, 8, closed), this.lamp(color, at, k));
    this.root.add(m);
    return m;
  }

  private shell(): THREE.MeshStandardMaterial {
    const { mats, root } = this;
    const wide = ROOM.front - ROOM.back;
    const paper = wallpaper(new Rng(1987));
    paper.wrapS = THREE.RepeatWrapping;
    const wall = new THREE.MeshStandardMaterial({ map: paper, emissiveMap: paper, emissive: '#ffffff', emissiveIntensity: 0.1, roughness: 0.9 });
    const plane = (w: number, x: number, z: number, turn: number) => {
      const g = new THREE.PlaneGeometry(w, ROOM.h);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * w) / 50);
      const m = new THREE.Mesh(g, wall);
      m.position.set(x, ROOM.h / 2, z);
      m.rotation.y = turn;
      root.add(m);
    };
    plane(ROOM.x * 2, 0, ROOM.back, 0);
    plane(ROOM.x * 2, 0, ROOM.front, PI);
    plane(wide, -ROOM.x, (ROOM.front + ROOM.back) / 2, PI / 2);
    plane(wide, ROOM.x, (ROOM.front + ROOM.back) / 2, -PI / 2);

    // panels along the foot of the walls, with a lit edge
    const b = new Build();
    const dark = mats.get('gloss');
    const mid = (ROOM.front + ROOM.back) / 2;
    b.add(dark, box(ROOM.x * 2, 3.1, 0.5, 0.1), '#1c1038', [0, 1.55, ROOM.back + 0.25]);
    for (const s of [-1, 1]) {
      b.add(dark, box(0.5, 3.1, wide, 0.1), '#1c1038', [s * (ROOM.x - 0.25), 1.55, mid]);
      b.add(dark, box(ROOM.x - 4.4, 3.1, 0.5, 0.1), '#1c1038', [s * (4.4 + (ROOM.x - 4.4) / 2), 1.55, ROOM.front - 0.25]);
      this.tube([V(s * (ROOM.x - 0.55), 3.2, ROOM.back + 1), V(s * (ROOM.x - 0.55), 3.2, ROOM.front - 1)], s < 0 ? PINK : BLUE, 0.1, 0.07);
    }
    this.tube([V(-ROOM.x + 1, 3.2, ROOM.back + 0.55), V(ROOM.x - 1, 3.2, ROOM.back + 0.55)], VIOLET, 0.05, 0.07);

    // the way out: two glass doors, and the winter night behind them
    const frame = mats.get('metal', 1.5);
    b.add(dark, box(0.9, 9, 0.9, 0.1), '#2a1e52', [-4.2, 4.5, ROOM.front - 0.3]).add(dark, box(0.9, 9, 0.9, 0.1), '#2a1e52', [4.2, 4.5, ROOM.front - 0.3]);
    b.add(dark, box(9.3, 1.1, 1, 0.1), '#2a1e52', [0, 8.6, ROOM.front - 0.35]);
    for (const x of [-3.7, -0.12, 0.12, 3.7]) b.add(frame, box(0.18, 8, 0.2, 0.04), '#b9b4cc', [x, 4, ROOM.front - 0.35]);
    for (const x of [-0.5, 0.5]) b.add(mats.get('gold'), new THREE.CapsuleGeometry(0.07, 1.6, 4, 10), '#ffcf6a', [x, 3.6, ROOM.front - 0.6]);
    const night = canvasTex(256, 256, (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0d1a4a');
      sky.addColorStop(0.62, '#31509a');
      sky.addColorStop(0.72, '#dfe9ff');
      sky.addColorStop(1, '#8ea6dc');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      const r = new Rng(5);
      for (let i = 0; i < 16; i++) {
        const [x, y, s] = [r.next() * w, h * r.range(0.5, 0.7), r.range(5, 13)];
        const l = g.createRadialGradient(x, y, 0, x, y, s);
        l.addColorStop(0, 'rgba(255,214,140,.95)');
        l.addColorStop(1, 'rgba(255,190,110,0)');
        g.fillStyle = l;
        g.fillRect(x - s, y - s, s * 2, s * 2);
      }
    });
    const out = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 8), new THREE.MeshBasicMaterial({ map: night, color: '#9a9a9a' }));
    out.position.set(0, 4, ROOM.front - 0.12);
    out.rotation.y = PI;
    root.add(out);
    b.into(root);
    return wall;
  }

  // ───────────────────────────── the small machines ─────────────────────────────

  private rows(): void {
    const { rng } = this;
    const spots: { x: number; z: number; r: number }[] = [];
    const gap = 2.45;
    for (const s of [-1, 1]) {
      for (const [x, from, to] of [[ROOM.x - 1.6, -15, 29], [22.4, -9, 20]] as const) {
        for (let z = from; z <= to; z += gap) {
          // (a way through, now and then)
          if (Math.abs(((z + 40) % 14.7) - 7) < 1) continue;
          spots.push({ x: s * x, z, r: -s * (PI / 2) });
        }
      }
      for (let i = 0; i < 5; i++) spots.push({ x: s * (16.4 + i * gap), z: ROOM.back + 1.7, r: 0 });
      for (let i = 0; i < 9; i++) spots.push({ x: s * (7.4 + i * gap), z: ROOM.front - 1.7, r: PI });
    }
    const { body, screen, sign } = cabinet();
    const bodies = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.42, metalness: 0.15 }), spots.length);
    const screens = new THREE.InstancedMesh(screen, this.small, spots.length);
    const names = this.lamp('#ffffff', 0.35, 1, true);
    names.map = this.names = marquee();
    const signs = new THREE.InstancedMesh(sign, names, spots.length);
    const seeds = new Float32Array(spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = V(0, 1, 0);
    const cols = ['#ff3d6e', '#2f7bff', '#ffc21f', '#8d4dff', '#ff7a1f', '#1fc7d8', '#e04bd0'];
    const c = new THREE.Color();
    spots.forEach((s, i) => {
      q.setFromAxisAngle(up, s.r + rng.range(-0.04, 0.04));
      m.compose(V(s.x, 0, s.z), q, V(0.76, 0.76, 0.76));
      for (const im of [bodies, screens, signs]) im.setMatrixAt(i, m);
      c.set(cols[(i * 3 + Math.floor(i / 9)) % cols.length]);
      bodies.setColorAt(i, c);
      signs.setColorAt(i, c.lerp(new THREE.Color('#ffffff'), 0.12).multiplyScalar(1.5));
      seeds[i] = rng.next() * 100;
    });
    screen.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 1));
    for (const im of [bodies, screens, signs]) {
      im.computeBoundingSphere();
      this.root.add(im);
      this.floor.unmirrored.push(im);
      this.wood.push(im);
    }
  }

  // ───────────────────────────── the sign ─────────────────────────────

  private sign(): void {
    const { mats } = this;
    const g = new THREE.Group();
    g.position.set(0, 15.9, -12.2);
    const b = new Build();
    const word = (text: string, height: number, y: number, z: number, colors: string[], from: number) => {
      const o = { height, depth: 0.2, gap: 0.09 };
      const front = letters(text, { ...o, depth: 0.03, bevel: 0 });
      letters(text, o).forEach((l, i) => {
        b.add(mats.get('gloss'), l.geo, '#1b1236', [l.x, y, z]);
        const tube = new THREE.Mesh(front[i].geo, this.lamp(colors[i % colors.length], from + i * 0.035, 1.9, true));
        // (just outside the body: that reaches (0.2 / 2 + 0.045) × its height)
        tube.position.set(front[i].x, y, z + height * 0.15);
        g.add(tube);
      });
    };
    b.add(mats.get('gloss'), box(24.6, 4.5, 0.6, 0.3), '#241848', [0, 1.45, -0.55]);
    b.add(mats.get('gloss'), box(12.6, 2.9, 0.5, 0.3), '#241848', [0, 5.05, -0.6]);
    word('SPILLEHAL', 2.8, 0.05, 0, [PINK, '#ff7a3d', GOLD, '#6fe07a', BLUE, '#a07bff', PINK, '#ff7a3d', GOLD], 0.3);
    word('KURTS', 1.95, 4.05, -0.1, ['#ffe08a'], 0.2);
    // it hangs from the roof
    for (const x of [-11, -5.6, 5.6, 11]) b.add(mats.get('metal'), new THREE.CylinderGeometry(0.06, 0.06, 7, 8), '#8a84a8', [x, 6.6, -0.6]);
    const around: Lamp[] = [];
    const frame = (hx: number, y0: number, y1: number, z: number) => {
      const p = new THREE.Path();
      p.moveTo(-hx, y0);
      p.lineTo(hx, y0);
      p.lineTo(hx, y1);
      p.lineTo(-hx, y1);
      p.lineTo(-hx, y0);
      const n = Math.round(p.getLength() / 0.62);
      p.getSpacedPoints(n).slice(0, n).forEach((v, i) => around.push({ x: v.x, y: v.y, z, n: i }));
    };
    frame(12.1, -0.62, 3.5, -0.2);
    frame(6.1, 3.72, 6.32, -0.3);
    g.add(bulbs(around, 0.12, '#ffcf8a'));
    b.into(g);
    this.root.add(g);
    this.floor.unmirrored.push(g);
  }

  /** Neon drawings on the walls. */
  private shapes(): void {
    const { back, x: X } = ROOM;
    // two waves behind the machines, all the way across
    for (const [y, c, p] of [[13.1, PINK, 0], [12.4, BLUE, 0.5]] as const) {
      const pts = Array.from({ length: 63 }, (_, i) => V(-X + 0.6 + i * (X * 2 - 1.2) / 62, y + Math.sin(i * 0.62 + p) * 0.55, back + 0.3));
      this.tube(pts, c, 0.15 + p * 0.1);
    }
    const draw = (pts: [number, number][], s: -1 | 1, z: number, y: number, k: number, color: string, at: number, round = false) => {
      const list = pts.map(([a, b]) => V(s * (X - 0.4), y + b * k, z - s * a * k));
      if (round) this.tube(list, color, at, 0.12, true);
      else for (let i = 0; i < list.length; i++) this.tube([list[i], list[(i + 1) % list.length]], color, at, 0.12);
    };
    const star = Array.from({ length: 10 }, (_, i): [number, number] => {
      const a = PI / 2 + (i / 10) * PI * 2;
      const r = i % 2 ? 0.45 : 1;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    const bolt: [number, number][] = [[0.15, 1.1], [-0.55, -0.1], [-0.05, -0.1], [-0.2, -1.1], [0.6, 0.25], [0.08, 0.25]];
    const heart = Array.from({ length: 40 }, (_, i): [number, number] => {
      const a = (i / 40) * PI * 2;
      return [Math.sin(a) ** 3, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 15];
    });
    const circle = (r: number) => Array.from({ length: 32 }, (_, i): [number, number] => [Math.cos((i / 32) * PI * 2) * r, Math.sin((i / 32) * PI * 2) * r]);
    for (const s of [-1, 1] as const) {
      const other = s < 0;
      draw(star, s, -8, 11.5, 3, other ? GOLD : PINK, 0.25);
      draw(heart, s, 2.5, 11.4, 2.5, other ? PINK : GOLD, 0.35, true);
      draw(bolt, s, 12.5, 11.4, 2.9, other ? BLUE : VIOLET, 0.45);
      draw(circle(2.5), s, 23, 11.4, 1, other ? VIOLET : BLUE, 0.5, true);
      draw(circle(1.6), s, 23, 11.4, 1, other ? GOLD : PINK, 0.52, true);
      // and long lines under the roof
      this.tube([V(s * (X - 0.4), 17.4, back + 1), V(s * (X - 0.4), 17.4, ROOM.front - 1)], other ? BLUE : PINK, 0.4);
    }
  }

  // ───────────────────────────── under the roof ─────────────────────────────

  private ceiling(): void {
    const { mats, root } = this;
    const wide = ROOM.front - ROOM.back;
    const mid = (ROOM.front + ROOM.back) / 2;
    const b = new Build();
    const steel = mats.get('metal', 2);
    const top = ROOM.h - 1.6;
    // three lattice girders across the hall
    const bar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number) => {
      const [a, c] = [V(x0, y0, z0), V(x1, y1, z1)];
      const d = c.clone().sub(a);
      const g = new THREE.CylinderGeometry(r, r, d.length(), 7);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()));
      b.add(steel, g, '#6a6488', a.add(c).multiplyScalar(0.5).toArray());
    };
    for (const z of [-8.5, 5, 18.5]) {
      for (const [y, dz] of [[0, -0.5], [0, 0.5], [0.95, 0]]) bar(-ROOM.x, top + y, z + dz, ROOM.x, top + y, z + dz, 0.09);
      for (let i = 0; i < 31; i++) {
        const [x0, x1] = [-ROOM.x + i * 2, -ROOM.x + (i + 1) * 2];
        const dz = i % 2 ? 0.5 : -0.5;
        bar(x0, top, z + dz, (x0 + x1) / 2, top + 0.95, z, 0.045);
        bar((x0 + x1) / 2, top + 0.95, z, x1, top, z - dz, 0.045);
      }
    }
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x * 2, wide), new THREE.MeshStandardMaterial({ color: '#0d0820', roughness: 1 }));
    roof.rotation.x = PI / 2;
    roof.position.set(0, ROOM.h, mid);
    // lamps like in an old factory
    const shade = lathe([[0.22, 0.75], [0.3, 0.7], [0.34, 0.45], [1.35, -0.25], [1.38, -0.36], [1.3, -0.34], [0.3, 0.38], [0.02, 0.4]], 36);
    const discs: THREE.BufferGeometry[] = [];
    for (const x of [-15, 0, 15]) {
      for (const z of [3.5, 14, 25]) {
        b.add(mats.get('gloss'), shade.clone(), '#3b2a78', [x, 18.4, z]);
        b.add(steel, new THREE.CylinderGeometry(0.03, 0.03, 6, 6), '#4a4466', [x, 22, z]);
        discs.push(new THREE.CircleGeometry(1.12, 28).rotateX(PI / 2).translate(x, 18.22, z));
      }
    }
    shade.dispose();
    const bulb = this.lamp('#ffe2b4', 0.55, 2.2, true);
    for (const g of discs) root.add(new THREE.Mesh(g, bulb));
    // strings of small warm lamps from wall to wall: they're on when nothing else is
    const chain: Lamp[] = [];
    for (const z of [0.5, 9, 17]) {
      chain.push(...string([[-ROOM.x + 0.5, 17, z], [-15.5, 15.2, z - 1], [0, 16.8, z], [15.5, 15.2, z - 1], [ROOM.x - 0.5, 17, z]], 0.95, 1.5, chain.length));
    }
    const chains = bulbs(chain, 0.13, '#ffc070');
    const group = new THREE.Group();
    group.add(roof, chains);
    b.into(group);
    root.add(group);
    this.floor.unmirrored.push(group);
  }

  // ───────────────────────────── the last night of the year ─────────────────────────────

  private balloonMat!: THREE.Material;
  private party(): void {
    const { rng, root, mats } = this;
    const many = quality.tier.density;
    const skin = (this.balloonMat = mats.dress(new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.06 }), { rim: '#ffffff', rimK: 0.24, wrap: 0.12 }));
    const shape = lathe([[0, -1.13], [0.1, -1.12], [0.045, -1.03], [0.1, -0.98], [0.3, -0.78], [0.58, -0.4], [0.75, 0.02], [0.76, 0.34], [0.62, 0.7], [0.36, 0.93], [0.12, 1], [0, 1.005]], 26);
    const at: { p: THREE.Vector3; s: number; tilt: number }[] = [];
    const strings: THREE.BufferGeometry[] = [];
    const cord = (from: THREE.Vector3, to: THREE.Vector3, sag = 0.12) => {
      const mid = from.clone().lerp(to, 0.5).add(V(rng.range(-sag, sag), 0, rng.range(-sag, sag)));
      strings.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, mid, to]), 8, 0.013, 4));
    };
    // those that got away: they lie under the roof, with their ribbons hanging down
    for (let i = 0; i < Math.round(76 * many); i++) {
      const s = rng.range(0.75, 1.05);
      const p = V(rng.range(-27, 27), ROOM.h - 1.1 * s - rng.range(0, 0.5), rng.range(-9, 27));
      at.push({ p, s, tilt: rng.range(-0.25, 0.25) });
      cord(p.clone().add(V(0, -1.1 * s, 0)), p.clone().add(V(rng.range(-0.3, 0.3), -rng.range(3, 5.5), rng.range(-0.3, 0.3))), 0.5);
    }
    // bunches on the floor, out at the sides
    const b = new Build();
    for (const [x, z, n, h] of [[-16.6, -5.4, 8, 6], [16.6, -5.4, 8, 6.3], [-17.6, 9, 7, 5.6], [17.6, 9, 7, 5.4], [-7.4, 28.5, 6, 6], [7.4, 28.5, 6, 6]] as const) {
      const knot = V(x, 0.5, z);
      for (let i = 0; i < n; i++) {
        const a = i * 2.4;
        const r = 0.62 * Math.sqrt(i + 0.4);
        const s = rng.range(0.82, 1);
        const p = V(x + Math.cos(a) * r * 1.05, h + 1.7 - i * 0.36 + rng.range(-0.25, 0.25), z + Math.sin(a) * r);
        at.push({ p, s, tilt: Math.cos(a) * r * -0.16 });
        cord(p.clone().add(V(0, -1.1 * s, 0)), knot, 0.1);
      }
      b.add(mats.get('gold'), box(0.8, 0.7, 0.8, 0.12), '#ffcf5a', [x, 0.35, z]);
    }
    const im = new THREE.InstancedMesh(shape, skin, at.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    at.forEach(({ p, s, tilt }, i) => {
      q.setFromEuler(new THREE.Euler(rng.range(-0.1, 0.1), rng.range(0, 6), tilt));
      im.setMatrixAt(i, m.compose(p, q, V(s, s * 1.06, s)));
      im.setColorAt(i, c.set(PARTY[(i * 5 + (i % 3)) % PARTY.length]));
    });
    im.computeBoundingSphere();
    root.add(im);
    const thread = mats.get('matte');
    for (const g of strings) b.add(thread, g, '#d8cfee');

    // flags from wall to wall
    const flags: { p: THREE.Vector3; turn: number; roll: number }[] = [];
    const line = (points: THREE.Vector3Tuple[], sag: number) => {
      for (let i = 0; i < points.length - 1; i++) {
        const [a, e] = [V(...points[i]), V(...points[i + 1])];
        const n = Math.round(a.distanceTo(e) / 1.15);
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k <= n; k++) {
          const u = k / n;
          const p = a.clone().lerp(e, u);
          p.y -= 4 * u * (1 - u) * sag;
          pts.push(p);
          if (k < n) flags.push({ p: p.clone(), turn: Math.atan2(-(e.z - a.z), e.x - a.x), roll: rng.range(-0.12, 0.12) });
        }
        b.add(thread, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.022, 5), '#fff3dc');
      }
    };
    line([[-ROOM.x + 0.4, 15.4, -13], [-14.2, 14.4, -10.4], [-13, 21.5, -11.4]], 1.5);
    line([[ROOM.x - 0.4, 15.4, -13], [14.2, 14.4, -10.4], [13, 21.5, -11.4]], 1.5);
    line([[-ROOM.x + 0.4, 18.5, -4], [-10, 21.6, 5], [10, 21.6, 5], [ROOM.x - 0.4, 18.5, -4]], 2.4);
    line([[-ROOM.x + 0.4, 18.5, 14], [-10, 21.6, 18.5], [10, 21.6, 18.5], [ROOM.x - 0.4, 18.5, 14]], 2.4);
    const flag = new THREE.BufferGeometry().setFromPoints([V(-0.46, 0, 0), V(0, -1.15, 0), V(0.46, 0, 0)]);
    flag.computeVertexNormals();
    const fm = new THREE.InstancedMesh(flag, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, side: THREE.DoubleSide }), flags.length);
    flags.forEach(({ p, turn, roll }, i) => {
      q.setFromEuler(new THREE.Euler(roll * 1.6, turn, roll * 0.5, 'YXZ'));
      fm.setMatrixAt(i, m.compose(p, q, V(1, 1, 1)));
      fm.setColorAt(i, c.set(['#ffd23f', '#ff4d8d', '#fff3dc', '#3ddcff', '#a66bff'][i % 5]));
    });
    fm.computeBoundingSphere();
    root.add(fm);
    this.floor.unmirrored.push(fm);

    // paper streamers over the girders
    const curls: THREE.BufferGeometry[] = [];
    const paper = new Build();
    for (let i = 0; i < Math.round(26 * many); i++) {
      const [x, z] = [rng.range(-25, 25), rng.pick([-8.5, 5, 18.5])];
      const long = rng.range(3, 6.4);
      const r = rng.range(0.16, 0.3);
      const turns = long * rng.range(1.1, 1.7);
      const pts = Array.from({ length: Math.round(turns * 9) }, (_, k, a = k / Math.round(turns * 9)) => V(x + Math.cos(a * turns * 6.28) * r * (0.4 + a), ROOM.h - 1.3 - a * long, z + 0.5 + Math.sin(a * turns * 6.28) * r * (0.4 + a)));
      const g = ribbon(pts, 0.13, 0, pts.length * 2);
      curls.push(g);
      paper.add(this.paper, g, PARTY[i % PARTY.length]);
    }
    const strips = new THREE.Group();
    paper.into(strips);
    root.add(strips);
    this.floor.unmirrored.push(strips);

    this.years(b);
    b.into(root);
  }
  private readonly paper = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });

  /** 2026 → 2027, in balloons of gold foil on each side of the sign. */
  private years(b: Build): void {
    const gold = this.mats.dress(new THREE.MeshPhysicalMaterial({ color: '#ffc545', metalness: 1, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.1 }), { rim: '#fff0c0', rimK: 0.3 });
    const thread = this.mats.get('matte');
    const hang = (text: string, x: number, height: number, tired: number) => {
      letters(text, { height, depth: 0.34, bevel: 0.26, gap: 0.2 }).forEach((l, i) => {
        const g = new THREE.Group();
        const y = 16.2 - tired * (0.7 + (i % 2) * 0.7);
        g.position.set(x + l.x, y + height, -11.4);
        const m = new THREE.Mesh(l.geo.translate(0, -height, 0), gold);
        g.add(m);
        g.rotation.z = tired * (i % 2 ? -0.16 : 0.12);
        this.root.add(g);
        this.swaying.push({ o: g, p: i * 1.3 + x, k: g.rotation.z });
        b.add(thread, new THREE.CylinderGeometry(0.02, 0.02, ROOM.h - y - height, 5), '#d8cfee', [x + l.x, (ROOM.h + y + height) / 2, -11.4]);
      });
    };
    // (the old one is a little short of air by now)
    hang(String(CONFIG.year), -19.6, 2.5, 1);
    hang(String(CONFIG.nextYear), 19.9, 3.3, 0);
  }

  /** Something to eat, over by the wall. */
  private table(): void {
    const { mats, root, rng } = this;
    const g = new THREE.Group();
    g.position.set(-18.4, 0, 1.6);
    g.rotation.y = PI / 2 - 0.12;
    const b = new Build();
    const cloth = mats.get('cloth', 0.7);
    const [w, d, h] = [6.4, 2.5, 1.55];
    b.add(cloth, box(w, 0.14, d, 0.06), '#26357e', [0, h, 0]);
    // the cloth hangs down all the way round, in soft folds
    const skirt = new THREE.PlaneGeometry(1, 1, 220, 8);
    const p = skirt.attributes.position as THREE.BufferAttribute;
    const round = 2 * (w + d);
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) + 0.5) * round;
      const v = 0.5 - p.getY(i);
      const [x, z, nx, nz] = u < w ? [u - w / 2, d / 2, 0, 1] : u < w + d ? [w / 2, d / 2 - (u - w), 1, 0] : u < 2 * w + d ? [w / 2 - (u - w - d), -d / 2, 0, -1] : [-w / 2, -d / 2 + (u - 2 * w - d), -1, 0];
      const out = 0.03 + v * (0.08 + 0.07 * Math.sin(u * 5.2) + 0.04 * Math.sin(u * 11.3 + 1));
      p.setXYZ(i, x + nx * out, h - v * (h - 0.06), z + nz * out);
    }
    skirt.computeVertexNormals();
    b.add(cloth, skirt, (_x, y, _z, c) => c.set(y < 0.24 ? '#ffd23f' : '#26357e'));
    const cake = kransekage(mats, 3.1, 13);
    cake.position.set(-1.9, h + 0.07, -0.1);
    g.add(cake);
    // glasses for the parents, and bottles of something with bubbles
    const glass = lathe([[0.17, 0], [0.18, 0.02], [0.025, 0.05], [0.022, 0.4], [0.1, 0.52], [0.13, 0.75], [0.115, 0.98]], 18);
    const wine = lathe([[0.02, 0.44], [0.085, 0.53], [0.115, 0.74], [0, 0.745]], 16);
    for (let i = 0; i < 9; i++) {
      const [x, z] = [0.1 + (i % 3) * 0.44 + rng.range(-0.04, 0.04), -0.5 + Math.floor(i / 3) * 0.44];
      b.add(mats.get('glass'), glass.clone(), '#eaf4ff', [x, h + 0.07, z]);
      b.add(mats.get('jelly'), wine.clone(), '#ffc94a', [x, h + 0.07, z]);
    }
    glass.dispose();
    wine.dispose();
    const bottle = lathe([[0.24, 0], [0.26, 0.05], [0.26, 0.72], [0.2, 0.95], [0.09, 1.22], [0.085, 1.45], [0, 1.46]], 24);
    for (const [x, z, c] of [[1.75, -0.35, '#1d4a34'], [2.15, 0.1, '#1d4a34'], [1.62, 0.35, '#c23a6a']] as const) {
      b.add(mats.get('gloss'), bottle.clone(), c, [x, h + 0.07, z]);
      b.add(mats.get('gold'), lathe([[0.11, 1.12], [0.105, 1.5], [0, 1.54]], 18), '#ffcf5a', [x, h + 0.07, z]);
    }
    bottle.dispose();
    // hats for those who come without one
    for (const [x, z, c, k] of [[2.75, -0.5, '#ff4d8d', 1], [2.85, 0.4, '#3ddcff', 0.85], [-0.55, 0.7, '#ffd23f', 0.8]] as const) this.hat(b, [x, h + 0.07, z], c, k);
    b.into(g);
    root.add(g);
  }

  /** A paper hat with a pom-pom (1.1 high). */
  private hat(b: Build, [x, y, z]: THREE.Vector3Tuple, color: string, k = 1): void {
    const { mats } = this;
    const c = new THREE.Color(color);
    b.add(mats.get('matte'), new THREE.ConeGeometry(0.42 * k, 1 * k, 30, 12, true), (px, py, pz, out) => {
      const a = Math.atan2(pz - z, px - x);
      out.copy(c);
      if (Math.sin(a * 3 + (py - y) * 7) > 0.35) out.set('#ffffff');
    }, [x, y + 0.5 * k, z]);
    b.add(mats.get('cloth', 0.4), new THREE.IcosahedronGeometry(0.13 * k, 2), '#fff3dc', [x, y + 1.02 * k, z]);
  }
  /** The one somebody has put on top of a sheet. */
  partyHat(size = 1.7): THREE.Group {
    const g = new THREE.Group();
    const b = new Build();
    this.hat(b, [0, 0, 0], '#ff4d8d', size);
    const tilt = new THREE.Group();
    tilt.rotation.set(0.05, 0, -0.17);
    b.into(tilt);
    g.add(tilt);
    return g;
  }

  // ───────────────────────────── as time goes by ─────────────────────────────

  /** `lights`: 0 = nearly dark, 1 = everything is on. */
  update(dt: number, lights: number): void {
    this.t += dt;
    const { t } = this;
    for (const n of this.neon) {
      const k = clamp((lights - n.at) / 0.28);
      n.m.color.copy(n.on).multiplyScalar(0.035 + 0.965 * k * k * (3 - 2 * k) * (0.95 + 0.05 * Math.sin(t * 0.8 + n.p)));
    }
    this.small.uniforms.uTime.value = t * 0.4;
    this.small.uniforms.uOn.value = 0.04 + 0.96 * clamp((lights - 0.3) / 0.4);
    this.walls.emissiveIntensity = 0.05 + 0.24 * lights;
    this.glow.uLit.value = lights;
    this.glows.forEach((g, i) => (this.glow.uPool.value[i].w = g.power));
    BULBS.uTime.value = t * 0.42;
    BULBS.uPower.value = 0.42 + 0.58 * lights;
    BULBS.uParty.value = 0;
    for (const s of this.swaying) s.o.rotation.z = s.k + Math.sin(t * 0.5 + s.p) * 0.03;
  }

  dispose(): void {
    this.floor.dispose();
    this.carpet.dispose();
    this.names?.dispose();
    this.paper.dispose();
    this.balloonMat.dispose();
    for (const im of this.wood) im.dispose();
    BULBS.uPower.value = 1;
    forgetBulbs();
  }
}

/** What it says on the small machines (too far away to read; and what it is, is a long story). */
function marquee(): THREE.CanvasTexture {
  return canvasTex(256, 74, (g, w, h) => {
    g.fillStyle = '#6a6a6a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    g.font = `700 50px ${FONT_FUN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 12;
    g.lineJoin = 'round';
    g.strokeStyle = '#1c1c1c';
    g.strokeText('★ PLIM ★', w / 2, h / 2 + 3);
    g.fillText('★ PLIM ★', w / 2, h / 2 + 3);
  });
}

/** Dark wallpaper from the nineties: big shapes in colours that are nearly the same. It's 50 units wide and as high as the hall. */
function wallpaper(rng: Rng): THREE.CanvasTexture {
  return canvasTex(2048, 1024, (g, w, h) => {
    const up = g.createLinearGradient(0, 0, 0, h);
    up.addColorStop(0, '#0d0722');
    up.addColorStop(0.5, '#1c1046');
    up.addColorStop(1, '#2a1766');
    g.fillStyle = up;
    g.fillRect(0, 0, w, h);
    const tones = ['#2f1d78', '#24166a', '#3a1f7e', '#1f2a7a', '#431c74'];
    g.lineCap = g.lineJoin = 'round';
    const put = (x: number, y: number, draw: () => void) => {
      for (const dx of [-w, 0, w]) {
        g.save();
        g.translate(x + dx, y);
        draw();
        g.restore();
      }
    };
    for (let i = 0; i < 40; i++) {
      const [x, y, r, a] = [rng.next() * w, rng.next() * h, rng.range(50, 150), rng.next() * 6];
      const c = rng.pick(tones);
      put(x, y, () => {
        g.rotate(a);
        g.fillStyle = g.strokeStyle = c;
        g.lineWidth = r * 0.2;
        g.beginPath();
        if (i % 4 === 0) {
          g.arc(0, 0, r, 0, 7);
          g.fill();
        } else if (i % 4 === 1) {
          g.moveTo(0, -r);
          g.lineTo(r * 0.9, r * 0.6);
          g.lineTo(-r * 0.9, r * 0.6);
          g.closePath();
          g.fill();
        } else if (i % 4 === 2) {
          for (let k = 0; k < 6; k++) g.lineTo((k - 2.5) * r * 0.6, (k % 2 ? -1 : 1) * r * 0.35);
          g.stroke();
        } else {
          g.arc(0, 0, r, 0, 7);
          g.stroke();
        }
      });
    }
    g.font = `700 60px ${FONT_FUN}`;
    for (let i = 0; i < 120; i++) {
      g.fillStyle = rng.pick(['#5a3fb8', '#3f56b8', '#8a3f9a']);
      g.beginPath();
      g.arc(rng.next() * w, rng.next() * h, rng.range(2, 6), 0, 7);
      g.fill();
    }
  });
}
