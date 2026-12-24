import * as THREE from 'three';
import { EFTERLYST, MAGI, MAGI_TEKST as T } from '../content/magi.ts';
import { FONT_BOOK, FONT_HEAD, FONT_WEST, fontsReady } from '../engine/fonts.ts';
import type { Show } from '../engine/show.ts';
import { clamp, ease, lerp, pick, rand } from '../engine/util.ts';
import { Bag, cyl, dome, pill } from '../figures/shapes.ts';
import { merge, tube } from '../games/kit.ts';
import { box } from '../games/worlds/kit.ts';
import type { Front } from './front.ts';
import { GlassAct } from './glass-act.ts';
import { HIGH, WIDE as SCREEN } from './glass.ts';
import type { HostPhoto } from './photos.ts';
import { breathe, cut, fill, namesOf, print, sheetOf, wear, type Pen } from './print.ts';
import { Sheet } from './sheet.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WANTED! Sheriff Kurt nails a poster to the front of the TV, a tumbleweed rolls
//  by, and the wind takes the poster in the end. (What people are wanted for is
//  always something nice.)
// ─────────────────────────────────────────────────────────────────────────────

const [W, H] = [1100, 1480];
const WIDE = 6.5;
const TALL = (WIDE * H) / W;
const PAPER: [number, number, number] = [236, 208, 156];
const INK: [number, number, number] = [54, 28, 12];
const css = (c: number[], a = 1) => `rgba(${c.join(',')},${a})`;

function ragged(g: Pen): Path2D {
  // torn all the way round
  const p = new Path2D();
  const pts: [number, number][] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const n = 46;
    let off = rand(0, 10);
    for (let i = 0; i < n; i++) {
      off = clamp(off + rand(-6, 6), 0, 20) + (Math.random() < 0.05 ? rand(8, 26) : 0);
      const k = i / n;
      const [nx, ny] = [-(y1 - y0), x1 - x0].map((v) => v / Math.hypot(x1 - x0, y1 - y0));
      pts.push([lerp(x0, x1, k) + nx * (off + 5), lerp(y0, y1, k) + ny * (off + 5)]);
    }
  };
  edge(0, 0, W, 0);
  edge(W, 0, W, H);
  edge(W, H, 0, H);
  edge(0, H, 0, 0);
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  g.save();
  g.globalCompositeOperation = 'multiply';
  for (const [w, a] of [[46, 0.1], [26, 0.16], [10, 0.4]]) {
    g.strokeStyle = `rgba(96,48,12,${a})`;
    g.lineWidth = w;
    g.stroke(p);
  }
  g.restore();
  return p;
}

