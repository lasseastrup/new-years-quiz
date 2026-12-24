import { MAGI, MAGI_TEKST as T, OVERSKRIFTER } from '../content/magi.ts';
import { FONT_BOOK, FONT_GOTHIC, FONT_HEAD, fontsReady } from '../engine/fonts.ts';
import type { Show } from '../engine/show.ts';
import { clamp, ease, pick, shuffle } from '../engine/util.ts';
import type { Front } from './front.ts';
import { GlassAct } from './glass-act.ts';
import type { HostPhoto } from './photos.ts';
import { breathe, column, cut, fill, namesOf, print, sheetOf, wear, type Pen } from './print.ts';
import { Sheet } from './sheet.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  EXTRA, EXTRA! Somebody in the living room is on the front page of Kurt-Posten.
//  The paper comes spinning out of nowhere like in an old film, and lands with a
//  thud while the photographers' lamps go off.
// ─────────────────────────────────────────────────────────────────────────────

const [W, H] = [1400, 1960];
const WIDE = 7.1;
const TALL = (WIDE * H) / W;
const PAPER: [number, number, number] = [244, 236, 217];
const INK: [number, number, number] = [30, 25, 24];
const css = (c: number[], a = 1) => `rgba(${c.join(',')},${a})`;
const M = 62;

const clock = () => new Date().toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' }).replace(':', '.');
const today = () => {
  const s = new Date().toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s[0].toUpperCase() + s.slice(1);
};

/** What the front page says: the host's own words, or something kind about whoever is in the picture. */
function headline(photo: HostPhoto, own: string): string {
  if (own) return own.toLocaleUpperCase('da-DK');
  const name = namesOf(photo.who);
  const list = !name ? OVERSKRIFTER.ingen : photo.who.length > 1 ? OVERSKRIFTER.flere : OVERSKRIFTER.en;
  return pick(list).replaceAll('{NAVN}', name).toLocaleUpperCase('da-DK');
}

function rule(g: Pen, y: number, thick: number, x0 = M, x1 = W - M): void {
  g.fillRect(x0, y, x1 - x0, thick);
}

/** A small piece of news with its own headline. */
function piece(g: Pen, title: string, body: string[], x: number, y: number, w: number, bottom: number, px: number): number {
  const f = fill(g, title, (s) => `900 ${s}px ${FONT_HEAD}`, w, px * 3.4, { lines: 4, lead: 1.04, most: px });
  g.font = `900 ${f.px}px ${FONT_HEAD}`;
  g.textAlign = 'left';
  for (const l of f.lines) {
    y += f.px * f.lead;
    g.fillText(l, x, y);
  }
  g.font = `400 23px ${FONT_BOOK}`;
  return column(g, body.join(' '), x, y + 38, w, 27, bottom) + 14;
}

