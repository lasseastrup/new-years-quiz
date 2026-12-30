import * as THREE from 'three';
import { NOISE3 } from '../../engine/gfx/fur.ts';
import type { Ctx } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The sky over the Moon: black, with every star there is and the Milky Way,
//  and the Earth hanging in it, where it's New Year's Eve. All of it is drawn
//  as directions (never places), so it stays infinitely far away from every
//  camera – and it goes on below the horizon, because on a small round moon
//  one looks down past the edge.
// ─────────────────────────────────────────────────────────────────────────────

const RAD = Math.PI / 180;

/** A direction in the sky: 0 = straight ahead (−z), 90 = to the right; degrees up. */
export function towards(az: number, el: number): THREE.Vector3 {
  const a = az * RAD;
  const e = el * RAD;
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/** Puts a direction on the screen, behind everything else. */
const PLACE = /* glsl */ `
  vec4 inSky(vec3 dir) {
    vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * dir, 1.0);
    return vec4(p.xy, p.w * 0.99999, p.w);
  }
`;

/**
 * The same for a point of light: `size` pixels wide on a screen with 1000 lines.
 * A dot that falls between the pixels would flicker when the camera turns, so it's
 * never smaller than `least` pixels: it gets dimmer instead, by as much as this
 * returns. (uReach: see `sharp`.)
 */
const POINT = /* glsl */ `
  uniform float uReach; uniform vec4 uView;
  ${PLACE}
  float point(vec3 dir, float size, float least) {
    gl_Position = inSky(dir);
    float px = size * uView.w * 0.001;
    gl_PointSize = max(px, least);
    if (uReach > 0.0) {
      gl_PointSize += 1.5;
      gl_Position.z = gl_Position.w * (projectionMatrix[3][2] / max(uReach - viewMatrix[3][2], 1.0) - projectionMatrix[2][2]);
    }
    return min(1.0, px * px / (least * least));
  }
`;

function hang(o: THREE.Object3D, order: number): void {
  o.frustumCulled = false;
  o.renderOrder = order;
  o.userData.noShadow = true;
}

// ───────────────────────────── the Earth ─────────────────────────────

export interface EarthOpts {
  /** Where it hangs, how big it is (degrees from the middle to the edge), and where its daylight comes from. */
  dir: THREE.Vector3;
  size: number;
  sun: THREE.Vector3;
  /**
   * The games blur what's far behind the court, and nothing is farther away than
   * the sky. This says how far off a camera should think the Earth is (units from
   * the middle; it has to be behind everything else), so it stays almost sharp.
   */
  focus?: number;
}

function earth(o: EarthOpts, clock: { value: number }): THREE.Mesh {
  const E = o.dir.clone().normalize();
  const R = new THREE.Vector3().crossVectors(E, new THREE.Vector3(0, 1, 0)).normalize();
  const U = new THREE.Vector3().crossVectors(R, E);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 3.6),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: !!o.focus,
      fog: false,
      // the planet hides the stars behind it, its air only adds light
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: clock, uE: { value: E }, uR: { value: R }, uU: { value: U }, uSun: { value: o.sun.clone().normalize() }, uSize: { value: Math.tan(o.size * RAD) }, uAt: { value: E.clone().multiplyScalar(o.focus ?? 0) } },
      vertexShader: /* glsl */ `
        varying vec2 vQ; varying float vDeep; uniform vec3 uE; uniform vec3 uR; uniform vec3 uU; uniform vec3 uAt; uniform float uSize;
        ${PLACE}
        void main() {
          vQ = position.xy;
          float away = max(-(viewMatrix * vec4(uAt, 1.0)).z, 1.0);
          vDeep = 0.5 + 0.5 * (projectionMatrix[3][2] / away - projectionMatrix[2][2]);
          gl_Position = inSky(uE + (uR * vQ.x + uU * vQ.y) * uSize);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying float vDeep; uniform float uTime; uniform vec3 uE; uniform vec3 uR; uniform vec3 uU; uniform vec3 uSun;
        ${NOISE3}
        float fbm(vec3 p) {
          float s = 0.0; float a = 0.5;
          for (int i = 0; i < 6; i++) { s += a * mNoise3(p); p = p.yzx * 2.07 + 3.1; a *= 0.5; }
          return s;
        }
        vec3 swirl(vec3 p) { return vec3(mNoise3(p), mNoise3(p + 17.0), mNoise3(p + 41.0)) - 0.5; }
        vec3 spin(vec3 n, float a) {
          // its axis leans a little, as it should
          n = vec3(n.x * 0.94 - n.y * 0.34, n.x * 0.34 + n.y * 0.94, n.z);
          float c = cos(a); float s = sin(a);
          return vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s);
        }
        float clouds(vec3 p) {
          vec3 w = swirl(p * 1.9 + uTime * 0.01);
          vec3 w2 = swirl(p * 5.3 + w * 2.0);
          float n = fbm(p * vec3(3.1, 5.2, 3.1) + w * 2.4 + w2 * 0.55);
          return smoothstep(0.52, 0.8, n + 0.085 * cos(p.y * 12.0 + w.x * 5.0));
        }
        vec3 party(float h) { return 0.55 + 0.45 * cos(6.2832 * (h + vec3(0.0, 0.33, 0.67))); }

        /**
         * New Year fireworks where it's night: every little square has rockets of its own.
         * cell = the size of a square, big = how wide they open, often = how many squares are at it.
         */
        vec3 rockets(vec2 q, float cell, float big, float often, float seed, float px) {
          vec3 sum = vec3(0.0);
          vec2 b = floor(q / cell - 0.5);
          for (int i = 0; i < 4; i++) {
            vec2 id = b + vec2(float(i & 1), float(i >> 1));
            float h = mHash3(vec3(id, seed));
            float T = uTime * (0.45 + 0.35 * h) + h * 37.0;
            float n = floor(T); float k = T - n;
            float h1 = mHash3(vec3(id, n)); float h2 = mHash3(vec3(id + 7.0, n)); float h3 = mHash3(vec3(id + 13.0, n));
            if (h3 > often) continue;
            h3 /= often;
            vec2 c = (id + 0.25 + 0.5 * vec2(h1, h2)) * cell;
            float z = 1.0 - dot(c, c);
            if (z < 0.05) continue;
            float night = (1.0 - smoothstep(-0.16, -0.03, dot(uR * c.x + uU * c.y - uE * sqrt(z), uSun)));
            if (night <= 0.0) continue;
            vec2 v = q - c; v.y += k * k * big * 0.5;
            float r = length(v);
            float R = big * (0.6 + 0.4 * h2) * (1.0 - exp(-k * 4.5));
            // two rings of sparks on their way out, each with a tail
            float m = 9.0 + floor(h1 * 8.0);
            float a = atan(v.y, v.x + 1e-6) / 6.2832;
            vec3 spark = vec3(0.0);
            for (int s = 0; s < 2; s++) {
              float fs = float(s);
              float Rs = R * (1.0 - 0.45 * fs);
              float side = (fract(a * m + h2 + fs * 0.5) - 0.5) / m * 6.2832 * r;
              // (never finer than the pixels, only dimmer)
              float w = max(big * 0.05, px * 0.75); float thin = big * 0.05 / w;
              float tip = exp(-(side * side + (r - Rs) * (r - Rs)) / (w * w));
              float tail = exp(-side * side / (w * w * 0.25)) * smoothstep(Rs * 0.35, Rs, r) * step(r, Rs) * 0.4;
              spark += party(h3 + fs * 0.25) * (tip * 2.6 + tail) * thin;
            }
            float fade = pow(max(0.0, 1.0 - k), 1.5) * (0.8 + 0.2 * sin(uTime * 13.0 + a * 60.0));
            sum += (spark * fade + mix(party(h3), vec3(1.0, 0.9, 0.7), 0.6) * (exp(-r * r / (big * big * 0.06)) * exp(-k * 15.0) * 3.0 + exp(-r * r / (big * big * 0.9)) * exp(-k * 5.0) * 0.35)) * night;
          }
          return sum;
        }

        void main() {
          float d = length(vQ);
          float px = fwidth(d);
          float on = (1.0 - smoothstep(1.0 - px, 1.0 + px, d));
          vec3 col = vec3(0.0);
          if (on > 0.0) {
            float z = sqrt(max(0.0, 1.0 - d * d));
            vec3 n = uR * vQ.x + uU * vQ.y - uE * z;
            float sun = dot(n, uSun);
            float day = smoothstep(-0.1, 0.22, sun);
            vec3 p = spin(n, uTime * 0.012 + 2.1);
            vec3 pc = spin(n, uTime * 0.017 + 0.4);
            // land and sea
            float h = fbm(p * 1.5 + swirl(p * 1.8 + 4.0) * 1.1);
            float coast = h - 0.515;
            float land = smoothstep(0.0, 0.006, coast);
            float lat = abs(p.y);
            float wet = mNoise3(p * 3.1 + 11.0) * 0.65 + mNoise3(p * 9.0) * 0.35;
            vec3 sea = mix(vec3(0.006, 0.03, 0.115), vec3(0.02, 0.2, 0.33), smoothstep(-0.055, 0.0, coast));
            vec3 green = mix(vec3(0.035, 0.16, 0.04), vec3(0.16, 0.27, 0.06), wet);
            vec3 sand = mix(vec3(0.46, 0.31, 0.14), vec3(0.6, 0.44, 0.23), wet);
            vec3 soil = mix(green, sand, (1.0 - smoothstep(0.36, 0.5, wet)) * smoothstep(0.05, 0.2, lat) * (1.0 - smoothstep(0.42, 0.62, lat)));
            soil = mix(soil, vec3(0.2, 0.17, 0.13), smoothstep(0.08, 0.17, coast) * 0.7);
            soil *= 0.72 + 0.6 * mNoise3(p * 21.0);
            vec3 c = mix(sea, soil, land);
            float ice = smoothstep(0.8, 0.86, lat + (wet - 0.5) * 0.16);
            c = mix(c, vec3(0.78, 0.86, 0.94), ice);
            // clouds, and their shadows on the ground
            float cl = clouds(pc);
            float sh = clouds(spin(n + uSun * 0.022, uTime * 0.017 + 0.4));
            c *= 1.0 - 0.5 * sh * (1.0 - cl);
            float gd = max(dot(n, normalize(uSun - uE)), 0.0);
            float glint = pow(gd, 260.0) * 1.5 + pow(gd, 40.0) * 0.26 + pow(gd, 9.0) * 0.07;
            float light = pow(max(sun, 0.0), 0.75) * 1.25 + 0.02;
            c = c * light + vec3(1.0, 0.86, 0.64) * glint * (1.0 - land) * (1.0 - ice) * (1.0 - cl) * day;
            c = mix(c, vec3(0.93, 0.96, 1.0) * (light * (0.72 + 0.28 * cl) + 0.012), cl * 0.94);
            // sunset runs along the edge of the night
            float dusk = (sun - 0.02) / 0.06;
            c += vec3(0.4, 0.13, 0.05) * exp(-dusk * dusk) * (0.1 + cl * 0.55);
            // towns
            float many = smoothstep(0.42, 0.72, mNoise3(p * 6.0 + 2.0) * 0.7 + mNoise3(p * 17.0) * 0.3);
            vec3 g = p * 58.0; float town = mHash3(floor(g)); vec3 g2 = p * 27.0 + 5.0; float city = mHash3(floor(g2));
            float lamps = (1.0 - smoothstep(0.08, 0.5, length(fract(g) - 0.5))) * step(0.72 - many * 0.3, town) * many * 0.8 + (1.0 - smoothstep(0.0, 0.34, length(fract(g2) - 0.5))) * step(0.8, city) * (0.3 + many) * 1.3 + many * many * 0.035;
            lamps = mix(lamps, many * 0.16, smoothstep(0.35, 0.8, px * 58.0));
            float dark = 1.0 - smoothstep(-0.14, 0.02, sun);
            c += vec3(1.0, 0.66, 0.3) * lamps * land * (1.0 - ice) * dark * (1.0 - cl * 0.75) * 1.5;
            // the air: blue towards the edge, on the day side
            float air = pow(max(0.0, 1.0 - z), 2.6);
            c = mix(c, vec3(0.2, 0.5, 1.0) * (0.12 + 1.15 * day), air * (0.2 + 0.72 * day));
            c += vec3(0.05, 0.13, 0.32) * pow(max(0.0, 1.0 - z), 5.0) * (1.0 - day) * 0.7;
            c += rockets(vQ, 0.105, 0.034, 0.75, 3.3, px) * 1.3 + rockets(vQ, 0.27, 0.105, 0.6, 9.1, px);
            col = c * on;
          }
          float out1 = max(d - 1.0, 0.0);
          float lit = smoothstep(-0.55, 0.7, dot(normalize(uR * vQ.x + uU * vQ.y + 1e-5), uSun));
          float halo = (exp(-out1 * 30.0) * 0.85 + exp(-out1 * 6.5) * 0.13) * (1.0 - smoothstep(0.3, 0.78, out1));
          col += vec3(0.24, 0.53, 1.0) * halo * (0.06 + 0.94 * lit) * (1.0 - on);
          gl_FragColor = vec4(col, on);
          ${o.focus ? 'gl_FragDepth = d < 1.0 ? vDeep : 1.0;' : ''}
        }`,
    }),
  );
  hang(m, -7);
  return m;
}

