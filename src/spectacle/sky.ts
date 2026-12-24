import * as THREE from 'three';
import { NOISE_GLSL, boardSky, canvasTexture, glowSprite, lookAt, smooth } from './common.ts';
import type { Effect } from './types.ts';
import { pick, rand } from '../engine/util.ts';

// ───────────────────────────── Kæmpemåne ─────────────────────────────

function moonTexture(): THREE.CanvasTexture {
  return canvasTexture(1024, 512, (ctx) => {
    ctx.fillStyle = '#c4beb2';
    ctx.fillRect(0, 0, 1024, 512);
    // dark "seas"
    for (let i = 0; i < 16; i++) {
      const x = rand(0, 1024);
      const y = rand(80, 430);
      const r = rand(40, 140);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(70,68,72,0.55)');
      g.addColorStop(1, 'rgba(70,68,72,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.4, r, rand(0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
    // speckles
    for (let i = 0; i < 9000; i++) {
      const v = rand(120, 230);
      ctx.fillStyle = `rgba(${v},${v},${v - 6},0.35)`;
      ctx.fillRect(rand(0, 1024), rand(0, 512), 2, 2);
    }
    // craters: dark bowl, bright rim on one side
    for (let i = 0; i < 320; i++) {
      const r = Math.pow(Math.random(), 2.2) * 34 + 2.5;
      const x = rand(0, 1024);
      const y = rand(r, 512 - r);
      const g = ctx.createRadialGradient(x + r * 0.2, y + r * 0.2, r * 0.1, x, y, r);
      g.addColorStop(0, 'rgba(60,58,62,0.55)');
      g.addColorStop(0.8, 'rgba(90,88,92,0.25)');
      g.addColorStop(1, 'rgba(90,88,92,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245,242,235,0.45)';
      ctx.lineWidth = Math.max(1, r * 0.12);
      ctx.beginPath();
      ctx.arc(x, y, r, Math.PI * 0.9, Math.PI * 1.7);
      ctx.stroke();
    }
  });
}

/** Where the giant moon hangs: to the left of the board, as seen from the board camera (the dragon circles it). */
export const MOON_AT = boardSky(-32, 10, 1000);
export const MOON_R = 150;

export function giantMoon(): Effect {
  const g = new THREE.Group();
  const HOME = MOON_AT;
  let halo: THREE.Sprite | null = null;
  return {
    id: 'moon',
    look: lookAt(HOME, [9, 6, 34]),
    build() {
      const tex = moonTexture();
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(MOON_R, 96, 48),
        new THREE.MeshStandardMaterial({ map: tex, emissive: '#fff4e0', emissiveMap: tex, emissiveIntensity: 0.95, roughness: 1, fog: false }),
      );
      m.rotation.set(0.2, -1.2, 0.1);
      halo = glowSprite('#ffe9c4', 1000, 0.26);
      g.add(halo, m);
      return g;
    },
    update(dt, a, c) {
      // it rises from behind the city and inflates (with a little wobble)
      const e = smooth(Math.min(1, a * 1.1));
      g.position.set(HOME.x, HOME.y - (1 - e) * 330, HOME.z);
      const s = 0.25 + 0.75 * e + Math.sin(c.time * 1.3) * 0.006;
      g.scale.setScalar(s);
      g.children[1].rotation.y += dt * 0.01;
      c.world.moon.visible = a < 0.4;
      if (halo) halo.material.opacity = 0.26 * c.glow;
    },
  };
}

// ───────────────────────────── Planeter ─────────────────────────────

const PLANET_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const PLANET_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uLight;
  uniform vec3 uAtmo;
  uniform float uAmt;
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;
  void main() {
    vec3 tex = texture2D(uMap, vUv).rgb;
    float l = max(dot(normalize(vN), uLight), 0.0);
    float rim = pow(1.0 - max(dot(normalize(vN), vV), 0.0), 3.0);
    vec3 col = tex * (0.1 + 1.25 * l) + uAtmo * rim * (0.4 + l);
    gl_FragColor = vec4(col * uAmt, 1.0);
  }
`;
const RING_FRAG = /* glsl */ `
  uniform float uAmt;
  uniform float uIn;
  uniform float uOut;
  varying vec3 vPos;
  ${NOISE_GLSL}
  void main() {
    float r = length(vPos.xy);
    float t = (r - uIn) / (uOut - uIn);
    float bands = 0.55 + 0.45 * sin(t * 70.0) * sin(t * 23.0 + 1.0);
    bands *= smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.85, 1.0, t)) * (0.6 + 0.4 * vnoise(vec2(t * 160.0, 0.5)));
    bands *= 1.0 - smoothstep(0.42, 0.45, t) * (1.0 - smoothstep(0.47, 0.5, t));
    vec3 col = mix(vec3(0.95, 0.85, 0.65), vec3(0.65, 0.5, 0.35), t);
    gl_FragColor = vec4(col * 1.1, bands * 0.85 * uAmt);
  }
