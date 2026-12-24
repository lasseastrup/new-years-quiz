import * as THREE from 'three';
import { NYTAAR_TEKST as T } from '../../content/nytaar.ts';
import { FONT_HEAD } from '../../engine/fonts.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cone, cyl, plate, star } from '../../figures/shapes.ts';
import { LIGHT } from '../../games/final/bulbs.ts';
import { box, Build, type Mats } from '../../games/worlds/kit.ts';
import { sheetOf } from '../../magi/print.ts';
import { RATIO } from '../gala/snaps.ts';
import { Drape } from './drape.ts';
import { heartPath, type Sheet } from './hang.ts';
import { pool } from './lake.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE PRIDE OF THE HOUSE: an easel out on the ice with a golden frame on it,
//  under a cloth. In it comes the picture the family likes best.
// ─────────────────────────────────────────────────────────────────────────────

/** The picture in it, and where its upper edge is. */
export const PRIDE = { w: 6.9, top: 9.3 };
const H = PRIDE.w * RATIO;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Red velvet with a word on it and a golden fringe. */
function secretCloth(): THREE.CanvasTexture {
  const [c, g] = sheetOf(1024, 1024);
  g.fillStyle = '#a3122f';
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i % 2 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.04)';
    g.fillRect(i * 205, 0, 205, 1024);
  }
  const gold = g.createLinearGradient(0, 0, 1024, 1024);
  gold.addColorStop(0, '#ffe9a8');
  gold.addColorStop(0.5, '#eaa838');
  gold.addColorStop(1, '#ffdf90');
  g.strokeStyle = g.fillStyle = gold;
  g.lineWidth = 18;
  g.strokeRect(46, 46, 932, 932);
  g.lineWidth = 5;
  g.strokeRect(72, 72, 880, 880);
  for (let x = 6; x < 1024; x += 15) g.fillRect(x, 984, 8, 40);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let px = 170;
  do g.font = `900 ${px}px ${FONT_HEAD}`;
  while (g.measureText(T.secret).width > 760 && (px -= 4) > 40);
  g.fillText(T.secret, 512, 470);
  g.font = `900 210px ${FONT_HEAD}`;
  g.fillText('?', 512, 700);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** What's in an empty frame. */
