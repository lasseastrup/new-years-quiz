import * as THREE from 'three';
import { surface } from '../../engine/gfx/surface.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cone, cyl, pill, plate, ring, star, taper, turned, type V3 } from '../../figures/shapes.ts';
import { Rng, canvasTex } from '../kit.ts';
import { Build, box, fade, type Mats } from '../worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Everything that stands on the stage in Lynduellen: the big sign that flips
//  over, a western town of cardboard boxes, two jetties with springboards, the
//  launch pads on the Moon – and what they throw at each other.
// ─────────────────────────────────────────────────────────────────────────────

export type DuelPlace = 'stue' | 'hav' | 'maane';

// ═════════════════════════════ the sign ═════════════════════════════

export interface SignText {
  text?: string;
  /** Smaller, underneath. */
  sub?: string;
  emoji?: string;
  /** 0 = up, 1 = right, 2 = down, 3 = left. */
  arrow?: number;
  ink?: string;
}
/** What the light bulbs around it do. */
export type SignMode = 'calm' | 'chase' | 'beat' | 'alarm' | 'off';

/** `light`: how much of the light it gives back – paper that is too bright glows, and eats the letters. */
const SIGN: Record<DuelPlace, { paper: string; line: string; inks: string[]; glow: number; light: number; bulbs: [string, string] }> = {
  stue: { paper: '#fff3da', line: '#b9793e', inks: ['#b3101f', '#0f4a96', '#1a0d08', '#0c5a2c', '#8a1577'], glow: 0.2, light: 0.5, bulbs: ['#ffcf73', '#ff7a4a'] },
  hav: { paper: '#f6e8c9', line: '#c0503a', inks: ['#0b2b4c', '#a11d16', '#07544c', '#1a0d08'], glow: 0.2, light: 0.55, bulbs: ['#fff0b8', '#ffb04a'] },
  maane: { paper: '#060916', line: '#2b3f78', inks: ['#7df6ff', '#ff7be0', '#fff27a', '#8dffa8'], glow: 1.7, light: 1, bulbs: ['#ff56dc', '#4fe0ff'] },
};
const FW = 8;
const FH = 3.2;
const PX = 1024;
const PY = Math.round((PX * FH) / FW);

export class Sign {
  /** Stands on the ground, facing the camera. */
  readonly root = new THREE.Group();
  mode: SignMode = 'calm';
  private readonly board = new THREE.Group();
  private readonly flap = new THREE.Group();
  private readonly tex: THREE.CanvasTexture[] = [];
  private readonly pens: CanvasRenderingContext2D[] = [];
  private readonly skins: THREE.MeshStandardMaterial[] = [];
  private readonly bulbs: THREE.InstancedMesh;
  private readonly col = new THREE.Color();
  private readonly on = [new THREE.Color(), new THREE.Color()];
  private readonly n: number;
  private side = 0;
  private a = 0;
  private v = 0;
  private sway = 0;
  private swayV = 0;
  private t = 0;
  private look: (typeof SIGN)[DuelPlace];