// ───────────────────────────── the stars ─────────────────────────────

export interface StarOpts {
  /** The Milky Way runs through these two directions. */
  through: [THREE.Vector3, THREE.Vector3];
  /** Here one looks through a long lens, which sees only a little of the sky: extra stars. */
  more?: THREE.Vector3;
}

function stars(o: StarOpts, clock: { value: number }): [THREE.Mesh, THREE.Points] {
  const [a, b] = o.through;
  const axis = new THREE.Vector3().crossVectors(a, b).normalize();
  const heart = a.clone().lerp(b, 0.45).normalize();

  const band = new THREE.Mesh(
    new THREE.SphereGeometry(1, 40, 28),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uAxis: { value: axis }, uHeart: { value: heart } },
      vertexShader: /* glsl */ `varying vec3 vD; ${PLACE} void main() { vD = position; gl_Position = inSky(position); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vD; uniform vec3 uAxis; uniform vec3 uHeart;
        ${NOISE3}
        float fbm(vec3 p) { float s = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { s += a * mNoise3(p); p = p.zxy * 2.1 + 5.3; a *= 0.5; } return s; }
        void main() {
          vec3 d = normalize(vD);
          float b = dot(d, uAxis);
          float near = exp(-b * b * 14.0);
          if (near < 0.01) discard;
          float core = pow(max(dot(d, uHeart), 0.0), 3.0);
          float n = fbm(d * 6.0);
          float wide = exp(-b * b * 46.0) * (0.25 + 1.1 * n);
          float t = (b + (n - 0.5) * 0.12) * 11.0;
          float thin = exp(-t * t);
          float l = (b - 0.02 + (n - 0.5) * 0.16) * 15.0;
          float lanes = smoothstep(0.4, 0.62, fbm(d * 13.0 + 9.0)) * exp(-l * l);
          vec3 col = mix(vec3(0.16, 0.22, 0.46), vec3(0.62, 0.46, 0.4), core * thin) * (wide * 0.34 + thin * (0.18 + 0.5 * core));
          // red clouds where stars are born
          col += vec3(0.42, 0.08, 0.2) * smoothstep(0.62, 0.82, fbm(d * 9.0 + 31.0)) * thin * 0.5;
          col *= 1.0 - 0.85 * lanes;
          gl_FragColor = vec4(col * 0.52, 1.0);
        }`,
    }),
  );
  hang(band, -9);

  const n = 9000;
  const extra = o.more ? 900 : 0;
  const dir = new Float32Array(n * 3);
  const look = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  const [large, middle] = [80, 1500];
  for (let i = 0; i < n; i++) {
    const near = i >= n - extra;
    if (near) v.randomDirection().multiplyScalar(0.3 * Math.sqrt(-Math.log(1 - Math.random()))).add(o.more!).normalize();
    else {
      // more of the small ones along the Milky Way
      do v.randomDirection();
      while (i > middle && Math.random() > 0.2 + Math.exp(-(v.dot(axis) ** 2) * 30));
    }
    dir.set([v.x, v.y, v.z], i * 3);
    // (few that are bright, many that are faint, as it is with stars)
    const k = Math.random() ** 2;
    const mid = i < middle || (near && i % 4 === 0);
    const size = i < large ? 3.4 + k * 2.6 : mid ? 2.1 + k * 1.3 : 1.5 + k * 0.8;
    const power = i < large ? 2.6 + Math.random() * 4 : mid ? 0.8 + k * 2.6 : 0.25 + k * 0.9;
    look.set([size, power, Math.random()], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(dir, 3));
  g.setAttribute('look', new THREE.BufferAttribute(look, 3));
  const dots = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: pointUniforms(clock),
      vertexShader: /* glsl */ `
        attribute vec3 look; uniform float uTime; varying vec3 vC; varying float vBig;
        ${POINT}
        void main() {
          float h = look.z;
          vBig = step(3.0, look.x);
          vec3 c = h < 0.3 ? vec3(1.0, 0.78, 0.55) : h < 0.55 ? vec3(1.0, 0.95, 0.88) : vec3(0.68, 0.8, 1.0);
          vC = c * look.y * (0.86 + 0.14 * sin(uTime * (0.5 + h * 1.7) + h * 60.0));
          vC *= vBig > 0.5 ? point(position, look.x * 2.6, 7.0) : point(position, look.x * 1.5, 3.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vBig;
        void main() {
          vec2 q = gl_PointCoord - 0.5; float r = length(q);
          if (r > 0.5) discard;
          // the brightest have a small core and a soft light around them
          float k = mix(exp(-r * r * 18.0), exp(-r * r * 90.0) + 0.16 * (1.0 - smoothstep(0.0, 0.5, r)), vBig);
          gl_FragColor = vec4(vC * k, 1.0);
        }`,
    }),
  );
  hang(dots, -8);
  return [band, sees(dots)];
}

