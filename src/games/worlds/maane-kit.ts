import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE3 } from '../../engine/gfx/fur.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, taper, type V3 } from '../../figures/shapes.ts';
import type { Rng } from '../kit.ts';
import type { Build, Ctx } from './kit.ts';
import { SLOPE3, moonRock } from './maane-ground.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What everything on the Moon shares: one picture with all the signs, one
//  cloud of points for all the fairy lights, and a few materials of its own
//  (crystal, gold foil). One of each per world, however many things use them.
// ─────────────────────────────────────────────────────────────────────────────

export interface MoonKit {
  signs: Signs;
  fairy: Fairy;
  crystal: THREE.Material;
  foil: THREE.Material;
  rock: THREE.Material;
  /** Rock that's still hot. */
  ember: THREE.Material;
  pile: Pile;
}

const kits = new WeakMap<Ctx, MoonKit>();

export function moonKit(ctx: Ctx): MoonKit {
  let k = kits.get(ctx);
  if (!k) kits.set(ctx, (k = { signs: new Signs(), fairy: new Fairy(), crystal: crystalMaterial(), foil: foilMaterial(), rock: moonRock(), ember: moonRock(true), pile: new Pile() }));
  return k;
}

// ───────────────────────────── one heap ─────────────────────────────

/** Everything that stands still ends up in one mesh per material, whatever it belongs to. */
class Pile {
  private near = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private far = new Map<THREE.Material, THREE.BufferGeometry[]>();

  take(b: Build, g: THREE.Object3D, far: boolean): void {
    g.updateMatrixWorld(true);
    const into = far ? this.far : this.near;
    for (const m of b.into(new THREE.Group())) {
      m.geometry.applyMatrix4(g.matrixWorld);
      const mat = m.material as THREE.Material;
      const list = into.get(mat);
      if (list) list.push(m.geometry);
      else into.set(mat, [m.geometry]);
    }
  }

  build(ctx: Ctx): void {
    for (const [parts, far] of [[this.near, false], [this.far, true]] as const) {
      for (const [mat, list] of parts) {
        const m = new THREE.Mesh(list.length === 1 ? list[0] : mergeGeometries(list), mat);
        if (list.length > 1) for (const x of list) x.dispose();
        m.userData.noCast = far;
        ctx.add(m);
      }
      parts.clear();
    }
  }
}

/**
 * A finished thing goes to its place: it's melted together with everything
 * else, so a hundred things cost no more to draw than one. `far`: too far
 * away for real shadows.
 */
export function settle(ctx: Ctx, b: Build, g: THREE.Object3D, far = false): void {
  moonKit(ctx).pile.take(b, g, far);
}

/** When everything stands where it should. */
export function finish(ctx: Ctx): void {
  const k = moonKit(ctx);
  k.pile.build(ctx);
  k.fairy.build(ctx);
}

// ───────────────────────────── signs ─────────────────────────────

type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;

/** All texts and labels of the world on one picture. */
export class Signs {
  readonly mat: THREE.MeshStandardMaterial;
  private c: CanvasRenderingContext2D;
  private x = 0;
  private y = 0;
  private row = 0;
  private drawn = new Map<string, [number, number, number, number]>();

