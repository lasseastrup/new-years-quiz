import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { KAARING_TEKST as T } from '../../content/kaaring.ts';
import type { Album, Snap } from '../../engine/album.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { box, Build, type Mats } from '../../games/worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE SECRET PICTURES, on paper: a photograph with a white edge, what's going
//  on in it, and when. They hang on a washing line right across the stage and
//  move a little in the wind.
// ─────────────────────────────────────────────────────────────────────────────

/** "kids0" → who that is. */
export function personOf(key: string): { team: TeamId; index: number; name: string } {
  const team = key.replace(/\d+$/, '') as TeamId;
  const index = Number(/\d+$/.exec(key)?.[0] ?? 0);
  return { team, index, name: CONFIG.teams[team]?.members[index] ?? '' };
}

/** What's written under a picture. */
export function caption(s: Snap): string {
  if (s.why === 'foto' && (!s.who.length || s.who.length > 2)) return T.living;
  const [one, two] = T.captions[s.why] ?? ['{a}'];
  const [a, b] = s.who.map((k) => personOf(k).name);
  return (b && two ? two : one).replace('{a}', a ?? '').replace('{b}', b ?? '');
}
export const clockOf = (at: number): string => new Date(at).toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' }).replace(':', '.');

/** How much higher than wide a print is. */
export const RATIO = 0.94;

/** Draw a print, `w` pixels wide. */
function paper(w: number, draw: (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void, text: string, foot: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = Math.round(w * RATIO);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fdfaf2';
  g.fillRect(0, 0, c.width, c.height);
  const m = w * 0.05;
  const pw = w - m * 2;
  const ph = pw * 0.75;
  g.save();
  g.beginPath();
  g.rect(m, m, pw, ph);
  g.clip();
  draw(g, m, m, pw, ph);
  g.restore();
  g.strokeStyle = 'rgba(60,40,20,.25)';
  g.lineWidth = Math.max(1, w / 400);
  g.strokeRect(m, m, pw, ph);
  g.textBaseline = 'middle';
  g.fillStyle = '#2b2350';
  const y = m + ph + (c.height - m - ph) * 0.47;
  g.textAlign = 'right';
  g.font = `500 ${w * 0.036}px ${FONT_FUN}`;
  g.fillStyle = '#8a7f9c';
  g.fillText(foot, w - m, y);
  const left = g.measureText(foot).width;
  g.textAlign = 'left';
  g.fillStyle = '#2b2350';
  let z = w * 0.068;
  do g.font = `600 ${z}px ${FONT_FUN}`;
  while (g.measureText(text).width > pw - left - w * 0.03 && (z -= 1) > 10);
  g.fillText(text, m, y);
  return c;
}

/** One of the album's pictures as a print, or null if it's gone. */
export async function print(album: Album, s: Snap, w = 640): Promise<HTMLCanvasElement | null> {
  const pic = await album.picture(s);
  if (!pic) return null;
  const c = paper(
    w,
    (g, x, y, pw, ph) => {
      g.imageSmoothingQuality = 'high';
      const k = Math.max(pw / pic.width, ph / pic.height);
      g.drawImage(pic, x + (pw - pic.width * k) / 2, y + (ph - pic.height * k) / 2, pic.width * k, pic.height * k);
    },
    caption(s),
    `${s.icon} ${clockOf(s.at)}`,
  );
  pic.close();
  return c;
}

/** Kurt has also taken a picture. */
export function thumb(w = 640): HTMLCanvasElement {
  return paper(
    w,
    (g, x, y, pw, ph) => {
      const sky = g.createLinearGradient(0, y, 0, y + ph);
      sky.addColorStop(0, '#27306a');
      sky.addColorStop(1, '#8b7fb8');
      g.fillStyle = sky;
      g.fillRect(x, y, pw, ph);
      // there was a party going on behind it, one can just make that out
      g.filter = `blur(${w * 0.022}px)`;
      const lamps: [number, number, number, string][] = [[0.1, 0.25, 0.05, '#ffd23f'], [0.2, 0.62, 0.07, '#ff7a3a'], [0.09, 0.84, 0.06, '#3d8bff'], [0.93, 0.18, 0.06, '#ff5a8a'], [0.9, 0.74, 0.05, '#7fe0a0']];
      for (const [u, v, r, color] of lamps) {
        g.fillStyle = color;
        g.beginPath();
        g.arc(x + u * pw, y + v * ph, r * pw, 0, 7);
        g.fill();
      }
      // the thumb: white lacquer, much too close
      g.filter = `blur(${w * 0.012}px)`;
      g.translate(x + pw * 0.56, y + ph * 1.02);
      g.rotate(-0.16);
      const skin = g.createLinearGradient(-pw * 0.3, 0, pw * 0.3, 0);
      skin.addColorStop(0, '#b9c3dc');
      skin.addColorStop(0.35, '#ffffff');
      skin.addColorStop(1, '#8f9bbd');
      g.fillStyle = skin;
      g.beginPath();
      g.roundRect(-pw * 0.29, -ph * 0.92, pw * 0.58, ph * 1.3, pw * 0.28);
      g.fill();
      // (robots have a screw where the nail would be)
      g.fillStyle = '#8c98b8';
      g.beginPath();
      g.arc(0, -ph * 0.58, pw * 0.085, 0, 7);
      g.fill();
      g.strokeStyle = '#4c587c';
      g.lineWidth = pw * 0.026;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-pw * 0.045, -ph * 0.61);
      g.lineTo(pw * 0.045, -ph * 0.55);
      g.stroke();
    },
    T.thumb,
    '👍',
  );
}

