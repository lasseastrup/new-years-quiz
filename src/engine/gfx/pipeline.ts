import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CONFIG } from '../../config.ts';
import { quality } from './quality.ts';
import { AO_BLUR_FRAG, AO_FRAG, BLOOM_DOWN_FRAG, BLOOM_UP_FRAG, COMPOSITE_FRAG, DOF_FRAG, PROBE_FRAG, QUAD_VERT, RAYS_FRAG } from './shaders.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The one render pipeline every 3D picture in the show goes through:
//
//    scene (HDR, antialiased, with depth)
//      → contact shadows (AO) → light shafts → depth of field → bloom
//      → per camera: speed blur, colour grading, vignette, flashes, grain
//
//  It draws one or more cameras into parts of the same picture (split screen),
//  and every camera has its own effects: one player can be dizzy, frozen or
//  boosting while the other sees the world as it is.
// ─────────────────────────────────────────────────────────────────────────────

/** Part of the picture, 0–1, origin bottom left. */
export interface PartRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What one camera's picture looks like right now. Games animate these. */
export class ViewFx {
  /** Speed blur towards the edges, 0–1. */
  zoom = 0;
  /** 0 = colour, 1 = black and white. */
  gray = 0;
  /** Colour laid over everything, 0–1. */
  flash = 0;
  readonly flashColor = new THREE.Color('#ffffff');
  /** Glow in the edges of the picture (frozen, in danger, on fire), 0–1. */
  edge = 0;
  readonly edgeColor = new THREE.Color('#ff2030');
  /** Colour fringes (a hit, an explosion), 0–1. */
  chroma = 0;
  /** The picture wobbles like jelly (dizzy, under water), 0–1. */
  wobble = 0;
  /** Everything outside a circle of light is dark, 0–1 (lights out!). */
  dark = 0;
  /** The circle of light: x, y (0–1 in the view) and radius (share of the height). */
  readonly spot = new THREE.Vector3(0.5, 0.5, 0.35);

  reset(): void {
    this.zoom = this.gray = this.flash = this.edge = this.chroma = this.wobble = this.dark = 0;
  }

  /** Let the short effects (flash, chroma) fade out by themselves. */
  decay(dt: number, rate = 4): void {
    const k = Math.exp(-dt * rate);
    this.flash = this.flash < 0.004 ? 0 : this.flash * k;
    this.chroma = this.chroma < 0.004 ? 0 : this.chroma * k;
  }
}

export interface PipeView {
  camera: THREE.PerspectiveCamera;
  rect: PartRect;
  fx: ViewFx;
  /** Lies on top of another view: its part is wiped clean first. */
  over?: boolean;
  /** How far away its subject is, if that's different from the others' (depth of field). */
  focus?: number;
}

let anywhere: THREE.WebGLRenderTarget | null = null;
/**
 * Compile all the shaders of a scene ahead of time. The pipeline draws into a
 * picture of its own, and three.js makes other shaders for that than for
 * drawing straight to the screen: so a target must be set while it compiles.
 */
export function compileScene(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<unknown> {
  anywhere ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const old = renderer.getRenderTarget();
  renderer.setRenderTarget(anywhere);
  try {
    return renderer.compileAsync(scene, camera);
  } finally {
    renderer.setRenderTarget(old);
  }
}

/**
 * A material says what it is with its alpha: 4 = it keeps its colours, 8 = it's
 * finished (see shaders.ts). Additive blending adds up the alphas as well, so
 * seven sparks on top of each other would pass for something finished, and leave
 * a dark square. While a scene is being drawn, light only adds light.
 */
let sparksOnly = false;
function onlyAddLight(renderer: THREE.WebGLRenderer): void {
  const gl = renderer.getContext();
  if (Object.hasOwn(gl, 'blendFuncSeparate')) return;
  const set = gl.blendFuncSeparate.bind(gl);
  gl.blendFuncSeparate = (rgb, onto, alpha, ontoAlpha) =>
    set(rgb, onto, sparksOnly && rgb === gl.SRC_ALPHA && onto === gl.ONE && alpha === gl.ONE ? gl.ZERO : alpha, ontoAlpha);
}

/** The colours are sucked out of the world, spreading from a point. */
export class Drain {
  readonly at = new THREE.Vector3();
  /** Everything this close to `at` has lost its colours (0 = nothing has). */
  radius = 0;
  /** How wide the front is (world units). */
  width = 20;
  readonly color = new THREE.Color('#ffffff');
  /** And back again: everything this close to `at` has its colours once more, behind a rainbow. */
  back = 0;
  /**
   * Islands that have kept theirs: a middle and a radius (0 = not in use).
   * A material can also keep its colours by writing 4 as its alpha.
   */
  readonly keep: THREE.Vector4[] = Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 0));

  reset(): void {
    this.radius = this.back = 0;
    for (const k of this.keep) k.set(0, 0, 0, 0);
  }
}