  constructor(
    private readonly place: DuelPlace,
    mats: Mats,
  ) {
    this.look = SIGN[place];
    const b = new Build();
    const cy = 2.42;
    this.board.position.y = cy;
    this.root.add(this.board);
    this.board.add(this.flap);
    for (const s of [0, 1]) {
      const c = document.createElement('canvas');
      c.width = PX;
      c.height = PY;
      this.pens.push(c.getContext('2d')!);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      this.tex.push(t);
      const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: this.look.glow, roughness: 0.9, envMapIntensity: 0.6 });
      m.color.setScalar(this.look.light);
      this.skins.push(m);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH), m);
      p.position.z = s ? -0.075 : 0.075;
      p.rotation.x = s ? Math.PI : 0;
      this.flap.add(p);
    }
    b.add(mats.get('matte'), box(FW + 0.08, FH + 0.08, 0.13, 0.05), this.look.line);
    b.into(this.flap);
    this.frame(place, mats, cy);

    // light bulbs all the way round
    const at: V3[] = [];
    const [w, h] = [FW / 2 + 0.33, FH / 2 + 0.33];
    const nx = 14;
    const ny = 6;
    for (let i = 0; i < nx; i++) at.push([-w + ((i + 0.5) / nx) * 2 * w, h, 0.34]);
    for (let i = 0; i < ny; i++) at.push([w, h - ((i + 0.5) / ny) * 2 * h, 0.34]);
    for (let i = 0; i < nx; i++) at.push([w - ((i + 0.5) / nx) * 2 * w, -h, 0.34]);
    for (let i = 0; i < ny; i++) at.push([-w, -h + ((i + 0.5) / ny) * 2 * h, 0.34]);
    this.n = at.length;
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.135, 14, 10), new THREE.MeshBasicMaterial({ toneMapped: false }), this.n);
    const m = new THREE.Matrix4();
    at.forEach((p, i) => {
      this.bulbs.setMatrixAt(i, m.makeTranslation(...p));
      this.bulbs.setColorAt(i, this.col.set('#ffffff'));
    });
    this.bulbs.userData.noShadow = true;
    this.bulbs.frustumCulled = false;
    this.board.add(this.bulbs);
    this.on[0].set(this.look.bulbs[0]);
    this.on[1].set(this.look.bulbs[1]);
    this.draw(0, {});
    this.draw(1, {});
  }

  private frame(place: DuelPlace, mats: Mats, cy: number): void {
    const f = new Build();
    const p = new Build();
    const [w, h] = [FW / 2 + 0.33, FH / 2 + 0.33];
    if (place === 'stue') {
      const wood = mats.get('varnish', 1.4);
      const paint = fade('#5d2c12', '#a55c2a', -2, 2.2);
      for (const s of [-1, 1]) {
        f.add(wood, box(w * 2 + 0.75, 0.62, 0.5, 0.18), paint, [0, s * h, 0]);
        f.add(wood, box(0.62, h * 2 + 0.2, 0.46, 0.18), paint, [s * w, 0, -0.01]);
        for (const u of [-1, 1]) f.add(mats.get('gold'), plate((o) => star(o, 0.3), 0.1, 0.03), '#ffd15c', [s * w, u * h, 0.3], [0, 0, 0.2 * s]);
      }
      // it hangs between two pencils, the size of flagpoles
      const cols = ['#e8b21c', '#d8433b'];
      for (const [i, s] of [-1, 1].entries()) {
        const x = s * 5.05;
        p.add(mats.get('varnish', 1), cyl(0.33, 0.33, 5.1, 6), (px, _y, _z, o) => void o.set(cols[i]).multiplyScalar(px > x ? 1 : 0.86), [x, 2.75, -0.35], [0, 0.3, s * 0.02]);
        p.add(mats.get('metal'), cyl(0.36, 0.36, 0.42, 26), '#e9e4d6', [x, 0.42, -0.35]);
        p.add(mats.get('matte'), cyl(0.36, 0.34, 0.4, 26), '#f08fa0', [x, 0.12, -0.35]);
        p.add(mats.get('wood', 0.6), cone(0.33, 0.72, 6), '#e6c08d', [x - s * 0.06, 5.66, -0.35], [0, 0.3, s * 0.02]);
        p.add(mats.get('gloss'), cone(0.12, 0.27, 12), '#2a2a33', [x - s * 0.065, 5.92, -0.35], [0, 0, s * 0.02]);
      }
      // two strings, each with a knot
      for (const s of [-1, 1]) {
        p.add(mats.get('cloth', 0.4), taper([[s * 5.02, 5.05, -0.35], [s * 4.6, 4.75, -0.2], [s * 3.9, cy + h + 0.2, 0]], [0.055, 0.055, 0.055], 8, 14), '#f3e7cf');
        p.add(mats.get('cloth', 0.4), ring(0.36, 0.06, 26, 8), '#f3e7cf', [s * 5.03, 5.02, -0.35], [Math.PI / 2 - 0.15, 0, 0]);
      }
    } else if (place === 'hav') {
      const wood = mats.get('bark', 1.2, { tint: 0.5, bump: 0.7 });
      const pale = fade('#8f7556', '#d3bd97', -2, 2.4);
      for (const s of [-1, 1]) {
        f.add(wood, taper([[-w - 0.75, s * h + 0.06, 0], [0, s * h - 0.05, 0.03], [w + 0.7, s * h + 0.03, 0]], [0.24, 0.29, 0.22], 14, 20), pale);
        f.add(wood, taper([[s * w, -h - 0.5, 0.02], [s * w + 0.05, 0, 0], [s * w, h + 0.55, 0.02]], [0.25, 0.27, 0.21], 14, 16), pale);
        for (const u of [-1, 1]) for (let i = 0; i < 4; i++) f.add(mats.get('cloth', 0.4), ring(0.3 + i * 0.012, 0.065, 22, 8), '#f1e3c4', [s * w, u * h - 0.12 + i * 0.09, 0], [Math.PI / 2 + 0.35 * (i % 2 ? 1 : -1), 0, 0]);
      }
      // a lifebuoy on one corner, a starfish on another
      const buoy = (a: number) => (((a / (Math.PI * 2)) * 8 + 16.25) % 2 < 1 ? '#ef3b2d' : '#fff8ec');
      f.add(mats.get('gloss'), ring(0.6, 0.2, 40, 16), (x, y, _z, o) => void o.set(buoy(Math.atan2(y + h, x - w))), [w, -h, 0.42], [0, 0, 0.2]);
      f.add(mats.get('sugar', 0.5), plate((o) => star(o, 0.55, 0.36), 0.1, 0.09), '#ff8a4c', [-w - 0.02, h + 0.02, 0.38], [0, 0, 0.25]);
      // masts with a pennant each, standing on a raft on barrels
      for (const [i, s] of [-1, 1].entries()) {
        p.add(mats.get('wood', 1), cyl(0.15, 0.11, 6.4, 14), pale, [s * (w + 0.02), 3.1, -0.34]);
        p.add(mats.get('gold'), ball(0.17, 16, 12), '#ffd15c', [s * (w + 0.02), 6.36, -0.34]);
        p.add(mats.get('cloth', 0.5), plate((o) => { o.moveTo(0, 0.32); o.lineTo(s * -1.35, 0.02); o.lineTo(0, -0.32); o.lineTo(0, 0.32); }, 0.03, 0), i ? '#3d8bff' : '#ff9f1c', [s * (w + 0.02) - s * 0.1, 5.86, -0.34]);
      }
      for (let i = 0; i < 9; i++) p.add(mats.get('wood', 1.1), box(1.22, 0.17, 3.4, 0.05), (x, _y, _z, o) => void o.set('#b28d5e').multiplyScalar(0.84 + 0.26 * Math.abs(Math.sin(Math.round(x / 1.25) * 7.3))), [(i - 4) * 1.25, 0.2 + (i % 2) * 0.015, -0.1]);
      for (const z of [-1.1, 0.9]) p.add(mats.get('wood', 1.1), box(11, 0.2, 0.32, 0.06), '#8a6a43', [0, 0.02, z]);
      for (const x of [-4.4, -1.5, 1.5, 4.4]) {
        p.add(mats.get('wood', 0.8), turned([[0, -1.5], [0.44, -1.5], [0.58, -0.8], [0.63, 0], [0.58, 0.8], [0.44, 1.5], [0, 1.5]], 26), '#8b4a2b', [x, -0.42, -0.1], [Math.PI / 2, 0, 0]);
        for (const z of [-0.95, 0.95]) p.add(mats.get('metal'), ring(0.6, 0.05, 30, 8), '#6b6f78', [x, -0.42, z - 0.1]);
      }
    } else {
      const white = mats.get('gloss');
      const hazard = (x: number, y: number, _z: number, o: THREE.Color) => void o.set((((x + y) / 0.42) % 2 + 2) % 2 < 1 ? '#ffcb2e' : '#1a1b22');
      for (const s of [-1, 1]) {
        f.add(white, box(w * 2 + 0.75, 0.6, 0.5, 0.1), hazard, [0, s * h, 0]);
        f.add(white, box(0.6, h * 2 + 0.2, 0.46, 0.1), '#dfe6f4', [s * w, 0, -0.01]);
        for (const u of [-1, 1]) f.add(mats.get('metal'), cyl(0.16, 0.16, 0.12, 6), '#c7cedd', [s * w, u * h, 0.3], [Math.PI / 2, 0, 0]);
      }
      for (const s of [-1, 1]) {
        const x = s * (w + 0.05);
        // a lattice tower with a red lamp on top
        for (const [dx, dz] of [[-0.24, -0.55], [0.24, -0.55], [0, -0.16]]) p.add(mats.get('metal'), cyl(0.05, 0.05, 6.1, 8), '#cfd6e4', [x + dx, 3.05, dz]);
        for (let i = 0; i < 9; i++) {
          p.add(mats.get('metal'), cyl(0.03, 0.03, 0.72, 6), '#aab3c6', [x, 0.4 + i * 0.68, -0.55], [0, 0, i % 2 ? 0.75 : -0.75]);
          p.add(mats.get('metal'), cyl(0.03, 0.03, 0.62, 6), '#aab3c6', [x + 0.12 * (i % 2 ? 1 : -1), 0.4 + i * 0.68, -0.36], [i % 2 ? 0.7 : -0.7, 0, 0]);
        }
        p.add(mats.get('glow'), ball(0.2, 16, 12), (_x, _y, _z, o) => void o.set('#ff2a3c').multiplyScalar(3), [x, 6.3, -0.4]);
        p.add(mats.get('metal'), cyl(0.95, 0.8, 0.22, 28), '#9aa4ba', [x, 0.1, -0.4]);
        p.add(white, ring(0.9, 0.09, 36, 8), hazard, [x, 0.2, -0.4], [Math.PI / 2, 0, 0]);
      }
    }
    f.into(this.board);
    p.into(this.root);
  }

  /** Turn the flap over: something new to read. */
  show(o: SignText): void {
    this.side ^= 1;
    this.draw(this.side, o);
    // it can be read from the first picture, and rattles into place
    this.a = -0.85;
    this.v = 0;
    this.swayV += 0.5;
  }
  /** Somebody or something hit it. */
  bump(k = 1): void {
    this.swayV += 1.6 * k;
  }

  private draw(side: number, o: SignText): void {
    const g = this.pens[side];
    const L = this.look;
    g.save();
    g.fillStyle = L.paper;
    g.fillRect(0, 0, PX, PY);
    if (this.place === 'maane') {
      g.fillStyle = 'rgba(90,130,255,0.10)';
      for (let y = 0; y < PY; y += 8) g.fillRect(0, y, PX, 3);
    } else {
      // fibres in the paper, or the seams of a sail
      g.strokeStyle = this.place === 'hav' ? 'rgba(120,80,40,0.16)' : 'rgba(150,95,40,0.10)';
      g.lineWidth = 2;
      for (let i = 0; i < (this.place === 'hav' ? 8 : 60); i++) {
        g.beginPath();
        if (this.place === 'hav') {
          g.moveTo((i + 0.5) * 128, 0);
          g.lineTo((i + 0.5) * 128 + 6, PY);
        } else {
          const [x, y] = [(i * 397) % PX, (i * 211) % PY];
          g.moveTo(x, y);
          g.quadraticCurveTo(x + 20, y + ((i * 7) % 17) - 8, x + 46, y + 3);
        }
        g.stroke();
      }
    }
    g.strokeStyle = L.line;
    g.lineWidth = 9;
    g.strokeRect(20, 20, PX - 40, PY - 40);
    g.lineWidth = 3;
    g.strokeRect(34, 34, PX - 68, PY - 68);
    const ink = o.ink ?? L.inks[Math.floor(Math.random() * L.inks.length)];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (this.place === 'maane') {
      g.shadowColor = ink;
      g.shadowBlur = 34;
    }
    const low = o.sub ? -46 : 0;
    if (o.emoji) {
      g.shadowBlur = 0;
      g.fillStyle = '#000000';
      g.font = `${o.sub ? 240 : 300}px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      g.fillText(o.emoji, PX / 2, PY / 2 + 18 + low);
    } else if (o.arrow !== undefined) {
      g.translate(PX / 2, PY / 2 + low * 0.6);
      g.rotate((o.arrow * Math.PI) / 2);
      const s = o.arrow % 2 ? 1.15 : o.sub ? 0.76 : 1;
      g.scale(s, s);
      g.fillStyle = ink;
      g.strokeStyle = this.place === 'maane' ? '#ffffff' : '#23140f';
      g.lineWidth = 14;
      g.lineJoin = 'round';
      g.beginPath();
      for (const [x, y] of [[0, -158], [138, -14], [62, -14], [62, 158], [-62, 158], [-62, -14], [-138, -14]]) g.lineTo(x, y);
      g.closePath();
      g.stroke();
      g.fill();
      g.setTransform(1, 0, 0, 1, 0, 0);
    } else if (o.text) {
      let px = o.sub ? 245 : 370;
      g.font = `700 ${px}px ${FONT_FUN}`;
      const w = g.measureText(o.text).width;
      if (w > PX - 120) {
        px *= (PX - 120) / w;
        g.font = `700 ${px}px ${FONT_FUN}`;
      }
      g.fillStyle = ink;
      g.fillText(o.text, PX / 2, PY / 2 + px * 0.05 + low);
    }
    if (o.sub) {
      g.font = `700 76px ${FONT_FUN}`;
      g.fillStyle = ink;
      g.fillText(o.sub, PX / 2, PY - 92);
    }
    g.restore();
    this.tex[side].needsUpdate = true;
  }

  /** Lights on (1) or off (0). */
  light(k: number): void {
    for (const m of this.skins) {
      m.emissiveIntensity = this.look.glow * k;
      m.color.setScalar(this.look.light * (0.08 + 0.92 * k));
    }
  }

  update(dt: number, beat: number): void {
    this.t += dt;
    const h = Math.min(dt, 0.033);
    this.v += (-this.a * 520 - this.v * 25) * h;
    this.a += this.v * h;
    this.flap.rotation.x = this.side * Math.PI + this.a;
    this.swayV += (-this.sway * 26 - this.swayV * 1.9) * h;
    this.sway += this.swayV * h;
    this.board.rotation.x = this.sway * 0.09;
    const c = this.col;
    for (let i = 0; i < this.n; i++) {
      let k = 0.6;
      let tone = 0;
      if (this.mode === 'calm') k = 0.75 + 0.2 * Math.sin(this.t * 2 + i * 0.7);
      // (light that wanders from bulb to bulb: nothing here goes on and off at once)
      else if (this.mode === 'chase') k = 0.5 + 2 * Math.max(0, Math.cos((this.t * 1.1 - i / 6) * Math.PI * 2)) ** 3;
      else if (this.mode === 'beat') {
        tone = i % 2;
        k = 0.8 + 1.5 * beat * (i % 2 ? 1 : 0.6);
      } else if (this.mode === 'alarm') {
        tone = i % 2;
        k = 1.7 + 1.3 * Math.sin(this.t * 7 + i * Math.PI);
      } else k = 0.03;
      c.copy(this.on[tone]).multiplyScalar(k);
      this.bulbs.setColorAt(i, c);
    }
    this.bulbs.instanceColor!.needsUpdate = true;
  }
}

// ═════════════════════════════ Stuen: a town of cardboard ═════════════════════════════

const PEN = '#2b1a14';

/** A line drawn by hand with a thick felt pen. */
function scrawl(g: CanvasRenderingContext2D, pts: [number, number][], w = 7, color = PEN): void {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  pts.forEach(([x, y], i) => {
    const [jx, jy] = [Math.sin(x * 1.7 + y) * 2.2, Math.cos(y * 1.3 + x * 0.7) * 2.2];
    if (i === 0) g.moveTo(x + jx, y + jy);
    else {
      const [px, py] = pts[i - 1];
      g.quadraticCurveTo((px + x) / 2 + jy * 2, (py + y) / 2 + jx * 2, x + jx, y + jy);
    }
  });
  g.stroke();
}
const rect = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y - 2]];

function cardboard(g: CanvasRenderingContext2D, w: number, h: number, seed: number): void {
  const rng = new Rng(seed);
  g.fillStyle = '#c3925c';
  g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 6) {
    g.fillStyle = `rgba(90,55,20,${0.05 + rng.next() * 0.05})`;
    g.fillRect(x, 0, 2, h);
  }
  for (let i = 0; i < 26; i++) {
    g.fillStyle = rng.next() < 0.5 ? 'rgba(255,225,170,0.07)' : 'rgba(80,45,15,0.07)';
    g.beginPath();
    g.ellipse(rng.range(0, w), rng.range(0, h), rng.range(20, 90), rng.range(10, 40), rng.range(0, 3), 0, 7);
    g.fill();
  }
}

/** The front of one house, drawn by a child with too many felt pens. */
function facade(name: string, color: string, seed: number, doors: 'swing' | 'door' | 'bars'): THREE.CanvasTexture {
  return canvasTex(512, 640, (g, w, h) => {
    cardboard(g, w, h, seed);
    // the painted planks
    g.fillStyle = color;
    g.globalAlpha = 0.8;
    g.fillRect(22, 22, w - 44, 150);
    g.globalAlpha = 1;
    scrawl(g, rect(22, 22, w - 44, 150), 9);
    g.font = `700 ${name.length > 6 ? 88 : 112}px ${FONT_FUN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 18;
    g.strokeStyle = PEN;
    g.lineJoin = 'round';
    g.strokeText(name, w / 2, 102);
    g.fillStyle = '#fff3d6';
    g.fillText(name, w / 2, 102);
    for (let y = 200; y < h; y += 47) scrawl(g, [[14, y], [w / 2, y + 2], [w - 14, y - 1]], 3, 'rgba(60,32,16,0.45)');
    const win = (x: number, y: number, s: number) => {
      g.fillStyle = '#ffe9a0';
      g.fillRect(x, y, s, s);
      g.fillStyle = '#e25563';
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + s * 0.4, y + s * 0.4, x, y + s * 0.8);
      g.moveTo(x + s, y);
      g.quadraticCurveTo(x + s * 0.6, y + s * 0.4, x + s, y + s * 0.8);
      g.fill();
      scrawl(g, rect(x, y, s, s), 7);
      scrawl(g, [[x + s / 2, y], [x + s / 2, y + s]], 5);
      scrawl(g, [[x, y + s / 2], [x + s, y + s / 2]], 5);
    };
    win(52, 226, 104);
    win(w - 156, 226, 104);
    if (doors === 'bars') {
      g.fillStyle = '#3a2b26';
      g.fillRect(180, 380, 152, 250);
      for (let i = 0; i < 6; i++) scrawl(g, [[194 + i * 25, 384], [194 + i * 25, 630]], 8, '#b9b4ae');
      scrawl(g, rect(180, 380, 152, 254), 9);
      // somebody is in there
      for (const x of [232, 282]) {
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.ellipse(x, 470, 15, 19, 0, 0, 7);
        g.fill();
        g.fillStyle = PEN;
        g.beginPath();
        g.arc(x + 4, 474, 7, 0, 7);
        g.fill();
      }
    } else {
      g.fillStyle = doors === 'swing' ? '#5a3a22' : '#2f7a72';
      g.fillRect(176, 372, 160, 262);
      scrawl(g, rect(176, 372, 160, 266), 9);
      if (doors === 'swing') {
        for (const s of [0, 1]) {
          g.fillStyle = '#d9a05a';
          g.fillRect(180 + s * 78, 440, 74, 130);
          scrawl(g, rect(180 + s * 78, 440, 74, 130), 6);
          for (let y = 462; y < 566; y += 20) scrawl(g, [[190 + s * 78, y], [244 + s * 78, y]], 4);
        }
      } else {
        g.fillStyle = '#ffd34e';
        g.beginPath();
        g.arc(312, 506, 11, 0, 7);
        g.fill();
        scrawl(g, rect(198, 396, 116, 92), 5);
        g.fillStyle = '#ffe9a0';
        g.fillRect(200, 398, 112, 88);
      }
    }
    // a strip of tape that holds it together
    g.save();
    g.translate(w - 60, h - 150);
    g.rotate(0.24);
    g.fillStyle = 'rgba(240,226,180,0.55)';
    g.fillRect(-120, -24, 240, 48);
    g.restore();
  });
}

