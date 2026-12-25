import { CONFIG, type TeamId } from '../../config.ts';
import { KURVE, KURVE_TEKST as T } from '../../content/spil/kurve.ts';
import { BTN_COLORS, type PadEvent } from '../../engine/input.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { clamp, ease, esc, formatPoints, lerp, pick, rand } from '../../engine/util.ts';
import type { HallHome } from './homes.ts';
import { Surprise } from './surprise.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  "Spørgsmål 1 af 40": one of the questions from 2023 is back, and it doesn't
//  want to be deleted. Everybody hammers at it, its letters fall off – and
//  under them there's a face. It bites a field, it bites Kurt, and it ends in
//  the bin. (The bin isn't quite as empty as one could wish: see games/boss.)
// ─────────────────────────────────────────────────────────────────────────────

const W = 1920;
const H = 1080;
const ARIAL = 'Arial, "Liberation Sans", Helvetica, sans-serif';
const MOST = 200;
const OTHER = 100;
/** Presses it takes, about – but it's never over in less than `LEAST` seconds, or more than `LONGEST`. */
const PRESSES = 62;
const LEAST = 6.5;
const LONGEST = 15;
/** The tear across the slide, where its mouth is: from the left, in the slide's own pixels. */
const CUT = 610;
const TEETH = 11;
/** The bin's opening. */
const BIN = { x: 1560, y: 742 };

interface Letter {
  c: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  vr: number;
  loose: boolean;
}

interface Arrow {
  team: TeamId;
  x: number;
  y: number;
  /** Where on the slide it's going to land, as seen from the middle of it. */
  tx: number;
  ty: number;
  fx: number;
  fy: number;
  t: number;
  state: 'fly' | 'stuck' | 'fall';
  vx: number;
  vy: number;
  r: number;
}

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  s: number;
  r: number;
  vr: number;
  life: number;
  c: string;
}

type G = CanvasRenderingContext2D;

export class OldSlide extends Surprise<HallHome> {
  protected readonly hands = 2;
  private readonly cv = document.createElement('canvas');
  /** Behind Kurt: the lower half of the mouth that's closing around him. */
  private readonly back = document.createElement('canvas');
  private readonly paper = document.createElement('canvas');
  /** Where the slide is: middle, size (1 = the whole picture), turn; and how it swings. */
  private p = { x: 960, y: 540, s: 1, r: 0, sx: 1, sy: 1 };
  private v = { x: 0, y: 0, r: 0 };
  private kick = { x: 0, y: 0, r: 0 };
  private letters: Letter[] = [];
  private arrows: Arrow[] = [];
  private bits: Bit[] = [];
  private presses: Record<TeamId, number> = { kids: 0, adults: 0 };
  private mashing = false;
  private mashT = 0;
  private done = 0;
  private angry = 0;
  /** 0 = shut, 1 = wide open. */
  private jaw = 0;
  private torn = false;
  private eyes: [string, string] = ['', ''];
  private eyeK = 0;
  private legs = 0;
  private stride = 0;
  private genie = 0;
  private gone = false;
  private bin = { up: 0, lid: 0, x: 0, r: 0, eyes: 0 };
  private wind = 0;
  private shake = 0;
  private dialog: HTMLElement | null = null;
  private lastClick = 0;
  private bots = new URLSearchParams(location.search).has('bots');
  private botT: Record<TeamId, number> = { kids: 0, adults: 0 };
  private chewed: HTMLElement | null = null;

  protected async script(): Promise<void> {
    const a = this.show.audio;
    this.setUp();
    // no transition, no music: like it was in the old days
    this.show.hud.setVisible(false);
    this.show.kurt.hide();
    a.setMusic(null, 0.02);
    this.sound('click', { vol: 1.2 });
    await this.wait(0.9);
    await this.say(KURVE.oldQ, { bubble: false, guest: 0.84 });
    await this.wait(0.6);

    void this.tl.tween(0.75, (k) => {
      this.p.s = lerp(1, 0.6, k);
      this.p.y = lerp(540, 398, k);
    }, ease.outBack);
    this.home.dim(true);
    this.show.hud.setVisible(true);
    this.sound('whoosh', { pitch: 0.7 });
    this.sound('gong', { pitch: 1.4, vol: 0.5 });
    await this.say(KURVE.oldNo, { look: 'svg' });

    await this.mash();
    await this.wake();
    await this.bite();
    await this.bitesKurt();
    await this.intoTheBin();
    this.prizes();
    await this.say(KURVE.oldGone);
    await this.growl();
    await this.say(KURVE.oldGrowl);
    await this.tl.tween(0.7, (k) => (this.bin.x = k * 700), ease.inCubic);
  }

  // ───────────────────────────── the slide ─────────────────────────────

