import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { CONFIG } from '../../config.ts';
import { FINALE_TEKST as T } from '../../content/spil/finale.ts';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { remember } from '../../engine/gfx/revive.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { canvasTex } from '../kit.ts';
import { RINK } from './sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE ICE. It mirrors what stands on it, there are cracks and clouds deep
//  down in it, and it remembers everything: runners scratch it white, and
//  where a car slides sideways the snow piles up. When the lights go out the
//  lines in it begin to shine, and cars, ball and fire throw their own light.
//
//  Its own space: a flat shape in x and −y (it's laid down by the rink).
// ─────────────────────────────────────────────────────────────────────────────

const { HL, HW, R, CREASE } = RINK;
export const KIDS = CONFIG.teams.kids.color;
export const ADULTS = CONFIG.teams.adults.color;
/** How many pools of light the ice can show at a time. */
export const POOLS = 7;

/** A rectangle with round corners, `out` bigger than the rink. */
export function rinkShape(out = 0): THREE.Shape {
  const s = new THREE.Shape();
  const [w, h, r] = [HL + out, HW + out, R + out];
  s.moveTo(-w + r, -h);
  s.lineTo(w - r, -h);
  s.absarc(w - r, -h + r, r, -Math.PI / 2, 0, false);
  s.lineTo(w, h - r);
  s.absarc(w - r, h - r, r, 0, Math.PI / 2, false);
  s.lineTo(-w + r, h);
  s.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w, -h + r);
  s.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

// ───────────────────────────── what's painted under the ice ─────────────────────────────

type Pen = CanvasRenderingContext2D;

/** Everything is drawn in the rink's own measure, with x along it and y towards the viewers. */
function pen(c: Pen, w: number, h: number): void {
  c.translate(w / 2, h / 2);
  c.scale(w / (HL * 2), h / (HW * 2));
}

function lines(c: Pen, neon: boolean): void {
  const col = (k: string) => (neon ? '#ffffff' : k);
  c.lineCap = 'round';
  c.lineWidth = neon ? 0.16 : 0.24;
  c.strokeStyle = col('#ff5a72');
  c.beginPath();
  c.moveTo(0, -HW);
  c.lineTo(0, -4.3);
  c.moveTo(0, 4.3);
  c.lineTo(0, HW);
  c.stroke();
  c.beginPath();
  c.arc(0, 0, 4.3, 0, 7);
  c.stroke();
  for (const s of [-1, 1]) {
    c.strokeStyle = col(s < 0 ? KIDS : ADULTS);
    c.beginPath();
    c.moveTo(s * 6.9, -HW);
    c.lineTo(s * 6.9, HW);
    c.stroke();
    c.beginPath();
    c.arc(s * HL, 0, CREASE, s < 0 ? -Math.PI / 2 : Math.PI / 2, s < 0 ? Math.PI / 2 : Math.PI * 1.5);
    c.stroke();
    // where the cars wait
    for (const z of [-4.4, 4.4]) {
      c.beginPath();
      c.arc(s * 8.9, z, 1.65, 0, 7);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(s * (HL - 0.12), -HW);
    c.lineTo(s * (HL - 0.12), HW);
    c.stroke();
  }
}

/** No parking. (A round blue sign with a red edge and a red line, as on the street.) */
function sign(c: Pen, x: number, y: number, r: number, turn: number): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.fillStyle = '#e8323f';
  c.beginPath();
  c.arc(0, 0, r, 0, 7);
  c.fill();
  c.fillStyle = '#2b6fe0';
  c.beginPath();
  c.arc(0, 0, r * 0.76, 0, 7);
  c.fill();
  c.strokeStyle = '#e8323f';
  c.lineWidth = r * 0.24;
  c.beginPath();
  c.moveTo(-r * 0.56, -r * 0.56);
  c.lineTo(r * 0.56, r * 0.56);
  c.stroke();
  c.restore();
}