/** Houses on both sides of the street. */
export function town(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const card = mats.get('plaster', 1.2, { tint: 0.35, bump: 0.2 });
  const list: [string, string, number, number, number, number, 'swing' | 'door' | 'bars'][] = [
    ['SALOON', '#c8433c', -9.6, -4.9, 0.42, 1.06, 'swing'],
    ['SHERIF', '#3a6fb0', 9.7, -4.9, -0.42, 1.02, 'bars'],
    ['BANK', '#3f8f5b', -14.6, -9.4, 0.62, 1.2, 'door'],
    ['KIOSK', '#d98f2b', 14.8, -9.6, -0.62, 1.15, 'door'],
  ];
  const wall = (_x: number, y: number, _z: number, o: THREE.Color) => void o.set('#b58450').multiplyScalar(0.8 + 0.22 * THREE.MathUtils.smoothstep(y, 0, 4));
  list.forEach(([name, color, x, z, rot, s, doors], i) => {
    const h = new THREE.Group();
    const b = new Build();
    const [w, tall, deep] = [4.3, 5.4, 2.4];
    // the front is higher than the house behind it, as it should be in a western
    b.add(card, box(w, tall, 0.16, 0.03), wall, [0, tall / 2, 0]);
    b.add(card, box(0.14, 3.9, deep, 0.03), wall, [-w / 2 + 0.16, 1.95, -deep / 2]);
    b.add(card, box(0.14, 3.9, deep, 0.03), wall, [w / 2 - 0.16, 1.95, -deep / 2]);
    b.add(card, box(w - 0.1, 0.12, deep + 0.2, 0.03), '#caa06b', [0, 3.95, -deep / 2], [-0.1, 0, 0]);
    // ears on top: the flaps of the box
    b.add(card, box(1.25, 0.62, 0.12, 0.03), wall, [-0.02, tall + 0.24, -0.02], [-0.16, 0, 0.03]);
    // a porch on ice-lolly sticks
    b.add(card, box(w + 0.2, 0.1, 1.3, 0.03), '#d0a570', [0, 3.52, 0.6], [0.16, 0, 0]);
    for (const u of [-1, 1]) b.add(mats.get('wood', 0.7), box(0.34, 3.4, 0.09, 0.045), '#ecc998', [u * (w / 2 - 0.1), 1.68, 1.12], [0, 0.1 * u, 0]);
    b.into(h);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, tall - 0.04), mats.dress(new THREE.MeshStandardMaterial({ map: facade(name, color, 11 + i * 7, doors), roughness: 0.92 }), { grain: 'plaster', size: 1, bump: 0.18, tint: 0.1 }));
    front.position.set(0, tall / 2, 0.09);
    h.add(front);
    h.position.set(x, 0, z);
    h.rotation.y = rot;
    h.scale.setScalar(s);
    g.add(h);
  });
  // two knitted cactuses
  for (const [x, z, s, r] of [[-12.9, -2.6, 1, 0.4], [13.3, -3.1, 1.15, -0.7]]) g.add(cactus(mats, x, z, s, r));
  return g;
}