  constructor(private size = 1024) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    this.c = canvas.getContext('2d')!;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    this.mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
    this.mat.name = 'signs';
  }

  /** A flat plate (w × h units, facing +z) with a drawing on it, `px` pixels per unit. The same `key` again = the same picture. */
  plate(w: number, h: number, draw: Draw, px = 110, key = ''): THREE.BufferGeometry {
    const S = this.size;
    const old = key ? this.drawn.get(key) : undefined;
    const [x, y, W, H] = old ?? this.paint(w, h, draw, px);
    if (key) this.drawn.set(key, [x, y, W, H]);
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * W) / S, 1 - (y + (1 - uv.getY(i)) * H) / S);
    return g;
  }

  private paint(w: number, h: number, draw: Draw, px: number): [number, number, number, number] {
    const S = this.size;
    const W = Math.min(S - 4, Math.round(w * px));
    const H = Math.round(h * px);
    if (this.x + W + 4 > S) {
      this.x = 0;
      this.y += this.row;
      this.row = 0;
    }
    // (a full picture would be a mistake in the building of the world: better an old sign than none)
    if (this.y + H + 4 > S) {
      if (import.meta.env.DEV) console.warn('Månen: there is no more room for signs');
      this.y = 0;
    }
    const [x, y] = [this.x + 2, this.y + 2];
    this.x += W + 4;
    this.row = Math.max(this.row, H + 4);
    const { c } = this;
    c.save();
    c.beginPath();
    c.rect(x - 2, y - 2, W + 4, H + 4);
    c.clip();
    c.translate(x, y);
    draw(c, W, H);
    c.restore();
    return [x, y, W, H];
  }
}

/** Painted board with lines of text (the first number is the size, as a share of the height). */
export function board(bg: string, ink: string, lines: [number, string][], o: { edge?: string; font?: string; weight?: number } = {}): Draw {
  return (c, w, h) => {
    c.fillStyle = bg;
    c.fillRect(-4, -4, w + 8, h + 8);
    if (o.edge) {
      c.strokeStyle = o.edge;
      c.lineWidth = h * 0.07;
      c.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12);
    }
    c.fillStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const all = lines.reduce((s, [k]) => s + k * 1.18, 0);
    let y = h * (0.5 - all / 2);
    for (const [k, text] of lines) {
      let px = h * k;
      const font = () => (c.font = `${o.weight ?? 700} ${px}px ${o.font ?? FONT_FUN}`);
      font();
      const wide = c.measureText(text).width;
      if (wide > w * 0.88) {
        px *= (w * 0.88) / wide;
        font();
      }
      c.fillText(text, w / 2, y + h * k * 0.62);
      y += h * k * 1.18;
    }
  };
}

// ───────────────────────────── fairy lights ─────────────────────────────

/** Every small lamp in the world: a bright dot with a soft light around it, and they twinkle. */
export class Fairy {
  private pos: number[] = [];
  private col: number[] = [];
  private how: number[] = [];

  /** `size` in units; `blink`: 0 = shines all the time, 1 = twinkles, 2 = flashes like a warning light, 3 = no lamp, only a soft glow. */
  add(at: THREE.Vector3, color: THREE.ColorRepresentation, size = 0.3, power = 1, blink = 1): void {
    this.pos.push(at.x, at.y, at.z);
    const c = new THREE.Color(color).multiplyScalar(power);
    this.col.push(c.r, c.g, c.b);
    this.how.push(size, Math.random(), blink);
  }