async function frontPage(photo: HostPhoto, own: string): Promise<HTMLCanvasElement> {
  const [c, g] = sheetOf(W, H);
  g.fillStyle = css(PAPER);
  g.fillRect(0, 0, W, H);
  g.fillStyle = css(INK);
  g.textBaseline = 'alphabetic';
  // above the name: number, date and price
  g.font = `400 29px ${FONT_BOOK}`;
  g.fillText(T.paperNumber, M, 74);
  g.textAlign = 'center';
  g.fillText(today(), W / 2, 74);
  g.textAlign = 'right';
  g.fillText(T.price, W - M, 74);
  rule(g, 92, 3);
  // the name
  g.textAlign = 'center';
  g.font = `400 100px ${FONT_GOTHIC}`;
  const size = Math.min(270, (100 * 960) / g.measureText(T.paper).width);
  g.font = `400 ${size}px ${FONT_GOTHIC}`;
  g.fillText(T.paper, W / 2, 292);
  g.font = `italic 700 33px ${FONT_HEAD}`;
  g.fillText(T.paperTag, W / 2, 350);
  // a small box on each side of it
  const ear = (x: number, [head, text]: string[]) => {
    g.lineWidth = 2.5;
    g.strokeStyle = css(INK);
    g.strokeRect(x, 124, 150, 178);
    g.strokeRect(x + 6, 130, 138, 166);
    g.font = `700 25px ${FONT_BOOK}`;
    g.fillText(head, x + 75, 164);
    rule(g, 174, 2, x + 22, x + 128);
    const f = fill(g, text, (s) => `400 ${s}px ${FONT_BOOK}`, 122, 104, { lines: 4, lead: 1.08, most: 30 });
    g.font = `400 ${f.px}px ${FONT_BOOK}`;
    f.lines.forEach((l, i) => g.fillText(l, x + 75, 236 + (i - (f.lines.length - 1) / 2) * f.px * f.lead + f.px * 0.35));
  };
  ear(M, T.paperWeather);
  ear(W - M - 150, T.paperAd);
  rule(g, 372, 7);
  rule(g, 384, 2);
  await breathe();

  // the big news
  const upright = photo.pic.height > photo.pic.width * 1.12;
  const f = fill(g, headline(photo, own), (s) => `900 ${s}px ${FONT_HEAD}`, W - M * 2, upright ? 330 : 390, { lines: 3, lead: 0.98, most: 210 });
  g.font = `900 ${f.px}px ${FONT_HEAD}`;
  let y = 398;
  for (const l of f.lines) {
    y += f.px * f.lead;
    g.fillText(l, W / 2, y - f.px * 0.1);
  }
  y += f.px * 0.16;
  const name = namesOf(photo.who);
  const under = (name ? T.paperPhoto.replace('{NAVN}', name) : T.paperPhotoNobody).replace('{TID}', clock());
  const small = shuffle([...OVERSKRIFTER.små]);
  const body = shuffle([...OVERSKRIFTER.brød]);
  const some = (i: number, n: number) => [...body, ...body, ...body].slice(i * 5, i * 5 + n);
  const picture = async (x: number, w: number, h: number) => {
    const p = cut(photo, w, h);
    await print(p, { ink: INK, paper: PAPER, step: 6.5, dots: 0.42 });
    g.drawImage(p, x, y);
    p.width = 0;
    g.lineWidth = 3;
    g.strokeStyle = css(INK);
    g.strokeRect(x, y, w, h);
    g.textAlign = 'left';
    let s = 28;
    do g.font = `italic 700 ${s}px ${FONT_HEAD}`;
    while (g.measureText(under).width > w && --s > 16);
    g.fillText(under, x, y + h + 34);
  };
  const strip = H - 118;
  if (upright) {
    // the photograph stands up: the small news beside it
    const w = 806;
    const h = strip - y - 62;
    await picture(M, w, h);
    const x = M + w + 34;
    g.fillRect(x - 18, y, 2, h + 40);
    let at = y - 8;
    for (let i = 0; at < strip - 210 && i < 4; i++) {
      at = piece(g, small[i], some(i, 9), x, at, W - M - x, Math.min(strip - 22, at + (strip - y) / 2.9), 45);
      if (at < strip - 210) rule(g, at - 6, 2, x, W - M);
      at += 6;
    }
  } else {
    const h = Math.min(790, strip - y - 330);
    await picture(M, W - M * 2, h);
    const top = y + h + 58;
    const w = (W - M * 2 - 68) / 3;
    for (let i = 0; i < 3; i++) {
      const x = M + i * (w + 34);
      if (i) g.fillRect(x - 18, top + 8, 2, strip - top - 24);
      piece(g, small[i], some(i, 8), x, top, w, strip - 12, 40);
    }
  }
  // the very latest, along the bottom
  g.fillRect(M, strip, W - M * 2, 62);
  g.fillStyle = css(PAPER);
  g.textAlign = 'left';
  g.font = `700 30px ${FONT_BOOK}`;
  g.fillText(`${T.paperLast}:`, M + 22, strip + 41);
  const from = M + 22 + g.measureText(`${T.paperLast}: `).width + 10;
  let z = 30;
  do g.font = `400 ${z}px ${FONT_BOOK}`;
  while (g.measureText(small[4]).width > W - M - from - 20 && --z > 14);
  g.fillText(small[4], from, strip + 41);
  await breathe();
  wear(g, W, H, 0.32);
  crease(g);
  return c;
}