function cactus(mats: Mats, x: number, z: number, s: number, rot: number): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const knit = mats.get('knit', 0.8);
  const green = (px: number, y: number, pz: number, o: THREE.Color) => void o.set('#3f9a5a').multiplyScalar(0.82 + 0.3 * Math.pow(0.5 + 0.5 * Math.sin(Math.atan2(pz, px) * 9), 2) * (y > 0.5 ? 1 : 0.8));
  b.add(mats.get('matte'), turned([[0, 0], [0.62, 0], [0.78, 0.95], [0.9, 0.97], [0.92, 1.25], [0.78, 1.27], [0.7, 1.1], [0, 1.08]], 34), '#c86b43');
  b.add(knit, pill(0.52, 2.1, 26), green, [0, 2.45, 0]);
  for (const [u, y, h] of [[-1, 2.35, 0.95], [1, 1.95, 1.25]]) {
    b.add(knit, taper([[u * 0.4, y, 0], [u * 0.95, y + 0.02, 0], [u * 1.08, y + 0.4, 0], [u * 1.06, y + h, 0]], [0.25, 0.27, 0.27, 0.24], 16, 20), green);
    b.add(knit, ball(0.245, 18, 14), green, [u * 1.06, y + h, 0]);
  }
  // white stitches for spines
  const rng = new Rng(5);
  for (let i = 0; i < 40; i++) {
    const [a, y] = [rng.range(0, 6.28), rng.range(1.5, 3.9)];
    b.add(mats.get('cloth', 0.4), cyl(0.014, 0.014, 0.17, 4), '#fff7e6', [Math.sin(a) * 0.55, y, Math.cos(a) * 0.55], [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)]);
  }
  // it's New Year's Eve for cactuses too
  b.add(mats.get('gloss'), cone(0.3, 0.75, 26), (_x, y, _z, o) => void o.set(Math.floor(y * 7) % 2 ? '#ff4d6d' : '#ffd23f'), [0.05, 4.32, 0], [0, 0, -0.12]);
  b.add(mats.get('cloth', 0.5), ball(0.11, 12, 10), '#ffffff', [0.1, 4.7, 0]);
  b.into(g);
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  g.scale.setScalar(s);
  return g;
}

/** The street: brown wrapping paper, with hoof prints, wheel tracks and two crosses to stand on. */
export function street(marks: number): THREE.Mesh {
  const W = 24;
  const D = 8.6;
  const S = 82;
  const map = canvasTex(W * S, D * S, (g, w, h) => {
    const rng = new Rng(4);
    // torn edges
    g.beginPath();
    for (let i = 0; i <= 90; i++) g.lineTo((i / 90) * w, 14 + rng.next() * 16);
    for (let i = 0; i <= 34; i++) g.lineTo(w - 14 - rng.next() * 16, (i / 34) * h);
    for (let i = 90; i >= 0; i--) g.lineTo((i / 90) * w, h - 14 - rng.next() * 16);
    for (let i = 34; i >= 0; i--) g.lineTo(14 + rng.next() * 16, (i / 34) * h);
    g.closePath();
    g.clip();
    g.fillStyle = '#b8864f';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 380; i++) {
      g.strokeStyle = rng.next() < 0.5 ? 'rgba(255,220,160,0.10)' : 'rgba(70,38,10,0.10)';
      g.lineWidth = rng.range(1, 3);
      const [x, y] = [rng.range(0, w), rng.range(0, h)];
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + rng.range(-90, 90), y + rng.range(-14, 14));
      g.stroke();
    }
    // creases from when it was folded
    for (const x of [w * 0.25, w * 0.5, w * 0.75]) {
      g.fillStyle = 'rgba(255,225,170,0.22)';
      g.fillRect(x, 0, 3, h);
      g.fillStyle = 'rgba(60,30,8,0.22)';
      g.fillRect(x + 3, 0, 3, h);
    }
    // wheel tracks and hoof prints
    for (const y of [h * 0.7, h * 0.86]) for (let x = 20; x < w; x += 44) scrawl(g, [[x, y + Math.sin(x * 0.005) * 22], [x + 24, y + Math.sin((x + 24) * 0.005) * 22]], 7, 'rgba(70,38,14,0.5)');
    for (let i = 0; i < 26; i++) {
      const [x, y] = [40 + i * 76, h * (i % 2 ? 0.2 : 0.29) + Math.sin(i) * 9];
      g.strokeStyle = 'rgba(70,38,14,0.55)';
      g.lineWidth = 9;
      g.beginPath();
      g.arc(x, y, 14, 0.7, 5.6);
      g.stroke();
    }
    // "stand here"
    for (const [u, c] of [[-1, '#e07a10'], [1, '#2a6fd0']] as const) {
      const [x, y] = [w / 2 + u * marks * S, h / 2 + 0.25 * S];
      g.strokeStyle = c;
      g.lineWidth = 15;
      g.beginPath();
      g.ellipse(x, y, 100, 92, 0, 0, 7);
      g.stroke();
      scrawl(g, [[x - 52, y - 46], [x + 50, y + 48]], 17, c);
      scrawl(g, [[x + 50, y - 48], [x - 52, y + 46]], 17, c);
    }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), surface(new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.94, polygonOffset: true, polygonOffsetFactor: -2 }), { grain: 'plaster', size: 0.8, bump: 0.35, tint: 0.12 }));
  m.position.set(0, 0.035, 0.25);
  m.userData.noCast = true;
  m.receiveShadow = true;
  return m;
}