  private setUp(): void {
    for (const c of [this.cv, this.back, this.paper]) {
      c.width = W;
      c.height = H;
      c.className = 'os-cv';
    }
    this.layer.append(this.back, this.cv);
    const g = this.paper.getContext('2d')!;
    // the question's letters, one by one: they're going to fall off
    g.font = `96px ${ARIAL}`;
    const text = T.oldQuestion;
    let x = 960 - g.measureText(text).width / 2;
    for (const c of text) {
      const w = g.measureText(c).width;
      if (c !== ' ') this.letters.push({ c, x: x + w / 2, y: 408, vx: 0, vy: 0, r: 0, vr: 0, loose: false });
      x += w;
    }
    this.write();
    this.paint();
  }

  /** The slide itself, the way it was in 2023. */
  private write(): void {
    const g = this.paper.getContext('2d')!;
    g.fillStyle = '#212121';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `52px ${ARIAL}`;
    g.fillText(T.oldTitle, 960, 118);
    g.font = `96px ${ARIAL}`;
    for (const l of this.letters) if (!l.loose) g.fillText(l.c, l.x, l.y);
    g.font = `66px ${ARIAL}`;
    T.oldAnswers.forEach((t, i) => {
      const cross = this.angry > i;
      g.save();
      g.translate(i % 2 ? 1330 : 590, i < 2 ? 762 : 900);
      if (cross) {
        g.rotate((i % 2 ? 1 : -1) * 0.05);
        g.fillStyle = '#ff5a5a';
        g.font = `700 78px ${ARIAL}`;
      }
      g.fillText(`${'ABCD'[i]}:  ${cross ? T.oldAngry[i] : t}`, 0, 0);
      g.restore();
    });
  }

  // ───────────────────────────── everybody hammers ─────────────────────────────

  private async mash(): Promise<void> {
    const label = (t: TeamId) => {
      const i = this.show.input;
      return `<em class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(i.label(t, 'A', 0))}</em>`;
    };
    const d = this.html('os-box', `
      <div class="ob-head">${esc(T.oldDelete)}</div>
      <div class="ob-row"><span>${CONFIG.teams.kids.emoji}${label('kids')}</span><b>${esc(T.oldYes)}</b><span>${label('adults')}${CONFIG.teams.adults.emoji}</span></div>
      <div class="ob-bar"><i style="background:${CONFIG.teams.kids.color}"></i><i style="background:${CONFIG.teams.adults.color}"></i></div>`);
    this.dialog = d;
    this.sound('error');
    this.mashing = true;
    this.show.audio.setMusic('tension', 0.4);
    this.show.audio.setIntensity(0.8, 2);
    void this.say(KURVE.oldAll, { bubble: false }).catch(() => {});
    await this.until(() => this.done >= 1, LONGEST + 4);
    this.mashing = false;
    this.show.kurt.skip();
    this.show.kurt.hide();
  }

  press(e: PadEvent): void {
    if (e.btn !== 'A' || !e.team || !this.mashing) return;
    this.hit(e.team);
  }

  private hit(team: TeamId): void {
    this.presses[team]++;
    const right = team === 'adults';
    if (this.arrows.length < 60) {
      this.arrows.push({
        team, x: right ? W + 60 : -60, y: rand(120, 900), fx: right ? W + 60 : -60, fy: rand(120, 900),
        tx: rand(-0.42, 0.42) * W * 0.6, ty: rand(-0.4, 0.4) * H * 0.6, t: 0, state: 'fly', vx: 0, vy: 0, r: 0,
      });
    }
    const b = this.dialog?.querySelector('b');
    if (b) {
      b.classList.toggle('down');
      b.style.setProperty('--team', CONFIG.teams[team].color);
    }
  }

  /** How far they are: by presses, but never quicker or slower than what's fun. */
  private progress(dt: number): void {
    this.mashT += dt;
    const all = this.presses.kids + this.presses.adults;
    const need = PRESSES * lerp(1, 0.25, clamp((this.mashT - LEAST) / (LONGEST - LEAST)));
    this.done = Math.max(this.done, Math.min(all / need, this.mashT / LEAST));
    const bars = this.dialog?.querySelectorAll<HTMLElement>('.ob-bar i');
    if (bars) {
      const share = all ? this.presses.kids / all : 0.5;
      bars[0].style.width = `${this.done * share * 100}%`;
      bars[1].style.width = `${this.done * (1 - share) * 100}%`;
    }
    // the letters let go, one after the other
    const n = Math.floor(clamp((this.done - 0.08) / 0.84) * this.letters.length);
    let loose = 0;
    for (const l of this.letters) if (l.loose) loose++;
    const angry = Math.floor(clamp((this.done - 0.12) / 0.2, 0, 4));
    let write = false;
    while (loose < n) {
      const l = pick(this.letters.filter((q) => !q.loose));
      l.loose = true;
      // from now on it lives in the picture, not on the slide
      const at = this.onScreen(l.x - 960, l.y - 540);
      l.x = at.x;
      l.y = at.y;
      l.vx = rand(-160, 160) + this.v.x * 0.2;
      l.vy = rand(-420, -120);
      l.vr = rand(-5, 5);
      loose++;
      write = true;
      this.sound('tick', { pitch: rand(0.7, 1.2), vol: 0.8 });
    }
    if (angry > this.angry) {
      this.angry = angry;
      write = true;
      this.sound('growl', { pitch: 1.9 - angry * 0.12, vol: 0.45 });
      this.kick.r += 0.6;
    }
    if (write) this.write();
  }