/** What `POINT` needs to know. */
function pointUniforms(clock: { value: number }): Record<string, THREE.IUniform> {
  return { uTime: clock, uReach: { value: 0 }, uView: { value: new THREE.Vector4(0, 0, 1920, 1080) } };
}

/** Points of light have to know how big the picture is. */
function sees(p: THREE.Points): THREE.Points {
  const view = (p.material as THREE.ShaderMaterial).uniforms.uView.value as THREE.Vector4;
  p.onBeforeRender = (r) => {
    r.getCurrentViewport(view);
  };
  return p;
}

/**
 * The games blur what's far behind the court, and a star that's blurred is gone.
 * So the points of light come once more: as small dots nobody can see, which only
 * tell the camera that what's there isn't farther off than `reach` (like the Earth).
 */
function sharp(p: THREE.Points, reach: number): THREE.Points {
  const m = (p.material as THREE.ShaderMaterial).clone();
  m.uniforms = { ...(p.material as THREE.ShaderMaterial).uniforms, uReach: { value: reach } };
  m.colorWrite = false;
  m.depthWrite = true;
  const dots = new THREE.Points(p.geometry, m);
  // after everything else in the sky, or the dots would make holes in it
  hang(dots, -4);
  return dots;
}

/** Satellites: small lights that cross the sky and blink. */
function satellites(n: number, clock: { value: number }): THREE.Points {
  const axis = new Float32Array(n * 3);
  const run = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.5, Math.random() * 1.4 + 0.2).normalize();
    if (i % 2) v.negate();
    axis.set([v.x, v.y, v.z], i * 3);
    run.set([Math.random() * 6.28, 0.045 + Math.random() * 0.05, Math.random()], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(axis, 3));
  g.setAttribute('run', new THREE.BufferAttribute(run, 3));
  const p = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: pointUniforms(clock),
      vertexShader: /* glsl */ `
        attribute vec3 run; uniform float uTime; varying vec3 vC;
        ${POINT}
        void main() {
          vec3 s = normalize(cross(position, vec3(0.0, 1.0, 0.13))); vec3 t = cross(position, s);
          float a = run.x + uTime * run.y;
          float blink = smoothstep(0.86, 0.95, fract(uTime * (0.55 + run.z * 0.3) + run.z * 9.0));
          vC = mix(vec3(0.75, 0.82, 1.0) * 0.8, run.z < 0.5 ? vec3(6.0, 0.5, 0.35) : vec3(5.0), blink);
          vC *= point(s * cos(a) + t * sin(a) + position * 0.18, 3.0 + blink * 4.0, 3.0);
        }`,
      fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; gl_FragColor = vec4(vC * (1.0 - smoothstep(0.0, 0.5, r)), 1.0); }',
    }),
  );
  hang(p, -6);
  return sees(p);
}