async function poster(photo: HostPhoto, own: string): Promise<HTMLCanvasElement> {
  const [c, g] = sheetOf(W, H);
  g.fillStyle = css(PAPER);
  g.fillRect(0, 0, W, H);
  const ink = () => (g.fillStyle = g.strokeStyle = css(INK));
  ink();
  g.textAlign = 'center';
  const big = (text: string, y: number, h: number, w: number, most = 400, lines = 1) => {
    const f = fill(g, text, (s) => `400 ${s}px ${FONT_WEST}`, w, h, { lines, lead: 1.02, most });
    g.font = `400 ${f.px}px ${FONT_WEST}`;
    f.lines.forEach((l, i) => g.fillText(l, W / 2, y + (i + 0.8) * f.px * f.lead));
    return y + f.lines.length * f.px * f.lead;
  };
  const line = (y: number, thick: number, in_ = 90) => g.fillRect(in_, y, W - in_ * 2, thick);
  big(T.wanted, 60, 210, W - 170);
  line(262, 5);
  line(272, 2);
  g.font = `400 46px ${FONT_WEST}`;
  g.fillText(T.alive, W / 2, 324);
  line(344, 2);
  line(351, 5);
  // the picture, brown with age
  const [pw, ph] = [800, 660];
  const [px, py] = [(W - pw) / 2, 384];
  const p = cut(photo, pw, ph);
  await print(p, { ink: [48, 24, 8], paper: [238, 212, 162], step: 5, dots: 0.1, light: 0.8 });
  g.drawImage(p, px, py);
  p.width = 0;
  const shade = g.createRadialGradient(W / 2, py + ph / 2, 240, W / 2, py + ph / 2, 560);
  shade.addColorStop(0, 'rgba(80,40,10,0)');
  shade.addColorStop(1, 'rgba(70,32,6,.55)');
  g.fillStyle = shade;
  g.fillRect(px, py, pw, ph);
  ink();
  g.lineWidth = 9;
  g.strokeRect(px, py, pw, ph);
  g.lineWidth = 2.5;
  g.strokeRect(px - 13, py - 13, pw + 26, ph + 26);
  let y = big((namesOf(photo.who) || EFTERLYST.nobody).toLocaleUpperCase('da-DK'), py + ph + 24, 112, W - 200, 112);
  const crime = own || pick(EFTERLYST.crimes);
  const f = fill(g, crime, (s) => `italic 700 ${s}px ${FONT_HEAD}`, W - 230, 104, { lines: 2, lead: 1.1, most: 50 });
  g.font = `italic 700 ${f.px}px ${FONT_HEAD}`;
  f.lines.forEach((l, i) => g.fillText(l, W / 2, y + (i + 0.9) * f.px * f.lead));
  y = Math.max(y + f.lines.length * f.px * f.lead + 14, 1244);
  line(y, 5);
  line(y + 9, 2);
  g.font = `400 52px ${FONT_WEST}`;
  y = big(`${T.reward}: ${pick(EFTERLYST.rewards)}`, y + 22, 84, W - 210, 66);
  g.font = `700 32px ${FONT_BOOK}`;
  g.fillText(`★  ${EFTERLYST.signed}  ★`, W / 2, Math.min(H - 52, y + 44));
  await breathe();
  wear(g, W, H, 0.85, '110,62,18');
  // it has been folded and carried in a saddlebag
  for (const [x0, y0, x1, y1] of [[0, H * 0.5, W, H * 0.505], [W * 0.5, 0, W * 0.497, H]]) {
    const across = y0 !== 0;
    const s = across ? g.createLinearGradient(0, y0 - 18, 0, y0 + 18) : g.createLinearGradient(x0 - 18, 0, x0 + 18, 0);
    s.addColorStop(0, 'rgba(80,40,8,0)');
    s.addColorStop(0.45, 'rgba(80,40,8,.2)');
    s.addColorStop(0.5, 'rgba(255,240,205,.35)');
    s.addColorStop(1, 'rgba(80,40,8,0)');
    g.fillStyle = s;
    g.fillRect(Math.min(x0, x1) - (across ? 0 : 18), Math.min(y0, y1) - (across ? 18 : 0), across ? W : 36, across ? 36 : H);
  }
  const shape = ragged(g);
  // the sheriff has had his mug on it (never on the picture)
  g.globalCompositeOperation = 'multiply';
  const [mx, my, from] = [pick([88, W - 88]), rand(1150, 1230), rand(0, 6)];
  for (const [r, width, a, len] of [[104, 9, 0.34, 5.2], [101, 3, 0.4, 3.4], [108, 4, 0.22, 6.28], [97, 14, 0.08, 6.28]]) {
    g.strokeStyle = `rgba(96,44,8,${a})`;
    g.lineWidth = width;
    g.beginPath();
    g.arc(mx, my, r, from, from + len);
    g.stroke();
  }
  for (let i = 0; i < 5; i++) {
    g.fillStyle = 'rgba(96,44,8,.3)';
    g.beginPath();
    g.arc(mx + rand(-150, 150), my + rand(60, 170), rand(3, 9), 0, 7);
    g.fill();
  }
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = '#000';
  g.fill(shape);
  g.globalCompositeOperation = 'source-over';
  return c;
}

/** A ball of dry branches. */
function tumbleweed(): THREE.BufferGeometry {
  const rings: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 34; i++) {
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, 6.3), rand(0, 6.3), rand(0, 6.3)));
    const r = rand(0.55, 1);
    const [from, len] = [rand(0, 6.3), rand(2.4, 5.6)];
    const pts = [...Array(9)].map((_, k) => {
      const a = from + (k / 8) * len;
      return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * rand(0.82, 1), rand(-0.16, 0.16)).applyQuaternion(turn);
    });
    rings.push(tube(pts, rand(0.012, 0.03), 26, 5));
  }
  return merge(...rings);
}