/** A tumbleweed: somebody's ball of yarn. */
export function yarn(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const cloth = mats.get('cloth', 0.35, { bump: 1.6 });
  const rng = new Rng(9);
  const cols = ['#d8344a', '#e4506a', '#b92238'];
  b.add(cloth, ball(0.82, 28, 20), '#a51c30');
  for (let k = 0; k < 7; k++) {
    const rot: V3 = [rng.range(0, 3.1), rng.range(0, 3.1), rng.range(0, 3.1)];
    for (let i = -3; i <= 3; i++) {
      const u = i * 0.155;
      const n = new THREE.Vector3(0, 0, u).applyEuler(new THREE.Euler(...rot));
      b.add(cloth, ring(Math.sqrt(0.82 - u * u), 0.055, 34, 6), cols[(k + i + 7) % 3], [n.x, n.y, n.z], rot);
    }
  }
  b.into(g);
  return g;
}

/** What comes by on the water in the middle of the tension: a rubber duck with a party hat. */
export function rubberDuck(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const y = mats.get('jelly', 1, { rimK: 0.5, wrap: 0.1 });
  b.add(y, ball(0.95, 34, 24), '#ffd021', [0, 0.45, 0], [0, 0, 0], [1.2, 0.78, 0.95]);
  b.add(y, taper([[-0.8, 0.6, 0], [-1.12, 0.95, 0], [-1.3, 1.28, 0]], [0.42, 0.28, 0.06], 18, 14), '#ffd021');
  b.add(y, ball(0.6, 30, 22), '#ffd021', [0.62, 1.42, 0]);
  b.add(mats.get('gloss'), ball(0.24, 20, 14), '#ff7a1a', [1.2, 1.32, 0], [0, 0, 0], [1.25, 0.5, 1]);
  for (const s of [-1, 1]) {
    b.add(mats.get('gloss'), ball(0.1, 14, 10), '#15131c', [1.02, 1.6, s * 0.34]);
    b.add(y, ball(0.5, 20, 14), '#ffc20a', [-0.15, 0.6, s * 0.78], [0, s * 0.25, 0.25], [1.15, 0.62, 0.35]);
  }
  b.add(mats.get('gloss'), cone(0.3, 0.8, 28), (_x, py, _z, o) => void o.set(Math.floor(py * 6) % 2 ? '#ff4d8d' : '#46e0ff'), [0.55, 2.28, 0], [0, 0, 0.1]);
  b.add(mats.get('cloth', 0.4), ball(0.12, 12, 10), '#ffffff', [0.5, 2.7, 0]);
  b.into(g);
  return g;
}

/** … and on the Moon: an old satellite that nobody has told to go home. */
export function sputnik(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('metal', 0.8), ball(0.72, 36, 26), '#dfe6f2');
  b.add(mats.get('metal'), ring(0.73, 0.05, 44, 8), '#aeb8cc', [0, 0, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 6; i++) b.add(mats.get('gloss'), cyl(0.05, 0.05, 0.05, 8), '#6b7488', [Math.sin(i * 1.047) * 0.72, 0.18, Math.cos(i * 1.047) * 0.72], [Math.PI / 2, i * 1.047, 0]);
  for (const [x, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    b.add(mats.get('metal'), taper([[x * 0.35, 0.45, z * 0.35], [x * 0.9, 0.05, z * 0.9], [x * 1.5, -0.75, z * 1.5]], [0.035, 0.03, 0.02], 8, 12), '#f0f4fb');
    b.add(mats.get('gloss'), ball(0.07, 10, 8), '#ff4d5c', [x * 1.5, -0.75, z * 1.5]);
  }
  // it's still sending
  b.add(mats.get('glow'), ball(0.11, 12, 10), (_x, _y, _z, o) => void o.set('#ff3040').multiplyScalar(4), [0, 0.76, 0]);
  b.add(mats.get('cloth', 0.4), ring(0.6, 0.09, 30, 8), '#d8344a', [0, 0.5, 0], [Math.PI / 2, 0, 0]);
  b.into(g);
  return g;
}

// ═════════════════════════════ Havet: two jetties ═════════════════════════════

/** A jetty that comes in from the side (s = −1 left, 1 right), its deck at y = 0, over water `below` it. */
export function jetty(mats: Mats, s: number, inner: number, below: number): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const wood = mats.get('wood', 1.1);
  const n = 11;
  for (let i = 0; i < n; i++) {
    const x = inner + 0.42 + i * 0.86;
    b.add(wood, box(0.8, 0.16, 3.7, 0.05), (_x, _y, z, o) => void o.set('#c09a6a').multiplyScalar(0.8 + 0.3 * Math.abs(Math.sin(i * 5.7)) - 0.05 * Math.abs(z)), [s * x, -0.08 - (i % 3) * 0.012, 0.05 * Math.sin(i * 3)], [0, 0.02 * Math.sin(i * 7), 0]);
  }
  for (const z of [-1.5, 1.5]) b.add(wood, box(n * 0.86 + 0.2, 0.26, 0.24, 0.05), '#8f6b43', [s * (inner + (n * 0.86) / 2), -0.28, z]);
  for (const x of [0.5, 3.6, 6.8]) {
    for (const z of [-1.72, 1.72]) {
      const post = below + (z > 0 && x < 1 ? 1.15 : 0.55);
      b.add(mats.get('bark', 1, { tint: 0.5, bump: 0.6 }), cyl(0.23, 0.2, post, 16), fade('#5b4630', '#b39468', -below, 0.4), [s * (inner + x), 0.45 + (z > 0 && x < 1 ? 0.6 : 0) - post / 2, z]);
      for (let i = 0; i < 3; i++) b.add(mats.get('cloth', 0.4), ring(0.245, 0.05, 20, 8), '#f1e3c4', [s * (inner + x), 0.16 + i * 0.09, z], [Math.PI / 2, 0, 0]);
    }
  }
  // a rope from post to post
  b.add(mats.get('cloth', 0.4), taper([[s * (inner + 0.5), 0.32, -1.72], [s * (inner + 2.05), -0.02, -1.74], [s * (inner + 3.6), 0.32, -1.72]], [0.05, 0.05, 0.05], 8, 18), '#e9d8b4');
  b.add(mats.get('cloth', 0.4), taper([[s * (inner + 3.6), 0.32, -1.72], [s * (inner + 5.2), -0.02, -1.74], [s * (inner + 6.8), 0.32, -1.72]], [0.05, 0.05, 0.05], 8, 18), '#e9d8b4');
  b.into(g);
  return g;
}