/** It has been folded in the middle. */
function crease(g: Pen): void {
  const s = g.createLinearGradient(0, H / 2 - 26, 0, H / 2 + 26);
  s.addColorStop(0, 'rgba(70,50,20,0)');
  s.addColorStop(0.48, 'rgba(70,50,20,.16)');
  s.addColorStop(0.5, 'rgba(255,255,255,.3)');
  s.addColorStop(0.56, 'rgba(70,50,20,.05)');
  s.addColorStop(1, 'rgba(70,50,20,0)');
  g.fillStyle = s;
  g.fillRect(0, H / 2 - 26, W, 52);
}

/** The back: nobody ever gets to read it. */
function backPage(): HTMLCanvasElement {
  const [c, g] = sheetOf(W / 2, H / 2);
  g.scale(0.5, 0.5);
  g.fillStyle = css(PAPER);
  g.fillRect(0, 0, W, H);
  g.fillStyle = css(INK);
  const body = shuffle([...OVERSKRIFTER.brød, ...OVERSKRIFTER.brød, ...OVERSKRIFTER.brød]);
  g.font = `400 26px ${FONT_BOOK}`;
  const w = (W - M * 2 - 40) / 2;
  column(g, body.join(' '), M, 120, w, 31, H / 2 - 60);
  column(g, body.reverse().join(' '), M + w + 40, 120, w, 31, H / 2 - 60);
  g.strokeStyle = css(INK);
  g.lineWidth = 10;
  g.strokeRect(M, H / 2 + 20, W - M * 2, H / 2 - 90);
  g.textAlign = 'center';
  const f = fill(g, T.paperBack[0], (s) => `900 ${s}px ${FONT_HEAD}`, W - M * 2 - 90, 520, { lines: 3, lead: 1 });
  g.font = `900 ${f.px}px ${FONT_HEAD}`;
  f.lines.forEach((l, i) => g.fillText(l, W / 2, H / 2 + 60 + (i + 1) * f.px));
  g.font = `italic 700 62px ${FONT_HEAD}`;
  g.fillText(T.paperBack[1], W / 2, H - 160);
  wear(g, W, H, 0.3);
  return c;
}

export class News extends GlassAct {
  readonly title = T.paper;
  private sheet!: Sheet;
  private bow = 1;
  private flutter = 0;
  private curl = 0;
  private fold = 0;

  constructor(
    show: Show,
    front: Front,
    private readonly photo: HostPhoto,
    private readonly text: string,
  ) {
    super(show, 'avis', front);
  }

  protected async make(): Promise<void> {
    await fontsReady(`400 ${FONT_GOTHIC}`, `900 ${FONT_HEAD}`, `italic 700 ${FONT_HEAD}`, `400 ${FONT_BOOK}`, `700 ${FONT_BOOK}`);
    const page = await frontPage(this.photo, this.text);
    await breathe();
    this.sheet = new Sheet(page, backPage(), WIDE, TALL, { cols: 26, rows: 44 });
    this.bend();
    this.root.add(this.sheet.root);
  }