`;

function bandTexture(colors: string[], spot: boolean): THREE.CanvasTexture {
  return canvasTexture(1024, 512, (ctx) => {
    for (let y = 0; y < 512; y++) {
      const k = (Math.sin(y * 0.045) + Math.sin(y * 0.11 + 1) * 0.6 + Math.sin(y * 0.021) * 0.8) * 0.5 + 0.5;
      ctx.fillStyle = colors[Math.min(colors.length - 1, Math.floor(k * colors.length))];
      ctx.fillRect(0, y, 1024, 1);
    }
    // swirls
    for (let i = 0; i < 1400; i++) {
      const y = rand(0, 512);
      ctx.fillStyle = `${pick(colors)}55`;
      ctx.beginPath();
      ctx.ellipse(rand(0, 1024), y, rand(10, 60), rand(1, 4), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (spot) {
      ctx.fillStyle = '#b8462e';
      ctx.beginPath();
      ctx.ellipse(640, 330, 58, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f2c9a0';
      ctx.lineWidth = 6;
      ctx.stroke();
    }
  });
}

function planet(radius: number, tex: THREE.Texture, atmo: string): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 64, 32),
    new THREE.ShaderMaterial({
      vertexShader: PLANET_VERT,
      fragmentShader: PLANET_FRAG,
      uniforms: { uMap: { value: tex }, uLight: { value: new THREE.Vector3(0, 0, 1) }, uAtmo: { value: new THREE.Color(atmo) }, uAmt: { value: 0 } },
    }),
  );
}

export function planets(): Effect {
  const g = new THREE.Group();
  const list: { m: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>; home: THREE.Vector3; spin: number }[] = [];
  let ring: THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial> | null = null;
  const light = new THREE.Vector3(-0.8, 0.35, 0.5).normalize();
  const lv = new THREE.Vector3();
  return {
    id: 'planets',
    look: lookAt(boardSky(3, 20, 1000), [0, 5, 32]),
    build() {
      const giant = planet(105, bandTexture(['#f3e2c3', '#d9b382', '#b9824e', '#f6ead4', '#c9935f', '#8f5a35'], true), '#ffd9a8');
      const red = planet(36, bandTexture(['#b34724', '#cf6a3a', '#8e3518', '#e08a55'], false), '#ff9a6b');
      const ice = planet(26, bandTexture(['#8fe3ff', '#5cb8e6', '#d9f6ff', '#3f8fc4'], false), '#9be8ff');
      list.push({ m: giant, home: boardSky(-11, 21.5, 1150), spin: 0.03 });
      list.push({ m: red, home: boardSky(14, 23, 1250), spin: 0.06 });
      list.push({ m: ice, home: boardSky(21, 18.5, 1300), spin: 0.08 });
      ring = new THREE.Mesh(
        new THREE.RingGeometry(145, 255, 160, 1),
        new THREE.ShaderMaterial({
          vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: RING_FRAG,
          uniforms: { uAmt: { value: 0 }, uIn: { value: 145 }, uOut: { value: 255 } },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      ring.rotation.set(1.28, 0.2, 0.42);
      giant.add(ring);
      giant.rotation.z = 0.35;
      for (const p of list) g.add(p.m);
      return g;
    },
    update(dt, a, c) {
      const e = smooth(Math.min(1, a));
      lv.copy(light).transformDirection(c.camera.matrixWorldInverse);
      list.forEach((p, i) => {
        const k = smooth(Math.min(1, Math.max(0, e * 1.4 - i * 0.2)));
        p.m.position.copy(p.home).multiplyScalar(1 + (1 - k) * 0.3);
        p.m.scale.setScalar(Math.max(0.001, k));
        p.m.rotation.y += dt * p.spin;
        p.m.material.uniforms.uLight.value.copy(lv);
        p.m.material.uniforms.uAmt.value = k;
      });
      if (ring) ring.material.uniforms.uAmt.value = e;
    },
  };
}