// ───────────────────────────── in the world ─────────────────────────────

const VERT = /* glsl */ `
  uniform float uTime; uniform float uSeed; uniform float uWind;
  varying vec2 vUv; varying float vTurn;
  void main() {
    vUv = uv;
    float k = 1.0 - uv.y;
    float a = (sin(uTime * 1.6 + uSeed) * 0.15 + sin(uTime * 2.7 + uSeed * 2.3) * 0.06 + 0.05) * uWind;
    float twist = sin(uTime * 1.1 + uSeed * 1.7) * 0.1 * uWind * k;
    float bend = a * (0.75 + 0.5 * k);
    vec3 p = position;
    float down = -position.y;
    p.y = -cos(bend) * down;
    p.z += sin(bend) * down + sin(twist) * position.x + (uv.x - 0.5) * (uv.x - 0.5) * 0.22 * k;
    vTurn = bend + twist * 1.4 + (uv.x - 0.5) * 0.14 * k;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
// (finished colours: what the camera saw then is what one must see now, see COMPOSITE_FRAG)
const FRAG = /* glsl */ `
  uniform sampler2D tPic; uniform float uLit;
  varying vec2 vUv; varying float vTurn;
  void main() {
    vec3 col = gl_FrontFacing ? texture2D(tPic, vUv).rgb : vec3(0.93, 0.91, 0.87);
    // paper that turns towards the light, and a shine that runs over it
    float shine = (1.0 - smoothstep(0.0, 0.1, abs(vUv.x * 0.6 + vUv.y - 0.9 - vTurn * 3.4))) * 0.1;
    col = col * (0.97 - vTurn * 0.45) + shine;
    gl_FragColor = vec4(clamp(col * uLit, 0.0, 1.0), 8.0);
  }
`;

export interface Hung {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** Where its middle hangs. */
  at: THREE.Vector3;
  w: number;
  snap: Snap | null;
}

/** A washing line with pictures on it. Its root moves up and down. */
export class Line {
  readonly root = new THREE.Group();
  readonly hung: Hung[] = [];
  private t = Math.random() * 9;
  /** 0 = in the dark, 1 = as they are. */
  lit = 1;

  constructor(
    mats: Mats,
    prints: { canvas: HTMLCanvasElement; snap: Snap | null }[],
    /** The height of the line, how far away it is, how wide each picture is, and from the middle of one to the next. */
    private readonly o: { y: number; z: number; w: number; gap: number; shift?: number },
  ) {
    const n = prints.length;
    const half = Math.max(24, (n * o.gap) / 2 + 3);
    const sag = 0.55;
    const high = (x: number) => -sag * (1 - (x / half) ** 2);
    const rope = new THREE.CatmullRomCurve3(Array.from({ length: 25 }, (_, i) => (i / 24) * 2 * half - half).map((x) => new THREE.Vector3(x, high(x), 0)));
    const b = new Build();
    b.add(mats.get('cloth', 0.4), new THREE.TubeGeometry(rope, 90, 0.045, 6), '#e8dcc0');
    prints.forEach((p, i) => {
      const x = (i - (n - 1) / 2) * o.gap + (o.shift ?? 0);
      const y = high(x);
      const h = o.w * RATIO;
      const tex = new THREE.CanvasTexture(p.canvas);
      // (the shader hands the colours on as they are)
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 4;
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(o.w, h, 6, 8).translate(0, -h / 2, 0),
        new THREE.ShaderMaterial({ name: 'Print', vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending, toneMapped: false, uniforms: { tPic: { value: tex }, uTime: { value: 0 }, uSeed: { value: i * 2.4 + o.z }, uWind: { value: 1 }, uLit: { value: 1 } } }),
      );
      mesh.position.set(x, y + 0.02, 0.03);
      mesh.rotation.z = Math.sin(i * 5.3) * 0.035;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.hung.push({ mesh, at: new THREE.Vector3(x, o.y + y - h / 2, o.z), w: o.w, snap: p.snap });
      // two pegs each
      for (const s of [-1, 1]) b.add(mats.get('wood', 0.8), box(0.1, 0.36, 0.13, 0.03), '#e0b070', [x + s * o.w * 0.36, y - 0.05, 0.05], [0, 0, s * 0.05]);
    });
    b.into(this.root);
    this.root.position.set(0, o.y, o.z);
    this.root.name = 'line';
  }

  /** How far up it has been pulled (0 = where it hangs). */
  set up(k: number) {
    this.root.position.y = this.o.y + k;
    this.root.visible = k < 26;
  }

  update(dt: number): void {
    this.t += dt;
    for (const h of this.hung) {
      const u = h.mesh.material.uniforms;
      u.uTime.value = this.t;
      u.uLit.value = this.lit;
    }
  }

  get textures(): THREE.Texture[] {
    return this.hung.map((h) => h.mesh.material.uniforms.tPic.value as THREE.Texture);
  }
}
