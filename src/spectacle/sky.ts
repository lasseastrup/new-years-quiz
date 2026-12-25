import * as THREE from 'three';
import { BOARD_CAM, PARTY, PINK, boardSky, canvasTexture, glowSprite, glowTexture, lookAt, merge, part, pop, smooth, stage, std } from './common.ts';
import type { Effect } from './types.ts';
import { ease, rand } from '../engine/util.ts';
import { taper } from '../figures/shapes.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Round 2's things in the sky: the moon, which has been given safety goggles,
//  and the disco ball under the meter, whose light wanders over the snow.
// ─────────────────────────────────────────────────────────────────────────────

// ───────────────────────────── Månen med briller ─────────────────────────────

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
export const MOON_AT = boardSky(-34, 11.4, 1000);
export const MOON_R = 138;

/** Looking through one glass of the goggles: a little blue, and the light catches it in two stripes. */
function lensTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx) => {
    ctx.beginPath();
    ctx.arc(128, 128, 126, 0, Math.PI * 2);
    ctx.clip();
    const g = ctx.createRadialGradient(128, 128, 30, 128, 128, 128);
    g.addColorStop(0, 'rgba(120, 215, 255, 0.1)');
    g.addColorStop(0.75, 'rgba(120, 215, 255, 0.2)');
    g.addColorStop(1, 'rgba(190, 240, 255, 0.6)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (const [x, w] of [[52, 30], [98, 12]]) {
      ctx.beginPath();
      ctx.moveTo(x + 78, 0);
      ctx.lineTo(x + 78 + w, 0);
      ctx.lineTo(x - 70 + w, 170);
      ctx.lineTo(x - 70, 170);
      ctx.fill();
    }
  });
}