  /** `parent`: for lamps on something that moves (their places are then its own). */
  build(ctx: Ctx, parent: THREE.Object3D = ctx.root): void {
    if (!this.pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('tone', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('how', new THREE.Float32BufferAttribute(this.how, 3));
    const u = { uTime: { value: 0 }, uView: { value: new THREE.Vector4() } };
    const m = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        uniforms: u,
        vertexShader: /* glsl */ `
          attribute vec3 tone; attribute vec3 how; uniform float uTime; uniform vec4 uView; varying vec3 vC; varying float vSoft;
          void main() {
            vSoft = step(2.5, how.z);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            // in front of whatever it hangs on
            mv.xyz *= 1.0 - 0.12 / max(length(mv.xyz), 1.0);
            gl_Position = projectionMatrix * mv;
            float px = how.x * 3.4 * projectionMatrix[1][1] * uView.w * 0.5 / max(-mv.z, 0.5);
            // never smaller than a few pixels: far lamps get dimmer instead of flickering
            float size = max(px, 3.0);
            float tw = how.z < 0.5 ? 1.0 : how.z < 1.5 ? 0.72 + 0.28 * sin(uTime * (1.1 + how.y * 2.2) + how.y * 40.0) : how.z < 2.5 ? smoothstep(0.75, 0.85, fract(uTime * 0.7 + how.y)) * 1.6 + 0.1 : 0.85 + 0.15 * sin(uTime * 0.9 + how.y * 40.0);
            vC = tone * tw * min(1.0, (px / size) * (px / size) * 1.6);
            gl_PointSize = size;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vC; varying float vSoft;
          void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0;
            if (r > 1.0) discard;
            float core = (1.0 - smoothstep(0.24, 0.36, r)) * (1.0 - vSoft);
            float halo = pow(max(0.0, 1.0 - r), 2.4) * 0.5;
            gl_FragColor = vec4(vC * (core * 1.7 + halo * 0.8) + vec3(0.5) * core * core * dot(vC, vec3(0.33)), 1.0);
          }`,
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = 6;
    m.onBeforeRender = (r) => r.getCurrentViewport(u.uView.value);
    parent.add(m);
    ctx.animate((_dt, t) => (u.uTime.value = t));
  }
}

/** A line that hangs between two points. */
export function sag(a: THREE.Vector3, b: THREE.Vector3, drop: number, n: number): THREE.Vector3[] {
  return [...Array(n + 1).keys()].map((i) => {
    const t = i / n;
    const p = a.clone().lerp(b, t);
    p.y -= drop * 4 * t * (1 - t);
    return p;
  });
}

/** A pointed party hat in stripes (its foot is at `at`). */
export function partyHat(b: Build, mat: THREE.Material, at: V3, r: number, h: number, colors: string[], rot: V3 = [0, 0, 0]): void {
  const n = 6;
  const old = b.base.clone();
  b.base.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(1, 1, 1)));
  for (let i = 0; i < n; i++) b.add(mat, new THREE.CylinderGeometry(r * (1 - (i + 1) / n) + 0.004, r * (1 - i / n) + 0.004, h / n, 20, 1, true), colors[i % colors.length], [0, ((i + 0.5) * h) / n, 0]);
  b.add(mat, ball(r * 0.3, 10, 8), '#ffffff', [0, h, 0]);
  b.base.copy(old);
}

const PARTY = ['#ff4d6d', '#ffd23f', '#3fd0c9', '#ff8c42', '#9b6bff', '#7bd66a'];

/** A wire with coloured lamps on it. Points are in the space of `parent` (needs its matrixWorld). */
export function lampWire(b: Build, mat: THREE.Material, fairy: Fairy, parent: THREE.Object3D, a: THREE.Vector3, z: THREE.Vector3, drop: number, n: number, o: { colors?: string[]; size?: number; thick?: number } = {}): void {
  const pts = sag(a, z, drop, 12);
  b.add(mat, taper(pts.map((p): V3 => [p.x, p.y, p.z]), [o.thick ?? 0.035, o.thick ?? 0.035], 5, 14), '#26262e');
  const lamps = sag(a, z, drop, n);
  const cols = o.colors ?? ['#ffb84d', '#ff5c7a', '#5fe0c8', '#ffd98a'];
  const k = parent.getWorldScale(new THREE.Vector3()).x;
  lamps.forEach((p, i) => {
    if (i === 0 || i === n) return;
    p.y -= (o.size ?? 0.2) * 0.7;
    b.add(mat, ball((o.size ?? 0.2) * 0.32, 6, 5), '#26262e', [p.x, p.y + (o.size ?? 0.2) * 0.5, p.z]);
    fairy.add(parent.localToWorld(p.clone()), cols[i % cols.length], (o.size ?? 0.2) * k * 1.5, 1.7);
  });
}

