import * as THREE from 'three';
import { NOISE3 } from '../../engine/gfx/fur.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { LIGHT } from '../final/bulbs.ts';
import type { FarFireworks } from './fire.ts';
import type { Theme } from './kit.ts';
import { STILL, lot, type Room } from './stue-land-kit.ts';
import { WALL, WINDOWS, moonDir } from './stue-land-plan.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The light in the living room late on New Year's Eve: a floor lamp in
//  the south-west (the world's own light, whose shadows follow the players),
//  the full moon through three windows in the north, and the fire in the
//  east. The moon and the fire throw shadows too, but those are drawn only
//  once: the furniture and the toys stand still.
// ─────────────────────────────────────────────────────────────────────────────

const { damp } = THREE.MathUtils;

/** Without real shadows (the lowest quality) nothing holds the light back, so there has to be less of it. */
const held = (): number => (quality.tier.shadow ? 1 : 0.62);

/** What differs from the stage's light. */
export const landLight = (): Partial<Theme> => ({
  sky: { top: '#0d0a10', mid: '#1a1214', horizon: '#241812', below: '#120b07' },
  sun: { az: 231, el: 47, color: '#ffbe82', strength: 1.8 * held(), softness: 3.2 },
  hemi: ['#7d86b4', '#6a3a1c', 0.62],
  env: {
    strength: 0.42,
    ground: '#2c1709',
    lamps: [
      // the windows, the fire, the lamp and the cake, as shiny things see them
      { dir: [0.05, 0.42, -1], color: '#7d9cff', strength: 3.4, size: 0.24 },
      { dir: [0.62, 0.42, -0.9], color: '#7d9cff', strength: 3, size: 0.2 },
      { dir: [1, 0.12, 0], color: '#ff7a2a', strength: 7, size: 0.22 },
      { dir: [-1, 0.45, 0.05], color: '#ffb35a', strength: 1.6, size: 0.34 },
    ],
  },
  fog: ['#241a1c', 0.0036],
  exposure: 1.06,
  bloom: [0.4, 0.55, 1.1],
  grade: { contrast: 0.12, saturation: 1.1, vignette: 0.32, shadows: [-0.002, 0.001, 0.008], highlights: [0.012, 0.004, -0.008] },
  ao: [0.95, 1.3],
});

/** The moon's light in the shape of the windows, painted on a slide in front of a far, narrow spotlight. */
function moonlight(): THREE.SpotLight {
  const dir = moonDir();
  const { hw, y0, y1, x } = WINDOWS;
  const mid = new THREE.Vector3((x[0] + x[2]) / 2, (y0 + y1) / 2, WALL.n - 6);
  const far = 900;
  const l = new THREE.SpotLight('#86a6ff', 5.2 * held(), 0, Math.atan(62 / far), 0, 0);
  l.position.copy(mid).addScaledVector(dir, far);
  l.target.position.copy(mid);
  // the same eye as the light's own, to know where the panes are on the slide
  const cam = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * l.angle), 1, 700, 1200);
  cam.position.copy(l.position);
  cam.lookAt(mid);
  cam.updateMatrixWorld();
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, S, S);
  c.globalCompositeOperation = 'lighter';
  const v = new THREE.Vector3();
  const bar = y0 + (y1 - y0) * 0.66;
  const soft = 14;
  for (let k = 0; k < soft; k++) {
    // the same panes a few times, a little beside each other: soft edges
    const [ox, oy] = [Math.cos(k * 2.4) * Math.sqrt(k / soft) * 3, Math.sin(k * 2.4) * Math.sqrt(k / soft) * 3];
    c.fillStyle = `rgba(255,255,255,${1 / soft})`;
    for (const wx of x)
      for (const [xa, xb] of [[wx - hw + 1.8, wx - 1], [wx + 1, wx + hw - 1.8]])
        for (const [ya, yb] of [[y0 + 1.8, bar - 1], [bar + 1, y1 - 1.8]]) {
          c.beginPath();
          for (const [px, py] of [[xa, ya], [xb, ya], [xb, yb], [xa, yb]]) {
            v.set(px, py, WALL.n - 6).project(cam);
            c.lineTo((v.x * 0.5 + 0.5) * S + ox, (0.5 - v.y * 0.5) * S + oy);
          }
          c.fill();
        }
  }
  l.map = new THREE.CanvasTexture(canvas);
  l.map.colorSpace = THREE.NoColorSpace;
  still(l, 700, 1200, 2048, 1.6);
  return l;
}