/** Kurt's face, in the middle of everything. Of course. */
function logo(c: Pen): void {
  c.save();
  c.fillStyle = '#20295c';
  c.beginPath();
  c.roundRect(-2.5, -1.85, 5, 3.7, 0.95);
  c.fill();
  c.lineWidth = 0.22;
  c.strokeStyle = '#f7fbff';
  c.stroke();
  c.strokeStyle = '#66f2ff';
  c.lineCap = 'round';
  c.lineWidth = 0.4;
  for (const s of [-1, 1]) {
    c.beginPath();
    c.arc(s * 1.05, -0.2, 0.46, Math.PI * 1.08, Math.PI * 1.92);
    c.stroke();
  }
  c.beginPath();
  c.arc(0, 0.1, 1.0, 0.3, Math.PI - 0.3);
  c.stroke();
  c.fillStyle = '#ff6a3d';
  c.beginPath();
  c.arc(0, -2.62, 0.34, 0, 7);
  c.fill();
  c.strokeStyle = '#f7fbff';
  c.lineWidth = 0.18;
  c.beginPath();
  c.moveTo(0, -1.9);
  c.lineTo(0, -2.3);
  c.stroke();
  // the name of the place, round about
  c.fillStyle = '#2b3a82';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `700 0.86px ${FONT_FUN}`;
  const word = (text: string, from: number, dir: 1 | -1) => {
    const step = 0.205;
    [...text].forEach((l, i) => {
      c.save();
      c.rotate(from + dir * (i - (text.length - 1) / 2) * step);
      c.translate(0, dir > 0 ? -3.55 : 3.55);
      c.fillText(l, 0, 0);
      c.restore();
    });
  };
  word(T.arena, 0, 1);
  word(`${CONFIG.year} → ${CONFIG.year + 1}`, 0, -1);
  c.restore();
}

function paint(): THREE.CanvasTexture {
  const w = quality.tier.name === 'lav' ? 1536 : 2560;
  return canvasTex(w, Math.round((w * HW) / HL), (c, cw, ch) => {
    pen(c, cw, ch);
    // cold and clear in the middle, a breath of each team's colour at its own end
    const g = c.createLinearGradient(-HL, 0, HL, 0);
    g.addColorStop(0, '#d9c6b4');
    g.addColorStop(0.2, '#b9cfe0');
    g.addColorStop(0.5, '#a9cfe9');
    g.addColorStop(0.8, '#9cc4ec');
    g.addColorStop(1, '#8fb4f2');
    c.fillStyle = g;
    c.fillRect(-HL, -HW, HL * 2, HW * 2);
    for (const s of [-1, 1]) {
      c.fillStyle = s < 0 ? 'rgba(255,170,60,.42)' : 'rgba(60,130,255,.42)';
      c.beginPath();
      c.arc(s * HL, 0, CREASE, 0, 7);
      c.fill();
      c.globalAlpha = 0.85;
      sign(c, s * (HL - 2.35), -1.75, 0.72, 0);
      sign(c, s * (HL - 2.35), 1.75, 0.72, 0);
      c.globalAlpha = 1;
    }
    c.fillStyle = 'rgba(255,255,255,.34)';
    c.beginPath();
    c.arc(0, 0, 4.3, 0, 7);
    c.fill();
    lines(c, false);
    logo(c);
  });
}

const neonMask = (): THREE.CanvasTexture =>
  canvasTex(
    1024,
    Math.round((1024 * HW) / HL),
    (c, w, h) => {
      c.fillStyle = '#000000';
      c.fillRect(0, 0, w, h);
      pen(c, w, h);
      // a soft halo and a hard core
      c.filter = 'blur(7px)';
      lines(c, true);
      c.filter = 'none';
      lines(c, true);
    },
    { srgb: false },
  );

// ───────────────────────────── what the ice remembers ─────────────────────────────

const SEGS = 40;