/** Little flags on a string, each hanging its own way. */
export function pennants(b: Build, mat: THREE.Material, a: THREE.Vector3, z: THREE.Vector3, drop: number, n: number, size: number, rng: Rng, colors: string[] = PARTY): void {
  const pts = sag(a, z, drop, 14);
  b.add(mat, taper(pts.map((p): V3 => [p.x, p.y, p.z]), [size * 0.045, size * 0.045], 4, 16), '#e8e2d6');
  const line = sag(a, z, drop, n);
  const dir = z.clone().sub(a).setY(0).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  for (let i = 0; i < n; i++) {
    const p = line[i].clone().lerp(line[i + 1], 0.12);
    const q = line[i].clone().lerp(line[i + 1], 0.88);
    const tip = p.clone().add(q).multiplyScalar(0.5).addScaledVector(side, rng.range(-0.25, 0.25) * size);
    tip.y -= size * rng.range(0.95, 1.1);
    b.add(mat, flap(p, q, tip, side, size * 0.05), colors[i % colors.length]);
  }
}

/** A small cloth triangle with a belly, seen from both sides. */
function flap(p: THREE.Vector3, q: THREE.Vector3, tip: THREE.Vector3, side: THREE.Vector3, puff: number): THREE.BufferGeometry {
  const m = p.clone().add(q).add(tip).multiplyScalar(1 / 3);
  const f = m.clone().addScaledVector(side, puff);
  const k = m.clone().addScaledVector(side, -puff);
  const g = new THREE.BufferGeometry();
  const v: number[] = [];
  const tri = (...ps: THREE.Vector3[]) => ps.forEach((x) => v.push(x.x, x.y, x.z));
  for (const [c, flip] of [[f, false], [k, true]] as const) {
    const ring = flip ? [q, p, tip] : [p, q, tip];
    for (let i = 0; i < 3; i++) tri(ring[(i + 1) % 3], ring[i], c);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

// ───────────────────────────── materials ─────────────────────────────

/** Crystals light up from inside: brightest at the root and along the edges. Their colour is painted on. */
function crystalMaterial(): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, flatShading: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vCP;\n${NOISE3}`).replace(
      '#include <opaque_fragment>',
      `{
        float f = 1.0 - abs(dot(normalize(vViewPosition), normal));
        // looking into it: clouds and cracks, further in than the surface
        vec3 q = vCP * 2.6 - (vec4(normalize(vViewPosition), 0.0) * viewMatrix).xyz * 0.5;
        float n = mNoise3(q) * 0.6 + mNoise3(q * 2.7) * 0.4;
        float deep = smoothstep(0.25, 0.8, n);
        outgoingLight = outgoingLight * 0.42 + diffuseColor.rgb * (0.1 + 0.62 * deep * deep + 0.3 * f * f);
      }
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => 'moon-crystal';
  m.name = 'crystal';
  return m;
}

/** Crinkled gold foil: flat facets with sharp folds between them. */
function foilMaterial(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 1 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCP = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCP;\n${SLOPE3}\nvec3 fold(vec3 p, float f) { vec4 n = noiseD3(p * f); return n.yzw * f * sign(n.x - 0.5); }`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float w = max(fwidth(vCP.x), max(fwidth(vCP.y), fwidth(vCP.z)));
          vec3 g = fold(vCP, 1.15) + fold(vCP + 7.0, 2.6) * 0.4 * (1.0 - smoothstep(0.15, 0.5, w * 2.6)) + fold(vCP + 3.0, 6.1) * 0.14 * (1.0 - smoothstep(0.15, 0.5, w * 6.1));
          g = (viewMatrix * vec4(g, 0.0)).xyz;
          normal = normalize(normal - (g - normal * dot(g, normal)) * 0.36);
        }`,
      );
  };
  m.customProgramCacheKey = () => 'moon-foil';
  m.name = 'foil';
  return m;
}

/** A crystal: six sides and a point, standing on its broken root. */
export function crystal(r: number, h: number): THREE.BufferGeometry {
  return new THREE.LatheGeometry([new THREE.Vector2(r * 0.72, 0), new THREE.Vector2(r, h * 0.2), new THREE.Vector2(r * 0.86, h * 0.78), new THREE.Vector2(0.0001, h)], 6);
}