function nothing(): THREE.CanvasTexture {
  const [c, g] = sheetOf(512, Math.round(512 * RATIO));
  g.fillStyle = '#1a1230';
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = 'rgba(255,255,255,.12)';
  g.lineWidth = 6;
  g.setLineDash([22, 18]);
  g.strokeRect(38, 38, 436, c.height - 76);
  g.setLineDash([]);
  g.translate(256, 236);
  g.rotate(-0.08);
  g.fillStyle = '#ffe36b';
  g.fillRect(-118, -92, 236, 176);
  g.fillStyle = 'rgba(255,255,255,.5)';
  g.fillRect(-42, -108, 84, 30);
  g.fillStyle = '#3a2c10';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  T.empty.split('\n').forEach((s, i, all) => {
    g.font = `600 44px ${FONT_FUN}`;
    g.fillText(s, 0, (i - (all.length - 1) / 2) * 54, 214);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Pride {
  readonly root = new THREE.Group();
  readonly drape: Drape;
  /** Where the middle of the picture is, in the world. */
  readonly middle = new THREE.Vector3();
  private readonly sign: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly pen: CanvasRenderingContext2D;
  private readonly glory: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly tex: THREE.Texture[] = [];
  private jolt = 0;
  private spring = 0;
  private t = 0;
  /** The sun behind it (0–1). */
  shine = 0;
  private shineNow = 0;

  constructor(mats: Mats, env: THREE.Texture, x: number, z: number, turn: number) {
    const { root } = this;
    root.position.set(x, 0.05, z);
    root.rotation.y = turn;
    const gold = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.34, envMap: env, envMapIntensity: 0.5 });
    const wood = mats.get('wood', 1.1);
    const b = new Build();
    const mid = PRIDE.top - H / 2;
    // ── the easel ──
    for (const s of [-1, 1]) b.add(wood, box(0.36, 11.4, 0.36, 0.08), '#7d4a2a', [s * 2.7, 5.4, -0.72], [-0.07, 0, -s * 0.07]);
    b.add(wood, box(0.34, 10.6, 0.34, 0.08), '#6b3e22', [0, 4.9, -2.6], [0.33, 0, 0]);
    b.add(wood, box(8.4, 0.42, 0.95, 0.1), '#8a5432', [0, mid - H / 2 - 0.92, -0.2]);
    b.add(wood, box(5, 0.34, 0.34, 0.08), '#7d4a2a', [0, 1.5, -0.6]);
    // ── the frame: a wide moulding, a narrow one inside it, and a ball for every bit of the way ──
    const [w, h] = [PRIDE.w, H];
    for (const s of [-1, 1]) {
      b.add(gold, box(w + 1.9, 0.86, 0.5, 0.2), '#ffc552', [0, mid + s * (h / 2 + 0.5), 0]);
      b.add(gold, box(0.86, h + 1.9, 0.5, 0.2), '#ffc552', [s * (w / 2 + 0.5), mid, 0]);
      b.add(gold, box(w + 0.4, 0.24, 0.72, 0.1), '#ffdf94', [0, mid + s * (h / 2 + 0.1), 0]);
      b.add(gold, box(0.24, h + 0.4, 0.72, 0.1), '#ffdf94', [s * (w / 2 + 0.1), mid, 0]);
      for (let i = -5; i <= 5; i++) b.add(gold, ball(0.17, 12, 9), '#ffe9b4', [(i / 5) * (w / 2 + 0.1), mid + s * (h / 2 + 0.62), 0.28]);
      for (let i = -4; i <= 4; i++) b.add(gold, ball(0.17, 12, 9), '#ffe9b4', [s * (w / 2 + 0.62), mid + (i / 4) * (h / 2 - 0.1), 0.28]);
      for (const q of [-1, 1]) {
        b.add(gold, plate((g) => star(g, 0.78, 0.42, 5), 0.22, 0.07), '#ffd873', [s * (w / 2 + 0.52), mid + q * (h / 2 + 0.52), 0.42]);
        b.add(gold, ball(0.22, 14, 10), '#fff0c4', [s * (w / 2 + 0.52), mid + q * (h / 2 + 0.52), 0.62]);
      }
    }
    // ── the top: a star with rays ──
    const top = mid + h / 2 + 1;
    b.add(gold, plate((g) => star(g, 1.15, 0.52, 5), 0.3, 0.09), '#ffd873', [0, top + 0.75, 0.05]);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.add(gold, cone(0.17, 1.5 - i * 0.22, 8), '#ffc552', [s * (0.95 + i * 0.52), top + 0.34 - i * 0.05, 0], [0, 0, -s * (0.75 + i * 0.16)]);
    // ── lamps on the ice in front ──
    for (const s of [-1, 1]) {
      b.add(mats.get('gloss'), cyl(0.3, 0.42, 0.66, 16), '#2a2438', [s * 3.9, 0.42, 3.1], [-0.75, 0, 0]);
      b.add(mats.get('gloss'), box(0.9, 0.16, 0.7, 0.06), '#2a2438', [s * 3.9, 0.08, 3.1]);
    }
    b.into(root);
    enableShadows(root);

    const back = nothing();
    const board = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: back, roughness: 0.95, emissive: '#ffffff', emissiveMap: back, emissiveIntensity: 0.1 }));
    board.material.color.setScalar(0.5);
    board.position.set(0, mid, -0.05);
    root.add(board);

    // the plaque
    const [c, g] = sheetOf(1024, 200);
    this.pen = g;
    const brass = new THREE.CanvasTexture(c);
    brass.colorSpace = THREE.SRGBColorSpace;
    this.sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.25), new THREE.MeshBasicMaterial({ map: brass, color: new THREE.Color(0.72, 0.72, 0.72), fog: false }));
    this.sign.position.set(0, mid - H / 2 - 1.02, 0.42);
    root.add(this.sign);
    this.write(null);

    // a sun behind it, for when it has earned one
    this.glory = new THREE.Mesh(
      new THREE.PlaneGeometry(27, 27),
      new THREE.ShaderMaterial({
        name: 'Glory', transparent: true, depthWrite: false, ...LIGHT,
        uniforms: { uT: { value: 0 }, uK: { value: 0 } },
        vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `varying vec2 vP; uniform float uT; uniform float uK;
          void main() {
            float r = length(vP) / 13.5; float a = atan(vP.y, vP.x + 1e-5);
            float k = pow(0.5 + 0.5 * sin(a * 14.0 + uT * 0.5), 5.0) * 0.7 + pow(0.5 + 0.5 * sin(a * 9.0 - uT * 0.33), 6.0) * 0.5;
            float f = (1.0 - smoothstep(0.3, 1.0, r)) * uK;
            gl_FragColor = vec4(vec3(1.0, 0.62, 0.16), k * f * 0.5);
          }`,
      }),
    );
    this.glory.position.set(0, mid, -1.4);
    this.glory.visible = false;
    root.add(this.glory);

    const cloth = secretCloth();
    this.drape = new Drape(11.2, 9.9, 8.95, cloth, -(top + 0.16) + 0.02);
    this.drape.mesh.position.set(0, top + 0.16, 0.42);
    root.add(this.drape.mesh);
    const light = pool('#ffb765', 9, 0.34);
    light.position.set(0, 0.03, 1.6);
    root.add(light);
    this.tex.push(back, brass, cloth);
    root.updateMatrixWorld(true);
    this.middle.copy(root.localToWorld(V(0, mid, 0.2)));
    root.name = 'pride';
  }

  /** What the plaque says: the name of the prize, and how many hearts it got. */
  write(hearts: number | null): void {
    const { pen: g } = this;
    const l = g.createLinearGradient(0, 0, 1024, 200);
    l.addColorStop(0, '#fff0bd');
    l.addColorStop(0.4, '#e3a53c');
    l.addColorStop(0.7, '#ffe09a');
    l.addColorStop(1, '#c98b28');
    g.fillStyle = l;
    g.fillRect(0, 0, 1024, 200);
    g.strokeStyle = '#6b420e';
    g.lineWidth = 6;
    g.strokeRect(14, 14, 996, 172);
    g.fillStyle = '#3a2006';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    const text = `${T.photo} ${T.year}`;
    const say = hearts ? String(hearts) : '';
    g.font = `900 96px ${FONT_HEAD}`;
    const w = g.measureText(text).width;
    g.font = `700 88px ${FONT_FUN}`;
    const more = say ? 118 + g.measureText(say).width + 34 : 0;
    // (never so big that the ring on the Å is cut off)
    const k = Math.min(0.8, 940 / (w + more));
    g.save();
    g.translate(512, 110);
    g.scale(k, k);
    g.textAlign = 'left';
    g.font = `900 96px ${FONT_HEAD}`;
    let x = -(w + more) / 2;
    g.fillText(text, x, -2);
    x += w + 34;
    if (say) {
      heartPath(g, x + 48, 2, 46);
      g.fillStyle = '#d4123c';
      g.fill();
      g.fillStyle = '#3a2006';
      g.font = `700 88px ${FONT_FUN}`;
      g.fillText(say, x + 112, 0);
    }
    g.restore();
    (this.sign.material.map as THREE.Texture).needsUpdate = true;
  }

  /** Where the upper edge of the picture belongs (in the world), and which way it looks. */
  place(sheet: Sheet, out: THREE.Vector3): number {
    this.root.localToWorld(out.set(0, PRIDE.top, 0.12));
    return PRIDE.w / sheet.w;
  }

  /** Something has hit it. */
  bang(k = 1): void {
    this.spring -= 1.5 * k;
  }

  update(dt: number): void {
    this.t += dt;
    const n = Math.max(1, Math.ceil(dt * 120));
    for (let i = 0; i < n; i++) {
      this.spring += (-this.jolt * 220 - this.spring * 7) * (dt / n);
      this.jolt += this.spring * (dt / n);
    }
    this.root.rotation.x = this.jolt * 0.55;
    this.drape.update(dt);
    this.shineNow += (this.shine - this.shineNow) * (1 - Math.exp(-dt * 3));
    this.glory.visible = this.shineNow > 0.01;
    this.glory.material.uniforms.uT.value = this.t;
    this.glory.material.uniforms.uK.value = this.shineNow;
  }

  dispose(): void {
    for (const t of this.tex) t.dispose();
  }
}
