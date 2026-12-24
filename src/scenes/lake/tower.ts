import * as THREE from 'three';
import { NYTAAR_TEKST as T } from '../../content/nytaar.ts';
import { studio } from '../../engine/gfx/studio.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ease as E } from '../../engine/util.ts';
import { ball, cone, cyl, ring, turned } from '../../figures/shapes.ts';
import { canvasTex } from '../../games/kit.ts';
import { box, Build, Mats } from '../../games/worlds/kit.ts';
import { flame } from '../../games/worlds/fire.ts';
import { onlyLight } from '../../games/final/bulbs.ts';
import { at, ground, inwards, pool, TOWN } from './lake.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE CLOCK TOWER. Brick and sandstone, a copper spire, bells one can see swing,
//  and a clock that is right. Over the door the year stands on a board with
//  flaps, the kind they had at railway stations – and at midnight one flap falls.
//
//  Its own space: the square is y = 0, and the door looks towards +z.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
/** Half the width of the shaft, and where each storey begins. */
const HALF = 3.7;
const Y = { shaft: 1.7, board: 20.7, balcony: 26, dial: 31, belfry: 35.6, spire: 42.2, top: 57.5 };
export const DIAL = 3.2;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 *  Light from below that only the tower knows about: `lamps` in the world, each with its colour.
 *  (It comes from such a low angle that every bump in the stone would be a bright spot: they're evened out.)
 */
function flood<M extends THREE.MeshStandardMaterial>(m: M, lamps: [THREE.Vector3, string, number, number][], power: THREE.IUniform<number>, name: string): M {
  const was = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  const g = (n: number) => n.toFixed(3);
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r);
    s.uniforms.uFlood = power;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFlood;').replace(
      '#include <opaque_fragment>',
      `{
        mat3 fW = transpose(mat3(viewMatrix)); vec3 fP = fW * (-vViewPosition) + cameraPosition; vec3 fN = fW * normalize(mix(normal, nonPerturbedNormal, 0.62)); vec3 fS = vec3(0.0); vec3 fL; float fD;
        ${lamps.map(([p, c, k, far]) => {
          const col = new THREE.Color(c);
          return `fL = vec3(${g(p.x)}, ${g(p.y)}, ${g(p.z)}) - fP; fD = length(fL); fS += vec3(${g(col.r)}, ${g(col.g)}, ${g(col.b)}) * ${g(k)} * (0.12 + 0.88 * max(dot(fN, fL / fD), 0.0)) / (1.0 + fD * fD / ${g(far * far)});`;
        }).join('\n        ')}
        outgoingLight += diffuseColor.rgb * fS * uFlood;
      }
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => `${key}|flood|${name}`;
  return m;
}

/** Old bricks, 4 × 4 units of them. */
function bricks(): THREE.CanvasTexture {
  const t = canvasTex(512, 512, (g, W, H) => {
    g.fillStyle = '#4b332b';
    g.fillRect(0, 0, W, H);
    const [bw, bh] = [W / 8, H / 24];
    for (let y = 0; y < 24; y++) for (let x = -1; x < 8; x++) {
      const k = Math.sin(x * 12.9 + y * 78.2) * 43758.5;
      const f = k - Math.floor(k);
      g.fillStyle = `hsl(${8 + f * 9}, ${46 + f * 14}%, ${27 + ((f * 7) % 1) * 13}%)`;
      g.fillRect(x * bw + (y % 2 ? bw / 2 : 0) + 1.5, y * bh + 1.5, bw - 3, bh - 3);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.25, 0.25);
  t.anisotropy = 8;
  return t;
}

/** An arched opening: a hole for a wall, or the outline of what's in it. */
function arch<S extends THREE.Path>(s: S, x: number, y: number, w: number, h: number): S {
  const r = w / 2;
  s.moveTo(x - r, y);
  s.lineTo(x - r, y + h - r);
  s.absarc(x, y + h - r, r, PI, 0, true);
  s.lineTo(x + r, y);
  s.closePath();
  return s;
}

/** A pane with bars, and somebody at home. */
function pane(): THREE.CanvasTexture {
  return canvasTex(64, 128, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h);
    l.addColorStop(0, '#ffcf7a');
    l.addColorStop(1, '#ff9b3c');
    g.fillStyle = l;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5a2c10';
    g.fillRect(w / 2 - 2, 0, 4, h);
    for (const y of [0.28, 0.52, 0.76]) g.fillRect(0, h * y - 2, w, 4);
  });
}

function dial(): THREE.CanvasTexture {
  return canvasTex(1024, 1024, (g, S) => {
    const C = S / 2;
    const disc = (r: number, f: string | CanvasGradient) => {
      g.beginPath();
      g.arc(C, C, r, 0, 7);
      g.fillStyle = f;
      g.fill();
    };
    disc(512, '#1b2c5e');
    const enamel = g.createRadialGradient(C, C, 30, C, C, 500);
    enamel.addColorStop(0, '#fffaf0');
    enamel.addColorStop(1, '#f3deb0');
    disc(498, enamel);
    disc(262, '#22376f');
    disc(252, enamel);
    // a sun in the middle, for all the hours it isn't up
    g.save();
    g.translate(C, C);
    g.fillStyle = '#e2a53a';
    for (let i = 0; i < 24; i++) {
      g.rotate(PI / 12);
      g.beginPath();
      g.moveTo(-15, -70);
      g.lineTo(0, i % 2 ? -190 : -232);
      g.lineTo(15, -70);
      g.fill();
    }
    g.restore();
    disc(78, '#e2a53a');
    disc(66, '#f8d27a');
    for (let i = 0; i < 60; i++) {
      g.save();
      g.translate(C, C);
      g.rotate((i / 60) * PI * 2);
      g.fillStyle = '#22376f';
      if (i % 5) g.fillRect(-3, -484, 6, 26);
      else g.fillRect(-9, -486, 18, 40);
      g.restore();
    }
    g.fillStyle = '#1b2c5e';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 96px ${FONT_FUN}`;
    ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => {
      g.save();
      g.translate(C, C);
      g.rotate((i / 12) * PI * 2);
      g.fillText(t, 0, -356, 150);
      g.restore();
    });
    g.font = `600 34px ${FONT_FUN}`;
    g.fillStyle = '#8a5a14';
    g.fillText(T.maker, C, C + 122);
  });
}