  /** From the slide's own pixels (from its middle) to the picture. */
  private onScreen(x: number, y: number): { x: number; y: number } {
    const { p } = this;
    const c = Math.cos(p.r);
    const s = Math.sin(p.r);
    const X = x * p.s * p.sx;
    const Y = y * p.s * p.sy;
    return { x: p.x + X * c - Y * s, y: p.y + X * s + Y * c };
  }

  // ───────────────────────────── it wakes up ─────────────────────────────

  private async wake(): Promise<void> {
    const a = this.show.audio;
    a.setMusic(null, 0.05);
    for (const l of this.letters) l.loose = true;
    this.write();
    this.v = { x: 0, y: 0, r: 0 };
    const d = this.dialog!;
    d.classList.add('sure');
    await this.wait(0.75);
    // two eyes
    this.eyes = ['–', '–'];
    this.sound('beep', { pitch: 0.4, vol: 0.5 });
    await this.tl.tween(0.18, (k) => (this.eyeK = k));
    await this.wait(0.45);
    this.eyes = ['•', '•'];
    this.sound('plop', { pitch: 0.7 });
    await this.wait(0.55);
    this.eyes = ['ò', 'ó'];
    this.sound('glitch', { pitch: 0.6 });
    await this.wait(0.35);
    // and the rest of the face
    this.torn = true;
    this.sound('crunch', { pitch: 0.6, vol: 1.3 });
    await this.tl.tween(0.24, (k) => (this.jaw = k * 0.16), ease.outQuad);
    await this.wait(0.3);
    a.setMusic('boss', 0.05);
    a.setIntensity(1, 0.1);
    this.sound('growl', { pitch: 0.62, vol: 1.6 });
    this.sound('boom', { vol: 0.7 });
    this.rumble(1, 1, 700);
    this.shake = 1;
    d.classList.add('blown');
    this.dialog = null;
    window.setTimeout(() => d.remove(), 900);
    this.home.dim(false);
    void this.tl.tween(0.4, (k) => (this.legs = k), ease.outBack);
    await this.tl.tween(0.2, (k) => {
      this.jaw = lerp(0.16, 1, k);
      this.p.s = lerp(0.6, 0.62, k);
      this.p.y = lerp(398, 440, k);
    }, ease.outBack);
    const from = this.time;
    await this.tl.tween(0.9, () => {
      this.shake = 0.7;
      this.p.r = Math.sin((this.time - from) * 40) * 0.02;
      this.jaw = 0.9 + Math.sin((this.time - from) * 47) * 0.1;
    });
    await this.tl.tween(0.18, (k) => (this.jaw = lerp(0.95, 0.12, k)), ease.inQuad);
    this.sound('clack', { pitch: 0.7 });
  }

  /** It jumps: `to` is where its mouth ends up. */
  private async leap(x: number, y: number, s: number, secs: number, arc: number): Promise<void> {
    const p = this.p;
    // it gathers itself
    await this.tl.tween(0.24, (k) => {
      p.sy = lerp(1, 0.76, k);
      p.sx = lerp(1, 1.1, k);
    }, ease.outQuad);
    const a = { ...p };
    this.sound('whoosh', { pitch: 1.1 });
    await this.tl.tween(secs, (k) => {
      p.x = lerp(a.x, x, k);
      p.y = lerp(a.y, y, k) - Math.sin(k * Math.PI) * arc;
      p.s = lerp(a.s, s, k);
      p.r = Math.sin(k * Math.PI) * 0.22 * Math.sign(x - a.x || 1);
      p.sy = lerp(1.16, 1, k);
      p.sx = lerp(0.92, 1, k);
      this.jaw = lerp(0.1, 1, clamp(k * 1.7));
    }, ease.linear);
    p.sx = p.sy = 1;
  }

  /** A field loses its colour – and a corner. */
  private async bite(): Promise<void> {
    const rects = this.home.rects().filter((q) => q.row > 0);
    const near = rects.filter((q) => q.col >= 2);
    const free = near.filter((q) => !this.home.used(q));
    const t = pick(free.length ? free : near);
    const x = t.x + t.w * 0.8;
    const y = t.y + t.h * 0.35;
    await this.leap(x, y, 0.32, 0.46, 220);
    this.jaw = 0;
    this.shake = 0.6;
    this.sound('crunch', { vol: 1.5 });
    this.sound('clack');
    this.rumble(0.7, 0.4, 160);
    this.home.bite(t);
    this.crumbs(x, y, ['#ffd23f', '#ff4d8d', '#3ddcff', '#4ce0a0', '#ffffff'], 46);
    // and chews
    for (let i = 0; i < 4; i++) {
      await this.tl.tween(0.11, (k) => (this.jaw = Math.sin(k * Math.PI) * 0.35), ease.linear);
      this.sound('gnaw', { pitch: 0.7 + i * 0.08 });
    }
    this.eyes = ['^', '^'];
    await this.wait(0.45);
  }

