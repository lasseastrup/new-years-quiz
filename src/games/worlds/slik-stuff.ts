import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import type { P3 } from '../../engine/gfx/clay.ts';
import type { Paint, V3 } from '../../figures/shapes.ts';
import type { Rng } from '../kit.ts';
import { Build, type Ctx } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What sweets are made of. The shared materials know wood, cloth and stone;
//  these know jelly that light wanders through, glaze, whipped cream, sponge,
//  baked dough, swirled lollipops and chocolate that flows – and the shapes
//  that go with them: glaze that has run down over an edge, ropes of candy,
//  rosettes of cream.
// ─────────────────────────────────────────────────────────────────────────────

/** The six colours of Slikland (and what comes out of the oven). Nearly everything keeps to them. */
export const C = {
  berry: '#d3123f',
  pink: '#f7a3bd',
  mint: '#8fdcbc',
  lemon: '#ffd23e',
  sky: '#4fb0ea',
  cream: '#fff0dc',
  white: '#f6ece6',
  choc: '#43200f',
  milk: '#7a4222',
  bake: '#d2924a',
  toast: '#a9652a',
  licorice: '#17131a',
} as const;

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

/** Something more on top of a material that surface() has already made. */
export function more<T extends THREE.MeshStandardMaterial>(m: T, key: string, fn: (s: Shader) => void): T {
  const inner = m.onBeforeCompile;
  const old = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    inner.call(m, s, r);
    fn(s);
  };
  m.customProgramCacheKey = () => `${old}|${key}`;
  return m;
}
/** Put GLSL right after one of three's own lines. */
export const after = (src: string, chunk: string, code: string) => src.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
export const before = (src: string, chunk: string, code: string) => src.replace(`#include <${chunk}>`, `${code}\n#include <${chunk}>`);
const f1 = (v: number) => v.toFixed(3);

/** The sun as the shaders see it (or none). */
const SUN = /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
    #define SUN_L directionalLights[0].direction
    #define SUN_C directionalLights[0].color
  #else
    #define SUN_L vec3(0.0, 1.0, 0.0)
    #define SUN_C vec3(0.0)
  #endif