/** One figure on the board with the year: the upper half falls and becomes the lower half of the next. */
class Flap {
  readonly root = new THREE.Group();
  private readonly halves: { top: THREE.Mesh; bottom: THREE.Mesh; front: THREE.Mesh; back: THREE.Mesh };
  private readonly leaf = new THREE.Group();
  private readonly tex = new Map<string, THREE.CanvasTexture>();
  private shown: string;
  private next: string | null = null;
  private k = 0;
  /** It would so much like to fall (0–1). */
  itch = 0;

  constructor(digit: string, readonly w: number, readonly h: number, frame: THREE.Material) {
    this.shown = digit;
    const half = (up: boolean) => {
      const g = new THREE.PlaneGeometry(w, h / 2).translate(0, (up ? 1 : -1) * (h / 4), 0);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / 2 + (up ? 0.5 : 0));
      return g;
    };
    // (a glow of its own, or one couldn't read it in the night)
    const mesh = (up: boolean) => new THREE.Mesh(half(up), new THREE.MeshBasicMaterial({ map: this.face(digit), color: new THREE.Color(0.5, 0.5, 0.5) }));
    this.halves = { top: mesh(true), bottom: mesh(false), front: mesh(true), back: mesh(false) };
    // the back of the falling leaf is seen when it has turned over
    this.halves.back.rotation.x = PI;
    this.halves.back.scale.y = 1;
    this.halves.front.position.z = 0.02;
    this.halves.back.position.z = -0.0;
    this.leaf.add(this.halves.front, this.halves.back);
    this.leaf.position.z = 0.03;
    this.root.add(this.halves.top, this.halves.bottom, this.leaf);
    const b = new Build();
    b.add(frame, box(w + 0.16, 0.05, 0.06, 0.02), '#10131f', [0, 0, 0.08]);
    b.into(this.root);
    // the back shows the lower half of the next one, upside down on a leaf that hangs upside down
    this.halves.back.visible = false;
  }

  private face(d: string): THREE.CanvasTexture {
    let t = this.tex.get(d);
    if (t) return t;
    t = canvasTex(256, 384, (g, w, h) => {
      const l = g.createLinearGradient(0, 0, 0, h);
      l.addColorStop(0, '#232a44');
      l.addColorStop(0.5, '#161b2e');
      l.addColorStop(0.501, '#1f2640');
      l.addColorStop(1, '#0f1322');
      g.fillStyle = l;
      g.beginPath();
      g.roundRect(0, 0, w, h, 26);
      g.fill();
      g.fillStyle = '#fff1cf';
      g.font = `700 356px ${FONT_FUN}`;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.fillText(d, w / 2, h / 2 + 124, w * 0.86);
      g.fillStyle = 'rgba(0,0,0,.55)';
      g.fillRect(0, h / 2 - 2, w, 4);
    });
    this.tex.set(d, t);
    return t;
  }

  private put(m: THREE.Mesh, d: string): void {
    (m.material as THREE.MeshBasicMaterial).map = this.face(d);
  }

  /** Draw what it's going to show beforehand. */
  ready(d: string): void {
    this.face(d);
  }
  flip(d: string): void {
    if (d === this.shown) return;
    this.next = d;
    this.k = 0;
    this.put(this.halves.top, d);
    this.put(this.halves.back, d);
  }

  update(dt: number, t: number): void {
    const { leaf, halves } = this;
    if (this.next !== null) {
      this.k = Math.min(1, this.k + dt / 0.42);
      // it falls, and knocks against the bottom
      const a = E.outBounce(this.k) * PI;
      leaf.rotation.x = a;
      halves.front.visible = a < PI / 2;
      halves.back.visible = a >= PI / 2;
      if (this.k >= 1) {
        this.put(halves.bottom, this.next);
        this.put(halves.front, this.next);
        this.shown = this.next;
        this.next = null;
        leaf.rotation.x = 0;
        halves.front.visible = true;
        halves.back.visible = false;
      }
    } else leaf.rotation.x = this.itch ? Math.max(0, Math.sin(t * 31) * 0.5 + Math.sin(t * 17) * 0.4) * 0.34 * this.itch : 0;
  }

  dispose(): void {
    for (const t of this.tex.values()) t.dispose();
  }
}