/** The moon comes up and is still half asleep. Then somebody gives it its safety goggles. */
export function giantMoon(): Effect {
  const g = new THREE.Group();
  const HOME = MOON_AT;
  const R = MOON_R;
  let halo: THREE.Sprite | null = null;
  let ball: THREE.Mesh | null = null;
  const face = new THREE.Group();
  const goggles = new THREE.Group();
  const lids: THREE.Mesh[] = [];
  const pupils: THREE.Mesh[] = [];
  const mouth = new THREE.Group();
  /** On the front of the moon, `out` above the ground. */
  const on = (x: number, y: number, out = 0): [number, number, number] => [x, y, Math.sqrt(Math.max(0, R * R - x * x - y * y)) + out];
  let blink = 4;
  let gaze = 0;
  const to = new THREE.Vector2();
  const at = new THREE.Vector2();
  /** Where the ordinary moon hung before this one came (null = we've left it alone). */
  let old: THREE.Vector3 | null = null;
  const hang = new THREE.Vector3();
  return {
    id: 'moon',
    look: lookAt(HOME, [9, 6, 34]),
    build() {
      const tex = moonTexture();
      ball = new THREE.Mesh(
        new THREE.SphereGeometry(R, 72, 36),
        new THREE.MeshStandardMaterial({ map: tex, emissive: '#fff4e0', emissiveMap: tex, emissiveIntensity: 0.95, roughness: 1, fog: false }),
      );
      ball.rotation.set(0.2, -1.2, 0.1);
      halo = glowSprite('#ffe9c4', R * 6.6, 0.26);
      // (out there nothing lights things up: they are given most of their light themselves)
      const lit = (color: string, k: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: k, roughness: 0.5, fog: false, ...o });
      const orb = new THREE.SphereGeometry(1, 24, 16);
      const white = lit('#ffffff', 0.55);
      const dark = lit('#191522', 0.3, { roughness: 0.2 });
      const lid = lit('#a9a397', 0.45, { roughness: 1 });
      const EYE = 49;
      const UP = 16;
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(orb, white);
        eye.position.set(...on(s * EYE, UP, -9));
        eye.scale.set(27, 31, 15);
        const p = new THREE.Mesh(orb, dark);
        pupils.push(p);
        p.scale.set(12.5, 14.5, 6);
        const glint = new THREE.Mesh(orb, lit('#ffffff', 1));
        glint.position.set(0.35, 0.42, 0.8);
        glint.scale.set(0.28, 0.26, 0.4);
        p.add(glint);
        p.position.copy(eye.position);
        // the eyelid is half a ball that turns down over the eye
        const l = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), lid);
        l.position.copy(eye.position);
        l.scale.set(29, 33, 18);
        lids.push(l);
        const cheek = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ff7aa0', transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
        cheek.position.set(...on(s * 86, -34, 3));
        cheek.scale.setScalar(34);
        cheek.rotation.y = s * 0.58;
        face.add(eye, p, l, cheek);
      }
      const smile = taper([[-40, 12, -7], [-22, -4, 0], [0, -10, 3], [22, -4, 0], [40, 12, -7]], [3, 5.5, 6.5, 5.5, 3], 10, 30);
      mouth.add(new THREE.Mesh(smile, dark));
      mouth.position.set(...on(0, -58, 0));
      face.add(mouth);
      // the goggles: orange plastic, clear glass, and a strap round the back
      const plastic = lit('#ff8a1f', 0.5, { roughness: 0.25 });
      const strap = lit(PINK, 0.42);
      const bits: THREE.BufferGeometry[] = [];
      const glass = new THREE.MeshBasicMaterial({ map: lensTexture(), transparent: true, depthWrite: false, fog: false });
      for (const s of [-1, 1]) {
        const turn = s * 0.3;
        const [x, y, z] = on(s * EYE, UP, 8);
        bits.push(part(new THREE.TorusGeometry(45, 7.5, 10, 40), [x, y, z], [1, 0.98, 1.5], [0, turn, 0]));
        // (a tube behind the ring: safety goggles close all the way round the eye)
        bits.push(part(new THREE.CylinderGeometry(44, 50, 26, 48, 1, true), [x - s * 4, y, z - 13], 1, [Math.PI / 2, 0, turn]));
        const lens = new THREE.Mesh(new THREE.CircleGeometry(43, 48), glass);
        lens.position.set(x, y, z + 6);
        lens.rotation.y = turn;
        lens.renderOrder = 4;
        goggles.add(lens);
        const band = new THREE.TorusGeometry(Math.sqrt(R * R - UP * UP) + 2, 11, 8, 40, 1.35);
        goggles.add(new THREE.Mesh(part(band, [0, UP, 0], [1, 1, 1], [Math.PI / 2, 0, s > 0 ? -0.72 : -Math.PI + 0.72 - 1.35 + 1.35]), strap));
      }
      bits.push(part(new THREE.CapsuleGeometry(8, 14, 6, 12), on(0, UP + 8, 10), 1, [0, 0, Math.PI / 2]));
      goggles.add(new THREE.Mesh(merge(bits), plastic));
      face.add(goggles);
      face.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(BOARD_CAM, HOME, new THREE.Vector3(0, 1, 0)));
      face.rotateZ(0.09);
      g.add(halo, ball, face);
      return g;
    },
    update(dt, a, c) {
      const t = c.time;
      // it rises from behind the city …
      const e = smooth(Math.min(1, a * 1.75));
      g.position.set(HOME.x, HOME.y - (1 - e) * 360, HOME.z);
      g.scale.setScalar(0.55 + 0.45 * e + Math.sin(t * 1.3) * 0.005);
      if (ball) ball.rotation.y += dt * 0.01;
      // the ordinary moon slides over behind this one and takes its light on the clouds with it (or there'd be two of them)
      if (a > 0) {
        old ??= c.world.moon.position.clone();
        c.world.setMoon(hang.lerpVectors(old, HOME, e));
      } else if (old) {
        old = null;
        c.world.setMoon(null);
      }
      c.world.moon.visible = a < 0.3;
      if (halo) halo.material.opacity = 0.26 * c.glow;
      // … the goggles come down from above, and then it's wide awake
      const down = stage(a, 0.52, 0.26);
      const snap = stage(a, 0.66, 0.2);
      goggles.visible = down > 0;
      goggles.position.y = (1 - ease.outBounce(down)) * 330;
      const squeeze = Math.sin(snap * Math.PI * 3) * (1 - snap) * 0.07;
      goggles.scale.set(1 + squeeze, 1 - squeeze, 1);
      blink -= dt;
      if (blink < -0.22) blink = rand(3, 6.5);
      const wink = blink < 0 ? Math.sin((-blink / 0.22) * Math.PI) : 0;
      const awake = pop(stage(a, 0.66, 0.12));
      // (0 = behind the eye, 1 = right down over it)
      const shut = Math.max(wink, 1 - awake);
      for (const l of lids) l.rotation.x = -0.75 + shut * 2.25;
      gaze -= dt;
      if (gaze <= 0) {
        gaze = rand(1.6, 4);
        // mostly it follows the game
        if (Math.random() < 0.65) to.set(9, -7);
        else to.set(rand(-9, 9), rand(-8, 8));
      }
      at.lerp(to, 1 - Math.exp(-dt * 7));
      pupils.forEach((p, i) => {
        const [x, y, z] = on((i ? 1 : -1) * 49, 16, 4);
        p.position.set(x + at.x, y + at.y, z - (at.x * at.x + at.y * at.y) * 0.03 + 1.5);
      });
      const grin = 0.45 + 0.55 * pop(stage(a, 0.72, 0.16));
      mouth.scale.set(grin, grin * (1 + Math.sin(t * 0.9) * 0.05), 1);
    },
  };
}