/** The springboard: turns about its root, at x = 0, and reaches 2.7 towards the middle. */
export function springboard(mats: Mats, s: number, color: string): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const stripe = (x: number, _y: number, _z: number, o: THREE.Color) => void o.set(Math.abs(x) > 1.9 ? ((((Math.abs(x) - 1.9) / 0.2) | 0) % 2 ? color : '#fff6e6') : '#e8d6b0');
  b.add(mats.get('wood', 0.8), box(3.5, 0.13, 1.15, 0.06), stripe, [-s * 0.95, 0.07, 0]);
  for (const z of [-0.62, 0.62]) b.add(mats.get('metal'), cyl(0.06, 0.06, 0.5, 10), '#c5cbd6', [0, -0.05, z]);
  b.add(mats.get('metal'), cyl(0.09, 0.09, 1.4, 14), '#c5cbd6', [0, -0.03, 0], [Math.PI / 2, 0, 0]);
  b.into(g);
  return g;
}

/** A column of water that lifts somebody out of the sea. */
export function geyser(): THREE.Mesh {
  const g = turned([[0.9, 0], [0.62, 0.05], [0.44, 0.16], [0.4, 0.5], [0.46, 0.82], [0.7, 0.95], [0.86, 0.93], [0.6, 1], [0, 0.98]], 30);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + 0.12 * Math.sin(Math.atan2(z, x) * 5 + y * 9);
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: '#8fe0ee', transparent: true, opacity: 0.72, roughness: 0.06, clearcoat: 1, emissive: '#3aa6bc', emissiveIntensity: 0.25 }));
  m.userData.noCast = true;
  m.visible = false;
  return m;
}

// ═════════════════════════════ Månen: launch pads ═════════════════════════════

export function pad(mats: Mats, color: string): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const c = new THREE.Color(color);
  b.add(mats.get('metal', 1.1), turned([[0, 0], [1.75, 0], [1.6, 0.17], [1.42, 0.19], [0, 0.19]], 54), '#8f98ad');
  b.add(mats.get('glow'), ring(1.3, 0.045, 60, 8), (_x, _y, _z, o) => void o.copy(c).multiplyScalar(2.2), [0, 0.2, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.add(mats.get('gloss'), box(0.34, 0.05, 0.16, 0.02), i % 2 ? '#1b1c24' : '#ffcb2e', [Math.sin(a) * 1.58, 0.17, Math.cos(a) * 1.58], [0, a, 0]);
  }
  for (const a of [0.6, 2.2, 3.9, 5.4]) b.add(mats.get('metal'), cyl(0.1, 0.1, 0.1, 6), '#cfd6e4', [Math.sin(a) * 0.95, 0.21, Math.cos(a) * 0.95]);
  b.into(g);
  return g;
}

// ═════════════════════════════ what they throw ═════════════════════════════

export interface Thing {
  root: THREE.Group;
  /** Its own up (+y) points the way it flies (a pie: the cream first). */
  noseFirst: boolean;
  /** How far it is from its middle to what it hits. */
  r: number;
  /** Something in it moves. */
  update(t: number): void;
}

const CREAM = '#fff7e8';

/** A swirl from a piping bag: low and wide, with ridges that turn on the way up to a small tip (0.26 high). */
function rosette(): THREE.BufferGeometry {
  const g = turned([[0, 0], [0.19, 0], [0.225, 0.04], [0.225, 0.085], [0.18, 0.135], [0.115, 0.175], [0.06, 0.205], [0.028, 0.24], [0, 0.26]], 36);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + 0.15 * Math.sin(Math.atan2(p.getX(i), p.getZ(i)) * 6 + p.getY(i) * 15);
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

/** A cream pie in a tin dish – and the big one is a layer cake with candles and flags. */
function pie(mats: Mats, big: boolean): Thing {
  const root = new THREE.Group();
  const b = new Build();
  const cream = mats.get('wax');
  const rng = new Rng(big ? 3 : 1);
  const berry = (x: number, y: number, z: number, r: number, color = '#e01f35') => b.add(mats.get('gloss'), ball(r, 16, 12), color, [x, y, z]);
  if (!big) {
    const s = 0.98;
    b.at([0, -0.24, 0], [0, 0, 0], s);
    b.add(mats.get('metal', 0.5, { bump: 0.1 }), turned([[0, 0], [0.44, 0], [0.5, 0.03], [0.68, 0.23], [0.77, 0.235], [0.765, 0.27], [0.66, 0.265], [0, 0.2]], 48), '#d8dde6');
    b.add(cream, turned([[0.655, 0.2], [0.645, 0.3], [0.5, 0.41], [0.25, 0.47], [0, 0.485]], 36), CREAM);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      b.add(cream, rosette(), CREAM, [Math.sin(a) * 0.5, 0.31, Math.cos(a) * 0.5], [Math.cos(a) * 0.16, 0, -Math.sin(a) * 0.16], 0.92);
      berry(Math.sin(a) * 0.49, 0.56, Math.cos(a) * 0.49, 0.062, i % 3 ? '#4a3fb0' : '#e01f35');
    }
    b.add(cream, rosette(), CREAM, [0, 0.44, 0], [0, 0, 0], 1.25);
    berry(0, 0.8, 0, 0.115);
    b.add(mats.get('matte'), taper([[0, 0.88, 0], [0.03, 1.0, 0.01], [0.1, 1.09, 0.02]], [0.012, 0.012, 0.016], 6, 8), '#4d7a2c');
    const cols = ['#ff4d8d', '#ffd23f', '#3ddcff', '#6fdc4c'];
    for (let i = 0; i < 30; i++) {
      const [a, r] = [rng.range(0, 6.28), rng.range(0.12, 0.42)];
      b.add(mats.get('gloss'), cyl(0.014, 0.014, 0.075, 5), rng.pick(cols), [Math.sin(a) * r, 0.47 - r * 0.16, Math.cos(a) * r], [rng.range(-1.6, 1.6), rng.range(0, 3), 1.4]);
    }
  } else {
    b.at([0, -0.75, 0]);
    const sponge = mats.get('plaster', 0.5, { bump: 0.7, tint: 0.4 });
    b.add(mats.get('gold'), turned([[0, 0], [1.42, 0], [1.46, 0.06], [0, 0.08]], 54), '#e8c25a');
    for (let k = 0; k < 3; k++) {
      b.add(sponge, cyl(1.18, 1.18, 0.3, 48), '#e9b45e', [0, 0.23 + k * 0.42, 0]);
      b.add(k === 0 ? mats.get('jelly') : cream, turned([[1.1, 0], [1.22, 0.03], [1.23, 0.1], [1.1, 0.13]], 48), k === 0 ? '#d3203c' : CREAM, [0, 0.38 + k * 0.42, 0]);
    }
    b.add(cream, turned([[1.12, 0], [1.25, 0.04], [1.24, 0.16], [1.05, 0.25], [0, 0.27]], 54), CREAM, [0, 1.36, 0]);
    // cream that has run down the side
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + rng.range(-0.1, 0.1);
      b.add(cream, pill(0.1, rng.range(0.15, 0.6), 10), CREAM, [Math.sin(a) * 1.18, 1.26, Math.cos(a) * 1.18]);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      b.add(cream, rosette(), CREAM, [Math.sin(a) * 0.95, 1.58, Math.cos(a) * 0.95], [0, 0, 0], 1.15);
      if (i % 2) b.add(mats.get('gloss'), turned([[0, -0.16], [0.08, -0.08], [0.13, 0.03], [0.1, 0.1], [0, 0.12]], 14), '#e4203a', [Math.sin(a) * 0.95, 1.9, Math.cos(a) * 0.95]);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const [x, z] = [Math.sin(a) * 0.45, Math.cos(a) * 0.45];
      b.add(mats.get('wax'), cyl(0.055, 0.055, 0.6, 12), (_x, y, _z, o) => void o.set(Math.floor(y * 11) % 2 ? '#ff5a7a' : '#ffffff'), [x, 1.92, z]);
      b.add(mats.get('glow'), turned([[0, 0], [0.055, 0.06], [0.035, 0.14], [0, 0.24]], 10), (_x, _y, _z, o) => void o.set('#ffb42e').multiplyScalar(3), [x, 2.23, z]);
    }
    // Danish birthdays need flags
    const flag = canvasTex(64, 48, (g) => {
      g.fillStyle = '#d4152c';
      g.fillRect(0, 0, 64, 48);
      g.fillStyle = '#ffffff';
      g.fillRect(20, 0, 8, 48);
      g.fillRect(0, 20, 64, 8);
    });
    const fm = new THREE.MeshStandardMaterial({ map: flag, side: THREE.DoubleSide, roughness: 0.9 });
    for (const [x, z, r] of [[0, 0, 0.5], [0.3, -0.7, -0.4], [-0.68, 0.24, 1.2]]) {
      b.add(mats.get('wood', 0.4), cyl(0.018, 0.018, 0.95, 6), '#f0dcb0', [x, 1.95, z]);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.31), fm);
      f.position.set(x + Math.cos(r) * 0.21, 1.5, z - Math.sin(r) * 0.21);
      f.rotation.y = r;
      root.add(f);
    }
  }
  b.into(root);
  return { root, noseFirst: true, r: big ? 0.95 : 0.4, update: () => {} };
}

