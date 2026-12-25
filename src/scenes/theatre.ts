import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { SunShadow, enableShadows, skyEnvironment } from '../engine/gfx/light.ts';
import { clamp, ease } from '../engine/util.ts';
import { lightBeam, type LightBeam } from '../games/arcade/podium.ts';
import type { ArcadeView } from '../games/arcade/view.ts';
import { Rng, canvasTex, merge } from '../games/kit.ts';
import { star } from '../figures/shapes.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The paper theatre: the stage where the family is made. Everything is cut out
//  of cardboard and stands in layers with real shadows between them – hills,
//  little houses with light in the windows, a sun for each team, stars on
//  strings – behind a pair of curtains.
//
//  Units: the stage floor is y = 0, the figures stand around z = 0, the front
//  edge is z = 5 and the audience is at z = 34.
// ─────────────────────────────────────────────────────────────────────────────

export type Draw = (s: THREE.Shape) => void;

/** Fibres and grain, for bumps and a slightly uneven colour. */
function fibres(size: number, dark: number): THREE.CanvasTexture {
  const rng = new Rng(404);
  return canvasTex(
    size,
    size,
    (g) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < 2600; i++) {
        const v = rng.chance(0.5) ? 0 : 255;
        g.strokeStyle = `rgba(${v},${v},${v},${rng.range(0.03, 0.12) * dark})`;
        g.lineWidth = rng.range(0.5, 1.6);
        const x = rng.next() * size;
        const y = rng.next() * size;
        const a = rng.next() * 6.3;
        const l = rng.range(4, 26);
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + rng.range(-3, 3), y + Math.sin(a) * l * 0.5 + rng.range(-3, 3), x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
    },
    { repeat: [0.28, 0.28] },
  );
}

interface Hanging {
  o: THREE.Object3D;
  p: number;
  a: number;
  spin: number;
}

export class Theatre {
  readonly root = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  /** 0 = the curtains are closed, 1 = open. */
  open = 0;
  /** 1 = drawn even further to the sides. When the camera walks round the stage, they would be in front of whoever stands at the end of the row. */
  aside = 0;
  /** What everything hangs by. */
  readonly string = new THREE.MeshStandardMaterial({ color: '#f5eee0', roughness: 1 });
  /** The red cloth along the top: it can be drawn up when something tall is on the stage. */
  readonly valance = new THREE.Group();
  /** Stars, a moon and snowflakes on strings. */
  readonly hung = new THREE.Group();
  /** How bright the coloured stage lamps are (they follow the music). */
  glow = 0.5;
  private readonly shadow: SunShadow;
  private readonly env: { dispose(): void };
  private readonly paper: THREE.CanvasTexture;
  private readonly bump: THREE.CanvasTexture;
  private readonly mats = new Map<string, THREE.MeshStandardMaterial>();
  private suns: { o: THREE.Object3D; v: number }[] = [];
  private hanging: Hanging[] = [];
  private clouds: { o: THREE.Object3D; v: number }[] = [];
  private curtains: { o: THREE.Object3D; side: number }[] = [];
  private bulbs!: THREE.InstancedMesh;
  private readonly beams: LightBeam[] = [];
  private bursts: { o: THREE.Object3D; t: number; next: number }[] = [];
  private t = 0;
  private bulbCol = new THREE.Color();

  constructor(
    view: ArcadeView,
    renderer: THREE.WebGLRenderer,
  ) {
    const scene = view.scene;
    scene.add(this.root);
    view.pipe.clearColor.set('#150a33');
    view.pipe.bloom.strict = 1;
    view.pipe.setBloom([0.42, 0.5, 1.2]);
    view.pipe.setGrade({ saturation: 1.1, contrast: 0.1, vignette: 0.42, grain: 0.02 });
    view.pipe.ao.strength = 1.1;
    view.pipe.ao.radius = 1.5;
    view.exposure = 0.94;
    this.paper = fibres(512, 0.75);
    this.bump = fibres(512, 2.2);
    this.bump.colorSpace = THREE.NoColorSpace;

    this.env = skyEnvironment(renderer, {
      top: '#7f86d8',
      horizon: '#ffd2b0',
      ground: '#7a5a58',
      lamps: [
        { dir: [-0.5, 0.8, 0.7], color: '#fff0d8', strength: 7, size: 0.45 },
        { dir: [1, 0.3, 0.4], color: '#8fb4ff', strength: 4, size: 0.4 },
        { dir: [-1, 0.2, 0.3], color: '#ffb070', strength: 4, size: 0.4 },
      ],
    });
    scene.environment = (this.env as unknown as { texture: THREE.Texture }).texture;
    scene.environmentIntensity = 0.42;
    this.root.add(new THREE.HemisphereLight('#dfe6ff', '#a8705a', 0.7));
    this.sun = new THREE.DirectionalLight('#fff0dc', 2.5);
    this.root.add(this.sun, this.sun.target);
    this.shadow = new SunShadow(this.sun, new THREE.Vector3(-0.42, 0.78, 0.72), { range: 19, softness: 4, strength: 0.72, depth: 70 });
    this.shadow.focus(new THREE.Vector3(0, 3, -3));

    this.backdrop();
    this.stage();
    this.frame();
    enableShadows(this.root);
  }