  private kurtAt(): { x: number; y: number } {
    const el = document.querySelector<HTMLElement>('.kurt-avatar');
    if (!el) return { x: 176, y: 850 };
    const r = el.getBoundingClientRect();
    const s = this.show.stage.scale;
    const f = this.show.stage.frame.getBoundingClientRect();
    if (!r.width) return { x: 176, y: 850 };
    return { x: (r.left + r.width / 2 - f.left) / s, y: (r.top + r.height * 0.46 - f.top) / s };
  }

  private async bitesKurt(): Promise<void> {
    // Kurt is in the layer above: from now on the slide is too
    this.show.stage.hudLayer.appendChild(this.cv);
    const kurt = document.querySelector<HTMLElement>('.kurt');
    kurt?.classList.remove('hidden');
    kurt?.classList.add('alone');
    this.eyes = ['•', '•'];
    this.sound('psst', { pitch: 0.8 });
    await this.wait(0.6);
    this.eyes = ['ò', 'ó'];
    const at = this.kurtAt();
    await this.leap(at.x + 34, at.y - 92, 0.3, 0.55, 240);
    this.jaw = 0.34;
    this.shake = 0.7;
    this.sound('crunch', { vol: 1.5, pitch: 0.85 });
    this.sound('boing', { pitch: 1.3, delay: 0.05 });
    this.rumble(0.8, 0.5, 200);
    this.crumbs(at.x, at.y, ['#eaf6ff', '#9fe8ff', '#ff9f1c'], 30);
    this.chewed = kurt;
    kurt?.classList.add('chewed');
    // he tries to shake it off
    const p = { ...this.p };
    const t0 = this.time;
    const biting = this.tl.tween(9, () => {
      const t = this.time - t0;
      this.p.x = p.x + Math.sin(t * 23) * 26;
      this.p.y = p.y + Math.sin(t * 31) * 14;
      this.p.r = Math.sin(t * 27) * 0.13;
      this.jaw = 0.3 + Math.sin(t * 19) * 0.08;
    }, ease.linear);
    void biting;
    await this.say(KURVE.oldBite);
    await this.wait(0.35);
  }

  // ───────────────────────────── the bin ─────────────────────────────

  private async intoTheBin(): Promise<void> {
    this.sound('swoosh-up', { pitch: 0.8 });
    await this.tl.tween(0.55, (k) => (this.bin.up = k), ease.outBack);
    this.sound('clack', { pitch: 0.7 });
    await this.tl.tween(0.2, (k) => (this.bin.lid = k), ease.outBack);
    // it sucks
    this.sound('hum', { pitch: 1.6, vol: 1.3 });
    this.sound('roll', { pitch: 1.4, vol: 0.7 });
    void this.tl.tween(0.5, (k) => (this.wind = k));
    this.eyes = ['O', 'O'];
    await this.wait(0.55);
    // its face goes with it
    const g = this.paper.getContext('2d')!;
    g.save();
    g.translate(W / 2, H / 2);
    this.paintEyes(g, 0, -140, 1);
    g.restore();
    this.jaw = 0;
    this.sound('squeak', { pitch: 0.7, vol: 1.2 });
    this.sound('whoosh', { pitch: 0.6, vol: 1.3, delay: 0.1 });
    this.chewed?.classList.remove('chewed');
    this.rumble(0.4, 0.9, 700);
    await this.tl.tween(0.95, (k) => (this.genie = k), ease.linear);
    this.gone = true;
    this.wind = 0;
    this.sound('shutter', { pitch: 0.6 });
    await this.tl.tween(0.1, (k) => (this.bin.lid = 1 - k), ease.inQuad);
    this.sound('thud', { vol: 1.4 });
    this.sound('clack', { pitch: 0.5, vol: 1.3 });
    this.shake = 0.8;
    this.crumbs(BIN.x, BIN.y - 10, ['#8e8e96', '#c9c9d2', '#5b5b63'], 26);
    void this.tl.tween(0.5, (k) => (this.bin.r = Math.sin(k * 18) * 0.09 * (1 - k)), ease.linear);
    await this.wait(0.35);
    this.home.hide(false);
  }

  private prizes(): void {
    const n = this.presses;
    const top = Math.max(n.kids, n.adults);
    const x = { kids: 550, adults: 950 };
    const b = this.html('os-count', TEAM_IDS.map((t) =>
      `<div class="${n[t] === top ? 'won' : ''}" style="--team:${CONFIG.teams[t].color}"><i>${CONFIG.teams[t].emoji}</i><b>${formatPoints(this.presses[t])}</b><span>${n[t] === top ? esc(T.oldMost) : '&nbsp;'}</span></div>`).join(''));
    for (const t of TEAM_IDS) {
      if (n[t] === top) this.award(t, MOST, x[t], 700);
      else {
        // (at once: the host may be in a hurry)
        this.show.state.addScore(t, OTHER);
        void this.wait(0.5).then(() => {
          this.pop(`+${OTHER}`, x[t], 700, CONFIG.teams[t].color, 84);
          this.sound('coin');
        });
      }
    }
    void this.wait(3.4).then(() => b.classList.add('out'));
  }