export class Wanted extends GlassAct {
  readonly title = T.wanted;
  private sheet!: Sheet;
  private canvas!: HTMLCanvasElement;
  private readonly nails: THREE.Object3D[] = [];
  private hammer!: THREE.Group;
  private stamp!: THREE.Group;
  private weed!: THREE.Mesh;
  /** 0–1: how much the wind can do with it, how far it's hanging by one nail, and how far away it has blown. */
  private wind = 0.5;
  private swing = 0;
  private gone = 0;
  private stuck = 0;
  private readonly slap = { z: 9, y: -9, turn: 0.9 };

  constructor(
    show: Show,
    front: Front,
    private readonly photo: HostPhoto,
    private readonly text: string,
  ) {
    super(show, 'efterlyst', front);
  }

  protected async make(): Promise<void> {
    await fontsReady(`400 ${FONT_WEST}`, `italic 700 ${FONT_HEAD}`, `700 ${FONT_BOOK}`);
    this.canvas = await poster(this.photo, this.text);
    await breathe();
    this.sheet = new Sheet(this.canvas, null, WIDE, TALL, { cols: 22, rows: 40, torn: true, back: '#c9a571' });
    this.sheet.behind.color.set('#d8b98a');
    this.root.add(this.sheet.root);
    const mats = {
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.38, envMapIntensity: 1.7 }),
      cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
    };
    const build = (bag: Bag) => {
      const g = new THREE.Group();
      for (const m of bag.build((k) => (k === 'metal' ? mats.metal : mats.cloth))) {
        m.castShadow = true;
        g.add(m);
      }
      this.root.add(g);
      return g;
    };
    // two square iron nails
    for (const x of [-1, 1]) {
      const n = build(new Bag().add(dome(0.17, 1.2), '#5b5f68', [0, 0, 0.02], [Math.PI / 2, 0, 0], [1, 0.5, 1], 'metal').add(cyl(0.05, 0.05, 1.1, 8), '#4a4d55', [0, 0, -0.5], [Math.PI / 2, 0, 0], 1, 'metal'));
      n.position.set(x * (WIDE / 2 - 0.42), TALL / 2 - 0.4, 0);
      n.visible = false;
      this.nails.push(n);
    }
    // the hammer: held at the end of its handle, which is at 0, 0
    this.hammer = build(
      new Bag()
        .add(cyl(0.17, 0.14, 4.4, 14), '#a8682f', [0, 2.2, 0])
        .add(pill(0.2, 0.9), '#7c4a20', [0, 0.3, 0])
        .add(box(0.62, 0.7, 1.15, 0.08), '#8d95a3', [0, 4.45, -0.25], [0, 0, 0], 1, 'metal')
        .add(cyl(0.36, 0.36, 0.42, 18), '#a7afbd', [0, 4.45, -0.95], [Math.PI / 2, 0, 0], 1, 'metal')
        .add(cyl(0.3, 0.06, 0.9, 4), '#8d95a3', [0, 4.45, 0.75], [Math.PI / 2, 0, 0], 1, 'metal'),
    );
    this.hammer.visible = false;
    this.stamp = build(new Bag().add(box(2.65, 0.98, 0.45, 0.1), '#9a5b2a', [0, 0, 0.23]).add(box(2.55, 0.9, 0.12, 0.03), '#c2182b', [0, 0, -0.04]).add(pill(0.34, 0.9), '#7a4319', [0, 0, 1.0], [Math.PI / 2, 0, 0]));
    this.stamp.visible = false;
    this.weed = new THREE.Mesh(tumbleweed(), new THREE.MeshStandardMaterial({ color: '#b78a4c', roughness: 0.9 }));
    this.weed.castShadow = true;
    this.weed.position.x = 99;
    this.root.add(this.weed);
    this.bend();
  }

  protected async script(): Promise<void> {
    const { s, slap } = this;
    this.dim(0.58, 0.6, '26, 12, 4');
    this.show.audio.setMusic('vest', 0.25, true);
    this.sound('whoosh', { pitch: 0.5, vol: 0.4 });
    s.aside(() => this.roll(1));
    await s.pause(0.7);
    // SLAP
    await s.glide(0.42, (k) => {
      slap.z = lerp(9, 0, k);
      slap.y = lerp(-9, 0, k);
      slap.turn = lerp(0.9, 0.035, k);
    }, ease.inQuad);
    this.sound('slap', { pitch: 0.7 });
    this.sound('paper', { vol: 0.8 });
    this.front.throws.jolt(0.4);
    s.aside(() => this.say(pick(MAGI.wanted), { hold: 0.3 }));
    for (let i = 0; i < 2; i++) {
      await this.nail(i);
      this.stuck = i + 1;
    }
    s.aside(() => s.glide(2.5, (k) => (this.wind = lerp(0.5, 0.2, k))));
    await this.rest(2.2);
    if (!this.hurry) await this.mark();
    s.aside(async () => {
      await s.pause(1.5);
      await this.roll(-1);
    });
    await this.rest(8);

    // the wind gets up
    this.dim(0, 1.4);
    this.show.audio.setMusic(null, 1.4, true);
    this.sound('whoosh', { pitch: 0.55 });
    s.aside(() => s.glide(0.6, (k) => (this.wind = lerp(0.2, 1.3, k)), ease.inQuad));
    await s.pause(this.hurry ? 0.15 : 0.6);
    this.loose(1);
    this.sound('flap');
    await s.glide(0.62, (k) => (this.swing = k), ease.outBack);
    this.loose(0);
    this.sound('whoosh', { pitch: 0.75 });
    await s.glide(0.85, (k) => (this.gone = k), ease.inQuad);
    this.sheet.root.visible = false;
  }

  /** Two blows, and it's in. */
  private async nail(i: number): Promise<void> {
    const { s, hammer } = this;
    const nail = this.nails[i];
    const at = nail.position;
    nail.visible = true;
    // (the handle comes in from the lower right, like a right-handed sheriff's)
    const lean = 0.62;
    const [x, y] = [at.x + 4.45 * Math.sin(lean), at.y - 4.45 * Math.cos(lean)];
    hammer.visible = true;
    hammer.rotation.order = 'ZXY';
    const swing = (back: number, z: number) => {
      hammer.position.set(x, y, z + 0.95 + 0.17);
      hammer.rotation.set(back, 0, lean);
    };
    at.z = 0.95;
    let deep = 0.95;
    for (const to of [0.45, 0.12]) {
      await s.glide(0.2, (k) => swing(1.15 * k, deep), ease.outQuad);
      await s.glide(0.085, (k) => swing(1.15 * (1 - k), deep), ease.inQuad);
      deep = at.z = to;
      swing(0, to);
      this.sound('clunk', { pitch: 1.35 + (0.45 - to), vol: 0.8 });
      this.sound('thud', { vol: 0.55, pitch: 1.2 });
      this.front.throws.jolt(0.32);
      await s.pause(0.05);
    }
    if (i) {
      s.aside(async () => {
        await s.glide(0.35, (k) => {
          swing(0.9 * k, 0.12 + 4 * k);
          hammer.position.y -= 9 * k * k;
        }, ease.inQuad);
        hammer.visible = false;
      });
    }
  }

  /** The sheriff has one more thing to say about this person. */
  private async mark(): Promise<void> {
    const { s, stamp } = this;
    const word = pick(EFTERLYST.stamps).toLocaleUpperCase('da-DK');
    // (across the lower corner of the picture: the face is for looking at, and the names for reading)
    const [cx, cy, turn] = [W * 0.78, 950, 0.17];
    const [x, y] = [(cx / W - 0.5) * WIDE, (0.5 - cy / H) * TALL];
    stamp.visible = true;
    stamp.rotation.z = turn;
    await s.glide(0.34, (k) => stamp.position.set(lerp(x + 5, x, k), lerp(y - 5, y, k), lerp(7, 0.35, k)), ease.inQuad);
    this.sound('stamp');
    this.front.throws.jolt(0.45);
    const g = this.canvas.getContext('2d')!;
    const [ink, i] = sheetOf(640, 220);
    i.strokeStyle = i.fillStyle = '#c4142a';
    i.lineWidth = 11;
    i.strokeRect(12, 12, 616, 196);
    i.lineWidth = 4;
    i.strokeRect(28, 28, 584, 164);
    i.textAlign = 'center';
    const f = fill(i, word, (z) => `400 ${z}px ${FONT_WEST}`, 545, 140, { lines: 2, lead: 1.02, most: 96 });
    i.font = `400 ${f.px}px ${FONT_WEST}`;
    f.lines.forEach((l, n) => i.fillText(l, 320, 110 + (n - (f.lines.length - 1) / 2) * f.px * f.lead + f.px * 0.34));
    // the ink never gets everywhere
    i.globalCompositeOperation = 'destination-out';
    for (let n = 0; n < 900; n++) {
      i.globalAlpha = rand(0.2, 0.9);
      i.beginPath();
      i.arc(rand(0, 640), rand(0, 220), rand(0.5, 3.4), 0, 7);
      i.fill();
    }
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = 0.88;
    g.translate(cx, cy);
    g.rotate(-turn);
    g.drawImage(ink, -215, -74, 430, 148);
    g.restore();
    this.sheet.face.map!.needsUpdate = true;
    await s.pause(0.1);
    s.aside(async () => {
      await s.glide(0.4, (k) => stamp.position.set(x + 5 * k, y - 6 * k, 0.35 + 7 * k), ease.inQuad);
      stamp.visible = false;
    });
  }

  /** A nail gives up. */
  private loose(i: number): void {
    const n = this.nails[i];
    const v = new THREE.Vector3(rand(2, 5), rand(3, 6), rand(5, 8));
    this.sound('clunk', { pitch: 2.4, vol: 0.5 });
    this.s.each((dt) => {
      v.y -= 26 * dt;
      n.position.addScaledVector(v, dt);
      n.rotation.x += dt * 14;
      n.rotation.y += dt * 9;
    });
  }

  /** The tumbleweed crosses the picture along its lower edge. */
  private async roll(way: 1 | -1): Promise<void> {
    const { weed, s } = this;
    const r = rand(0.95, 1.25);
    const far = SCREEN / 2 + 2;
    let hops = 0;
    weed.scale.setScalar(r);
    await s.glide(4.6, (k) => {
      const hop = Math.abs(Math.sin(k * Math.PI * 4.5));
      weed.position.set(way * lerp(far, -far, k), -HIGH / 2 + r * 0.92 + hop * 1.15, 2.2);
      weed.rotation.set(0.3, 0, way * k * 17);
      const n = Math.floor(k * 4.5);
      if (n > hops) {
        hops = n;
        this.sound('rattle', { vol: 0.25, pitch: 1.4 });
      }
    }, ease.linear);
    weed.position.x = 99;
  }

  protected override update(): void {
    if (this.sheet?.root.visible) this.bend();
  }

  private bend(): void {
    const { wind, swing, gone, slap, stuck, time: t } = this;
    const [w, h] = [WIDE / 2, TALL / 2];
    // hanging by the left nail
    const a = swing * -1.05;
    const [px, py] = [-w + 0.42, h - 0.4];
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    this.sheet.shape((x, y, p) => {
      const down = clamp((h - y) / TALL);
      const free = stuck > 1 && !swing ? down ** 1.5 : 0.35 + 0.65 * down;
      const gust = Math.sin(t * 5.2 + y * 0.9 + x * 0.35) * 0.5 + Math.sin(t * 8.7 - y * 1.6 + x * 0.8) * 0.28 + 0.62;
      let z = 0.12 + wind * free * gust * 1.25;
      // the lower corners curl the most
      const corner = Math.max(0, Math.abs(x) / w + down - 1.45);
      z += corner * corner * 2.2;
      p.y += corner * corner * 0.5;
      if (swing) {
        const [dx, dy] = [p.x - px, p.y - py];
        p.x = px + dx * ca - dy * sa;
        p.y = py + dx * sa + dy * ca;
      }
      if (gone) {
        p.x += gone * 17;
        p.y += Math.sin(gone * 3) * 2.6;
        z += gone * 5 + Math.sin(gone * 9 + x * 0.9) * gone * 1.1;
      }
      // (on its way in)
      if (slap.z || slap.y) {
        z += slap.z + Math.sin(y * 0.6) * slap.z * 0.12;
        p.y += slap.y;
      }
      const c = Math.cos(slap.turn);
      const e = Math.sin(slap.turn);
      const lean = stuck ? 0 : 1;
      p.set(lean ? p.x * c - p.y * e : p.x, lean ? p.x * e + p.y * c : p.y, z);
    });
  }
}