/** A cod. It didn't ask to be here. */
export function cod(mats: Mats, size = 1): Thing {
  const root = new THREE.Group();
  const front = new THREE.Group();
  const tail = new THREE.Group();
  const skin = mats.get('jelly', 1, { rimK: 0.35, wrap: 0.12 });
  const dark = new THREE.Color('#4b4a2a');
  const back = new THREE.Color('#87804a');
  const side = new THREE.Color('#c9b87c');
  const belly = new THREE.Color('#f6efdc');
  const scales = (x: number, y: number, z: number, o: THREE.Color) => {
    o.copy(belly).lerp(side, THREE.MathUtils.smoothstep(y, -0.24, -0.06)).lerp(back, THREE.MathUtils.smoothstep(y, 0.0, 0.2));
    const n = Math.sin(x * 19 + Math.sin(y * 13) * 2) * Math.sin(y * 27 + x * 6) * Math.cos(z * 15);
    if (y > -0.1) o.lerp(dark, THREE.MathUtils.smoothstep(n, 0.12, 0.4) * 0.75);
    // the pale line along the side
    if (Math.abs(y - 0.05 - 0.05 * Math.sin((x + 0.3) * 2.2)) < 0.016) o.set('#efe6c4');
  };
  const f = new Build();
  f.add(skin, turned([[0.27, 0], [0.33, 0.22], [0.36, 0.5], [0.34, 0.75], [0.26, 0.98], [0.15, 1.12], [0.06, 1.16], [0, 1.16]], 34), scales, [0, 0, 0], [0, 0, -Math.PI / 2], [1, 1, 0.7]);
  // an open mouth with thick lips, and the little beard cods have
  f.add(mats.get('matte'), ball(0.13, 16, 12), '#5c1c26', [1.09, -0.045, 0], [0, 0, -0.25], [0.8, 0.85, 1]);
  f.add(skin, ring(0.125, 0.045, 24, 10), '#d3b98c', [1.14, -0.05, 0], [0, Math.PI / 2 - 0.05, 0.2], [1, 0.9, 1]);
  f.add(skin, taper([[1.02, -0.17, 0], [1.05, -0.27, 0.01], [1.0, -0.36, 0.02]], [0.026, 0.018, 0.006], 8, 10), '#d9c08d');
  for (const s of [-1, 1]) {
    f.add(mats.get('gloss'), ball(0.105, 18, 14), '#ffffff', [0.86, 0.13, s * 0.185]);
    f.add(mats.get('gloss'), ball(0.056, 14, 10), '#101018', [0.9, 0.15, s * 0.268]);
    f.add(skin, plate((o) => { o.moveTo(0, 0.09); o.quadraticCurveTo(-0.3, 0.16, -0.42, -0.04); o.quadraticCurveTo(-0.2, -0.13, 0, -0.07); }, 0.02, 0.012), '#a99a5c', [0.42, -0.07, s * 0.24], [s * 0.5, s * 0.55, 0.2]);
    f.add(skin, ring(0.2, 0.012, 20, 6), '#a08f58', [0.6, -0.01, s * 0.165], [0, 0, 0], [0.5, 1, 1]);
  }
  const fin = (x: number, y: number, w: number, h: number, up: number) => f.add(skin, plate((o) => { o.moveTo(w / 2, 0); o.quadraticCurveTo(w * 0.1, h, -w * 0.5, h * 0.72); o.quadraticCurveTo(-w * 0.34, h * 0.2, -w / 2, 0); }, 0.02, 0.012), '#978a52', [x, y, 0], [up < 0 ? Math.PI : 0, 0, 0]);
  fin(0.5, 0.31, 0.46, 0.26, 1);
  fin(0.08, 0.28, 0.36, 0.2, 1);
  fin(0.12, -0.27, 0.4, 0.17, -1);
  f.into(front);
  const t = new Build();
  t.add(skin, turned([[0.035, -0.72], [0.075, -0.68], [0.13, -0.42], [0.21, -0.18], [0.275, 0.015]], 28), scales, [0, 0, 0], [0, 0, -Math.PI / 2], [1, 1, 0.7]);
  t.add(skin, plate((o) => { o.moveTo(0.08, 0.05); o.quadraticCurveTo(-0.14, 0.2, -0.34, 0.33); o.quadraticCurveTo(-0.22, 0, -0.34, -0.33); o.quadraticCurveTo(-0.14, -0.2, 0.08, -0.05); }, 0.022, 0.014), '#8d8250', [-0.7, 0, 0]);
  t.add(skin, plate((o) => { o.moveTo(0.17, 0); o.quadraticCurveTo(0, 0.2, -0.17, 0.12); o.lineTo(-0.16, 0); }, 0.02, 0.012), '#978a52', [-0.27, 0.16, 0]);
  t.into(tail);
  tail.position.x = 0.02;
  root.add(front, tail);
  const all = new THREE.Group();
  all.add(root);
  root.position.x = -0.2 * size;
  root.scale.setScalar(size);
  return {
    root: all,
    noseFirst: false,
    r: 0.62 * size,
    update: (x) => {
      tail.rotation.y = Math.sin(x * 26) * 0.65;
      front.rotation.y = -Math.sin(x * 26 - 0.6) * 0.16;
    },
  };
}

/** A rubber plunger with feathers, like an arrow. */
export function plunger(mats: Mats, color: string, size = 1): Thing {
  const root = new THREE.Group();
  const b = new Build();
  const rubber = mats.get('wax', 1, { rimK: 0.5, wrap: 0.06 });
  const team = new THREE.Color(color);
  b.at([0, 0.35, 0]);
  b.add(rubber, turned([[0, -0.66], [0.11, -0.66], [0.15, -0.6], [0.14, -0.5], [0.2, -0.45], [0.36, -0.32], [0.47, -0.16], [0.51, -0.05], [0.56, -0.02], [0.565, 0.03], [0.5, 0.03], [0.46, -0.06], [0.38, -0.2], [0, -0.34]], 44), (_x, y, _z, o) => void o.set('#e8402c').multiplyScalar(0.72 + 0.4 * THREE.MathUtils.smoothstep(y, -0.3, 0.35)));
  b.add(mats.get('varnish', 0.6), cyl(0.062, 0.062, 1.35, 14), (_x, y, _z, o) => (y < -0.62 && Math.floor(y * 9) % 2 ? void o.copy(team) : void o.set('#e8c48c')), [0, -1.3, 0]);
  b.add(mats.get('gloss'), ball(0.105, 16, 12), color, [0, -2.0, 0]);
  for (let i = 0; i < 3; i++) {
    b.add(mats.get('cloth', 0.4), plate((o) => { o.moveTo(0.05, 0); o.lineTo(0.3, -0.14); o.lineTo(0.3, -0.5); o.lineTo(0.05, -0.34); }, 0.025, 0.008), color, [0, -1.5, 0], [0, (i / 3) * Math.PI * 2, 0]);
  }
  b.into(root);
  root.scale.setScalar(size);
  const all = new THREE.Group();
  all.add(root);
  return { root: all, noseFirst: true, r: 0.36 * size, update: () => {} };
}