  /** It isn't quite dead. */
  private async growl(): Promise<void> {
    this.show.kurt.hide();
    this.show.audio.setMusic(null, 0.4);
    await this.wait(0.9);
    for (const n of [0.5, 1]) {
      this.sound('rattle', { vol: n });
      await this.tl.tween(0.42, (k) => {
        this.bin.r = Math.sin(k * 40) * 0.07 * n * (1 - k * 0.4);
        this.bin.lid = Math.abs(Math.sin(k * 26)) * 0.12 * n;
      }, ease.linear);
      this.bin.r = 0;
      this.bin.lid = 0;
      await this.wait(0.35);
    }
    this.sound('growl', { pitch: 0.5, vol: 1.2 });
    this.rumble(0.9, 0.2, 500);
    await this.tl.tween(0.5, (k) => {
      this.bin.lid = k * 0.42;
      this.bin.eyes = k;
    }, ease.outQuad);
    await this.wait(0.7);
    await this.tl.tween(0.08, (k) => (this.bin.lid = 0.42 * (1 - k)), ease.inQuad);
    this.bin.eyes = 0;
    this.sound('clack', { pitch: 0.5, vol: 1.2 });
    await this.wait(0.3);
  }

  // ───────────────────────────── every frame ─────────────────────────────

  private crumbs(x: number, y: number, colors: string[], n: number): void {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const f = rand(120, 760);
      this.bits.push({ x, y, vx: Math.cos(a) * f, vy: Math.sin(a) * f - 260, s: rand(7, 22), r: rand(0, 6), vr: rand(-9, 9), life: rand(0.6, 1.3), c: pick(colors) });
    }
  }

  protected update(dt: number): void {
    if (this.mashing) {
      if (this.bots) {
        for (const t of TEAM_IDS) {
          this.botT[t] -= dt;
          if (this.botT[t] < 0) {
            this.botT[t] = rand(0.07, 0.2);
            this.hit(t);
          }
        }
      }
      this.progress(dt);
      // the slide hangs in a spring and is knocked about
      const { p, v, kick } = this;
      const stiff = 120;
      v.x += (960 - p.x) * stiff * dt + kick.x;
      v.y += (398 - p.y) * stiff * dt + kick.y;
      v.r += -p.r * stiff * dt + kick.r;
      this.kick = { x: 0, y: 0, r: 0 };
      const d = Math.exp(-dt * 6);
      v.x *= d;
      v.y *= d;
      v.r *= d;
      p.x += v.x * dt;
      p.y += v.y * dt;
      p.r += v.r * dt;
    }
    for (const l of this.letters) {
      if (!l.loose || l.y > 1300) continue;
      l.vy += 1900 * dt;
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      l.r += l.vr * dt;
    }
    for (const a of this.arrows) this.moveArrow(a, dt);
    this.arrows = this.arrows.filter((a) => a.y < 1250);
    for (const b of this.bits) {
      b.life -= dt;
      b.vy += 1500 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.r += b.vr * dt;
    }
    this.bits = this.bits.filter((b) => b.life > 0);
    this.stride += dt * 16;
    if (this.shake > 0.01 || this.cv.dataset.moved) {
      this.shake *= Math.exp(-dt * 5);
      const k = this.shake * 26 * CONFIG.look.shake;
      this.home.jolt(k > 0.4 ? rand(-k, k) : 0, k > 0.4 ? rand(-k, k) : 0);
      if (k > 0.4) this.cv.dataset.moved = '1';
      else delete this.cv.dataset.moved;
    }
    this.paint();
  }

  private moveArrow(a: Arrow, dt: number): void {
    a.t += dt;
    if (a.state === 'fly') {
      const k = clamp(a.t / 0.17);
      const to = this.onScreen(a.tx / 0.6, a.ty / 0.6);
      a.x = lerp(a.fx, to.x, k);
      a.y = lerp(a.fy, to.y, k);
      if (k >= 1) {
        a.state = 'stuck';
        a.t = 0;
        const side = a.team === 'kids' ? 1 : -1;
        this.kick.x += side * 130;
        this.kick.y += rand(-70, 40);
        this.kick.r += (side * a.ty) / 900 + rand(-0.12, 0.12);
        if (this.time - this.lastClick > 0.035) {
          this.lastClick = this.time;
          this.sound('click', { pitch: rand(0.9, 1.5), vol: 0.7 });
          this.show.input.rumble(a.team, 0, 0.25, 40);
        }
      }
    } else if (a.state === 'stuck') {
      const to = this.onScreen(a.tx / 0.6, a.ty / 0.6);
      a.x = to.x;
      a.y = to.y;
      if (a.t > 0.5 || !this.mashing) {
        a.state = 'fall';
        a.vx = rand(-140, 140);
        a.vy = rand(-280, -40);
      }
    } else {
      a.vy += 2000 * dt;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.r += dt * 5 * Math.sign(a.vx);
    }
  }

  // ───────────────────────────── the picture ─────────────────────────────

  private paint(): void {
    const g = this.cv.getContext('2d')!;
    const b = this.back.getContext('2d')!;
    for (const c of [g, b]) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, W, H);
    }
    if (this.bin.up > 0) this.paintBin(g, true);
    if (!this.gone) {
      if (this.genie > 0) this.paintGenie(g);
      else if (this.chewed) {
        // he's in its mouth: one half behind him, the other in front
        this.paintSlide(b, false);
        this.paintSlide(g, true);
      } else this.paintSlide(g);
    }
    if (this.wind > 0) this.paintWind(g);
    if (this.bin.up > 0) this.paintBin(g, false);
    // the letters that have let go
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${96 * 0.6}px ${ARIAL}`;
    for (const l of this.letters) {
      if (!l.loose || l.y > 1150 || (l.vy === 0 && l.vx === 0)) continue;
      g.save();
      g.translate(l.x, l.y);
      g.rotate(l.r);
      g.lineWidth = 5;
      g.strokeStyle = 'rgba(0,0,0,.55)';
      g.strokeText(l.c, 0, 0);
      g.fillText(l.c, 0, 0);
      g.restore();
    }
    for (const a of this.arrows) paintArrow(g, a);
    for (const b of this.bits) {
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.r);
      g.globalAlpha = clamp(b.life * 3);
      g.fillStyle = b.c;
      g.fillRect(-b.s / 2, -b.s / 2, b.s, b.s * 0.7);
      g.restore();
    }
  }

  /** The line of its teeth, in the slide's pixels from the middle. */
  private tear(g: G, y0: number): void {
    for (let i = 0; i <= TEETH * 2; i++) {
      const x = -W / 2 + (i / (TEETH * 2)) * W;
      const deep = 44 + 20 * Math.sin(i * 2.7);
      g.lineTo(x, y0 + (i % 2 ? deep : -deep));
    }
  }

  /** `upper`: only the upper half, or only the lower. */
  private paintSlide(g: G, upper?: boolean): void {
    const { p } = this;
    const full = p.s > 0.99;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.r);
    g.scale(p.s * p.sx, p.s * p.sy);
    const open = this.jaw * 250;
    const top = -H / 2 - open * 0.55;
    const low = H / 2 + open * 0.45;
    if (!full && upper !== true) {
      g.save();
      g.shadowColor = 'rgba(0,0,0,.6)';
      g.shadowBlur = 60;
      g.shadowOffsetY = 34;
      g.fillStyle = '#212121';
      g.fillRect(-W / 2 + 20, top + 20, W - 40, low - top - 40);
      g.restore();
    }
    if (this.legs > 0 && upper !== true) this.paintLegs(g, low);
    const cut = CUT - H / 2;
    if (!this.torn) {
      g.drawImage(this.paper, -W / 2, -H / 2);
      if (!full) {
        g.strokeStyle = '#8b8b92';
        g.lineWidth = 7;
        g.strokeRect(-W / 2, -H / 2, W, H);
      }
    } else {
      if (upper !== true) this.paintThroat(g, cut, open);
      const half = (above: boolean) => {
        const dy = above ? -open * 0.55 : open * 0.45;
        g.save();
        g.translate(0, dy);
        g.beginPath();
        if (above) {
          g.moveTo(W / 2, -H / 2);
          g.lineTo(-W / 2, -H / 2);
        } else {
          g.moveTo(W / 2, H / 2);
          g.lineTo(-W / 2, H / 2);
        }
        this.tear(g, cut);
        g.closePath();
        g.save();
        g.clip();
        g.drawImage(this.paper, -W / 2, -H / 2);
        // a shadow from the lip, so it isn't quite flat
        const lip = g.createLinearGradient(0, cut + (above ? -170 : 170), 0, cut);
        lip.addColorStop(0, 'rgba(255,255,255,0)');
        lip.addColorStop(1, 'rgba(255,255,255,.22)');
        g.fillStyle = lip;
        g.fillRect(-W / 2, above ? cut - 170 : cut - 70, W, 240);
        g.restore();
        g.lineJoin = 'round';
        g.strokeStyle = '#8b8b92';
        g.lineWidth = 9;
        g.stroke();
        // torn paper is white
        g.beginPath();
        this.tear(g, cut);
        g.strokeStyle = '#ffffff';
        g.lineWidth = 20;
        g.stroke();
        g.restore();
      };
      if (upper !== true) half(false);
      if (upper !== false) half(true);
    }
    if (this.eyeK > 0 && upper !== false) {
      const dy = this.torn ? -open * 0.55 : 0;
      this.paintEyes(g, 0, -140 + dy, 1);
    }
    g.restore();
  }

  private paintThroat(g: G, cut: number, open: number): void {
    const hot = g.createLinearGradient(0, cut - open, 0, cut + open);
    hot.addColorStop(0, '#2a0410');
    hot.addColorStop(0.5, '#a3122e');
    hot.addColorStop(1, '#3a0616');
    g.fillStyle = hot;
    g.fillRect(-W / 2 + 12, cut - open * 0.55 - 70, W - 24, open + 140);
    if (this.jaw > 0.2) {
      g.fillStyle = '#ff6d8e';
      g.beginPath();
      g.ellipse(Math.sin(this.time * 9) * 60, cut + open * 0.45 + 40, 430, 60 + open * 0.42, 0, Math.PI, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#d93d63';
      g.lineWidth = 12;
      g.beginPath();
      g.moveTo(Math.sin(this.time * 9) * 60, cut + open * 0.45 + 30);
      g.lineTo(Math.sin(this.time * 9) * 40, cut + open * 0.45 - open * 0.24);
      g.stroke();
    }
  }

  /** Two letters in Arial. That's all the feeling it has. */
  private paintEyes(g: G, x: number, y: number, k: number): void {
    g.save();
    g.translate(x, y);
    g.fillStyle = this.eyes[0] === 'ò' ? '#ff4d4d' : '#ffffff';
    if (this.eyes[0] === 'ò') {
      g.shadowColor = '#ff2020';
      g.shadowBlur = 40;
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const big = this.eyes[0] === '•' ? 470 : 380;
    g.font = `700 ${big * k}px ${ARIAL}`;
    [-1, 1].forEach((s, i) => {
      const t = this.eyes[i];
      const m = g.measureText(t);
      g.save();
      g.translate(s * 300 * k, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      g.scale(1, this.eyeK);
      g.fillText(t, 0, 0);
      g.restore();
    });
    g.restore();
  }

  private paintLegs(g: G, y: number): void {
    const run = Math.abs(this.p.r) > 0.03 ? 1 : 0.25;
    g.strokeStyle = '#d6d6de';
    g.lineWidth = 26;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const [i, x] of [-620, -250, 250, 620].entries()) {
      const a = Math.sin(this.stride + i * 1.9) * 90 * run;
      const h = 210 * this.legs;
      g.beginPath();
      g.moveTo(x, y - 8);
      g.lineTo(x + a * 0.4 + (x < 0 ? -30 : 30), y + h * 0.5);
      g.lineTo(x + a, y + h);
      g.lineTo(x + a + (x < 0 ? -64 : 64), y + h);
      g.stroke();
    }
  }

  /** Sucked into the bin the way windows disappear on a computer: from the bottom, along a curve. */
  private paintGenie(g: G): void {
    const { p } = this;
    const N = 60;
    const w0 = W * p.s;
    const h0 = H * p.s;
    const place = (v: number) => {
      const k = clamp(this.genie * 1.75 - (1 - v) * 0.75);
      const kx = ease.inOutCubic(k);
      const ky = ease.inCubic(k);
      const over = Math.sin(clamp(k * 1.15) * Math.PI) * 300;
      return {
        k,
        x: lerp(p.x, BIN.x, kx),
        y: lerp(p.y + (v - 0.5) * h0, BIN.y + 60, ky) - over,
        w: lerp(w0, 130, ease.outQuad(clamp(k * 1.25))),
      };
    };
    g.save();
    g.beginPath();
    g.rect(0, 0, W, BIN.y + 20);
    g.clip();
    for (let i = 0; i < N; i++) {
      const a = place(i / N);
      const b = place((i + 1) / N);
      if (a.k >= 1 && b.k >= 1) continue;
      const y = Math.min(a.y, b.y);
      const h = Math.abs(b.y - a.y) + 2.5;
      // a skewed slice, so that the edges are smooth
      g.setTransform(1, 0, (b.x - a.x) / Math.max(1, b.y - a.y || 1) || 0, 1, 0, 0);
      const sx = a.x - y * ((b.x - a.x) / Math.max(1, b.y - a.y || 1) || 0);
      g.fillStyle = '#8b8b92';
      g.fillRect(sx - a.w / 2 - 4, y, a.w + 8, h);
      g.drawImage(this.paper, 0, (i / N) * H, W, H / N, sx - a.w / 2, y, a.w, h);
    }
    g.restore();
  }

  private paintWind(g: G): void {
    g.save();
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const k = (this.time * 1.5 + i * 0.381) % 1;
      const a = -Math.PI * (0.08 + 0.84 * ((i * 0.618) % 1));
      const d0 = 90 + (1 - k) * 640;
      const d1 = d0 + 90 * (1 - k) + 20;
      g.globalAlpha = this.wind * Math.sin(k * Math.PI) * 0.8;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(BIN.x + Math.cos(a) * d0, BIN.y + Math.sin(a) * d0 * 0.9);
      g.lineTo(BIN.x + Math.cos(a) * d1, BIN.y + Math.sin(a) * d1 * 0.9);
      g.stroke();
    }
    g.restore();
  }

  /** The bin: first what's behind the slide, then what's in front. */
  private paintBin(g: G, back: boolean): void {
    const b = this.bin;
    g.save();
    g.translate(BIN.x + b.x, BIN.y + (1 - b.up) * 460 + 330);
    g.rotate(b.r);
    g.translate(0, -330);
    const rx = 150;
    if (back) {
      g.fillStyle = 'rgba(0,0,0,.4)';
      g.beginPath();
      g.ellipse(0, 326, 170, 30, 0, 0, 7);
      g.fill();
      g.fillStyle = '#17171c';
      g.beginPath();
      g.ellipse(0, 0, rx, 34, 0, 0, 7);
      g.fill();
      if (b.lid > 0.3) this.lid(g, b.lid);
      if (b.eyes > 0) {
        const keep = this.eyes;
        const kk = this.eyeK;
        this.eyes = ['ò', 'ó'];
        this.eyeK = 1;
        this.paintEyes(g, Math.sin(this.time * 5) * 14, 2 - 34 * b.eyes, 0.25);
        this.eyes = keep;
        this.eyeK = kk;
      }
      g.restore();
      return;
    }
    const steel = g.createLinearGradient(-rx, 0, rx, 0);
    steel.addColorStop(0, '#6d7582');
    steel.addColorStop(0.18, '#dfe5ee');
    steel.addColorStop(0.42, '#9aa3b2');
    steel.addColorStop(0.75, '#c7cedb');
    steel.addColorStop(1, '#59606d');
    const body = () => {
      g.beginPath();
      g.moveTo(-rx, 0);
      g.lineTo(-rx + 24, 312);
      g.quadraticCurveTo(0, 344, rx - 24, 312);
      g.lineTo(rx, 0);
      g.ellipse(0, 0, rx, 34, 0, 0, Math.PI);
      g.closePath();
    };
    g.fillStyle = steel;
    body();
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = 'rgba(40,46,60,.45)';
    g.lineWidth = 9;
    for (let i = -4; i <= 4; i++) {
      g.beginPath();
      g.moveTo(i * 34, 20);
      g.lineTo(i * 28, 340);
      g.stroke();
    }
    g.restore();
    g.strokeStyle = '#3a404d';
    g.lineWidth = 8;
    body();
    g.stroke();
    g.strokeStyle = '#eef2f8';
    g.lineWidth = 13;
    g.beginPath();
    g.ellipse(0, 0, rx, 34, 0, 0, Math.PI);
    g.stroke();
    // a sign
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#3a404d';
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(-104, 134, 208, 62, 10);
    g.fill();
    g.stroke();
    g.fillStyle = '#2b2f3a';
    g.font = `700 32px ${ARIAL}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(T.oldBin, 0, 167);
    if (b.lid <= 0.3) this.lid(g, b.lid);
    g.restore();
  }

  private lid(g: G, open: number): void {
    g.save();
    g.translate(150, -6);
    g.rotate(open * 1.9);
    g.translate(-150, -open * 14);
    const steel = g.createLinearGradient(-160, 0, 160, 0);
    steel.addColorStop(0, '#7b8492');
    steel.addColorStop(0.25, '#f0f4fa');
    steel.addColorStop(0.6, '#a7b0be');
    steel.addColorStop(1, '#666e7c');
    g.strokeStyle = '#3a404d';
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(-34, -52);
    g.bezierCurveTo(-34, -88, 34, -88, 34, -52);
    g.stroke();
    g.fillStyle = steel;
    g.beginPath();
    g.moveTo(-164, 4);
    g.bezierCurveTo(-150, -70, 150, -70, 164, 4);
    g.quadraticCurveTo(0, 44, -164, 4);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }

  protected tidy(): void {
    this.cv.remove();
    this.back.remove();
    const kurt = document.querySelector<HTMLElement>('.kurt');
    kurt?.classList.remove('chewed', 'alone');
    this.show.hud.setVisible(true);
    this.home.jolt(0, 0);
    this.home.dim(false);
    this.home.hide(false);
  }
}