  protected async script(): Promise<void> {
    const { s, root } = this;
    root.scale.setScalar(0.0001);
    this.dim(0.62);
    this.show.audio.setMusic('nyt', 0.1, true);
    // a typewriter somewhere in the house
    const stop = s.each((dt) => Math.random() < dt * 13 && this.sound('type', { vol: 0.5, pitch: 0.8 + Math.random() * 0.4 }));
    await this.say(pick(MAGI.news), { hold: 0.1 });
    stop();
    // round and round, nearer and nearer
    const turns = 4;
    let heard = 0;
    await s.glide(1.7, (k) => {
      const at = (1 - k) * turns;
      root.scale.setScalar(Math.max(0.001, k ** 2.1));
      root.rotation.z = at * Math.PI * 2 - 0.045;
      root.position.set(Math.sin(at * 2.4) * (1 - k) * 1.5, Math.cos(at * 2.4) * (1 - k) * 1.1, 0.35 + (1 - k) * 2.5);
      this.bow = 0.2 + (1 - k) * 1.1;
      if (Math.floor(turns - at) > heard) this.sound('whoosh', { vol: 0.3 + heard++ * 0.12, pitch: 0.8 + heard * 0.12 });
    }, (t) => 1 - (1 - t) ** 1.7);
    this.sound('thud');
    this.sound('paper', { vol: 0.9 });
    this.sound('braam', { vol: 0.35, pitch: 1.3 });
    this.front.throws.jolt(0.55);
    // it shivers, and then it lies still with one corner that won't
    s.aside(() => s.glide(1.3, (k) => {
      const w = Math.exp(-k * 5) * Math.cos(k * 26);
      this.bow = 0.2 - w * 0.55;
      this.flutter = (1 - k) * 0.12;
      root.scale.setScalar(1 + w * 0.045);
    }, ease.linear));
    s.aside(() => s.glide(2.2, (k) => (this.curl = k), ease.inOutCubic, 0.3));
    s.aside(async () => {
      for (let i = 0; i < 11 && !this.hurry; i++) {
        this.flash();
        await s.pause(0.1 + Math.random() * (0.12 + i * 0.06));
      }
    });
    await s.pause(1.5);
    s.aside(() => s.glide(12, (k) => {
      root.position.z = 0.35 + k * 0.45;
      root.rotation.z = -0.045 + k * 0.03;
    }, ease.inOutSine));
    await this.rest(10);
    // folded, and under somebody's arm
    this.sound('paper', { pitch: 1.15 });
    this.dim(0, 0.9);
    this.show.audio.setMusic(null, 0.8, true);
    const [z, a] = [root.position.z, root.rotation.z];
    await s.glide(0.5, (k) => (this.fold = k), ease.inOutCubic);
    this.sound('whoosh', { pitch: 0.9 });
    await s.glide(0.55, (k) => {
      root.position.set(-15 * k, -7.5 * k, z + 4 * k);
      root.rotation.z = a + 1.6 * k;
    }, ease.inCubic);
    root.visible = false;
    if (!this.hurry) await this.say(pick(MAGI.newsEnd));
  }

  protected override update(): void {
    if (this.sheet) this.bend();
  }

  private bend(): void {
    const { bow, flutter, curl, fold, time: t } = this;
    const [w, h] = [WIDE / 2, TALL / 2];
    const a = fold * Math.PI * 0.97;
    const soft = 0.5;
    this.sheet.shape((x, y, p) => {
      let z = bow * (x * x + y * y * 0.8) * 0.035;
      z += Math.sin(x * 1.3 + y * 0.7 + t * 11) * flutter;
      // the lower right corner lifts
      const d = Math.max(0, x / w - y / h - 1.05);
      const c = curl * d * d * (0.9 + 0.12 * Math.sin(t * 2.1));
      z += c * 1.5;
      p.x -= c * 0.42;
      p.y += c * 0.5;
      if (fold && y > 0) {
        // the upper half comes down in front of the lower one, round a soft crease
        const at = Math.min(y, soft);
        const turn = (a * at) / soft;
        let [cy, cz] = [(Math.sin(turn) * soft) / a, ((1 - Math.cos(turn)) * soft) / a];
        if (y > soft) {
          cy += (y - soft) * Math.cos(a);
          cz += (y - soft) * Math.sin(a);
        }
        p.y = cy;
        z = z * (1 - fold) + cz;
      }
      p.z = z + clamp(fold) * 0.1;
    });
  }
}