/** A picture that is never wiped, only slowly fades: red = scratches, green = snow. */
class Tracks {
  readonly target: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly wipe = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mesh: THREE.InstancedMesh;
  private readonly seg = new THREE.InstancedBufferAttribute(new Float32Array(SEGS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly kind = new THREE.InstancedBufferAttribute(new Float32Array(SEGS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly fade: THREE.ShaderMaterial;
  private readonly full: THREE.Mesh;
  private n = 0;
  private fadeT = 0;
  private fresh = true;
  private known = false;

  constructor() {
    const w = quality.tier.name === 'høj' || quality.tier.name === 'ultra' ? 1536 : 1024;
    this.target = new THREE.WebGLRenderTarget(w, Math.round((w * HW) / HL), { depthBuffer: false });
    this.target.texture.name = 'ice tracks';
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('seg', this.seg);
    g.setAttribute('kind', this.kind);
    const m = new THREE.ShaderMaterial({
      name: 'IceTracks',
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `
        attribute vec4 seg; attribute vec4 kind;
        varying vec2 vP; varying vec4 vK; varying vec2 vW;
        void main() {
          vec2 a = seg.xy, b = seg.zw; vec2 d = b - a; float l = length(d);
          d = l > 1e-4 ? d / l : vec2(1.0, 0.0);
          vec2 p = mix(a, b, position.x + 0.5) + d * position.x * kind.x * 0.5 + vec2(-d.y, d.x) * position.y * kind.x;
          vP = vec2(position.x, position.y) * 2.0; vK = kind; vW = p;
          gl_Position = vec4(p.x / ${HL.toFixed(1)}, -p.y / ${HW.toFixed(1)}, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec4 vK; varying vec2 vW;
        ${MAT_NOISE}
        void main() {
          float side = 1.0 - smoothstep(0.55, 1.0, abs(vP.y));
          float n = mNoise(vW * 7.0) * 0.6 + mNoise(vW * 19.0) * 0.4;
          float a = side * (0.55 + 0.6 * n);
          gl_FragColor = vec4(vK.y * a, vK.z * side * smoothstep(0.25, 0.75, n + vK.z * 0.3), 0.0, 1.0);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(g, m, SEGS);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.fade = new THREE.ShaderMaterial({
      name: 'IceFade',
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      uniforms: { uK: { value: new THREE.Vector3(1, 1, 1) } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
      fragmentShader: 'uniform vec3 uK; void main() { gl_FragColor = vec4(uK, 1.0); }',
    });
    this.full = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.fade);
    this.full.frustumCulled = false;
    this.wipe.add(this.full);
  }

  /** From (x0, z0) to (x1, z1): how wide, how scratched, how much snow. */
  add(x0: number, z0: number, x1: number, z1: number, width: number, scratch: number, snow: number): void {
    if (this.n >= SEGS) return;
    const i = this.n++;
    this.seg.setXYZW(i, x0, z0, x1, z1);
    this.kind.setXYZW(i, width, scratch, snow, 0);
  }

  /** New ice. */
  clear(): void {
    this.fresh = true;
    this.n = 0;
  }

  render(r: THREE.WebGLRenderer, dt: number): void {
    if (!this.known) {
      this.known = true;
      remember(r, this.target, () => this.clear());
    }
    this.fadeT += dt;
    if (!this.n && !this.fresh && this.fadeT < 0.4) return;
    const was = r.getRenderTarget();
    const auto = r.autoClear;
    r.setRenderTarget(this.target);
    r.autoClear = false;
    if (this.fresh) {
      // (one mark far outside the rink, and one round of fading: then both shaders are ready long before the first car skids)
      this.add(99, 99, 99, 99, 0.1, 0, 0);
      this.fadeT = 1;
      const c = new THREE.Color();
      r.getClearColor(c);
      const a = r.getClearAlpha();
      r.setClearColor('#000000', 1);
      r.clear(true, false, false);
      r.setClearColor(c, a);
      this.fresh = false;
    }
    if (this.fadeT >= 0.4) {
      this.fadeT = 0;
      this.fade.uniforms.uK.value.set(0.985, 0.972, 1);
      r.render(this.wipe, this.cam);
    }
    if (this.n) {
      this.seg.needsUpdate = this.kind.needsUpdate = true;
      this.mesh.count = this.n;
      r.render(this.scene, this.cam);
      this.n = 0;
    }
    r.autoClear = auto;
    r.setRenderTarget(was);
  }

  dispose(): void {
    this.target.dispose();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.full.geometry.dispose();
    this.fade.dispose();
  }
}

// ───────────────────────────── the ice itself ─────────────────────────────

export class Ice {
  readonly mesh: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial>;
  readonly tracks = new Tracks();
  /** Pools of light: x, z, radius, strength – and their colours. */
  readonly pools = [...Array(POOLS)].map(() => new THREE.Vector4(0, 0, 1, 0));
  readonly poolColors = [...Array(POOLS)].map(() => new THREE.Color());
  /** What mustn't be drawn in the mirror (too dear, or it can't be seen there anyway). */
  readonly unmirrored: THREE.Object3D[] = [];
  /** What is ONLY drawn in the mirror. */
  readonly onlyMirrored: THREE.Object3D[] = [];
  private readonly reflector: Reflector | null = null;
  private readonly u = {
    tMir: { value: null as THREE.Texture | null },
    uMirM: { value: new THREE.Matrix4() },
    uMir: { value: 0 },
    tMask: { value: neonMask() },
    tTrack: { value: null as THREE.Texture | null },
    uNeon: { value: 0 },
    uTime: { value: 0 },
    uPool: { value: this.pools },
    uPoolC: { value: this.poolColors },
    uFlash: { value: 0 },
    uFlashC: { value: new THREE.Color() },
    uPark: { value: new THREE.Vector2() },
    uGoal: { value: new THREE.Vector2(3.3, 3.3) },
    uKids: { value: new THREE.Color(KIDS) },
    uAdults: { value: new THREE.Color(ADULTS) },
  };
  private readonly map: THREE.Texture;

  constructor() {
    const g = new THREE.ShapeGeometry(rinkShape(), 20);
    const p = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * HL) + 0.5, p.getY(i) / (2 * HW) + 0.5);
    this.map = paint();
    this.u.tTrack.value = this.tracks.target.texture;
    const m = new THREE.MeshStandardMaterial({ map: this.map, roughness: 0.2, envMapIntensity: 0.35 });
    m.name = 'ice';
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uMirM; varying vec4 vMir; varying vec2 vIce; varying vec3 vWp;')
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vMir = uMirM * vec4(position, 1.0);
          vIce = vec2(position.x, -position.y);
          vWp = (modelMatrix * vec4(position, 1.0)).xyz;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D tMir; uniform sampler2D tMask; uniform sampler2D tTrack;
          uniform float uMir; uniform float uNeon; uniform float uTime; uniform float uFlash; uniform vec3 uFlashC;
          uniform vec4 uPool[${POOLS}]; uniform vec3 uPoolC[${POOLS}]; uniform vec2 uPark; uniform vec2 uGoal; uniform vec3 uKids; uniform vec3 uAdults;
          varying vec4 vMir; varying vec2 vIce; varying vec3 vWp;
          ${MAT_NOISE}`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec2 iUv = vIce / vec2(${(2 * HL).toFixed(1)}, ${(2 * HW).toFixed(1)}) + 0.5;
          vec4 iTrack = texture2D(tTrack, vec2(iUv.x, 1.0 - iUv.y));
          float iGrain = mNoise(vIce * 9.0) * 0.6 + mNoise(vIce * 24.0) * 0.4;
          float iSnow = smoothstep(0.3, 0.8, iTrack.g + (iGrain - 0.5) * 0.55);
          float iScr = iTrack.r * (0.35 + 0.65 * iGrain);
          {
            vec3 v = normalize(cameraPosition - vWp);
            // cracks and clouds lie below the surface: they shift with the view
            vec2 q = vIce - v.xz / max(v.y, 0.3) * 0.45;
            float cloud = mNoise(q * 0.28) * 0.6 + mNoise(q * 1.05) * 0.4;
            float c1 = abs(mNoise(q * 0.42 + 11.0) - 0.5);
            float c2 = abs(mNoise(q * 0.95 + 3.0) - 0.5);
            float crack = (1.0 - smoothstep(0.0, 0.014, c1)) * 0.5 + (1.0 - smoothstep(0.0, 0.01, c2)) * 0.22;
            diffuseColor.rgb *= 0.66 + 0.42 * cloud;
            // old skate marks: long thin curves in every direction
            float a = mNoise(vIce * vec2(17.0, 0.55) + 5.0) * mNoise(vIce.yx * vec2(13.0, 0.5) + 9.0);
            float old = smoothstep(0.5, 0.8, a);
            vec3 white = vec3(0.86, 0.94, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, white, clamp(crack * 0.4 + old * 0.2 + iScr * 0.6, 0.0, 0.8));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.965, 1.0), iSnow * 0.95);
          }`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.9, max(iSnow, iScr * 0.55));')
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            // snow lies in small heaps
            float h = iTrack.g * (0.6 + 0.8 * iGrain);
            vec3 sx = dFdx(-vViewPosition); vec3 sy = dFdy(-vViewPosition);
            vec3 r1 = cross(sy, normal); vec3 r2 = cross(normal, sx);
            float det = dot(sx, r1);
            vec3 gr = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
            vec3 b = abs(det) * normal - 0.22 * gr;
            float l = dot(b, b);
            normal = l > 1e-24 ? b * inversesqrt(l) : normal;
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            float ndv = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
            // the mirror: blurred downwards, the way wet ice does it, and broken up by the scratches
            vec2 m = vMir.xy / max(vMir.w, 1e-4) + (iGrain - 0.5) * 0.004;
            vec3 mir = texture2D(tMir, m).rgb * 0.4 + texture2D(tMir, m + vec2(0.0012, 0.006)).rgb * 0.27 + texture2D(tMir, m + vec2(-0.0012, 0.013)).rgb * 0.2 + texture2D(tMir, m + vec2(0.0, 0.022)).rgb * 0.13;
            float f = (0.16 + 0.6 * pow(1.0 - ndv, 2.6)) * uMir * (1.0 - iSnow * 0.95) * (1.0 - iScr * 0.6);
            outgoingLight = outgoingLight * (1.0 - f * 0.8) + min(mir, vec3(3.0)) * f;
            vec3 pools = vec3(0.0);
            for (int i = 0; i < ${POOLS}; i++) {
              vec2 d = vIce - uPool[i].xy;
              float k = exp(-dot(d, d) / max(uPool[i].z * uPool[i].z, 0.01));
              pools += uPoolC[i] * uPool[i].w * k;
            }
            // (where many lamps meet it gets brighter, but never burnt out)
            pools /= 1.0 + 0.6 * max(pools.r, max(pools.g, pools.b));
            outgoingLight += pools * (0.35 + 0.65 * diffuseColor.rgb);
            vec3 team = mix(uKids, uAdults, smoothstep(-2.0, 2.0, vIce.x));
            float line = texture2D(tMask, vec2(iUv.x, 1.0 - iUv.y)).r;
            outgoingLight += team * line * uNeon * (1.5 + 0.5 * sin(uTime * 5.0 - abs(vIce.x) * 0.7));
            // standing in front of one's own goal: the half circle fills up with red
            for (int i = 0; i < 2; i++) {
              float side = i == 0 ? -1.0 : 1.0;
              float park = i == 0 ? uPark.x : uPark.y;
              float r = length(vIce - vec2(side * ${HL.toFixed(1)}, 0.0));
              float fill = (1.0 - smoothstep(-0.05, 0.05, r - ${CREASE.toFixed(1)} * park));
              float edge = (1.0 - smoothstep(0.0, 0.35, abs(r - ${CREASE.toFixed(1)})));
              float hatch = smoothstep(0.35, 0.65, abs(fract((vIce.x + vIce.y) * 0.55 + uTime * 0.7) - 0.5) * 2.0);
              outgoingLight = mix(outgoingLight, vec3(1.35, 0.1, 0.12), step(0.02, park) * (fill * (0.3 + 0.35 * hatch) + edge * (0.35 + 0.35 * sin(uTime * 16.0)) * step(r, ${(CREASE + 0.4).toFixed(1)})));
            }
            outgoingLight += uFlashC * uFlash * (0.25 + 0.75 * diffuseColor.rgb);
          }
          #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => 'finale-ice';
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'ice';
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.receiveShadow = true;
    if (quality.tier.mirror && CONFIG.finale.mirrorIce) {
      const big = quality.tier.name === 'mellem' ? 640 : 1024;
      const r = new Reflector(new THREE.PlaneGeometry(1, 1), { textureWidth: big, textureHeight: Math.round((big * 9) / 16), clipBias: 0.002, multisample: 2 });
      this.reflector = r;
      this.u.tMir.value = r.getRenderTarget().texture;
      this.u.uMir.value = 1;
      this.mesh.onBeforeRender = (gl, scene, camera) => this.mirror(gl, scene, camera);
    } else {
      // no mirror: a blank picture, so that the shader has something to look at
      const t = new THREE.DataTexture(new Uint8Array([90, 110, 160, 255]), 1, 1);
      t.needsUpdate = true;
      this.u.tMir.value = t;
    }
  }

  private mirror(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const r = this.reflector!;
    // it's hidden, but it's the one that knows how: lend it the ice's place
    r.matrixWorld.copy(this.mesh.matrixWorld);
    const hide = this.unmirrored.filter((o) => o.visible);
    const show = this.onlyMirrored.filter((o) => !o.visible);
    for (const o of hide) o.visible = false;
    for (const o of show) o.visible = true;
    this.mesh.visible = false;
    (r.onBeforeRender as (...a: unknown[]) => void).call(r, gl, scene, camera);
    this.mesh.visible = true;
    for (const o of hide) o.visible = true;
    for (const o of show) o.visible = false;
    // (its matrix is only built inside; the picture of this frame uses it right away)
    const m = (r.material as THREE.ShaderMaterial).uniforms.textureMatrix.value as THREE.Matrix4;
    this.u.uMirM.value.copy(m);
  }

  set neon(k: number) {
    this.u.uNeon.value = k;
  }
  get neon(): number {
    return this.u.uNeon.value;
  }

  /** The whole surface lights up in a colour and dies away. */
  flash(color: THREE.ColorRepresentation, k = 1): void {
    this.u.uFlashC.value.set(color);
    this.u.uFlash.value = k;
  }

  /** 0–1 per end: how long somebody has been standing in front of the goal. */
  park(kids: number, adults: number): void {
    this.u.uPark.value.set(kids, adults);
  }

  /** Light number `i`. */
  pool(i: number, x: number, z: number, radius: number, color: THREE.ColorRepresentation, k: number): void {
    if (i >= POOLS) return;
    this.pools[i].set(x, z, radius, k);
    this.poolColors[i].set(color);
  }

  update(dt: number): void {
    this.u.uTime.value += dt;
    this.u.uFlash.value *= Math.exp(-dt * 3.2);
  }

  dispose(): void {
    this.tracks.dispose();
    this.reflector?.dispose();
    this.reflector?.geometry.dispose();
    this.u.tMask.value.dispose();
    this.map.dispose();
  }
}