// ───────────────────────────── Diskokugle ─────────────────────────────

/** Under the meter, in the gap between the two middle columns. */
export const DISCO_AT = new THREE.Vector3(0, 14.4, -3);
const DISCO_R = 1.28;

const SPOT_VERT = /* glsl */ `
  varying vec3 vP;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const SPOT_FRAG = /* glsl */ `
  uniform vec3 uBall;
  uniform float uTurn;
  uniform float uAmt;
  uniform vec3 uCols[6];
  varying vec3 vP;
  float h(vec2 p) { return fract(sin(dot(p, vec2(41.31, 289.7))) * 43758.5453); }
  void main() {
    vec3 d = vP - uBall;
    float far = length(d.xz);
    // every little mirror throws one spot: rows (how far down) of columns (which way round)
    float down = acos(clamp(-d.y / length(d), -1.0, 1.0));
    float row = floor(down / 0.105);
    float cols = max(3.0, floor(sin((row + 0.5) * 0.105) * 44.0));
    float u = (atan(d.z, d.x) + uTurn) / 6.2831853 + row * 0.37;
    float col = floor(fract(u) * cols);
    float n = h(vec2(row, col));
    vec2 p = vec2(fract(fract(u) * cols), fract(down / 0.105)) - 0.5;
    p -= (vec2(h(vec2(col, row + 3.0)), h(vec2(col + 7.0, row))) - 0.5) * 0.34;
    float spot = (1.0 - smoothstep(0.16, 0.33, length(p))) * step(0.42, n);
    // (far out they'd be finer than the pixels)
    spot *= (1.0 - smoothstep(38.0, 74.0, far)) * smoothstep(1.0, 5.0, far);
    vec3 c = uCols[int(mod(n * 97.0, 6.0))];
    gl_FragColor = vec4(c * spot * uAmt, 1.0);
  }