/** Colour grading: the mood of a world. */
export interface Grade {
  /** 0 = as is, 0.2 = a bit punchier, 1 = very hard. */
  contrast: number;
  /** 1 = as is. */
  saturation: number;
  /** Added to the dark / bright parts (small numbers: ±0.05). */
  shadows: [number, number, number];
  highlights: [number, number, number];
  vignette: number;
  grain: number;
}

export const DEFAULT_GRADE: Grade = {
  contrast: 0.12,
  saturation: 1.08,
  shadows: [0, 0, 0],
  highlights: [0, 0, 0],
  vignette: 0.32,
  grain: 0.025,
};

// A single broken point (0/0, or a glint too bright for the picture's numbers) grows into a black blot
// when the picture is blurred. So nothing leaves a material without having been put back in order.
THREE.ShaderChunk.opaque_fragment += '\n  gl_FragColor.rgb = clamp(gl_FragColor.rgb, vec3(0.0), vec3(60.0));\n';

const HALF = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
const BLOOM_LEVELS = 6;
/** So many points of a picture can be asked about at once (see probe). */
const PROBES = 8;
const BLOOM_HEIGHT = 540;

const size2 = new THREE.Vector2();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const FULL: PartRect = { x: 0, y: 0, w: 1, h: 1 };

function mat(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: QUAD_VERT,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
    ...extra,
  });
}

export class Pipeline {
  /** Brightness of the picture. */
  exposure = 1.05;
  /**
   * Glow: strength, radius (how wide, 0–1) and threshold (what is bright
   * enough). `strict` 1 = only the light above the threshold glows, so a large
   * bright floor doesn't fog the picture; 0.45 = softer, like Unreal's bloom.
   */
  readonly bloom = { strength: 0.4, radius: 0.5, threshold: 0.8, strict: 0.45 };
  /** Turns all glow down (1 = as described by `bloom`). */
  bloomK = 1;
  readonly grade: Grade = { ...DEFAULT_GRADE, shadows: [...DEFAULT_GRADE.shadows], highlights: [...DEFAULT_GRADE.highlights] };
  /** Contact shadows: how dark, and how far they reach (world units). */
  readonly ao = { strength: 0.75, radius: 0.9 };
  /** Light shafts from a far light in this direction (null = none). */
  readonly rays: { dir: THREE.Vector3 | null; color: THREE.Color; strength: number } = {
    dir: null,
    color: new THREE.Color('#fff2d8'),
    strength: 0,
  };
  /** Blurred background: amount 0–1, sharp at `focus` ± `range` (world units). */
  readonly dof = { amount: 0, focus: 20, range: 8 };
  readonly drain = new Drain();
  readonly clearColor = new THREE.Color('#000000');
  /** Draw the shadows again for every camera (when the light follows each player). */
  shadowPerView = false;
  /** Right before a camera draws the scene (e.g. to hide that player's own name tag). */
  beforeView: ((index: number, cam: THREE.PerspectiveCamera) => void) | null = null;

  private hdr!: THREE.WebGLRenderTarget;
  private aoA: THREE.WebGLRenderTarget | null = null;
  private aoB: THREE.WebGLRenderTarget | null = null;
  private raysA: THREE.WebGLRenderTarget | null = null;
  private raysB: THREE.WebGLRenderTarget | null = null;
  private dofT: THREE.WebGLRenderTarget | null = null;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private w = 2;
  private h = 2;
  private time = 0;
  private quad = new FullScreenQuad();
  private offQuality: () => void;