/** Now and then a meteor falls behind the hills, and the horizon lights up a little. */
class Meteor {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private wait: number;
  private t = 0;

  constructor(
    first: number,
    /** Where they come from and where they land (degrees: left, right, from the height, to the height). */
    private area: { az: [number, number]; from: [number, number]; to: [number, number] },
    /** And what they keep away from. */
    private home: { dir: THREE.Vector3; size: number },
  ) {
    this.wait = first;
    // one strip for the tail, one square for the flash where it lands
    const g = new THREE.BufferGeometry();
    const P: number[] = [];
    const quad = (kind: number) => {
      for (const [x, y] of [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]]) P.push(kind ? x * 2 - 1 : x, y, kind);
    };
    quad(0);
    quad(1);
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uHead: { value: 0 }, uBoom: { value: 0 }, uC: { value: new THREE.Color() } },
        vertexShader: /* glsl */ `
          uniform vec3 uA; uniform vec3 uB; uniform float uHead; varying vec3 vQ;
          ${PLACE}
          void main() {
            vQ = position;
            float k = clamp(uHead - 0.42 * (1.0 - position.x), 0.0, 1.0);
            vec3 d = normalize(mix(uA, uB, k));
            vec3 s = normalize(cross(uB - uA, d));
            vec3 r = normalize(cross(uB, vec3(0.0, 1.0, 0.0)));
            vec3 at = position.z < 0.5 ? d + s * position.y * 0.0055 : uB + r * position.x * 0.11 + vec3(0.0, position.y * 0.035, 0.0);
            gl_Position = inSky(at);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uC; uniform float uHead; uniform float uBoom; varying vec3 vQ;
          void main() {
            vec3 c;
            if (vQ.z < 0.5) {
              float w = exp(-vQ.y * vQ.y * 5.0);
              float head = exp(-(1.0 - vQ.x) * 34.0);
              c = mix(uC, vec3(1.0, 0.97, 0.9), head) * w * (vQ.x * vQ.x * 0.9 + head * 7.0) * (1.0 - smoothstep(0.975, 1.0, vQ.x)) * step(uHead, 1.0) * smoothstep(0.0, 0.08, uHead);
            } else {
              float r = length(vQ.xy);
              c = mix(uC, vec3(1.0, 0.95, 0.85), 0.5) * exp(-r * r * 5.0) * (1.0 - smoothstep(0.7, 1.0, r)) * uBoom;
            }
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    hang(this.mesh, -5);
    this.mesh.visible = false;
  }

  update(dt: number): void {
    const u = this.mesh.material.uniforms;
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.wait > 0) return;
      const { az, from, to } = this.area;
      const pick = ([a, b]: [number, number]) => a + (b - a) * Math.random();
      const a = pick(az);
      const side = (a > (az[0] + az[1]) / 2 ? -1 : 1) * (8 + Math.random() * 16);
      u.uA.value.copy(towards(a, pick(from)));
      u.uB.value.copy(towards(a + side, pick(to)));
      if (u.uB.value.angleTo(this.home.dir) < THREE.MathUtils.degToRad(this.home.size + 8)) return;
      u.uC.value.set(Math.random() < 0.7 ? '#ff9a4a' : '#6fd8ff');
      this.t = 0;
      this.mesh.visible = true;
    }
    this.t += dt;
    const k = this.t / 0.95;
    u.uHead.value = k * k * 0.6 + k * 0.4;
    u.uBoom.value = k > 1 ? Math.exp(-(this.t - 0.95) * 3.4) * 1.5 : 0;
    if (this.t > 2.6) {
      this.mesh.visible = false;
      this.wait = 2.5 + Math.random() * 6;
    }
  }
}

/** Everything in the sky. Returns the direction of the Earth. */
export function moonSky(ctx: Ctx, o: { earth: EarthOpts; milky: [THREE.Vector3, THREE.Vector3]; meteors: ConstructorParameters<typeof Meteor>[1] }): void {
  const clock = { value: 40 };
  const g = new THREE.Group();
  g.name = 'moon-sky';
  const [milky, dots] = stars({ through: o.milky, more: o.earth.focus ? o.earth.dir : undefined }, clock);
  const moving = satellites(7, clock);
  g.add(milky, dots, earth(o.earth, clock), moving);
  if (o.earth.focus) g.add(sharp(dots, o.earth.focus), sharp(moving, o.earth.focus));
  const falling = [new Meteor(1.2, o.meteors, o.earth), new Meteor(3.7, o.meteors, o.earth)];
  for (const f of falling) g.add(f.mesh);
  ctx.add(g);
  ctx.animate((dt) => {
    clock.value += dt;
    for (const f of falling) f.update(dt);
  });
}