export function thing(place: DuelPlace, mats: Mats, color: string, big: boolean): Thing {
  if (place === 'stue') return pie(mats, big);
  if (place === 'hav') return cod(mats, big ? 2.35 : 1.12);
  return plunger(mats, color, big ? 2.1 : 0.92);
}

// ═════════════════════════════ what's left of it on them ═════════════════════════════

export interface Stain {
  /** On the head (its middle is the middle of the skull), or on the body. */
  on: 'head' | 'body';
  root: THREE.Object3D;
  update(t: number): void;
}

const R = 0.43;

/** Cream that stays in the face, on the hat and on the chest – more every time. */
function cream(mats: Mats, n: number): Stain {
  const g = new THREE.Group();
  const b = new Build();
  const wax = mats.get('wax');
  const rng = new Rng(20 + n);
  const blob = (az: number, up: number, r: number, flat = 0.6) => {
    const k = R * 1.02;
    const p: V3 = [Math.sin(az) * Math.cos(up) * k, Math.sin(up) * k, Math.cos(az) * Math.cos(up) * k];
    b.add(wax, ball(r, 16, 12), CREAM, p, [-up, az, 0, ] as V3, [1, 1, flat]);
  };
  if (n % 3 === 0) {
    // all over the face, except where the eyes blink
    for (const [az, up, r] of [[0, 0.62, 0.15], [0.42, 0.58, 0.14], [-0.42, 0.56, 0.15], [0.8, 0.36, 0.13], [-0.82, 0.33, 0.12], [0.93, -0.04, 0.13], [-0.9, -0.08, 0.14], [0.68, -0.4, 0.15], [-0.7, -0.42, 0.14], [0.3, -0.56, 0.13], [-0.28, -0.6, 0.14], [0, -0.74, 0.12], [0, -0.02, 0.1]]) blob(az + rng.range(-0.05, 0.05), up, r);
    // it's running
    for (const [x, y, l] of [[0.17, -0.42, 0.14], [-0.21, -0.4, 0.2], [0.02, -0.47, 0.1]]) b.add(wax, pill(0.045, l, 10), CREAM, [x, y, 0.32]);
    b.add(mats.get('gloss'), ball(0.075, 16, 12), '#e01f35', [0.02, 0.02, 0.51]);
  } else if (n % 3 === 1) {
    // on top, with a cherry
    b.add(wax, rosette(), CREAM, [0.05, 0.38, 0.02], [0.1, 0, -0.16], [2.05, 1.6, 2.05]);
    for (const [x, z, l] of [[0.34, 0.16, 0.2], [-0.3, 0.2, 0.3], [0.1, 0.38, 0.24], [-0.12, 0.36, 0.12]]) b.add(wax, pill(0.06, l, 10), CREAM, [x, 0.4 - l / 2, z]);
    b.add(mats.get('gloss'), ball(0.1, 16, 12), '#e01f35', [0.12, 0.84, 0.06]);
  } else {
    for (let i = 0; i < 9; i++) b.add(wax, ball(rng.range(0.08, 0.15), 14, 10), CREAM, [rng.range(-0.22, 0.22), rng.range(0.75, 1.25), 0.33 + rng.range(0, 0.04)], [0, 0, 0], [1, 1, 0.5]);
  }
  b.into(g);
  return { on: n % 3 === 2 ? 'body' : 'head', root: g, update: () => {} };
}

/** A cod that has bitten itself fast, seaweed and a starfish. */
function catchOfTheDay(mats: Mats, n: number): Stain {
  const g = new THREE.Group();
  if (n % 3 === 0) {
    const c = cod(mats, 0.62);
    c.root.position.set(-0.06, 0.62, 0.12);
    c.root.rotation.set(0.15, 0.35, 0.12);
    g.add(c.root);
    return { on: 'head', root: g, update: c.update };
  }
  const b = new Build();
  if (n % 3 === 1) {
    const weed = mats.get('jelly', 1, { rimK: 0.4, wrap: 0.15 });
    for (const [x, z, l, s] of [[-0.36, 0.2, 0.75, 1], [-0.42, -0.05, 0.6, -1], [0.38, 0.16, 0.7, 1], [0.12, 0.44, 0.34, -1], [-0.12, 0.45, 0.42, 1], [0.42, -0.1, 0.9, -1]]) b.add(weed, taper([[x * 0.6, 0.5, z * 0.6], [x, 0.36, z], [x + 0.05 * s, 0.36 - l * 0.5, z + 0.04], [x - 0.03 * s, 0.36 - l, z + 0.02]], [0.04, 0.06, 0.05, 0.015], 8, 16), '#3f7d3a', [0, 0, 0], [0, 0, 0], 1);
    b.add(mats.get('sugar', 0.5), plate((o) => star(o, 0.24, 0.38), 0.05, 0.045), '#ff8a4c', [0.27, 0.32, 0.38], [-0.45, 0.6, 0.3]);
  } else {
    b.add(mats.get('gloss'), ring(0.5, 0.17, 40, 16), (x, _y, z, o) => void o.set(((Math.atan2(z, x) / Math.PI) * 4 + 8.5) % 2 < 1 ? '#ef3b2d' : '#fff8ec'), [0, 0.8, 0], [Math.PI / 2, 0, 0], [1, 1, 1.1]);
  }
  b.into(g);
  return { on: n % 3 === 2 ? 'body' : 'head', root: g, update: () => {} };
}

function stuckPlunger(mats: Mats, n: number, color: string): Stain {
  const g = new THREE.Group();
  const p = plunger(mats, color, 0.62);
  // [across, up]: where on the helmet it sits
  const at = [[0.25, 0.62], [-0.95, 0.35], [1.0, 0.75], [-0.35, 1.05]][n % 4];
  const d = new THREE.Vector3(Math.sin(at[0]) * Math.cos(at[1]), Math.sin(at[1]), Math.cos(at[0]) * Math.cos(at[1]));
  // the cup's mouth is its +y
  p.root.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().negate());
  p.root.position.copy(d).multiplyScalar(0.565 + 0.22);
  g.add(p.root);
  const q = p.root.quaternion.clone();
  const wob = new THREE.Quaternion();
  const e = new THREE.Euler();
  let born = -1;
  return {
    on: 'head',
    root: g,
    update: (t) => {
      if (born < 0) born = t;
      const k = Math.exp(-(t - born) * 1.6);
      p.root.quaternion.copy(q).multiply(wob.setFromEuler(e.set(Math.sin(t * 19) * 0.28 * k + Math.sin(t * 3) * 0.02, 0, Math.cos(t * 15) * 0.16 * k)));
    },
  };
}

/** The `n`th thing that hit somebody (0 = the first). */
export function stain(place: DuelPlace, mats: Mats, n: number, color: string): Stain {
  if (place === 'stue') return cream(mats, n);
  if (place === 'hav') return catchOfTheDay(mats, n);
  return stuckPlunger(mats, n, color);
}

/** The tin dish that sits in the face for a moment before it slides off. */
export function dish(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('metal', 0.5, { bump: 0.1 }), turned([[0, 0], [0.44, 0], [0.5, 0.03], [0.68, 0.23], [0.77, 0.235], [0.765, 0.27], [0.66, 0.265], [0, 0.2]], 40), '#d8dde6');
  b.add(mats.get('wax'), turned([[0.7, 0.24], [0.74, 0.3], [0.6, 0.38], [0, 0.4]], 30), CREAM);
  b.into(g);
  return g;
}