  // ───────────────────────── cutting paper ─────────────────────────

  mat(color: string, o: { emissive?: string; k?: number; rough?: number } = {}): THREE.MeshStandardMaterial {
    const key = JSON.stringify([color, o]);
    let m = this.mats.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, map: this.paper, bumpMap: this.bump, bumpScale: 1.4, roughness: o.rough ?? 0.93, envMapIntensity: 0.8 });
      if (o.emissive) {
        m.emissive.set(o.emissive);
        m.emissiveIntensity = o.k ?? 1;
      }
      this.mats.set(key, m);
    }
    return m;
  }

  /** A shape cut out of coloured card with a white core. */
  sheet(draw: Draw, color: string, depth = 0.09, o: { emissive?: string; k?: number } = {}): THREE.Mesh {
    const s = new THREE.Shape();
    draw(s);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 20 });
    return new THREE.Mesh(g, [this.mat(color, o), this.mat('#fbf6ee')]);
  }

  private put(o: THREE.Object3D, x: number, y: number, z: number, parent: THREE.Object3D = this.root): THREE.Object3D {
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }

  /** Glue everything under `o` that never moves together, one mesh per colour: far fewer things to draw. */
  private bake(o: THREE.Object3D): void {
    o.updateWorldMatrix(true, true);
    const inv = o.matrixWorld.clone().invert();
    const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const old: THREE.Mesh[] = [];
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
      old.push(m);
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const flat = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      flat.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      const groups = flat.groups.length ? flat.groups : [{ start: 0, count: flat.attributes.position.count, materialIndex: 0 }];
      for (const gr of groups) {
        const g = new THREE.BufferGeometry();
        for (const name of ['position', 'normal', 'uv']) {
          const a = flat.attributes[name] as THREE.BufferAttribute;
          g.setAttribute(name, new THREE.BufferAttribute((a.array as Float32Array).slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize));
        }
        const mat = mats[mats.length > 1 ? gr.materialIndex ?? 0 : 0];
        parts.set(mat, [...(parts.get(mat) ?? []), g]);
      }
      if (flat !== m.geometry) flat.dispose();
      m.geometry.dispose();
    });
    for (const m of old) m.removeFromParent();
    for (const [mat, list] of parts) o.add(new THREE.Mesh(merge(...list), mat));
  }

  /** A rolling edge from side to side, filled downwards. */
  private hill(rng: Rng, half: number, height: number, bumps: number, down: number): Draw {
    const waves = [...Array(4)].map((_, i) => ({ a: rng.range(0.5, 1) / (i + 1), f: bumps * (i + 1) * rng.range(0.8, 1.2), p: rng.range(0, 6.3) }));
    const y = (x: number) => height * (0.55 + 0.32 * waves.reduce((s, w) => s + w.a * Math.sin((x / half) * w.f + w.p), 0));
    return (s) => {
      s.moveTo(-half, -down);
      for (let i = 0; i <= 90; i++) {
        const x = -half + (i / 90) * half * 2;
        s.lineTo(x, y(x));
      }
      s.lineTo(half, -down);
      s.closePath();
    };
  }

  private house(rng: Rng, w: number, h: number, wall: string, roof: string): THREE.Group {
    const g = new THREE.Group();
    this.put(this.sheet((s) => { s.moveTo(-w / 2, -1); s.lineTo(w / 2, -1); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath(); }, wall), 0, 0, 0, g);
    this.put(this.sheet((s) => { s.moveTo(-w * 0.64, h - 0.06); s.lineTo(w * 0.64, h - 0.06); s.lineTo(0, h + w * 0.72); s.closePath(); }, roof), 0, 0, 0.09, g);
    // snow on the roof
    this.put(this.sheet((s) => {
      s.moveTo(0, h + w * 0.74);
      s.lineTo(-w * 0.62, h + 0.02);
      for (let i = 0; i <= 6; i++) s.lineTo(-w * 0.62 + (i / 6) * w * 0.5, h + 0.02 + (i / 6) * w * 0.52 - (i % 2 ? 0.16 : 0));
      s.lineTo(0, h + w * 0.46);
      s.closePath();
    }, '#ffffff', 0.06), 0, 0, 0.19, g);
    for (let i = 0; i < 2; i++) {
      for (let k = 0; k < Math.max(1, Math.floor(h / 0.95)); k++) {
        if (rng.chance(0.22)) continue;
        const q = w * 0.13;
        this.put(this.sheet((s) => { s.moveTo(-q, -q * 1.2); s.lineTo(q, -q * 1.2); s.lineTo(q, q * 1.2); s.lineTo(-q, q * 1.2); s.closePath(); }, '#ffe9a8', 0.03, { emissive: '#ffb53a', k: 1.5 }), (i - 0.5) * w * 0.46, 0.5 + k * 0.85, 0.09, g);
      }
    }
    return g;
  }

  private tree(h: number, color: string): THREE.Group {
    const g = new THREE.Group();
    this.put(this.sheet((s) => { s.moveTo(-0.1, -0.6); s.lineTo(0.1, -0.6); s.lineTo(0.1, 0.3); s.lineTo(-0.1, 0.3); s.closePath(); }, '#8a5a3a'), 0, 0, -0.05, g);
    for (let i = 0; i < 3; i++) {
      const w = h * (0.34 - i * 0.075);
      const y = h * (0.1 + i * 0.25);
      this.put(this.sheet((s) => { s.moveTo(-w, y); s.lineTo(w, y); s.lineTo(0, y + h * 0.42); s.closePath(); }, color, 0.07), 0, 0, i * 0.07, g);
      this.put(this.sheet((s) => { s.moveTo(0, y + h * 0.425); s.lineTo(-w * 0.38, y + h * 0.26); s.lineTo(-w * 0.12, y + h * 0.29); s.lineTo(w * 0.1, y + h * 0.24); s.lineTo(w * 0.36, y + h * 0.27); s.closePath(); }, '#ffffff', 0.05), 0, 0, i * 0.07 + 0.07, g);
    }
    return g;
  }

  // ───────────────────────── behind the figures ─────────────────────────

  private backdrop(): void {
    const rng = new Rng(2026);
    const still = new THREE.Group();
    this.root.add(still);
    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(64, 34),
      new THREE.MeshStandardMaterial({
        roughness: 1,
        map: canvasTex(16, 512, (g, w, h) => {
          const k = g.createLinearGradient(0, 0, 0, h);
          k.addColorStop(0, '#1d1158');
          k.addColorStop(0.42, '#4a2391');
          k.addColorStop(0.68, '#a63c9c');
          k.addColorStop(0.86, '#ff7a8a');
          k.addColorStop(1, '#ffc07a');
          g.fillStyle = k;
          g.fillRect(0, 0, w, h);
        }),
      }),
    );
    this.put(sky, 0, 8.6, -19);

    // a sun with paper rays for each team
    for (const side of [-1, 1]) {
      const col = side < 0 ? CONFIG.teams.kids.color : CONFIG.teams.adults.color;
      const light = `#${new THREE.Color(col).lerp(new THREE.Color('#ffffff'), 0.34).getHexString()}`;
      const g = new THREE.Group();
      const rays: THREE.BufferGeometry[] = [];
      const n = 15;
      for (let i = 0; i < n; i++) {
        const s = new THREE.Shape();
        const a = (i / n) * Math.PI * 2;
        const b = a + (Math.PI / n) * 1.02;
        s.moveTo(Math.cos(a) * 2, Math.sin(a) * 2);
        s.lineTo(Math.cos(a) * 14.5, Math.sin(a) * 14.5);
        s.lineTo(Math.cos((a + b) / 2) * 15.4, Math.sin((a + b) / 2) * 15.4);
        s.lineTo(Math.cos(b) * 14.5, Math.sin(b) * 14.5);
        s.lineTo(Math.cos(b) * 2, Math.sin(b) * 2);
        s.closePath();
        rays.push(new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false, curveSegments: 4 }));
      }
      g.add(new THREE.Mesh(merge(...rays), this.mat(col)));
      const disc = this.sheet((s) => s.absarc(0, 0, 3.9, 0, 6.3, false), light, 0.14);
      this.put(disc, 0, 0, 0.35, g);
      this.put(this.sheet((s) => s.absarc(0, 0, 3.1, 0, 6.3, false), col, 0.1), 0, 0, 0.62, g);
      this.bake(g);
      this.put(g, side * 10.6, 5.4, side < 0 ? -17.4 : -16.9);
      this.suns.push({ o: g, v: side * -0.045 });
    }

    // hills in layers, with a village on them
    const layers: [number, number, string, number][] = [
      [-14.6, 4.6, '#6a4ab8', 4.2],
      [-12.4, 3.5, '#8f6fd6', 5.4],
      [-10.2, 2.7, '#b9a4ee', 6.6],
      [-8.1, 1.8, '#e4dcfb', 5.2],
    ];
    layers.forEach(([z, h, col, bumps], li) => {
      const half = 25 - li * 1.4;
      const draw = this.hill(rng, half, h, bumps, 5);
      const m = this.sheet(draw, col, 0.12);
      this.put(m, 0, 0, z, still);
      // where is the edge? read it back from the shape
      const s = new THREE.Shape();
      draw(s);
      const pts = s.getPoints(1);
      const edge = (x: number) => pts.reduce((a, p) => (Math.abs(p.x - x) < Math.abs(a.x - x) ? p : a), pts[1]).y;
      const walls = ['#f06a5a', '#ffb347', '#5ec6b8', '#f7e6c4', '#7aa7f0', '#ef8fb5'];
      for (let i = 0; i < 13 - li * 2; i++) {
        const x = rng.range(-half + 4, half - 4);
        if (li === 3 && Math.abs(x) < 11) continue;
        const y = edge(x) - 0.28;
        if (li >= 1 && li <= 2 && rng.chance(0.55)) {
          const o = this.house(rng, rng.range(1.1, 1.7), rng.range(1.0, 2.0), rng.pick(walls), rng.pick(['#5a3a8a', '#b03a4e', '#34508f']));
          o.scale.setScalar(1.12 - li * 0.06);
          this.put(o, x, y, z - 0.24, still);
        } else {
          this.put(this.tree(rng.range(1.7, 3.1), rng.pick(['#2f8f7a', '#3aa684', '#267a72'])), x, y, z + (rng.chance(0.5) ? 0.2 : -0.3), still);
        }
      }
    });
    this.bake(still);

    // fireworks on sticks: paper rosettes that pop up behind the hills
    const cols = ['#ffd23f', '#ff5fa2', '#4fe0d0', '#ffffff', '#ff8a3a'];
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      for (const [k, n, r] of [[0, 11, 2.0], [1, 11, 1.35], [2, 7, 0.75]] as const) {
        this.put(this.sheet((s) => star(s, r, 0.42, n), cols[(i + k * 2) % cols.length], 0.07, k ? {} : { emissive: cols[(i + k * 2) % cols.length], k: 0.25 }), 0, 0, k * 0.12, g);
      }
      const x = [-15, -7.4, -1.8, 3.6, 9, 16][i];
      this.put(g, x, 9.2 + (i % 2) * 1.7, -15.6 + (i % 2) * 0.8);
      g.scale.setScalar(0.001);
      this.bursts.push({ o: g, t: -1, next: 0.6 + i * 1.3 });
    }

    // clouds that slide across on hidden rails
    for (let i = 0; i < 4; i++) {
      const c = this.sheet((s) => {
        s.moveTo(-2.4, 0);
        s.bezierCurveTo(-3.3, 0.1, -3.1, 1.2, -2.1, 1.1);
        s.bezierCurveTo(-1.9, 2.2, -0.4, 2.3, -0.1, 1.5);
        s.bezierCurveTo(0.6, 2.4, 2.0, 1.9, 1.9, 1.0);
        s.bezierCurveTo(3.0, 1.1, 3.1, 0.0, 2.2, 0);
        s.closePath();
      }, i % 2 ? '#ffffff' : '#ffe3f0', 0.1);
      c.scale.setScalar(0.8 + (i % 3) * 0.22);
      this.put(c, -18 + i * 11, 8.6 + (i % 2) * 2.4, -13.6 + (i % 2) * 1.4);
      this.clouds.push({ o: c, v: 0.22 + i * 0.07 });
    }
  }

  // ───────────────────────── the stage ─────────────────────────

  private stage(): void {
    const planks = canvasTex(1024, 512, (g, w, h) => {
      const rng = new Rng(7);
      const n = 11;
      for (let i = 0; i < n; i++) {
        const v = rng.range(-10, 10);
        g.fillStyle = `rgb(${201 + v},${138 + v},${88 + v * 0.8})`;
        g.fillRect((i / n) * w, 0, w / n + 1, h);
        for (let k = 0; k < 22; k++) {
          g.strokeStyle = `rgba(90,45,20,${rng.range(0.05, 0.16)})`;
          g.lineWidth = rng.range(1, 2.4);
          const x = ((i + rng.next()) / n) * w;
          g.beginPath();
          g.moveTo(x, 0);
          g.bezierCurveTo(x + rng.range(-6, 6), h * 0.3, x + rng.range(-6, 6), h * 0.7, x, h);
          g.stroke();
        }
        g.fillStyle = 'rgba(60,26,10,.55)';
        g.fillRect((i / n) * w, 0, 3, h);
      }
    }, { repeat: [2, 1] });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(52, 0.6, 21), [
      ...Array(2).fill(this.mat('#b67a4c')),
      new THREE.MeshStandardMaterial({ map: planks, roughness: 0.5, envMapIntensity: 0.9 }),
      ...Array(3).fill(this.mat('#a4683e')),
    ]);
    this.put(floor, 0, -0.3, -5.5);
    // the front of the stage: red card with golden bows
    this.put(this.sheet((s) => { s.moveTo(-26, -8); s.lineTo(26, -8); s.lineTo(26, -0.1); s.lineTo(-26, -0.1); s.closePath(); }, '#8f1f47', 0.1), 0, 0, 4.92);
    const bows: THREE.BufferGeometry[] = [];
    for (let i = -8; i <= 8; i++) {
      const s = new THREE.Shape();
      s.moveTo(-1.5, 0);
      s.lineTo(1.5, 0);
      s.bezierCurveTo(1.2, -1.25, -1.2, -1.25, -1.5, 0);
      bows.push(new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false, curveSegments: 14 }).translate(i * 3, -0.12, 0));
    }
    this.put(new THREE.Mesh(merge(...bows), this.mat('#f2b632')), 0, 0, 5.04);

    // footlights
    const shell = new THREE.SphereGeometry(0.3, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2 + 0.5);
    const n = 15;
    const shells = new THREE.InstancedMesh(shell, new THREE.MeshStandardMaterial({ color: '#d9a441', metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }), n);
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 14, 10), new THREE.MeshBasicMaterial({ color: '#ffffff' }), n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 1.75;
      shells.setMatrixAt(i, m.makeTranslation(x, 0.06, 4.7));
      this.bulbs.setMatrixAt(i, m.makeTranslation(x, 0.17, 4.5));
      this.bulbs.setColorAt(i, this.bulbCol.set('#ffcf7a'));
    }
    this.root.add(shells, this.bulbs);

    for (const x of [-9.2, -3.3, 3.3, 9.2]) {
      const b = lightBeam(x < 0 ? '#ffd9a0' : '#a9c8ff', 2.4, 16);
      this.put(b, x * 0.9, 15.6, -5.2);
      b.rotation.z = x * 0.006;
      this.beams.push(b);
    }
  }

  // ───────────────────────── in front: curtains, and things on strings ─────────────────────────

  private frame(): void {
    const pleats = new THREE.PlaneGeometry(15, 17, 260, 1);
    const p = pleats.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(Math.sin(p.getX(i) * 2.3)) * 0.62 + Math.sin(p.getX(i) * 0.7) * 0.2);
    pleats.computeVertexNormals();
    const red = new THREE.MeshStandardMaterial({ color: '#c3173f', roughness: 0.62, bumpMap: this.bump, bumpScale: 0.8, side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      const g = new THREE.Group();
      const m = new THREE.Mesh(pleats, red);
      m.position.set(-side * 7.5, 8.4, 0);
      const hem = new THREE.Mesh(new THREE.BoxGeometry(15, 0.34, 0.9), this.mat('#f2b632'));
      hem.position.set(-side * 7.5, 0.16, 0.25);
      g.add(m, hem);
      this.put(g, side * 14.6, 0, 3.4);
      this.curtains.push({ o: g, side });
    }
    // the valance on top, two rows
    this.root.add(this.valance);
    for (const [dz, dy, col, w] of [[0, 0, '#a01238', 2.7], [0.5, 0.75, '#c3173f', 2.7]] as const) {
      const s: Draw = (q) => {
        const k = 13;
        q.moveTo(-w * k * 0.5, 6);
        for (let i = 0; i < k; i++) {
          const x = -w * k * 0.5 + i * w;
          if (i === 0) q.lineTo(x, 0);
          q.bezierCurveTo(x + w * 0.12, -1.35, x + w * 0.88, -1.35, x + w, 0);
        }
        q.lineTo(w * k * 0.5, 6);
        q.closePath();
      };
      this.put(this.sheet(s, col, 0.12), dy ? 0 : w / 2, 9.7 + dy, 3.7 + dz, this.valance);
      const beads: THREE.BufferGeometry[] = [];
      for (let i = -7; i <= 7; i++) beads.push(new THREE.SphereGeometry(0.13, 12, 8).translate((dy ? 0 : w / 2) + i * w, 9.6 + dy, 3.85 + dz));
      this.valance.add(new THREE.Mesh(merge(...beads), new THREE.MeshStandardMaterial({ color: '#ffd45a', metalness: 0.6, roughness: 0.3 })));
    }

    // stars, a moon and snowflakes on strings
    this.root.add(this.hung);
    const rng = new Rng(31);
    const items: [number, number, number, string][] = [
      [-13.4, 3.4, -4, 'star'], [-10.6, 2.2, -6, 'flake'], [-7.6, 3.6, -5, 'star'], [-5.0, 2.0, -7, 'star'], [-2.2, 3.2, -6, 'flake'],
      [0.6, 1.9, -7, 'moon'], [3.4, 3.1, -5, 'star'], [6.2, 2.1, -6, 'flake'], [8.8, 3.5, -5, 'star'], [11.4, 2.3, -6, 'star'], [13.6, 3.3, -4, 'flake'],
    ];
    for (const [x, len, z, kind] of items) {
      const g = new THREE.Group();
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 5), this.string);
      s.position.y = -len / 2;
      g.add(s);
      const col = rng.pick(['#ffd23f', '#ffe58a', '#ffbf2e']);
      const o =
        kind === 'star'
          ? this.sheet((q) => star(q, 0.62, 0.5, 5), col, 0.12, { emissive: '#ff9d1e', k: 0.22 })
          : kind === 'moon'
            ? this.sheet((q) => { q.absarc(0, 0, 1.05, 0.9, 5.4, false); q.absarc(0.5, 0.05, 0.84, 5.1, 1.15, true); }, '#fff3c4', 0.14, { emissive: '#ffcf6a', k: 0.35 })
            : this.flake();
      o.position.set(0, -len - (kind === 'moon' ? 1.0 : 0.6), -0.06);
      g.add(o);
      this.put(g, x, 11.6, z, this.hung);
      this.hanging.push({ o: g, p: rng.range(0, 6), a: rng.range(0.04, 0.09), spin: rng.range(0.3, 0.7) });
    }
  }

  private flake(): THREE.Mesh {
    const arms: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const g = [new THREE.BoxGeometry(0.09, 0.62, 0.07).translate(0, 0.31, 0)];
      for (const s of [-1, 1]) g.push(new THREE.BoxGeometry(0.07, 0.24, 0.07).translate(0, 0.12, 0).rotateZ(s * 0.9).translate(0, 0.32, 0));
      arms.push(merge(...g).rotateZ((i / 6) * Math.PI * 2));
    }
    return new THREE.Mesh(merge(...arms), this.mat('#ffffff'));
  }

  // ───────────────────────── things the show asks for ─────────────────────────

  private solid(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, to: THREE.Object3D): void {
    const o = new THREE.Mesh(g, m);
    o.castShadow = o.receiveShadow = true;
    this.put(o, x, y, z, to);
  }

  /** A drum to stand on. Its foot is at y = 0. */
  podium(color: string, height: number): THREE.Group {
    const g = new THREE.Group();
    const card = this.mat(color);
    const white = this.mat('#fbf6ee');
    this.solid(new THREE.CylinderGeometry(2.05, 2.16, height - 0.1, 52), card, 0, (height - 0.1) / 2, 0, g);
    this.solid(new THREE.CylinderGeometry(2.2, 2.2, 0.16, 52), white, 0, height - 0.09, 0, g);
    this.solid(new THREE.CylinderGeometry(1.86, 1.86, 0.02, 52), this.mat(`#${new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.45).getHexString()}`), 0, height, 0, g);
    return g;
  }

  /** A long box for the back row. */
  bench(width: number, height: number): THREE.Group {
    const g = new THREE.Group();
    this.solid(new THREE.BoxGeometry(width, height - 0.12, 2.3), this.mat('#5a35b0'), 0, (height - 0.12) / 2, 0, g);
    this.solid(new THREE.BoxGeometry(width + 0.3, 0.16, 2.5), this.mat('#fbf6ee'), 0, height - 0.08, 0, g);
    const n = Math.floor(width / 1.5);
    for (let i = 0; i < n; i++) {
      const s = this.sheet((q) => star(q, 0.42), i % 2 ? '#ffd23f' : '#ff7fb2', 0.06);
      s.castShadow = s.receiveShadow = true;
      this.put(s, (i - (n - 1) / 2) * 1.5, height * 0.5, 1.15, g);
    }
    return g;
  }

  private partyT = 0;
  /** Everything that can turn, pop or blink does it at once. */
  party(seconds = 9): void {
    this.partyT = seconds;
    this.bursts.forEach((b, i) => {
      if (b.t < 0) b.next = i * 0.12;
    });
  }

  // ───────────────────────── every frame ─────────────────────────

  /** `beat` 0–1 = how hard the music just hit. */
  update(dt: number, beat = 0): void {
    this.t += dt;
    const t = this.t;
    this.partyT = Math.max(0, this.partyT - dt);
    const fast = 1 + Math.min(1, this.partyT) * 5;
    for (const s of this.suns) s.o.rotation.z += s.v * dt * fast;
    for (const h of this.hanging) {
      h.o.rotation.z = Math.sin(t * 0.9 + h.p) * h.a;
      h.o.rotation.y = Math.sin(t * h.spin + h.p) * 0.55;
    }
    for (const c of this.clouds) {
      c.o.position.x += c.v * dt;
      if (c.o.position.x > 25) c.o.position.x = -25;
    }
    for (const c of this.curtains) {
      const v = ease.inOutCubic(clamp(this.open, 0, 1));
      c.o.scale.x = 1 - v * (0.76 + 0.14 * this.aside);
      c.o.rotation.y = Math.sin(t * 0.8 + c.side) * 0.012;
    }
    for (const b of this.bursts) {
      b.next -= dt;
      if (b.next <= 0 && b.t < 0) {
        b.t = 0;
        b.next = (5 + Math.random() * 5) / (this.partyT > 0 ? 3.5 : 1);
      }
      if (b.t >= 0) {
        b.t += dt;
        const k = b.t < 0.45 ? ease.outBack(b.t / 0.45) : b.t < 2.3 ? 1 : 1 - ease.inCubic(clamp((b.t - 2.3) / 0.4, 0, 1));
        b.o.scale.setScalar(Math.max(0.001, k));
        b.o.children.forEach((c, i) => (c.rotation.z = b.t * (i % 2 ? -0.9 : 0.7)));
        if (b.t > 2.7) b.t = -1;
      }
    }
    this.beams.forEach((b, i) => (b.material.uniforms.uK.value = this.open * 0.5 * (this.glow + 0.5 * beat) * (0.72 + 0.2 * Math.sin(t * 0.7 + i * 2))));
    for (let i = 0; i < this.bulbs.count; i++) {
      const on = 1.2 + 1.5 * Math.pow(0.5 + 0.5 * Math.sin(t * 3 * Math.min(3, fast) - i * 0.7), 3) + beat;
      this.bulbs.setColorAt(i, this.bulbCol.set('#ffbe5c').multiplyScalar(on));
    }
    this.bulbs.instanceColor!.needsUpdate = true;
  }

  dispose(): void {
    this.shadow.dispose();
    this.env.dispose();
    this.paper.dispose();
    this.bump.dispose();
    this.string.dispose();
    for (const m of this.mats.values()) m.dispose();
  }
}