/** Shadows that are drawn once, of everything that stands still. */
function still(l: THREE.SpotLight, near: number, far: number, size: number, radius: number): void {
  if (quality.tier.shadow === 0) return;
  l.castShadow = true;
  const s = l.shadow;
  s.mapSize.setScalar(Math.min(size, quality.tier.shadow));
  s.camera.near = near;
  s.camera.far = far;
  s.camera.layers.set(STILL);
  s.radius = radius;
  s.bias = -0.0006;
  s.normalBias = 0.12;
  s.autoUpdate = false;
  s.needsUpdate = true;
}

/** `power` = how strong the moon is. */
export function lightUp(room: Room, night: FarFireworks, power = 1): (dt: number, t: number) => void {
  const { ctx } = room;
  const moon = moonlight();
  moon.intensity *= power;
  ctx.light(moon);
  ctx.root.add(moon.target);
  const fire = new THREE.SpotLight('#ff7a2c', 150, 0, 1.18, 0.9, 1.12);
  fire.position.set(WALL.e - 13, 15, 0);
  fire.target.position.set(0, 0, 0);
  still(fire, 5, 230, 1024, 3);
  ctx.light(fire);
  ctx.root.add(fire.target);

  const beam = beams();
  const dust = motes();
  ctx.add(beam);
  ctx.add(dust);
  const cold = moon.color.clone();
  // every rocket outside colours the moonlight on the floor for a moment. It
  // swells and dies away: about one a second goes off out there, and if each
  // of them lit the floor at once, the whole room would flash all the time.
  const wanted = new THREE.Color('#ffffff');
  const tint = wanted.clone();
  let burst = 0;
  let glow = 0;
  night.onBurst = (_p, c) => {
    wanted.copy(c).lerp(new THREE.Color('#ffffff'), 0.3);
    burst = 1;
  };
  const strength = moon.intensity;
  const warm = held();
  const time = { value: 0 };
  beam.material.uniforms.uTime = time;
  beam.material.uniforms.uK.value = power;
  dust.material.uniforms.uTime = time;
  return (dt, t) => {
    time.value = t;
    burst *= Math.exp(-dt * 1.6);
    glow = damp(glow, burst, 4, dt);
    tint.lerp(wanted, 1 - Math.exp(-dt * 4));
    moon.color.copy(cold).lerp(tint, glow * 0.7);
    moon.intensity = strength * (1 + glow * 0.25);
    (beam.material.uniforms.uTint.value as THREE.Color).copy(moon.color);
    fire.intensity = warm * (150 + Math.sin(t * 4.7) * 8 + Math.sin(t * 2.9) * 10 + Math.sin(t * 9.3) * 3);
  };
}

/** The dusty beams of moonlight themselves: a few thin sheets inside each beam, so soft that they look like air. */
function beams(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const d = moonDir();
  const { hw, y0, y1, x } = WINDOWS;
  const pos: number[] = [];
  const edge: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const n = new THREE.Vector3();
  const quad = (a: THREE.Vector3, b: THREE.Vector3, face: THREE.Vector3) => {
    const i = pos.length / 3;
    for (const [p, e] of [[a, 0], [b, 1]] as const) {
      const L = p.y / d.y;
      for (const k of [0, 1]) {
        pos.push(p.x - d.x * L * k, p.y - d.y * L * k, p.z - d.z * L * k);
        edge.push(e, k * L);
        nor.push(face.x, face.y, face.z);
      }
    }
    idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  };
  for (const wx of x) {
    for (let k = 0; k < 6; k++) {
      const y = y0 + 4 + ((k + 0.5) / 6) * (y1 - y0 - 8);
      quad(new THREE.Vector3(wx - hw + 1, y, WALL.n), new THREE.Vector3(wx + hw - 1, y, WALL.n), n.set(1, 0, 0).cross(d).normalize());
    }
    for (let k = 0; k < 4; k++) {
      const px = wx - hw + 4 + ((k + 0.5) / 4) * (hw * 2 - 8);
      quad(new THREE.Vector3(px, y0 + 1, WALL.n), new THREE.Vector3(px, y1 - 1, WALL.n), n.set(0, 1, 0).cross(d).normalize());
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // (one looks through ten of these at once: they mustn't add up in the picture's alpha)
      ...LIGHT,
      uniforms: { uTime: { value: 0 }, uK: { value: 1 }, uTint: { value: new THREE.Color('#86a6ff') } },
      vertexShader: /* glsl */ `
        attribute vec2 edge; varying vec2 vE; varying vec3 vP; varying vec3 vN;
        void main() { vE = edge; vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vE; varying vec3 vP; varying vec3 vN; uniform float uTime; uniform float uK; uniform vec3 uTint;
        ${NOISE3}
        void main() {
          vec3 to = cameraPosition - vP; float far = length(to);
          float k = smoothstep(0.0, 0.16, vE.x) * (1.0 - smoothstep(0.84, 1.0, vE.x));
          // a sheet seen from the edge, or one we're just walking through, mustn't show
          k *= smoothstep(0.04, 0.45, abs(dot(vN, to / far))) * smoothstep(3.0, 26.0, far);
          // the air is clearest near the windows; down among the toys a beam would cut through them like a pane of glass
          k *= (1.0 - 0.55 * smoothstep(10.0, 130.0, vE.y)) * smoothstep(2.0, 24.0, vP.y);
          // (and from up under the ceiling one would look through all of them at once)
          k *= 1.0 - 0.65 * smoothstep(18.0, 50.0, cameraPosition.y);
          float dust = mNoise3(vP * 0.09 + vec3(uTime * 0.05, -uTime * 0.03, 0.0)) * 0.6 + mNoise3(vP * 0.27 - vec3(0.0, uTime * 0.07, uTime * 0.04)) * 0.4;
          gl_FragColor = vec4(uTint * k * uK * (0.2 + dust * 1.1) * 0.046, 1.0);
        }`,
    }),
  );
  m.name = 'beams';
  m.frustumCulled = false;
  m.renderOrder = 6;
  m.userData.noShadow = true;
  return m;
}