  private readonly aoMat = mat(AO_FRAG, {
    tDepth: { value: null },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uTexel: { value: new THREE.Vector2() },
    uProj: { value: new THREE.Vector2(1, 1) },
    uClip: { value: new THREE.Vector2(0.1, 1000) },
    uRadius: { value: 1 },
    uAspect: { value: 1 },
  });
  private readonly aoBlurMat = mat(AO_BLUR_FRAG, {
    tAO: { value: null },
    uStep: { value: new THREE.Vector2() },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  });
  private readonly raysMat = mat(RAYS_FRAG, {
    tColor: { value: null },
    tDepth: { value: null },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uSun: { value: new THREE.Vector2() },
    uFirst: { value: 1 },
    uLength: { value: 1 },
  });
  private readonly dofMat = mat(DOF_FRAG, {
    tColor: { value: null },
    tDepth: { value: null },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uTexel: { value: new THREE.Vector2() },
    uClip: { value: new THREE.Vector2(0.1, 1000) },
    uFocus: { value: new THREE.Vector3(20, 8, 1) },
  });
  private readonly downMat = mat(BLOOM_DOWN_FRAG, {
    tSrc: { value: null },
    uTexel: { value: new THREE.Vector2() },
    uThreshold: { value: 0.8 },
    uStrict: { value: 0.45 },
    uFirst: { value: 1 },
  });
  private readonly upMat = mat(BLOOM_UP_FRAG, {
    tSrc: { value: null },
    tAdd: { value: null },
    uTexel: { value: new THREE.Vector2() },
    uWeight: { value: 1 },
    uAddWeight: { value: 1 },
  });
  private readonly compMat = mat(COMPOSITE_FRAG, {
    tColor: { value: null },
    tBloom: { value: null },
    tAO: { value: null },
    tRays: { value: null },
    tDof: { value: null },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uRes: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uExposure: { value: 1 },
    uBloom: { value: 0 },
    uAO: { value: 0 },
    uRays: { value: new THREE.Color(0, 0, 0) },
    uDof: { value: 0 },
    uGrade: { value: new THREE.Vector4(0, 1, 0.3, 0.02) },
    uShadows: { value: new THREE.Vector3() },
    uHighlights: { value: new THREE.Vector3() },
    uFxA: { value: new THREE.Vector4() },
    uFxB: { value: new THREE.Vector4() },
    uFlash: { value: new THREE.Color() },
    uEdge: { value: new THREE.Color() },
    uSpot: { value: new THREE.Vector3(0.5, 0.5, 0.3) },
    tDepth: { value: null },
    uToWorld: { value: new THREE.Matrix4() },
    uDrain: { value: new THREE.Vector4() },
    uDrainEdge: { value: new THREE.Vector4() },
    uBack: { value: 0 },
    uKeep: { value: this.drain.keep },
    uLine: { value: 0 },
  });

  private probeT: THREE.WebGLRenderTarget | null = null;
  private readonly probeMat = mat(PROBE_FRAG, {
    tDepth: { value: null },
    uAt: { value: Array.from({ length: PROBES }, () => new THREE.Vector2()) },
    uClip: { value: new THREE.Vector2(0.1, 1000) },
    uMax: { value: 1 },
  });

  constructor(private renderer: THREE.WebGLRenderer) {
    onlyAddLight(renderer);
    this.build();
    this.offQuality = quality.onChange(() => {
      this.freeTargets();
      this.build();
    });
  }

  /** Bloom the way the worlds describe it: [strength, radius, threshold], toned by CONFIG.look.bloom. */
  setBloom([strength, radius, threshold]: readonly [number, number, number]): void {
    this.bloom.strength = strength * CONFIG.look.bloom;
    this.bloom.radius = radius;
    this.bloom.threshold = threshold;
  }

  setGrade(g: Partial<Grade>): void {
    Object.assign(this.grade, DEFAULT_GRADE, g);
  }