`;

/** Light that goes a little way in and comes out next door: the edge of the shade is warm instead of grey. */
const soft = (color: string, k: number) => {
  const c = new THREE.Color(color);
  return `{
    float nl = dot(normal, SUN_L);
    float band = smoothstep(-0.5, 0.25, nl) * (1.0 - smoothstep(0.1, 0.95, nl));
    outgoingLight += diffuseColor.rgb * vec3(${f1(c.r)}, ${f1(c.g)}, ${f1(c.b)}) * SUN_C * band * ${f1(k)};
  }`;
};

/** An egg shape that fills part of a jelly thing: middle and radii. */
export type Blob = readonly [P3, P3];

export interface JellyOpts {
  /** Eggs that roughly fill the thing: the shader measures through them how thick the jelly is where one looks. */
  blobs: readonly Blob[];
  /** The painted colour is what light looks like after this many units of jelly. */
  deep: number;
  /** How cloudy it is: 0 = clear as glass. */
  milk?: number;
  rough?: number;
  /** Sugar on the outside: how much, or 'painted' = as much as the geometry's `fur` value says. */
  sugar?: number | 'painted';
  /** How big the sugar's grains are (grains per unit). */
  grain?: number;
  /** A clock that got stuck inside: where, how big (half its size each way), how it leans, and where its hands point (hour, minute; radians). */
  stuck?: { at: P3; r: P3; turn: number; hands: [number, number] };
  /** Air bubbles in the jelly (per unit; 0 = none). */
  bubbles?: number;
}

const made = new WeakMap<Ctx, Stuff>();

/** One set of materials per world. */
export class Stuff {
  private cache = new Map<string, THREE.Material>();
  /** Where the sun is. */
  readonly sun = new THREE.Vector3(0.4, 0.75, 0.5);
  /** One clock for everything that flows. */
  readonly time = { value: 0 };

  static of(ctx: Ctx): Stuff {
    let s = made.get(ctx);
    if (!s) made.set(ctx, (s = new Stuff(ctx)));
    return s;
  }

  private constructor(private ctx: Ctx) {
    const key = ctx.root.children.find((o) => (o as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight | undefined;
    if (key) this.sun.copy(key.position).sub(key.target.position).normalize();
    ctx.animate((_dt, t) => (this.time.value = t));
  }

  private keep<T extends THREE.Material>(key: string, make: () => T): T {
    let m = this.cache.get(key) as T | undefined;
    if (!m) {
      m = make();
      m.name = key;
      this.cache.set(key, m);
    }
    return m;
  }

  /** Icing, fondant, glaze: smooth and shiny, a bit see-through where it's thin. */
  get glaze(): THREE.MeshPhysicalMaterial {
    return this.keep('glaze', () =>
      more(
        this.ctx.mats.dress(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.75, clearcoatRoughness: 0.13 }), { rimK: 0.12, wrap: 0.02 }),
        'glaze',
        (s) => {
          s.fragmentShader = before(after(s.fragmentShader, 'lights_pars_begin', SUN), 'opaque_fragment', soft('#ffc0a8', 0.075));
          // it never sets quite flat
          s.fragmentShader = after(s.fragmentShader, 'normal_fragment_maps', `{ float lump = mNoise3(vSP * 0.55) * 0.75 + mNoise3(vSP * 1.7) * 0.25; normal = sBump(-vViewPosition, normal, lump, 0.16 * (1.0 - smoothstep(0.1, 0.5, fwidth(vSP.x) + fwidth(vSP.y) + fwidth(vSP.z)))); }`);
        },
      ),
    );
  }

  /** Whipped cream, meringue, marshmallow: light goes far into it. */
  get cream(): THREE.MeshStandardMaterial {
    return this.keep('cream', () =>
      more(this.ctx.mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), { rimK: 0.16, wrap: 0.05 }), 'cream', (s) => {
        s.fragmentShader = before(after(s.fragmentShader, 'lights_pars_begin', SUN), 'opaque_fragment', soft('#ffc6b0', 0.13));
      }),
    );
  }

  /** Chocolate that has set: a dull shine, and never perfectly even. */
  get choc(): THREE.MeshPhysicalMaterial {
    return this.keep('choc', () =>
      more(
        this.ctx.mats.dress(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.65, clearcoatRoughness: 0.2 }), { rimK: 0.1, wrap: 0.03, rim: '#ffd9b8' }),
        'choc',
        (s) => {
          s.fragmentShader = after(
            after(s.fragmentShader, 'color_fragment', `{ sW = max(fwidth(vSP.x), max(fwidth(vSP.y), fwidth(vSP.z))); sH = nz(vSP * 1.3, 1.3) * 0.7 + nz(vSP * 4.0 + 3.0, 4.0) * 0.3; diffuseColor.rgb *= 0.88 + 0.24 * sH; }`),
            'normal_fragment_maps',
            'normal = sBump(-vViewPosition, normal, sH, 0.1);',
          );
        },
      ),
    );
  }

  /** Sponge cake: full of little holes. */
  get crumb(): THREE.MeshStandardMaterial {
    return this.keep('crumb', () =>
      more(this.ctx.mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { rimK: 0.14, wrap: 0.05 }), 'crumb', (s) => {
        s.fragmentShader = after(
          after(
            s.fragmentShader,
            'color_fragment',
            `{
              vec3 p = vSP; sW = max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z)));
              float a = nz(p * 2.1, 2.1); float b = nz(p * 4.6 + 7.0, 7.0); float c = nz(p * 9.0 + 3.0, 18.0);
              float hole = smoothstep(0.56, 0.8, a * 0.45 + b * 0.55) + smoothstep(0.66, 0.85, c) * 0.5;
              sH = 0.7 - hole * 0.5 + (c - 0.5) * 0.15;
              diffuseColor.rgb *= mix(vec3(1.08), vec3(0.76, 0.64, 0.5), clamp(hole, 0.0, 1.0) * 0.8) * (0.94 + 0.12 * nz(p * 0.5, 0.5));
            }`,
          ),
          'normal_fragment_maps',
          'normal = sBump(-vViewPosition, normal, sH, 0.12);',
        );
      }),
    );
  }

  /** Out of the oven: biscuit, cookies, dough, almond rings. Browner on whatever sticks out. */
  get bake(): THREE.MeshStandardMaterial {
    return this.keep('bake', () =>
      more(this.ctx.mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), { rimK: 0.12, wrap: 0.04, rim: '#ffe2bd' }), 'bake', (s) => {
        s.fragmentShader = after(
          after(
            s.fragmentShader,
            'color_fragment',
            `{
              vec3 p = vSP; sW = max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z)));
              float a = nz(p * 0.9, 0.9); float b = nz(p * 2.6 + 5.0, 2.6); float c = nz(p * 7.0, 14.0);
              sH = a * 0.45 + b * 0.43 + c * 0.12;
              diffuseColor.rgb *= mix(vec3(1.1, 1.07, 1.0), vec3(0.8, 0.66, 0.5), smoothstep(0.36, 0.74, a * 0.6 + b * 0.4)) * (0.96 + 0.08 * c);
            }`,
          ),
          'normal_fragment_maps',
          'normal = sBump(-vViewPosition, normal, sH, 0.26);',
        );
      }),
    );
  }

  /** Dry and powdered: macarons, marshmallows, salt pastilles, marzipan. */
  get powder(): THREE.MeshStandardMaterial {
    return this.keep('powder', () =>
      more(this.ctx.mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { rimK: 0.34, wrap: 0.05, rim: '#fff2ea' }), 'powder', (s) => {
        s.fragmentShader = after(
          before(after(s.fragmentShader, 'lights_pars_begin', SUN), 'opaque_fragment', soft('#ffb8a4', 0.09)),
          'color_fragment',
          `{ sW = max(fwidth(vSP.x), max(fwidth(vSP.y), fwidth(vSP.z))); float a = nz(vSP * 2.0, 2.0); float b = nz(vSP * 9.0, 9.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.82, 0.8), smoothstep(0.5, 0.85, a * 0.6 + b * 0.4) * 0.22); }`,
        );
      }),
    );
  }

  /** Paper and flags: thin, seen from both sides. */
  get paper(): THREE.MeshStandardMaterial {
    return this.keep('paper', () => this.ctx.mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), { rimK: 0.12, wrap: 0.05 }));
  }

  /** A swirl of candy rolled up into a disc in the xy plane, `h` above the ground, radius `r`. The painted colour takes turns with cream. */
  swirl(h: number, r: number, arms = 3, turns = 1.35): THREE.MeshPhysicalMaterial {
    return this.keep(`swirl${h}|${r}|${arms}`, () =>
      more(
        this.ctx.mats.dress(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 }), { rimK: 0.2, wrap: 0.05 }),
        'swirl',
        (s) => {
          s.uniforms.uSwirl = { value: new THREE.Vector4(h, r, arms * 2, turns) };
          s.fragmentShader = after(s.fragmentShader, 'common', 'uniform vec4 uSwirl;');
          s.fragmentShader = after(
            after(
              s.fragmentShader,
              'color_fragment',
              `{
                vec2 q = (vSP.xy - vec2(0.0, uSwirl.x)) / uSwirl.y;
                float d = length(q);
                float a = atan(q.y, q.x) / 6.2831853;
                float k = (a + d * uSwirl.w) * uSwirl.z;
                float w = fwidth(d) * uSwirl.w * uSwirl.z + fwidth(q.x) * uSwirl.z * 0.16 / max(d, 0.05);
                float x = abs(fract(k * 0.5) - 0.5) * 4.0 - 1.0;
                float band = smoothstep(-w, w, x);
                // each turn is a rope of its own: round, with a groove between
                float rope = abs(fract(k) - 0.5) * 2.0;
                sH = sqrt(max(0.0, 1.0 - rope * rope)) * (1.0 - smoothstep(0.25, 0.9, w));
                diffuseColor.rgb = mix(vec3(0.93, 0.86, 0.78), diffuseColor.rgb, band) * (0.8 + 0.2 * mix(0.8, sH, 1.0 - smoothstep(0.25, 0.9, w)));
              }`,
            ),
            'normal_fragment_maps',
            'normal = sBump(-vViewPosition, normal, sH, 0.09);',
          );
        },
      ),
    );
  }

  /** Waffle: a diamond pattern pressed around a cone standing on the ground (`size` = how big the diamonds are). */
  waffle(size: number): THREE.MeshStandardMaterial {
    return this.keep(`waffle${size}`, () =>
      more(this.ctx.mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), { rimK: 0.12, wrap: 0.04, rim: '#ffe2bd' }), `waffle${size}`, (s) => {
        s.fragmentShader = after(
          after(
            s.fragmentShader,
            'color_fragment',
            `{
              float a = atan(vSP.z, vSP.x) / 6.2831853 * 26.0; float y = vSP.y / ${f1(size)};
              vec2 g = vec2(a + y, a - y);
              vec2 e = abs(fract(g) - 0.5) * 2.0;
              vec2 w = fwidth(vSP.y) * ${f1(2 / size)} + fwidth(vSP.x + vSP.z) * ${f1(1 / size)} + vec2(0.02);
              float line = max(smoothstep(0.74 - w.x, 0.86 + w.x, e.x), smoothstep(0.74 - w.y, 0.86 + w.y, e.y));
              line *= 1.0 - smoothstep(0.35, 1.1, w.x);
              sH = line;
              float n = mNoise3(vSP * ${f1(1.4 / size)}) * 0.6 + mNoise3(vSP * ${f1(4 / size)}) * 0.4;
              diffuseColor.rgb *= mix(vec3(0.74, 0.62, 0.5), vec3(1.16, 1.08, 1.0), line) * (0.8 + 0.4 * n);
            }`,
          ),
          'normal_fragment_maps',
          `normal = sBump(-vViewPosition, normal, sH, ${f1(size * 0.16)});`,
        );
      }),
    );
  }

  /** Cotton candy: wisps of sugar, lighter at the edge. */
  get fluff(): THREE.MeshStandardMaterial {
    return this.keep('fluff', () =>
      more(this.ctx.mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), { rimK: 0.55, wrap: 0.1, rim: '#fff0f4' }), 'fluff', (s) => {
        s.fragmentShader = after(
          after(
            before(after(s.fragmentShader, 'lights_pars_begin', SUN), 'opaque_fragment', soft('#ffd0dc', 0.16)),
            'color_fragment',
            `{
              vec3 p = vSP; sW = max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z)));
              vec3 q = p + vec3(nz(p * 0.9, 0.9), nz(p * 0.9 + 9.0, 0.9), nz(p * 0.9 + 21.0, 0.9)) * 1.6;
              sH = nz(q * vec3(1.5, 2.6, 1.5), 2.6) * 0.6 + nz(q * vec3(3.4, 6.5, 3.4) + 4.0, 9.0) * 0.4;
              diffuseColor.rgb *= 0.86 + 0.28 * sH;
            }`,
          ),
          'normal_fragment_maps',
          'normal = sBump(-vViewPosition, normal, sH, 0.3);',
        );
      }),
    );
  }

  /** Chocolate on its way somewhere: slow, thick folds. The geometry's `uv` says how far across and along it is (in units). `lake`: it only turns lazily. */
  flow(speed = 1, color: string = C.choc, lake = false): THREE.MeshPhysicalMaterial {
    return this.keep(`flow${speed}|${color}|${lake}`, () =>
      more(
        this.ctx.mats.dress(new THREE.MeshPhysicalMaterial({ color, roughness: 0.36, clearcoat: 0.55, clearcoatRoughness: 0.2, envMapIntensity: 0.4 }), { rimK: 0.05, wrap: 0.14, rim: '#ffb98a' }),
        `flow${speed}|${lake}`,
        (s) => {
          s.uniforms.uFlowT = this.time;
          s.vertexShader = after(after(s.vertexShader, 'common', 'varying vec2 vFlow;'), 'begin_vertex', 'vFlow = uv;');
          s.fragmentShader = after(
            after(
              after(
                s.fragmentShader,
                'common',
                `varying vec2 vFlow; uniform float uFlowT; ${MAT_NOISE}
                // x = how high, y = how light: the middle runs faster than the edges, so the folds are bent
                vec2 folds(vec2 p) {
                  float t = uFlowT * ${f1(speed)};
                  ${
                    lake
                      ? `vec2 w = vec2(mNoise(p * 0.05 + vec2(0.0, -t * 0.012)), mNoise(p * 0.05 + vec2(9.0, t * 0.01))) - 0.5;
                  vec2 q = p + w * 30.0 + (vec2(mNoise(p * 0.16), mNoise(p * 0.16 + 5.0)) - 0.5) * 5.0;
                  float a = q.y * 0.4 + q.x * 0.13 - t * 0.3;`
                      : `vec2 w = vec2(mNoise(p * 0.21 + vec2(0.0, -t * 0.06)), mNoise(p * 0.19 + vec2(9.0, -t * 0.07))) - 0.5;
                  vec2 q = p + w * vec2(3.0, 5.0);
                  float a = q.y * 0.62 + q.x * q.x * 0.085 - t * 0.5;`
                  }
                  float f = abs(sin(a)); f = f * (2.0 - f);
                  float b = abs(sin(a * 0.43 + 1.0 + w.x * 4.0)); b = b * (2.0 - b);
                  return vec2(f * 0.6 + b * 0.4, smoothstep(0.1, 1.0, f) * 0.7 + mNoise(q * 0.3) * 0.5);
                }`,
              ),
              'color_fragment',
              `vec2 foldH = folds(vFlow); float foldW = 1.0 - smoothstep(0.7, 3.0, fwidth(vFlow.y) + fwidth(vFlow.x));
              diffuseColor.rgb *= mix(vec3(0.95), mix(vec3(0.5, 0.46, 0.42), vec3(1.3, 1.26, 1.16), foldH.y), foldW);`,
            ),
            'normal_fragment_maps',
            `{
              // the slope is worked out from the folds themselves (from pixel to pixel the creases would get teeth)
              float e = 0.14; vec2 g = vec2(folds(vFlow + vec2(e, 0.0)).x - folds(vFlow - vec2(e, 0.0)).x, folds(vFlow + vec2(0.0, e)).x - folds(vFlow - vec2(0.0, e)).x) / (2.0 * e);
              vec2 xa = dFdx(vSP.xz); vec2 xb = dFdy(vSP.xz); float hx = dot(dFdx(vFlow), g); float hy = dot(dFdy(vFlow), g);
              float det = xa.x * xb.y - xa.y * xb.x;
              vec2 slope = vec2(hx * xb.y - hy * xa.y, hy * xa.x - hx * xb.x) / (abs(det) < 1e-9 ? 1e-9 : det);
              normal = normalize(normal - (viewMatrix * vec4(slope.x, 0.0, slope.y, 0.0)).xyz * 0.6 * foldW);
            }`,
          );
        },
      ),
    );
  }

  /**
   * Jelly that light wanders through. For every point the shader follows the
   * look into the thing, measures how far it is through to the other side, and
   * gathers the sunlight that finds its way in along that path: thin parts
   * glow, the middle is deep and dark.
   */
  jelly(key: string, o: JellyOpts): THREE.MeshPhysicalMaterial {
    return this.keep(`jelly-${key}`, () => {
      const m = this.ctx.mats.dress(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: o.rough ?? 0.22, clearcoat: 1, clearcoatRoughness: 0.07 }), { rimK: 0.1, wrap: 0 });
      return jellyShader(m, o, this.sun, this.time);
    });
  }
}

/** The jelly part of a material (see Stuff.jelly). */
function jellyShader(m: THREE.MeshPhysicalMaterial, o: JellyOpts, sun: THREE.Vector3, time: THREE.IUniform<number>): THREE.MeshPhysicalMaterial {
  const n = o.blobs.length;
  const sugar = o.sugar ?? 0;
  const painted = sugar === 'painted';
  const v = (p: P3) => `vec3(${p.map(f1).join(', ')})`;
  const grain = o.grain ?? 9;
  // the numbers are uniforms: everything made of jelly in the same way shares one program
  const kind = `jelly|${n}|${painted ? 'p' : sugar === 0 ? 0 : 1}|${o.stuck ? 1 : 0}|${o.bubbles ? 1 : 0}`;
  return more(m, kind, (s) => {
    s.uniforms.uJSun = { value: sun };
    s.uniforms.uJTime = time;
    if (o.stuck) s.uniforms.uJHands = { value: new THREE.Vector2(...o.stuck.hands) };
    s.uniforms.JC = { value: o.blobs.map((b) => new THREE.Vector3(...b[0])) };
    s.uniforms.JR = { value: o.blobs.map((b) => new THREE.Vector3(...b[1])) };
    s.uniforms.uJ = { value: new THREE.Vector4(o.deep, (o.milk ?? 1) * 0.2, grain, typeof sugar === 'number' ? sugar : 0) };
    s.vertexShader = after(
      after(s.vertexShader, 'common', `uniform vec3 uJSun; varying vec3 vJN; varying vec3 vJV; varying vec3 vJL; varying float vJS; ${painted ? 'attribute float fur;' : ''}`),
      'begin_vertex',
      `{
        // everything is measured in the thing's own space, before it was bent and turned
        mat4 jm = modelMatrix;
        #ifdef USE_INSTANCING
          jm = modelMatrix * instanceMatrix;
        #endif
        #ifdef USE_SKINNING
          jm = jm * skinMatrix;
        #endif
        mat4 ji = inverse(jm);
        vJN = normal;
        vJV = position - (ji * vec4(cameraPosition, 1.0)).xyz;
        vJL = (ji * vec4(uJSun, 0.0)).xyz;
        vJS = ${painted ? 'fur' : '1.0'};
      }`,
    );
    s.fragmentShader = after(
      s.fragmentShader,
      'common',
      `varying vec3 vJN; varying vec3 vJV; varying vec3 vJL; varying float vJS; uniform float uJTime; ${o.stuck ? 'uniform vec2 uJHands;' : ''}
      uniform vec3 JC[${n}]; uniform vec3 JR[${n}];
      // how deep the colour is, how cloudy, the sugar's grains per unit and how much of it there is
      uniform vec4 uJ;
      // about how much jelly there is from p towards d. Every egg counts with the piece of the line that's
      // inside it; adding them up softly (instead of stopping at the first gap) leaves no edges
      float jThick(vec3 p, vec3 d) {
        float s = pow(uJ.x * 0.32, 3.0); // nothing counts as thinner than this
        for (int i = 0; i < ${n}; i++) {
          vec3 o = (p - JC[i]) / JR[i]; vec3 e = d / JR[i];
          float a = dot(e, e); float b = dot(o, e); float h = b * b - a * (dot(o, o) - 1.0);
          if (h <= 0.0) continue;
          h = sqrt(h);
          float l = max(0.0, (h - b) / a - max(0.0, (-b - h) / a));
          s += l * l * l;
        }
        return pow(s, 1.0 / 3.0);
      }
      // which way the outside faces at p
      vec3 jOut(vec3 p) {
        vec3 n = vec3(0.0);
        for (int i = 0; i < ${n}; i++) { vec3 o = (p - JC[i]) / JR[i]; n += o / JR[i] * exp(-3.0 * abs(dot(o, o) - 1.0)); }
        return normalize(n + vec3(1e-4));
      }
      vec3 jBody = vec3(0.0); float jSugar = 0.0; vec3 jFacet = vec3(0.0);`,
    );
    s.fragmentShader = after(
      s.fragmentShader,
      'color_fragment',
      `{
        jBody = diffuseColor.rgb;
        diffuseColor.rgb = jBody * 0.05;
        ${
          sugar === 0
            ? ''
            : `vec3 p = vSP * uJ.z; sW = max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z)));
        vec3 id = floor(p); float r = mHash3(id); vec3 q = fract(p) - 0.5 - (vec3(r, mHash3(id + 7.7), mHash3(id + 3.3)) - 0.5) * 0.5;
        float near = fine(1.1);
        float lump = nz(vSP * 1.7, 1.7) * 0.6 + nz(vSP * 5.0 + 3.0, 5.0) * 0.4;
        float want = ${painted ? 'smoothstep(0.05, 0.95, vJS) * smoothstep(0.1, 0.75, lump + vJS * 0.35)' : 'uJ.w * smoothstep(0.15, 0.7, lump)'};
        // small crystals with corners, no two the same size
        vec3 aq = abs(q); float cube = max(aq.x + aq.y * 0.5, max(aq.y + aq.z * 0.5, aq.z + aq.x * 0.5));
        float R = 0.2 + 0.2 * mHash3(id + 31.0);
        float g = (1.0 - smoothstep(R - 0.04, R + 0.08, cube)) * step(1.0 - want, mHash3(id + 19.0));
        jSugar = mix(clamp(want, 0.0, 1.0) * 0.4, g, near);
        sH = g * near;
        jFacet = normalize(vec3(r, mHash3(id + 5.1), mHash3(id + 11.7)) - 0.5) * near * g;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.86, 0.84, 0.86), jBody, 0.12), jSugar);`
        }
      }`,
    );
    if (sugar !== 0) s.fragmentShader = after(after(s.fragmentShader, 'normal_fragment_maps', 'normal = sBump(-vViewPosition, normal, sH, 0.06);'), 'roughnessmap_fragment', 'roughnessFactor = mix(roughnessFactor, 0.62, jSugar);');
    if (sugar !== 0) s.fragmentShader = after(s.fragmentShader, 'lights_physical_fragment', 'material.clearcoat *= 1.0 - jSugar * 0.85;');
    s.fragmentShader = before(
      after(s.fragmentShader, 'lights_pars_begin', SUN),
      'opaque_fragment',
      `{
        vec3 jd = normalize(vJV); vec3 jn = normalize(vJN);
        vec3 into = refract(jd, jn, 0.74);
        vec3 p0 = vSP - jn * 0.02;
        float T = jThick(p0, into);
        vec3 ab = -log(clamp(jBody, vec3(0.01), vec3(0.985))) / uJ.x;
        vec3 L = normalize(vJL);
        float milk = uJ.y / uJ.x;
        // the world behind it, bent and blurred
        vec3 rv = refract(-normalize(vViewPosition), normal, 0.74);
        vec3 behind = vec3(0.0); vec3 sky = vec3(0.0);
        #ifdef USE_ENVMAP
          behind = textureLod(envMap, envMapRotation * transformDirectionByInverseViewMatrix(rv, viewMatrix), roughnessToMip(0.42)).rgb * envMapIntensity;
          sky = textureLod(envMap, envMapRotation * vec3(0.0, 1.0, 0.0), roughnessToMip(1.0)).rgb * envMapIntensity;
        #endif
        float end = T;
        vec3 body = vec3(0.0);
        ${
          o.stuck
            ? `{
          float ca = ${f1(Math.cos(o.stuck.turn))}; float sa = ${f1(Math.sin(o.stuck.turn))};
          mat3 turn = mat3(ca, -sa, 0.0, sa, ca, 0.0, 0.0, 0.0, 1.0);
          vec3 R = ${v(o.stuck.r)}; vec3 q = turn * (p0 - ${v(o.stuck.at)}) / R; vec3 d = turn * into / R;
          float a = dot(d, d); float b = dot(q, d); float h = b * b - a * (dot(q, q) - 1.0);
          float t = h > 0.0 ? (-b - sqrt(h)) / a : -1.0;
          if (t > 0.0 && t < T) {
            q += d * t; vec3 nn = normalize(q / R); end = t;
            // a pale dial with a gold rim, a stroke for every hour, and the two hands
            float far = length(q.xy);
            float stroke = abs(fract(atan(q.x, q.y) * 1.90986 + 0.5) - 0.5) * 0.5236 * far;
            float ink = (1.0 - smoothstep(0.03, 0.055, stroke)) * smoothstep(0.55, 0.59, far) * (1.0 - smoothstep(0.7, 0.74, far));
            for (int i = 0; i < 2; i++) {
              float turned = i == 0 ? uJHands.x : uJHands.y; vec2 u = vec2(sin(turned), cos(turned));
              float along = dot(q.xy, u); float reach = i == 0 ? 0.36 : 0.56;
              ink = max(ink, (1.0 - smoothstep(0.05, 0.085, abs(q.x * u.y - q.y * u.x))) * smoothstep(-0.12, -0.08, along) * (1.0 - smoothstep(reach, reach + 0.04, along)));
            }
            vec3 c = mix(vec3(1.0, 0.95, 0.84) * (1.0 - ink * 0.96), vec3(0.9, 0.42, 0.05), smoothstep(0.78, 0.83, far));
            float li = 0.35 + 0.65 * max(0.0, dot(turn * L, nn));
            body = c * li * (SUN_C * 0.3 + sky * 0.6) * exp(-ab * 0.55 * t);
          }
        }`
            : ''
        }
        if (end == T) body = behind * exp(-ab * T);
        vec3 glow = vec3(0.0); float was = 0.0;
        for (int i = 0; i < 5; i++) {
          float e = (float(i) + 1.0) / 5.0; e = end * e * sqrt(e);
          float mid = (was + e) * 0.5;
          vec3 q = p0 + into * mid;
          float u = jThick(q, L);
          glow += exp(-(ab + milk * 0.35) * (mid + u)) * (e - was);
          was = e;
        }
        body += glow * milk * SUN_C * 0.46;
        // the round body gathers the sunlight like a lens: it comes out on the side away from the sun
        float U = jThick(p0, L);
        float back = max(0.0, -dot(jn, L));
        body += SUN_C * exp(-ab * (0.3 + U * 0.35)) * back * sqrt(back) * 0.35;
        if (end == T) {
          vec3 p1 = p0 + into * T;
          float pool = max(0.0, -dot(jOut(p1), L));
          body += SUN_C * exp(-ab * (T * 0.45 + jThick(p1, L) * 0.25)) * pool * pool * 0.45;
        }
        // and the light of the sky, from everywhere
        body += (sky * jBody * 0.02 + sky * exp(-ab * (0.35 + end * 0.8)) * 0.4) * (1.0 - exp(-milk * end * 1.8));
        ${
          o.bubbles
            ? `{
          float bub = 0.0;
          for (int i = 0; i < 5; i++) {
            float t = (float(i) + 0.6) * ${f1(0.62 / o.bubbles)};
            if (t > end) break;
            vec3 q = (p0 + into * t) * ${f1(o.bubbles)}; vec3 id = floor(q);
            float r = mHash3(id + 2.7);
            if (r > 0.16) continue;
            vec3 c = 0.5 + (vec3(mHash3(id), mHash3(id + 4.0), mHash3(id + 8.0)) - 0.5) * 0.5;
            vec3 off = cross(fract(q) - c, into); float d = length(off);
            float R = 0.05 + r * 0.55;
            float w = fwidth(d) + 0.012;
            vec3 hit = fract(q) - c - into * dot(fract(q) - c, into);
            bub += (1.0 - smoothstep(R - w, R + w, d)) * (0.12 + 0.9 * smoothstep(0.2, 1.0, hit.y / R)) * (1.0 - smoothstep(0.1, 0.4, fwidth(q.x) + fwidth(q.y))) * exp(-t * 0.6);
          }
          body += bub * (jBody * 0.6 + 0.1) * (sky + SUN_C * 0.15);
        }`
            : ''
        }
        outgoingLight += body * (1.0 - jSugar * 0.8) * (1.0 - 0.6 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0));
        ${
          sugar === 0
            ? ''
            : `vec3 hv = normalize(SUN_L + normalize(vViewPosition));
        outgoingLight += SUN_C * jSugar * pow(max(0.0, dot(normalize(normal + jFacet * 1.3), hv)), 90.0) * 2.2 * step(0.01, dot(jFacet, jFacet));`
        }
      }`,
    );
  });
}

// ───────────────────────────── shapes ─────────────────────────────

const tmpV = new THREE.Vector3();

/**
 * A surface made from two numbers: `fn` says where the point (u, v) lies, both
 * 0–1. `wrap` closes it around u without a seam. `keep` can leave out points
 * (tiles where every corner is left out are not made). `uv` = also remember u, v.
 */
export function sheet(nu: number, nv: number, fn: (u: number, v: number, out: THREE.Vector3) => void | boolean, o: { wrap?: boolean; flip?: boolean; uv?: (u: number, v: number) => [number, number] } = {}): THREE.BufferGeometry {
  const cols = o.wrap ? nu : nu + 1;
  const pos = new Float32Array(cols * (nv + 1) * 3);
  const uv = o.uv ? new Float32Array(cols * (nv + 1) * 2) : null;
  const gone = new Uint8Array(cols * (nv + 1));
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i < cols; i++) {
      const q = j * cols + i;
      if (fn(i / nu, j / nv, tmpV) === false) gone[q] = 1;
      pos[q * 3] = tmpV.x;
      pos[q * 3 + 1] = tmpV.y;
      pos[q * 3 + 2] = tmpV.z;
      if (uv) uv.set(o.uv!(i / nu, j / nv), q * 2);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i;
      const b = j * cols + ((i + 1) % cols);
      const c = a + cols;
      const d = b + cols;
      if (gone[a] && gone[b] && gone[c] && gone[d]) continue;
      if (o.flip) idx.push(a, d, b, a, c, d);
      else idx.push(a, b, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(cols * (nv + 1) > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : idx);
  return mend(smooth(g));
}

/** What `computeVertexNormals` does (for a surface with an index), several times as fast: it reads the numbers where they lie. */
export function smooth(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position.array as Float32Array;
  const idx = g.index!.array;
  const n = new Float32Array(p.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3;
    const b = idx[i + 1] * 3;
    const c = idx[i + 2] * 3;
    const ux = p[c] - p[b];
    const uy = p[c + 1] - p[b + 1];
    const uz = p[c + 2] - p[b + 2];
    const vx = p[a] - p[b];
    const vy = p[a + 1] - p[b + 1];
    const vz = p[a + 2] - p[b + 2];
    const x = uy * vz - uz * vy;
    const y = uz * vx - ux * vz;
    const z = ux * vy - uy * vx;
    n[a] += x;
    n[a + 1] += y;
    n[a + 2] += z;
    n[b] += x;
    n[b + 1] += y;
    n[b + 2] += z;
    n[c] += x;
    n[c + 1] += y;
    n[c + 2] += z;
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1;
    n[i] /= l;
    n[i + 1] /= l;
    n[i + 2] /= l;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

/** Where a surface comes to a point its normal can be nothing at all, and nothing can't be lit: black and white dots. Borrow a neighbour's. */
export function mend(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.attributes.normal.array as Float32Array;
  const count = n.length / 3;
  const good = (i: number) => i >= 0 && i < count && n[i * 3] ** 2 + n[i * 3 + 1] ** 2 + n[i * 3 + 2] ** 2 > 0.2;
  for (let i = 0; i < count; i++) {
    if (good(i)) continue;
    let k = 1;
    while (k < 40 && !good(i + k) && !good(i - k)) k++;
    if (k < 40) n.copyWithin(i * 3, (good(i + k) ? i + k : i - k) * 3, (good(i + k) ? i + k : i - k) * 3 + 3);
    else n.set([0, 1, 0], i * 3);
  }
  return g;
}

/**
 * The shared `Build`, only quicker: every piece is moved, painted and unfolded in one go, where the shared one
 * goes over all its points five times. There are half a million triangles round the court, and people are waiting.
 * It never changes the shape it's given, so what has been made once can be put in as often as you like.
 */
export class Heap extends Build {
  override add(mat: THREE.Material, geo: THREE.BufferGeometry, paint: Paint, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): this {
    const size = typeof scale === 'number' ? heapS.setScalar(scale) : heapS.set(...scale);
    heapM.compose(heapV.set(...pos), heapQ.setFromEuler(heapE.set(...rot)), size).premultiply(this.base);
    const e = heapM.elements;
    const k = heapN.getNormalMatrix(heapM).elements;
    const p = geo.attributes.position.array;
    const q = geo.attributes.normal.array;
    const P = new Float32Array(p.length);
    const N = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i];
      const y = p[i + 1];
      const z = p[i + 2];
      P[i] = e[0] * x + e[4] * y + e[8] * z + e[12];
      P[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      P[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const a = q[i];
      const b = q[i + 1];
      const c = q[i + 2];
      const nx = k[0] * a + k[3] * b + k[6] * c;
      const ny = k[1] * a + k[4] * b + k[7] * c;
      const nz = k[2] * a + k[5] * b + k[8] * c;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      N[i] = nx / l;
      N[i + 1] = ny / l;
      N[i + 2] = nz / l;
    }
    const col = new Float32Array(p.length);
    if (typeof paint !== 'function') heapC.set(paint);
    for (let i = 0; i < p.length; i += 3) {
      if (typeof paint === 'function') paint(P[i], P[i + 1], P[i + 2], heapC);
      col[i] = heapC.r;
      col[i + 1] = heapC.g;
      col[i + 2] = heapC.b;
    }
    const out = new THREE.BufferGeometry();
    const idx = geo.index?.array;
    const put = (name: string, from: ArrayLike<number>, w: number) => {
      let to = from as Float32Array;
      if (idx) {
        to = new Float32Array(idx.length * w);
        for (let i = 0, at = 0; i < idx.length; i++) for (let j = 0, o = idx[i] * w; j < w; j++) to[at++] = from[o + j];
      }
      out.setAttribute(name, new THREE.BufferAttribute(to, w));
    };
    put('position', P, 3);
    put('normal', N, 3);
    if ((mat as THREE.MeshStandardMaterial).map && geo.attributes.uv) put('uv', geo.attributes.uv.array.slice(), 2);
    put('color', col, 3);
    // (in brackets, because the shared class keeps its heap to itself)
    const parts = this['parts'];
    const list = parts.get(mat);
    if (list) list.push(out);
    else parts.set(mat, [out]);
    return this;
  }
}
const heapM = new THREE.Matrix4();
const heapN = new THREE.Matrix3();
const heapQ = new THREE.Quaternion();
const heapE = new THREE.Euler();
const heapV = new THREE.Vector3();
const heapS = new THREE.Vector3();
const heapC = new THREE.Color();

/** A closed line on the ground, cut into equal pieces, that knows which way is out. */
export class Outline {
  readonly n: number;
  readonly len: number;
  /** x, z of every point, and the way out from there. */
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly nx: Float32Array;
  readonly nz: Float32Array;

  constructor(points: [number, number][], step: number, tension = 0.5) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal', tension);
    curve.arcLengthDivisions = 600;
    this.len = curve.getLength();
    this.n = Math.round(this.len / step);
    const pts = curve.getSpacedPoints(this.n);
    const { n } = this;
    this.x = new Float32Array(n);
    this.z = new Float32Array(n);
    this.nx = new Float32Array(n);
    this.nz = new Float32Array(n);
    let area = 0;
    for (let i = 0; i < n; i++) {
      this.x[i] = pts[i].x;
      this.z[i] = pts[i].z;
      area += pts[i].x * pts[(i + 1) % n].z - pts[(i + 1) % n].x * pts[i].z;
    }
    // always the same way round (x = cos, z = sin): then sheet() makes sides that face outwards
    if (area < 0) {
      this.x.reverse();
      this.z.reverse();
    }
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n;
      const b = (i + 1) % n;
      const dx = this.x[b] - this.x[a];
      const dz = this.z[b] - this.z[a];
      const l = Math.hypot(dx, dz) || 1;
      this.nx[i] = dz / l;
      this.nz[i] = -dx / l;
    }
  }

  static circle(r: number, step: number, x = 0, z = 0): Outline {
    const k = 12;
    return new Outline([...Array(k).keys()].map((i) => [x + Math.cos((i / k) * Math.PI * 2) * r, z + Math.sin((i / k) * Math.PI * 2) * r]), step);
  }

  /** The point at u (0–1), moved `off` outwards, `y` up. */
  at(u: number, off: number, y: number, out: THREE.Vector3): void {
    const i = Math.round(u * this.n) % this.n;
    out.set(this.x[i] + this.nx[i] * off, y, this.z[i] + this.nz[i] * off);
  }

  /** How far (x, z) is outside the line (negative = inside). */
  distance(x: number, z: number): number {
    let best = 1e9;
    let k = 0;
    for (let i = 0; i < this.n; i += 2) {
      const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (d < best) {
        best = d;
        k = i;
      }
    }
    const side = (x - this.x[k]) * this.nx[k] + (z - this.z[k]) * this.nz[k];
    return Math.sqrt(best) * (side < 0 ? -1 : 1);
  }
}

/** Where glaze has stopped running: s = along the edge, y = down from it. More than 0 = there's glaze here, and that far to its edge. */
type Drips = { (s: number, y: number): number; tip(s: number, y: number): number; max: number };

/** Glaze that has run over an edge `len` long: a wavy border with drips of all lengths. */
export function drips(rng: Rng, len: number, o: { every?: number; least?: number; long?: [number, number]; width?: [number, number] } = {}): Drips {
  const every = o.every ?? 2.6;
  const least = o.least ?? 0.7;
  const [l0, l1] = o.long ?? [0.8, 3.2];
  const [w0, w1] = o.width ?? [0.42, 0.72];
  const n = Math.max(3, Math.round(len / every));
  const list: { s: number; l: number; w: number }[] = [];
  let max = least;
  for (let i = 0; i < n; i++) {
    const d = { s: ((i + rng.range(0.15, 0.85)) / n) * len, l: rng.range(0, 1) ** 1.6 * (l1 - l0) + l0, w: rng.range(w0, w1) };
    list.push(d);
    max = Math.max(max, d.l + d.w);
  }
  const ph = rng.range(0, 9);
  const near = (s: number, d: { s: number }) => {
    const a = Math.abs(s - d.s) % len;
    return Math.min(a, len - a);
  };
  const f = ((s: number, y: number) => {
    const k = (Math.PI * 2) / len;
    let d = least * (1 + 0.35 * Math.sin(s * Math.round(len / 5) * k + ph) + 0.2 * Math.sin(s * Math.round(len / 1.9) * k + ph * 2)) - y;
    for (const q of list) {
      const ds = near(s, q);
      if (ds > 3) continue;
      // a finger with a round tip; where it leaves the edge it's drawn out softly
      const e = q.w - Math.hypot(ds, Math.max(0, y - q.l));
      const m = 0.55;
      const t = THREE.MathUtils.clamp(0.5 + (0.5 * (e - d)) / m, 0, 1);
      d = d + (e - d) * t + m * t * (1 - t) * 0.6;
    }
    return d;
  }) as Drips;
  // the drop that gathers at the end
  f.tip = (s, y) => {
    let t = 0;
    for (const q of list) {
      const ds = near(s, q);
      if (ds < 2) t = Math.max(t, Math.exp(-(((ds / q.w) ** 2 + ((y - q.l) / q.w) ** 2) * 1.6)));
    }
    return t;
  };
  f.max = max;
  return f;
}

/** Round like the edge of something poured: 0 at the border, 1 when `w` inside. */
export const rounded = (d: number, w: number): number => {
  const t = THREE.MathUtils.clamp(d / w, 0, 1);
  return Math.sqrt(1 - (1 - t) * (1 - t));
};

/**
 * Glaze poured over a slab with this outline: it lies `thick` thick with its
 * top at `top`, goes round the edge and runs down the side in drips.
 */
export function glazeCap(line: Outline, top: number, thick: number, run: Drips, o: { edge?: number; step?: number; inner?: number; lift?: (x: number, z: number) => number } = {}): THREE.BufferGeometry[] {
  const e = o.edge ?? 0.8;
  const step = o.step ?? 0.24;
  const inner = o.inner ?? e + 1.4;
  const R = e + thick;
  const arc = 9;
  const down = Math.ceil((run.max + 0.4) / step);
  const nv = 1 + arc + down;
  const side = sheet(
    line.n,
    nv,
    (u, v, out) => {
      const j = Math.round(v * nv);
      if (j === 0) {
        line.at(u, -inner, top, out);
        if (o.lift) out.y += o.lift(out.x, out.z);
        return true;
      }
      if (j <= arc + 1) {
        const a = ((j - 1) / arc) * Math.PI * 0.5;
        line.at(u, -e + R * Math.sin(a), top - R + R * Math.cos(a), out);
        return true;
      }
      const y = (j - arc - 1) * step;
      const s = u * line.len;
      const d = run(s, y);
      const t = d > 0 ? thick * (rounded(d, 0.55) + run.tip(s, y) * 0.55) : -0.18;
      line.at(u, t, top - R - y, out);
      return d > 0;
    },
    { wrap: true },
  );
  // the flat top: one plate
  const shape = new THREE.Shape();
  for (let i = 0; i < line.n; i += 2) {
    const x = line.x[i] - line.nx[i] * inner;
    const z = line.z[i] - line.nz[i] * inner;
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  }
  const plate = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, top, 0);
  if (o.lift) {
    const p = plate.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + o.lift(p.getX(i), p.getZ(i)));
  }
  return [side, plate];
}

/** One layer of a cake: a band around the outline from y0 up to y1 that bulges a little. */
export function layer(line: Outline, y0: number, y1: number, o: { bulge?: number; round?: number; rough?: (s: number, y: number) => number; rows?: number } = {}): THREE.BufferGeometry {
  const rows = o.rows ?? Math.max(4, Math.round((y1 - y0) / 0.4));
  const bulge = o.bulge ?? 0.1;
  return sheet(
    line.n,
    rows,
    (u, v, out) => {
      const y = y1 + (y0 - y1) * v;
      const k = 1 - Math.pow(Math.abs(v * 2 - 1), o.round ?? 5);
      line.at(u, bulge * k - bulge * 0.6 + (o.rough ? o.rough(u * line.len, y) * k : 0), y, out);
    },
    { wrap: true },
  );
}

/** A straw of candy along a bent line, twisted, with stripes that follow the twist. Gives one geometry per colour. */
export function twist(points: P3[], r: number | ((t: number) => number), o: { colors: number; repeat?: number; turns: number; rings?: number; sides?: number; lobes?: number; dent?: number; share?: number[]; closed?: boolean }): THREE.BufferGeometry[] {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), o.closed ?? false, 'centripetal');
  const rings = o.rings ?? 60;
  const repeat = o.repeat ?? 1;
  const sides = o.sides ?? 18;
  const frames = curve.computeFrenetFrames(rings, o.closed ?? false);
  const at = [...Array(rings + 1).keys()].map((i) => curve.getPointAt(i / rings));
  const share = o.share ?? Array(o.colors).fill(1 / o.colors);
  const out: THREE.BufferGeometry[] = [];
  const point = (a: number, i: number, v: THREE.Vector3) => {
    const t = i / rings;
    const q = a * Math.PI * 2 + t * o.turns * Math.PI * 2;
    const R = (typeof r === 'number' ? r : r(t)) * (1 - (o.dent ?? 0) * (0.5 + 0.5 * Math.cos(a * (o.lobes ?? 0) * Math.PI * 2)));
    v.copy(at[i]).addScaledVector(frames.normals[i], Math.cos(q) * R).addScaledVector(frames.binormals[i], Math.sin(q) * R);
  };
  let from = 0;
  for (let k = 0; k < o.colors; k++) {
    const parts: THREE.BufferGeometry[] = [];
    for (let m = 0; m < repeat; m++) {
      const a0 = (m + from) / repeat;
      const w = share[k] / repeat;
      const n = Math.max(2, Math.round(sides * w));
      // the normals come from the whole straw, so that the stripes don't show as edges
      const g = sheet(n, rings, (u, v, p) => point(a0 + u * w, Math.round(v * rings), p));
      const nor = g.attributes.normal as THREE.BufferAttribute;
      const [p0, p1, p2, p3] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let j = 0; j <= rings; j++)
        for (const i of [0, n]) {
          const a = a0 + (i / n) * w;
          point(a - 0.012, j, p0);
          point(a + 0.012, j, p1);
          point(a, Math.max(0, j - 1), p2);
          point(a, Math.min(rings, j + 1), p3);
          p1.sub(p0).cross(p3.sub(p2)).normalize();
          nor.setXYZ(j * (n + 1) + i, p1.x, p1.y, p1.z);
        }
      parts.push(g);
    }
    from += share[k];
    out.push(parts.length === 1 ? parts[0] : join(parts));
  }
  return out;
}

/** Several geometries (positions and normals) as one. */
export function join(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  const flat = list.map((g) => {
    const f = g.index ? g.toNonIndexed() : g;
    n += f.attributes.position.count;
    return f;
  });
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  let at = 0;
  for (const g of flat) {
    pos.set(g.attributes.position.array as Float32Array, at);
    nor.set(g.attributes.normal.array as Float32Array, at);
    at += g.attributes.position.count * 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

/** The same small thing in many places, as one geometry. (There are tens of thousands of points, so it's all written out.) */
export function copies(small: THREE.BufferGeometry, places: THREE.Matrix4[]): THREE.BufferGeometry {
  const g = small.index ? small.toNonIndexed() : small;
  const p = g.attributes.position.array as Float32Array;
  const q = g.attributes.normal.array as Float32Array;
  const pos = new Float32Array(p.length * places.length);
  const nor = new Float32Array(p.length * places.length);
  const n = new THREE.Matrix3();
  let at = 0;
  for (const m of places) {
    const e = m.elements;
    const k = n.getNormalMatrix(m).elements;
    for (let i = 0; i < p.length; i += 3, at += 3) {
      const x = p[i];
      const y = p[i + 1];
      const z = p[i + 2];
      pos[at] = e[0] * x + e[4] * y + e[8] * z + e[12];
      pos[at + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      pos[at + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const a = q[i];
      const b = q[i + 1];
      const c = q[i + 2];
      const nx = k[0] * a + k[3] * b + k[6] * c;
      const ny = k[1] * a + k[4] * b + k[7] * c;
      const nz = k[2] * a + k[5] * b + k[8] * c;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nor[at] = nx / l;
      nor[at + 1] = ny / l;
      nor[at + 2] = nz / l;
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

/** A lump of clay in two materials: the tiles where `test` says yes, and the rest. */
export function split(g: THREE.BufferGeometry, test: (r: number, g: number, b: number) => boolean): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const idx = g.index!.array;
  const c = g.attributes.color as THREE.BufferAttribute;
  const lists: number[][] = [[], []];
  for (let i = 0; i < idx.length; i += 3) {
    let yes = 0;
    for (let k = 0; k < 3; k++) if (test(c.getX(idx[i + k]), c.getY(idx[i + k]), c.getZ(idx[i + k]))) yes++;
    lists[yes >= 2 ? 0 : 1].push(idx[i], idx[i + 1], idx[i + 2]);
  }
  return lists.map((l) => {
    const h = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color'] as const) h.setAttribute(name, g.attributes[name]);
    h.setIndex(l);
    return h.toNonIndexed();
  }) as [THREE.BufferGeometry, THREE.BufferGeometry];
}

/** Cream squeezed through a star nozzle: ridges that wind up to a tip. Radius 1, about `h` high. */
export function rosette(h = 1.35, lobes = 7, turns = 0.3, nu = 64, nv = 14): THREE.BufferGeometry {
  return sheet(
    nu,
    nv,
    (u, v, out) => {
      const a = u * Math.PI * 2;
      // fat at the bottom, a neck, and a tip that bends over
      const r = (v < 0.16 ? 0.84 + 0.16 * Math.sin((v / 0.16) * Math.PI * 0.5) : Math.pow(1 - Math.pow((v - 0.16) / 0.84, 1.35), 0.8)) * 0.98;
      const ridge = 1 - 0.2 * Math.abs(Math.sin((a + v * turns * Math.PI * 2) * lobes * 0.5)) * Math.min(1, (1 - v) * 2.4);
      const bend = v * v * v * 0.14;
      out.set(Math.cos(a) * r * ridge + bend, h * (v * 0.86 + 0.14 * v * v), Math.sin(a) * r * ridge);
    },
    { wrap: true, flip: true },
  );
}

/** Dannebrog on a stick, waving a little: [red, white, stick]. The flag is `w` wide; the stick's foot is at the origin. */
export function flag(w: number, stick: number, wave = 0.12): [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry] {
  const h = w * 0.76;
  const cloth = (x0: number, x1: number, y0: number, y1: number) =>
    sheet(Math.max(1, Math.round((x1 - x0) * 14)), Math.max(1, Math.round((y1 - y0) * 4)), (u, v, out) => {
      const x = x0 + (x1 - x0) * u;
      const y = y0 + (y1 - y0) * v;
      out.set(x * w, stick - h + y * h - x * x * w * 0.08, Math.sin(x * 6.5 + y * 0.8) * wave * w * x);
    });
  const [a, b, c, d] = [0.36, 0.5, 0.42, 0.58];
  const red = join([cloth(0, a, 0, c), cloth(b, 1, 0, c), cloth(0, a, d, 1), cloth(b, 1, d, 1)]);
  const white = join([cloth(a, b, 0, 1), cloth(0, a, c, d), cloth(b, 1, c, d)]);
  return [red, white, new THREE.CylinderGeometry(w * 0.028, w * 0.028, stick + w * 0.06, 6).translate(0, (stick + w * 0.06) / 2, 0)];
}