export class Tower {
  readonly root = new THREE.Group();
  /** The floodlights (0 = off), and how much the clock's face shines. */
  readonly power = { value: 1 };
  readonly shine = { value: 1 };
  /** Where things are, in the world. */
  readonly dialAt = new THREE.Vector3();
  readonly topAt = new THREE.Vector3();
  readonly bellsAt = new THREE.Vector3();
  readonly boardAt = new THREE.Vector3();
  readonly doorAt = new THREE.Vector3();
  private readonly hands: { h: THREE.Object3D; m: THREE.Object3D; s: THREE.Object3D }[] = [];
  private readonly flaps: Flap[] = [];
  private readonly bells: { g: THREE.Group; v: number; a: number; hz: number }[] = [];
  private readonly beacon: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly belfry: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  private readonly env: THREE.WebGLRenderTarget;
  private readonly mats = new Mats(0.9, '#cfe0ff');
  private t = 0;
  private tremble = 0;

  constructor(renderer: THREE.WebGLRenderer, year: number) {
    const p = at(TOWN.a, TOWN.r);
    p.y = ground(p.x, p.z);
    this.root.position.copy(p);
    this.root.rotation.y = inwards(TOWN.a);
    this.root.updateMatrixWorld();
    const w = (x: number, y: number, z: number) => this.root.localToWorld(V(x, y, z));
    this.dialAt.copy(w(0, Y.dial, HALF + 1));
    this.topAt.copy(w(0, Y.top, 0));
    this.bellsAt.copy(w(0, Y.belfry + 3, 0));
    this.boardAt.copy(w(0, Y.board, HALF + 0.6));
    this.doorAt.copy(w(0, 1.6, HALF + 4));
    this.env = studio(renderer);

    const warm: [THREE.Vector3, string, number, number][] = [
      [w(-8, 0.4, 10), '#ff9a4e', 0.95, 15], [w(8, 0.4, 10), '#ff9a4e', 0.95, 15], [w(0, 24.6, 9.5), '#ffbe7c', 0.62, 8], [w(-11, 0.4, -4), '#ff7a3c', 0.75, 13], [w(11, 0.4, -4), '#ff7a3c', 0.75, 13],
    ];
    const cold: [THREE.Vector3, string, number, number][] = [[w(-6, Y.spire - 1.5, 6), '#57e6c0', 1.05, 9], [w(6, Y.spire - 1.5, 6), '#57e6c0', 1.05, 9]];
    const wall = flood(this.mats.dress(new THREE.MeshStandardMaterial({ map: bricks(), roughness: 0.9, vertexColors: true }), { snow: 0 }), warm, this.power, 'wall');
    const stone = flood(this.mats.get('stone', 2.6) as THREE.MeshStandardMaterial, warm, this.power, 'stone');
    const copper = flood(this.mats.get('plaster', 3) as THREE.MeshStandardMaterial, cold, this.power, 'copper');
    const gold = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.26, envMap: this.env.texture, envMapIntensity: 0.85 });
    const wood = flood(this.mats.get('wood', 1.2, { snow: 0 }) as THREE.MeshStandardMaterial, warm, this.power, 'wood');
    const dark = this.mats.get('gloss', 1, { snow: 0 });
    const lit = new THREE.MeshBasicMaterial({ map: pane(), color: new THREE.Color(1.15, 1.05, 0.92) });
    const SAND = '#cdbb97';
    const b = new Build();

    // ── the foot ──
    b.add(stone, box(11.4, 0.7, 11.4, 0.1), '#8d8b95', [0, 0.35, 0]);
    b.add(stone, box(9.8, 1.0, 9.8, 0.12), '#a39c93', [0, 1.2, 0]);
    for (let i = 0; i < 4; i++) b.add(stone, box(4.6 - i * 0.25, 0.42 + i * 0.36, 0.72, 0.06), '#b3aca0', [0, (0.42 + i * 0.36) / 2, 7.7 - i * 0.62]);

    // ── the shaft: four walls with real windows in them ──
    const high = Y.balcony - Y.shaft - 1;
    const side = (front: boolean) => {
      const s = new THREE.Shape();
      s.moveTo(-HALF, 0);
      if (front) {
        // (the outline goes round the door: a hole at the edge comes out wrong)
        s.lineTo(-1.35, 0);
        s.lineTo(-1.35, 2.9);
        s.absarc(0, 2.9, 1.35, PI, 0, true);
        s.lineTo(1.35, 0);
      }
      s.lineTo(HALF, 0);
      s.lineTo(HALF, high);
      s.lineTo(-HALF, high);
      s.closePath();
      const holes: [number, number, number, number][] = front ? [[-1.5, 6.4, 1, 3.2], [1.5, 6.4, 1, 3.2], [-1.5, 11.9, 1, 3.2], [1.5, 11.9, 1, 3.2]] : [[0, 3.2, 1.1, 3], [-1.5, 8.2, 1, 3.2], [1.5, 8.2, 1, 3.2], [-1.5, 13.6, 1, 3.2], [1.5, 13.6, 1, 3.2], [0, 18.6, 1.1, 2.8]];
      for (const h of holes) s.holes.push(arch(new THREE.Path(), ...h));
      return { s, holes };
    };
    for (let k = 0; k < 4; k++) {
      const { s, holes } = side(k === 0);
      const [ry, d] = [(k * PI) / 2, 0.55];
      const out = (z: number): [number, number, number] => [Math.sin(ry) * z, Y.shaft, Math.cos(ry) * z];
      b.add(wall, new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }), '#ffffff', out(HALF - d), [0, ry, 0]);
      for (const h of holes) {
        const [x, y, ww, hh] = h;
        const g = new THREE.ShapeGeometry(arch(new THREE.Shape(), 0, 0, ww + 0.1, hh + 0.05), 10);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (ww + 0.1) + 0.5, uv.getY(i) / (hh + 0.05));
        const m = new THREE.Mesh(g, lit);
        m.position.set(x, Y.shaft + y, HALF - d + 0.04).applyAxisAngle(V(0, 1, 0), ry);
        m.rotation.y = ry;
        this.root.add(m);
        // a sill, and a ring of stone round the arch
        b.at([0, 0, 0], [0, ry, 0]);
        b.add(stone, box(ww + 0.5, 0.22, 0.4, 0.05), SAND, [x, Y.shaft + y - 0.08, HALF + 0.1]);
        b.add(stone, new THREE.TorusGeometry(ww / 2 + 0.12, 0.13, 6, 14, PI), SAND, [x, Y.shaft + y + hh - ww / 2, HALF + 0.02]);
        b.at();
      }
    }
    // corners of sandstone, long and short in turns
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let i = 0; i < 26; i++) {
      const l = i % 2 ? 1.25 : 0.85;
      b.add(stone, box(i % 2 ? l : 1.25, 0.82, i % 2 ? 0.85 : l, 0.07, 1), i % 3 ? SAND : '#bfae8c', [sx * (HALF + 0.12 - (i % 2 ? l : 1.25) / 2 + 0.06), Y.shaft + 0.45 + i * 0.89, sz * (HALF + 0.12 - (i % 2 ? 0.85 : l) / 2 + 0.06)]);
    }
    for (const y of [Y.shaft + 0.1, Y.shaft + 5.4]) b.add(stone, box(HALF * 2 + 0.55, 0.4, HALF * 2 + 0.55, 0.08), SAND, [0, y, 0]);
    // the door, and a lantern on each side of it
    b.add(wood, new THREE.ShapeGeometry(arch(new THREE.Shape(), 0, 0, 2.7, 4.25), 12), '#5b2f1c', [0, Y.shaft, HALF - 0.25]);
    for (const x of [-0.9, -0.3, 0.3, 0.9]) b.add(wood, box(0.09, 3.7, 0.08, 0.02), '#3c1d10', [x, Y.shaft + 1.85, HALF - 0.2]);
    for (const y of [0.9, 2.6]) b.add(gold, box(2.5, 0.14, 0.08, 0.02), '#d8a24a', [0, Y.shaft + y, HALF - 0.16]);
    b.add(stone, new THREE.TorusGeometry(1.52, 0.24, 8, 24, PI), SAND, [0, Y.shaft + 2.9, HALF + 0.05]);
    for (const s of [-1, 1]) b.add(stone, box(0.48, 2.9, 0.4, 0.06), SAND, [s * 1.52, Y.shaft + 1.45, HALF + 0.05]);

    // ── the board with the year ──
    const BW = 1.46;
    const BH = 2.36;
    b.add(gold, box(BW * 4 + 0.95, BH + 0.62, 0.3, 0.12), '#e0a94e', [0, Y.board, HALF + 0.12]);
    b.add(dark, box(BW * 4 + 0.6, BH + 0.28, 0.32, 0.08), '#0d101c', [0, Y.board, HALF + 0.15]);
    [...String(year)].forEach((d, i) => {
      const f = new Flap(d, BW, BH, dark);
      f.root.position.set((i - 1.5) * (BW + 0.08), Y.board, HALF + 0.34);
      this.root.add(f.root);
      this.flaps.push(f);
    });

    // ── the balcony ──
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) for (const turn of [0, 1]) {
      const [u, o] = [(i - 4) * 0.86, s * (HALF + 0.32)];
      b.add(stone, box(turn ? 0.75 : 0.36, 0.95, turn ? 0.36 : 0.75, 0.08, 1), SAND, [turn ? o : u, Y.balcony - 1.2, turn ? u : o]);
    }
    b.add(stone, box(9.1, 0.55, 9.1, 0.1), '#d8c7a2', [0, Y.balcony - 0.55, 0]);
    b.add(stone, box(9.9, 0.34, 9.9, 0.08), SAND, [0, Y.balcony - 0.15, 0]);
    for (const s of [-1, 1]) for (const turn of [0, 1]) {
      const o = s * 4.7;
      b.add(stone, box(turn ? 0.3 : 9.6, 0.2, turn ? 9.6 : 0.3, 0.05), '#d8c7a2', [turn ? o : 0, Y.balcony + 1.12, turn ? 0 : o]);
      for (let i = 0; i < 15; i++) b.add(stone, cyl(0.1, 0.1, 1.05, 7), SAND, [turn ? o : (i - 7) * 0.65, Y.balcony + 0.54, turn ? (i - 7) * 0.65 : o]);
    }

    // ── the clock's storey ──
    const [CW, CH] = [4.05, Y.belfry - Y.balcony];
    const faceTex = dial();
    const face = new THREE.MeshBasicMaterial({ map: faceTex, color: '#ffffff' });
    face.onBeforeCompile = (s) => {
      s.uniforms.uShine = this.shine;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uShine;').replace('#include <opaque_fragment>', 'outgoingLight *= uShine * 0.74;\n#include <opaque_fragment>');
    };
    b.add(wall, box(CW * 2, CH, CW * 2, 0.05), '#ffffff', [0, Y.balcony + CH / 2, 0]);
    const navy = '#1b2c5e';
    for (let k = 0; k < 4; k++) {
      const ry = (k * PI) / 2;
      b.at([0, 0, 0], [0, ry, 0]);
      b.add(stone, box(CW * 2 - 0.7, CH - 1.1, 0.3, 0.08), SAND, [0, Y.dial - 0.15, CW]);
      b.add(gold, ring(DIAL + 0.16, 0.24, 72, 12), '#ffcf6a', [0, Y.dial, CW + 0.2]);
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(gold, ball(0.3, 14, 10), '#ffcf6a', [x * 3.05, Y.dial + y * 3.05, CW + 0.14], [0, 0, 0], [1, 1, 0.5]);
      b.add(dark, cyl(DIAL + 0.1, DIAL + 0.1, 0.1, 64), navy, [0, Y.dial, CW + 0.15], [PI / 2, 0, 0]);
      b.at();
      const g = new THREE.Group();
      g.rotation.y = ry;
      const f = new THREE.Mesh(new THREE.CircleGeometry(DIAL, 72), face);
      f.position.set(0, Y.dial, CW + 0.22);
      g.add(f);
      const hand = (len: number, wide: number, tail: number, color: string, z: number, tip: boolean) => {
        const h = new THREE.Group();
        const q = new Build();
        const s = new THREE.Shape();
        s.moveTo(-wide * 0.6, -tail);
        s.lineTo(-wide, len * 0.62);
        if (tip) s.quadraticCurveTo(-wide * 2.1, len * 0.78, 0, len);
        else s.lineTo(-wide * 0.4, len);
        if (!tip) s.lineTo(wide * 0.4, len);
        if (tip) s.quadraticCurveTo(wide * 2.1, len * 0.78, wide, len * 0.62);
        else s.lineTo(wide, len * 0.62);
        s.lineTo(wide * 0.6, -tail);
        s.closePath();
        q.add(dark, new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), color);
        q.into(h);
        h.position.set(0, Y.dial, CW + z);
        g.add(h);
        return h;
      };
      this.hands.push({ h: hand(1.75, 0.15, 0.4, '#14204a', 0.27, true), m: hand(2.75, 0.1, 0.55, '#14204a', 0.33, true), s: hand(2.85, 0.035, 0.75, '#d8182c', 0.39, false) });
      const pin = new Build();
      pin.add(gold, cyl(0.2, 0.2, 0.2, 18), '#ffcf6a', [0, Y.dial, CW + 0.42], [PI / 2, 0, 0]);
      pin.into(g);
      this.root.add(g);
    }
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(stone, box(0.85, CH, 0.85, 0.08), '#d8c7a2', [sx * CW, Y.balcony + CH / 2, sz * CW]);

    // ── the belfry: one can see right through it ──
    b.add(stone, box(9.2, 0.6, 9.2, 0.1), '#d8c7a2', [0, Y.belfry + 0.1, 0]);
    const open = new THREE.Shape();
    const BY = Y.spire - Y.belfry - 0.7;
    open.moveTo(-CW, 0);
    open.lineTo(CW, 0);
    open.lineTo(CW, BY);
    open.lineTo(-CW, BY);
    open.closePath();
    for (const x of [-2.55, 0, 2.55]) open.holes.push(arch(new THREE.Path(), x, 0.55, 1.95, 4.5));
    for (let k = 0; k < 4; k++) {
      const ry = (k * PI) / 2;
      b.add(stone, new THREE.ExtrudeGeometry(open, { depth: 0.6, bevelEnabled: false, curveSegments: 10 }), SAND, [Math.sin(ry) * (CW - 0.6), Y.belfry + 0.4, Math.cos(ry) * (CW - 0.6)], [0, ry, 0]);
    }
    b.add(stone, box(9.3, 0.5, 9.3, 0.1), '#d8c7a2', [0, Y.spire - 0.15, 0]);
    for (const [r, x, z, hz] of [[1.42, 0, 0.4, 0.62], [0.95, -2.2, -0.5, 0.78], [0.8, 2.2, -0.5, 0.88]]) {
      const g = new THREE.Group();
      const q = new Build();
      q.add(gold, turned([[r * 1.06, -r * 1.75], [r * 1.02, -r * 1.62], [r * 0.8, -r * 1.2], [r * 0.62, -r * 0.6], [r * 0.52, -r * 0.2], [r * 0.3, 0.02], [0, 0.05]], 36), '#ffc65a');
      q.add(dark, ball(r * 0.22, 12, 8), '#3a2a20', [0, -r * 1.75, 0]);
      q.add(wood, box(r * 1.9, 0.26, 0.3, 0.05), '#4a2c1a', [0, 0.16, 0]);
      q.into(g);
      g.position.set(x, Y.belfry + 4.75, z);
      this.root.add(g);
      this.bells.push({ g, v: 0, a: 0, hz });
    }
    this.belfry = pool('#ffb45a', 4.4, 0.5);
    this.belfry.position.set(0, Y.belfry + 0.5, 0);
    this.root.add(this.belfry);

    // ── the spire ──
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      b.add(stone, cyl(0.62, 0.62, 1.5, 12), SAND, [sx * 3.85, Y.spire + 0.7, sz * 3.85]);
      b.add(copper, cone(0.95, 2.9, 12), '#58a58c', [sx * 3.85, Y.spire + 2.85, sz * 3.85]);
      b.add(gold, ball(0.2, 12, 8), '#ffcf6a', [sx * 3.85, Y.spire + 4.4, sz * 3.85]);
    }
    const spire: [number, number][] = [[5.6, 0.1], [4.3, 1.4], [3.1, 3.6], [2.0, 6.6], [1.15, 9.6], [0.55, 12.4], [0.2, 14.2]];
    const roof = new THREE.LatheGeometry(spire.map(([r, y]) => new THREE.Vector2(r, y)), 4).rotateY(PI / 4).toNonIndexed();
    roof.computeVertexNormals();
    b.add(copper, roof, (x, y, z, c) => c.set('#4f9b84').lerp(new THREE.Color('#79c4a6'), 0.5 + 0.5 * Math.sin(y * 5.1 + Math.atan2(x, z) * 2)).multiplyScalar(0.9 + 0.2 * Math.sin((Math.abs(x) + Math.abs(z)) * 9)), [0, Y.spire, 0]);
    // (dormers, and gold along the edges)
    for (let k = 0; k < 4; k++) {
      const a = (k * PI) / 2;
      b.at([0, Y.spire, 0], [0, a, 0]);
      b.add(stone, box(1.3, 1.5, 1.2, 0.06), SAND, [0, 2.5, 2.5]);
      b.add(copper, cone(1.15, 1.4, 4).rotateY(PI / 4), '#58a58c', [0, 3.9, 2.5]);
      b.add(dark, new THREE.ShapeGeometry(arch(new THREE.Shape(), 0, 0, 0.62, 1.0), 8), '#ffb45a', [0, 2.0, 3.12]);
      b.at();
      const edge = spire.map(([r, y]) => V(Math.sin(a + PI / 4) * r * 1.01, Y.spire + y, Math.cos(a + PI / 4) * r * 1.01));
      b.add(gold, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 24, 0.07, 5), '#ffcf6a');
    }
    b.add(gold, ball(0.62, 24, 16), '#ffcf6a', [0, Y.spire + 14.6, 0]);
    b.add(gold, cyl(0.05, 0.09, 1.7, 8), '#ffcf6a', [0, Y.spire + 15.9, 0]);
    // whoever built the clock couldn't help himself: there's an antenna on top
    this.beacon = new THREE.Mesh(ball(0.34, 18, 12), new THREE.MeshBasicMaterial({ color: '#ff3b2f' }));
    this.beacon.position.set(0, Y.spire + 16.9, 0);
    this.root.add(this.beacon);

    // ── fire on both sides of the steps ──
    for (const s of [-1, 1]) {
      b.add(stone, box(1.1, 1.5, 1.1, 0.1), '#a39c93', [s * 4.4, 0.75, 7.4]);
      b.add(dark, turned([[0.2, 0], [0.5, 0.15], [0.78, 0.6], [0.86, 0.62]], 20), '#2a2230', [s * 4.4, 1.5, 7.4]);
      const f = flame(1.5, 2.5, { power: 1.7 });
      f.position.set(s * 4.4, 1.95, 7.4);
      const g = pool('#ff8a3a', 6.5, 0.5);
      g.position.set(s * 4.4, 0.06, 7.4);
      this.root.add(f, g);
    }
    onlyLight(this.root);
    b.into(this.root);
    this.root.name = 'tower';
  }

  /** What the clock shows. */
  /** What its gold sees (for other gold that stands about here). */
  get gold(): THREE.Texture {
    return this.env.texture;
  }

  time(d: Date): void {
    const s = d.getSeconds() + d.getMilliseconds() / 1000;
    const m = d.getMinutes() + s / 60;
    const h = (d.getHours() % 12) + m / 60;
    // the second hand jumps, and quivers when it lands
    const f = s % 1;
    const tick = Math.floor(s) - 1 + (f < 0.14 ? E.outCubic(f / 0.14) * 1.12 : 1 + 0.12 * Math.exp(-(f - 0.14) * 16) * Math.cos((f - 0.14) * 60));
    for (const k of this.hands) {
      k.s.rotation.z = (-(tick + 0) / 60) * PI * 2;
      k.m.rotation.z = (-m / 60) * PI * 2;
      k.h.rotation.z = (-h / 12) * PI * 2;
    }
  }

  /** The next year's figure is drawn in good time. */
  prepare(year: number): void {
    [...String(year)].forEach((d, i) => this.flaps[i]?.ready(d));
  }
  year(y: number): void {
    [...String(y)].forEach((d, i) => this.flaps[i]?.flip(d));
  }
  /** The flap that is going to fall can hardly wait (0–1). */
  set itch(k: number) {
    this.flaps[this.flaps.length - 1].itch = k;
  }

  /** The bells: all of them, or only the big one. */
  strike(k = 1, all = false): void {
    this.bells.forEach((b, i) => {
      if (i && !all) return;
      // (whoever pulls the rope lets go when it swings high enough, or it would end up on its head)
      const w = b.hz * PI * 2;
      const room = 1 - Math.hypot(b.a, b.v / w) / 0.72;
      if (room > 0) b.v += (b.a >= 0 ? -1 : 1) * 2.6 * k * (i ? 1.25 : 1) * Math.min(1, room * 1.6);
    });
    this.tremble = Math.min(1, this.tremble + 0.5 * k);
  }

  update(dt: number): void {
    this.t += dt;
    for (const f of this.flaps) f.update(dt, this.t);
    for (const b of this.bells) {
      const w = b.hz * PI * 2;
      const n = Math.max(1, Math.ceil(dt * 120));
      for (let i = 0; i < n; i++) {
        b.v += (-b.a * w * w - b.v * 0.55) * (dt / n);
        b.a += b.v * (dt / n);
      }
      b.g.rotation.x = b.a;
    }
    this.tremble *= Math.exp(-dt * 3);
    this.belfry.material.uniforms.uK.value = 0.4 + this.tremble * 0.5;
    const blink = this.t % 2 < 0.16 ? 2.6 : 0.35;
    this.beacon.material.color.setRGB(blink, blink * 0.16, blink * 0.12);
  }

  dispose(): void {
    this.env.dispose();
    for (const f of this.flaps) f.dispose();
  }
}