  /** Follow the canvas (call when the window or the pixel ratio changes). */
  resize(): void {
    this.renderer.getDrawingBufferSize(size2);
    const w = Math.max(2, Math.floor(size2.x));
    const h = Math.max(2, Math.floor(size2.y));
    if (w === this.w && h === this.h) return;
    this.freeTargets();
    this.build();
  }

  get pixelHeight(): number {
    return this.h;
  }

  private build(): void {
    this.renderer.getDrawingBufferSize(size2);
    const w = (this.w = Math.max(2, Math.floor(size2.x)));
    const h = (this.h = Math.max(2, Math.floor(size2.y)));
    const t = quality.tier;
    this.hdr = new THREE.WebGLRenderTarget(w, h, { ...HALF, depthBuffer: true, samples: t.msaa });
    this.hdr.texture.name = 'hdr';
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    depth.minFilter = depth.magFilter = THREE.NearestFilter;
    this.hdr.depthTexture = depth;
    const hw = Math.ceil(w / 2);
    const hh = Math.ceil(h / 2);
    if (t.ao) {
      this.aoA = new THREE.WebGLRenderTarget(hw, hh, { ...HALF, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      this.aoB = new THREE.WebGLRenderTarget(hw, hh, { ...HALF, format: THREE.RGFormat });
    }
    if (t.rays) {
      this.raysA = new THREE.WebGLRenderTarget(Math.ceil(w / 4), Math.ceil(h / 4), HALF);
      this.raysB = new THREE.WebGLRenderTarget(Math.ceil(w / 4), Math.ceil(h / 4), HALF);
    }
    if (t.dof) this.dofT = new THREE.WebGLRenderTarget(hw, hh, HALF);
    // the glow is always made from the same number of rows, so it spreads equally far on every screen
    let bh = Math.min(BLOOM_HEIGHT, hh);
    let bw = Math.round((bh * w) / h);
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      this.down.push(new THREE.WebGLRenderTarget(Math.max(2, bw), Math.max(2, bh), HALF));
      if (i < BLOOM_LEVELS - 1) this.up.push(new THREE.WebGLRenderTarget(Math.max(2, bw), Math.max(2, bh), HALF));
      bw = Math.round(bw / 2);
      bh = Math.round(bh / 2);
    }
  }

  private freeTargets(): void {
    this.hdr.depthTexture?.dispose();
    for (const t of [this.hdr, this.aoA, this.aoB, this.raysA, this.raysB, this.dofT, ...this.down, ...this.up]) t?.dispose();
    this.aoA = this.aoB = this.raysA = this.raysB = this.dofT = null;
    this.down = [];
    this.up = [];
  }

  private draw(m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null, part: PartRect = FULL): void {
    const r = this.renderer;
    this.quad.material = m;
    if (target) {
      if (part === FULL) {
        target.viewport.set(0, 0, target.width, target.height);
        target.scissorTest = false;
      } else {
        // whole pixels, the same way for both neighbours, so no seam opens between two views
        const x0 = Math.round(part.x * target.width);
        const y0 = Math.round(part.y * target.height);
        const x1 = Math.round((part.x + part.w) * target.width);
        const y1 = Math.round((part.y + part.h) * target.height);
        target.viewport.set(x0, y0, x1 - x0, y1 - y0);
        target.scissor.copy(target.viewport);
        target.scissorTest = true;
      }
    }
    r.setRenderTarget(target);
    this.quad.render(r);
  }

  /**
   * Draw the scene through all the cameras. The finished picture goes to the
   * screen, or (for the retro games) into `out` to be processed further.
   * `window` places it in a part of the screen instead (the picture on a slide).
   */
  render(scene: THREE.Scene, views: readonly PipeView[], out: THREE.WebGLRenderTarget | null = null, window: PartRect | null = null): void {
    const r = this.renderer;
    const autoClear = r.autoClear;
    const oldTarget = r.getRenderTarget();
    const shown = views.filter((v) => v.rect.w * this.w >= 2 && v.rect.h * this.h >= 2);
    r.autoClear = false;
    this.time = (this.time + 1 / 60) % 1000;

    // ── the scene, once per camera ──
    const t = this.hdr;
    t.scissorTest = false;
    t.viewport.set(0, 0, this.w, this.h);
    r.setRenderTarget(t);
    r.setClearColor(this.clearColor, 1);
    r.clear(true, true, true);
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = true;
    // (three.js remembers how it blended last: anything else makes it say so again)
    sparksOnly = true;
    r.state.setBlending(THREE.NormalBlending);
    for (const v of shown) {
      const x0 = Math.round(v.rect.x * this.w);
      const y0 = Math.round(v.rect.y * this.h);
      const x1 = Math.round((v.rect.x + v.rect.w) * this.w);
      const y1 = Math.round((v.rect.y + v.rect.h) * this.h);
      const aspect = window ? (window.w * this.w * v.rect.w) / (window.h * this.h * v.rect.h) : (x1 - x0) / (y1 - y0);
      if (Math.abs(v.camera.aspect - aspect) > 1e-4) {
        v.camera.aspect = aspect;
        v.camera.updateProjectionMatrix();
      }
      this.beforeView?.(views.indexOf(v), v.camera);
      t.viewport.set(x0, y0, x1 - x0, y1 - y0);
      t.scissor.copy(t.viewport);
      t.scissorTest = true;
      r.setRenderTarget(t);
      if (v.over) r.clear(true, true, false);
      r.render(scene, v.camera);
      if (this.shadowPerView) r.shadowMap.needsUpdate = true;
    }
    r.shadowMap.autoUpdate = auto;
    t.scissorTest = false;
    sparksOnly = false;
    r.state.setBlending(THREE.NormalBlending);

    this.drawAO(shown);
    const rays = this.drawRays(shown);
    const dof = this.drawDof(shown);
    const glow = this.bloom.strength * this.bloomK;
    const bloom = glow > 0.001 ? this.drawBloom() : null;

    // ── put it together, once per camera ──
    const u = this.compMat.uniforms;
    u.tColor.value = this.hdr.texture;
    u.tBloom.value = bloom;
    u.tAO.value = this.aoB?.texture ?? null;
    u.tRays.value = this.raysB?.texture ?? null;
    u.tDof.value = this.dofT?.texture ?? null;
    u.uRes.value.set(this.w, this.h);
    u.uTime.value = this.time;
    u.uExposure.value = this.exposure;
    u.uBloom.value = bloom ? glow : 0;
    u.uAO.value = this.aoB ? this.ao.strength : 0;
    u.uDof.value = dof ? this.dof.amount : 0;
    const g = this.grade;
    u.uGrade.value.set(g.contrast, g.saturation, g.vignette, g.grain);
    u.uShadows.value.fromArray(g.shadows);
    u.uHighlights.value.fromArray(g.highlights);
    const dr = this.drain;
    u.tDepth.value = this.hdr.depthTexture;
    u.uDrain.value.set(dr.at.x, dr.at.y, dr.at.z, dr.radius);
    u.uDrainEdge.value.set(dr.color.r, dr.color.g, dr.color.b, dr.width);
    u.uBack.value = dr.back;
    if (out) {
      out.viewport.set(0, 0, out.width, out.height);
      out.scissorTest = false;
      r.setRenderTarget(out);
      r.setClearColor('#000000', 1);
      r.clear(true, true, false);
    } else {
      r.setRenderTarget(null);
      r.setScissorTest(false);
      const pr = r.getPixelRatio();
      r.setViewport(0, 0, this.w / pr, this.h / pr);
      if (!window) {
        r.setClearColor('#000000', 1);
        r.clear(true, true, false);
      }
    }
    for (const v of shown) {
      const fx = v.fx;
      u.uRect.value.set(v.rect.x, v.rect.y, v.rect.w, v.rect.h);
      u.uRays.value.copy(this.rays.color).multiplyScalar(rays.get(v) ?? 0);
      u.uFxA.value.set(fx.zoom, fx.gray, fx.flash * CONFIG.look.flash, fx.edge);
      u.uFxB.value.set(fx.chroma, fx.wobble, fx.dark, 0);
      u.uFlash.value.copy(fx.flashColor);
      u.uEdge.value.copy(fx.edgeColor);
      u.uSpot.value.copy(fx.spot);
      // (a small picture on top of another has a frame of its own)
      u.uLine.value = v.over ? 0 : (3.2 * this.h) / 1080;
      if (dr.radius > 0) u.uToWorld.value.multiplyMatrices(v.camera.matrixWorld, v.camera.projectionMatrixInverse);
      if (out) this.draw(this.compMat, out, shown.length === 1 && v.rect.w === 1 && v.rect.h === 1 ? FULL : v.rect);
      else {
        const box = window ?? FULL;
        const pr = r.getPixelRatio();
        const x0 = Math.round((box.x + v.rect.x * box.w) * this.w);
        const y0 = Math.round((box.y + v.rect.y * box.h) * this.h);
        const x1 = Math.round((box.x + (v.rect.x + v.rect.w) * box.w) * this.w);
        const y1 = Math.round((box.y + (v.rect.y + v.rect.h) * box.h) * this.h);
        r.setViewport(x0 / pr, y0 / pr, (x1 - x0) / pr, (y1 - y0) / pr);
        r.setScissor(x0 / pr, y0 / pr, (x1 - x0) / pr, (y1 - y0) / pr);
        r.setScissorTest(true);
        this.quad.material = this.compMat;
        this.quad.render(r);
      }
    }
    if (!out) {
      const pr = r.getPixelRatio();
      r.setScissorTest(false);
      r.setViewport(0, 0, this.w / pr, this.h / pr);
    }
    r.setRenderTarget(oldTarget);
    r.autoClear = autoClear;
  }

  /**
   * How far away is what the last picture shows at these points (0–1, from the
   * bottom left)? `max` = that far, or further. The answer comes a few frames
   * later: the graphics card isn't kept waiting for it.
   */
  async probe(at: readonly { x: number; y: number }[], cam: THREE.PerspectiveCamera, max: number): Promise<number[]> {
    const r = this.renderer;
    this.probeT ??= new THREE.WebGLRenderTarget(PROBES, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    const u = this.probeMat.uniforms;
    u.tDepth.value = this.hdr.depthTexture;
    u.uClip.value.set(cam.near, cam.far);
    u.uMax.value = max;
    (u.uAt.value as THREE.Vector2[]).forEach((p, i) => p.set(at[i % at.length].x, at[i % at.length].y));
    const old = r.getRenderTarget();
    this.draw(this.probeMat, this.probeT);
    const got = new Uint8Array(PROBES * 4);
    const wait = r.readRenderTargetPixelsAsync(this.probeT, 0, 0, PROBES, 1, got);
    r.setRenderTarget(old);
    await wait;
    return at.slice(0, PROBES).map((_, i) => ((got[i * 4] + got[i * 4 + 1] / 255) / 255) * max);
  }

  private drawAO(views: readonly PipeView[]): void {
    if (!this.aoA || !this.aoB || this.ao.strength <= 0) return;
    const u = this.aoMat.uniforms;
    u.tDepth.value = this.hdr.depthTexture;
    u.uTexel.value.set(1 / this.aoA.width, 1 / this.aoA.height);
    u.uRadius.value = this.ao.radius;
    for (const v of views) {
      const e = v.camera.projectionMatrix.elements;
      u.uRect.value.set(v.rect.x, v.rect.y, v.rect.w, v.rect.h);
      u.uProj.value.set(e[0], e[5]);
      u.uClip.value.set(v.camera.near, v.camera.far);
      u.uAspect.value = v.camera.aspect;
      this.draw(this.aoMat, this.aoA, v.rect);
    }
    const b = this.aoBlurMat.uniforms;
    for (const v of views) {
      b.uRect.value.set(v.rect.x, v.rect.y, v.rect.w, v.rect.h);
      b.tAO.value = this.aoA.texture;
      b.uStep.value.set(1 / this.aoA.width, 0);
      this.draw(this.aoBlurMat, this.aoB, v.rect);
    }
    for (const v of views) {
      b.uRect.value.set(v.rect.x, v.rect.y, v.rect.w, v.rect.h);
      b.tAO.value = this.aoB.texture;
      b.uStep.value.set(0, 1 / this.aoA.height);
      this.draw(this.aoBlurMat, this.aoA, v.rect);
    }
    // the finished one goes by the name aoB
    [this.aoA, this.aoB] = [this.aoB, this.aoA];
  }

  /** Returns how strong the shafts are for each camera (0 when it looks away from the light). */
  private drawRays(views: readonly PipeView[]): Map<PipeView, number> {
    const out = new Map<PipeView, number>();
    if (!this.raysA || !this.raysB || !this.rays.dir || this.rays.strength <= 0) return out;
    const u = this.raysMat.uniforms;
    for (const v of views) {
      const cam = v.camera;
      cam.getWorldDirection(tmpV);
      const facing = tmpV.dot(this.rays.dir);
      const k = THREE.MathUtils.smoothstep(facing, 0.25, 0.75);
      if (k <= 0) continue;
      tmpV2.copy(cam.position).addScaledVector(this.rays.dir, 1000).project(cam);
      out.set(v, k * this.rays.strength);
      u.uRect.value.set(v.rect.x, v.rect.y, v.rect.w, v.rect.h);
      u.uSun.value.set((tmpV2.x + 1) / 2, (tmpV2.y + 1) / 2);
      u.tDepth.value = this.hdr.depthTexture;
      u.tColor.value = this.hdr.texture;
      u.uFirst.value = 1;
      u.uLength.value = 0.5;
      this.draw(this.raysMat, this.raysA, v.rect);
      u.tColor.value = this.raysA.texture;
      u.uFirst.value = 0;
      u.uLength.value = 0.5 / 10;
      this.draw(this.raysMat, this.raysB, v.rect);
    }
    return out;
  }

  private drawDof(views: readonly PipeView[]): boolean {
    if (!this.dofT || this.dof.amount <= 0.01) return false;
    const u = this.dofMat.uniforms;
    u.tColor.value = this.hdr.texture;
    u.tDepth.value = this.hdr.depthTexture;
    u.uTexel.value.set(1 / this.dofT.width, 1 / this.dofT.height);
    u.uFocus.value.set(this.dof.focus, this.dof.range, this.dof.amount);
    for (const v of views) {
      u.uRect.value.set(v.rect.x, v.rect.y, v.rect.w, v.rect.h);
      u.uClip.value.set(v.camera.near, v.camera.far);
      u.uFocus.value.x = v.focus ?? this.dof.focus;
      this.draw(this.dofMat, this.dofT, v.rect);
    }
    return true;
  }

  private drawBloom(): THREE.Texture {
    const d = this.downMat.uniforms;
    let src: THREE.WebGLRenderTarget = this.hdr;
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      d.tSrc.value = src.texture;
      d.uTexel.value.set(1 / src.width, 1 / src.height);
      d.uFirst.value = i === 0 ? 1 : 0;
      d.uThreshold.value = this.bloom.threshold;
      d.uStrict.value = this.bloom.strict;
      this.draw(this.downMat, this.down[i]);
      src = this.down[i];
    }
    // wide and narrow glow mixed by the radius, as in Unreal's bloom
    const rad = this.bloom.radius;
    const weight = (i: number) => THREE.MathUtils.lerp(1 - i * 0.17, 0.2 + i * 0.17, rad);
    const u = this.upMat.uniforms;
    for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
      const lower = i === BLOOM_LEVELS - 2 ? this.down[i + 1] : this.up[i + 1];
      u.tSrc.value = lower.texture;
      u.tAdd.value = this.down[i].texture;
      u.uTexel.value.set(1 / lower.width, 1 / lower.height);
      u.uWeight.value = i === BLOOM_LEVELS - 2 ? weight(i + 1) : 1;
      u.uAddWeight.value = weight(i);
      this.draw(this.upMat, this.up[i]);
    }
    return this.up[0].texture;
  }

  dispose(): void {
    this.offQuality();
    this.freeTargets();
    for (const m of [this.aoMat, this.aoBlurMat, this.raysMat, this.dofMat, this.downMat, this.upMat, this.compMat, this.probeMat]) m.dispose();
    this.probeT?.dispose();
    this.quad.dispose();
  }
}