`;

export function discoBall(): Effect {
  const g = new THREE.Group();
  const hang = new THREE.Group();
  const ball = new THREE.Group();
  const shine = glowSprite('#cfe0ff', 5.4, 0);
  let floor: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial> | null = null;
  const WIRE = 16;
  return {
    id: 'disco',
    look: { pos: [7.5, 12.2, 19], target: [-1.5, 9.6, -6] },
    build(c) {
      // a ball of flat mirrors, each with a dark joint round it
      const tile = canvasTexture(64, 64, (ctx) => {
        ctx.fillStyle = '#39406a';
        ctx.fillRect(0, 0, 64, 64);
        const s = ctx.createLinearGradient(0, 0, 64, 64);
        s.addColorStop(0, '#ffffff');
        s.addColorStop(1, '#c9d4f4');
        ctx.fillStyle = s;
        ctx.fillRect(4, 4, 56, 56);
      });
      tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
      tile.repeat.set(34, 17);
      const geo = new THREE.SphereGeometry(DISCO_R, 34, 17).toNonIndexed();
      const n = geo.attributes.position.count;
      const tint = new Float32Array(n * 3);
      const col = new THREE.Color();
      const white = new THREE.Color('#ffffff');
      for (let i = 0; i < n; i += 6) {
        // (the two halves of a square belong together, except at the poles)
        const k = Math.random();
        col.set(PARTY[Math.floor(Math.random() * PARTY.length)]).lerp(white, k < 0.3 ? 0.35 : 0.82).multiplyScalar(0.55 + 0.6 * Math.random());
        for (let j = i; j < Math.min(n, i + 6); j++) tint.set([col.r, col.g, col.b], j * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(tint, 3));
      geo.deleteAttribute('normal');
      geo.computeVertexNormals();
      const mirror = new THREE.MeshStandardMaterial({ map: tile, vertexColors: true, metalness: 0.95, roughness: 0.12, envMap: c.env(), envMapIntensity: 3.2, flatShading: true, emissive: '#5a6cff', emissiveIntensity: 0.12 });
      ball.add(new THREE.Mesh(geo, mirror));
      const metal = std('#c9d2e6', { metalness: 0.8, roughness: 0.3, envMap: c.env(), emissive: '#2a3458', emissiveIntensity: 0.5 });
      hang.add(new THREE.Mesh(merge([
        part(new THREE.CylinderGeometry(0.035, 0.035, WIRE, 6), [0, DISCO_R + WIRE / 2, 0]),
        part(new THREE.CylinderGeometry(0.2, 0.28, 0.24, 16), [0, DISCO_R + 0.08, 0]),
      ]), metal));
      ball.position.y = shine.position.y = 0;
      hang.add(ball, shine);
      // (it hangs from the top of the wire, so that's where it swings from)
      hang.position.y = -WIRE;
      const pivot = new THREE.Group();
      pivot.add(hang);
      pivot.position.copy(DISCO_AT).setY(DISCO_AT.y + WIRE);
      floor = new THREE.Mesh(
        new THREE.CircleGeometry(78, 72).rotateX(-Math.PI / 2),
        new THREE.ShaderMaterial({
          vertexShader: SPOT_VERT,
          fragmentShader: SPOT_FRAG,
          uniforms: { uBall: { value: DISCO_AT.clone() }, uTurn: { value: 0 }, uAmt: { value: 0 }, uCols: { value: PARTY.map((p) => new THREE.Color(p)) } },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      floor.position.y = 0.07;
      floor.renderOrder = 1;
      g.add(pivot, floor);
      return g;
    },
    update(_dt, a, c) {
      const t = c.time;
      const pivot = g.children[0];
      if (!pivot || !floor) return;
      // it's let down on its wire, swings a little, and then the light finds it
      const e = ease.outBack(stage(a, 0, 0.5));
      pivot.position.y = DISCO_AT.y + WIRE + (1 - e) * 15;
      const swing = 1 - stage(a, 0.3, 0.7);
      pivot.rotation.set(Math.sin(t * 0.9) * 0.004, 0, Math.sin(t * 2.6) * 0.035 * swing + Math.sin(t * 0.8) * 0.006);
      ball.rotation.y = t * 0.22;
      const k = 1 + c.beat * 0.025;
      ball.scale.setScalar(k);
      const lit = smooth(stage(a, 0.45, 0.35));
      shine.material.opacity = 0.3 * lit * c.glow;
      floor.material.uniforms.uTurn.value = t * 0.075;
      floor.material.uniforms.uAmt.value = lit * (0.4 + 0.12 * c.beat) * c.glow;
      floor.visible = lit > 0;
    },
  };
}