/** Specks of dust: they only light up in the beams (and a few in the lamp's light). */
function motes(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const N = Math.round(900 * Math.min(1, quality.tier.density + 0.2));
  const p = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) p.set([-62 + lot(i) * 124, lot(i + 5000) * 34, -62 + lot(i + 9000) * 124, lot(i + 13000)], i * 4);
  const ib = new THREE.InterleavedBuffer(p, 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
  g.setAttribute('seed', new THREE.InterleavedBufferAttribute(ib, 1, 3));
  const d = moonDir();
  const w = WINDOWS;
  const m = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      ...LIGHT,
      uniforms: { uTime: { value: 0 }, uDir: { value: d } },
      vertexShader: /* glsl */ `
        attribute float seed; uniform float uTime; uniform vec3 uDir; varying vec3 vC;
        float pane(float x, float c) { return 1.0 - smoothstep(${(w.hw - 3).toFixed(1)}, ${w.hw.toFixed(1)}, abs(x - c)); }
        void main() {
          vec3 q = position;
          float a = uTime * (0.12 + seed * 0.2) + seed * 60.0;
          q += vec3(sin(a) * 3.0, sin(a * 0.7 + seed * 9.0) * 2.0, cos(a * 0.8) * 3.0);
          // follow the light back to the wall: does it come through a window?
          vec3 h = q + uDir * ((${WALL.n.toFixed(1)} - q.z) / uDir.z);
          float moon = (pane(h.x, ${w.x[0].toFixed(1)}) + pane(h.x, ${w.x[1].toFixed(1)}) + pane(h.x, ${w.x[2].toFixed(1)})) * smoothstep(${w.y0.toFixed(1)}, ${(w.y0 + 3).toFixed(1)}, h.y) * (1.0 - smoothstep(${(w.y1 - 3).toFixed(1)}, ${w.y1.toFixed(1)}, h.y));
          float lamp = exp(-dot(q.xz - vec2(-70.0, 40.0), q.xz - vec2(-70.0, 40.0)) / 1500.0);
          float tw = max(0.0, 0.45 + 0.55 * sin(uTime * (0.8 + seed * 1.7) + seed * 90.0));
          vC = (vec3(0.62, 0.75, 1.0) * moon * 0.85 + vec3(1.0, 0.62, 0.28) * (0.06 + lamp * 0.8)) * tw;
          vec4 mv = viewMatrix * vec4(q, 1.0);
          gl_PointSize = clamp((0.05 + seed * 0.07) * projectionMatrix[1][1] * 520.0 / -mv.z, 1.0, 12.0);
          vC *= smoothstep(0.6, 3.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(vC * (1.0 - r) * (1.0 - r) * 1.4, 1.0); }',
    }),
  );
  m.name = 'motes';
  m.frustumCulled = false;
  m.renderOrder = 6;
  m.userData.noShadow = true;
  return m;
}