/** A mouse pointer, the size of a child's hand. */
function paintArrow(g: G, a: Arrow): void {
  g.save();
  g.translate(a.x, a.y);
  if (a.state === 'fall') g.rotate(a.r);
  // it points the way it flies
  g.scale(a.team === 'kids' ? -1 : 1, 1);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, 62);
  g.lineTo(14, 49);
  g.lineTo(24, 73);
  g.lineTo(35, 68);
  g.lineTo(25, 45);
  g.lineTo(44, 44);
  g.closePath();
  g.fillStyle = CONFIG.teams[a.team].color;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 6;
  g.lineJoin = 'round';
  g.stroke();
  g.fill();
  g.restore();
  // the click
  if (a.state === 'stuck' && a.t < 0.22) {
    const k = a.t / 0.22;
    g.save();
    g.globalAlpha = 1 - k;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 6;
    for (let i = 0; i < 7; i++) {
      const w = (i / 7) * Math.PI * 2;
      g.beginPath();
      g.moveTo(a.x + Math.cos(w) * (14 + k * 34), a.y + Math.sin(w) * (14 + k * 34));
      g.lineTo(a.x + Math.cos(w) * (26 + k * 56), a.y + Math.sin(w) * (26 + k * 56));
      g.stroke();
    }
    g.restore();
  }
}
