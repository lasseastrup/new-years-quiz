import { CONFIG, type TeamId } from '../../config.ts';
import { KURVE, KURVE_TEKST as T } from '../../content/spil/kurve.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { clamp, ease, esc, pick, rand, shuffle } from '../../engine/util.ts';
import { drawMouse, type MouseLook } from './mouse.ts';
import type { HallHome } from './homes.ts';
import { Surprise } from './surprise.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  "Strømsvigt": the television goes off. A little box says there's no signal –
//  for just long enough that somebody gets up to look at the cable. Then two
//  eyes open in the dark: a mouse has taken the plug, and everybody gets a
//  torch. What else there is on a board when nobody's looking is seen as well.
// ─────────────────────────────────────────────────────────────────────────────

const PRIZE = 200;
/** Seconds the light has to be on the mouse. */
const NEED: Record<TeamId, number> = { kids: 2.3, adults: 2.8 };
const REACH: Record<TeamId, number> = { kids: 205, adults: 175 };
/** After this long it gets away. */
const MOST = 38;

interface Torch {
  team: TeamId;
  slot: 0 | 1;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** How bright it is: the batteries are from last year. */
  k: number;
  dim: number;
  on: boolean;
}

interface Thing {
  kind: number;
  x: number;
  y: number;
  /** It has been found. */
  seen: boolean;
  t: number;
}

export class Blackout extends Surprise<HallHome> {
  protected readonly hands = 2;
  private black!: HTMLElement;
  private readonly things = document.createElement('canvas');
  private readonly dark = document.createElement('canvas');
  private kurt!: HTMLElement;
  private words!: HTMLElement;
  private sig: { el: HTMLElement; x: number; y: number; vx: number; vy: number } | null = null;
  private torches: Torch[] = [];
  private finds: Thing[] = [];
  /** The top edge of every name (row 0) and every plate: that's where it runs. */
  private ledges: { x0: number; x1: number; y: number; row: number }[] = [];
  private m = { x: 960, y: 500, dir: 1, run: 0, stride: 0, scared: 0, lit: 0, sit: 1.2, blink: 1, hands: false, plug: true, visible: false };
  private hop: { x0: number; y0: number; x1: number; y1: number; t: number; secs: number; arc: number } | null = null;
  private got: Record<TeamId, number> = { kids: 0, adults: 0 };
  private winner: TeamId | null = null;
  private hunting = false;
  private patience = MOST;
  private gnaw = 0;
  private bots = new URLSearchParams(location.search).has('bots');
  private cut = false;
  /** The music stops a moment before the picture. */
  private stopped = false;

  protected async script(): Promise<void> {
    const a = this.show.audio;
    this.setUp();
    await this.off();
    await this.wait(1.5);
    await this.noSignal();
    await this.wait(0.7);

    // two eyes
    this.kurt.classList.add('open');
    this.sound('beep', { vol: 0.25, pitch: 0.7 });
    await this.wait(0.7);
    await this.whisper(KURVE.dark1);
    this.m.visible = true;
    this.sound('gnaw');
    await this.wait(0.7);
    this.sound('gnaw', { pitch: 1.15 });
    await this.whisper(KURVE.dark2);
    for (const t of this.torches) {
      t.on = true;
      this.sound('click', { pitch: 0.8 + Math.random() * 0.4, vol: 1.3 });
      this.show.input.rumble(t.team, 0.3, 0.3, 90, t.slot);
      await this.wait(0.22);
    }
    this.hunting = true;
    const rule = this.html('bo-rule', esc(T.darkRule));
    void this.whisper(KURVE.dark3).catch(() => {});
    await this.until(() => this.winner !== null, MOST);
    this.hunting = false;
    rule.remove();
    this.show.kurt.skip();
    await this.caught();
    await this.whisper(this.winner ? KURVE.darkFound : KURVE.darkNone);
    this.show.state.set('board1.mouse', true);
    await this.on();
    a.play('tada', { vol: 0.7 });
    await this.say(KURVE.darkOn, { bubble: false });
  }

  // ───────────────────────────── the set ─────────────────────────────

  private setUp(): void {
    const rects = this.home.rects();
    this.ledges = rects.map((q) => ({ x0: q.x + 48, x1: q.x + q.w - 48, y: q.y + 4, row: q.row }));
    for (const c of [this.things, this.dark]) c.className = 'bo-cv';
    this.things.width = 1920;
    this.things.height = 1080;
    this.dark.width = 960;
    this.dark.height = 540;
    this.black = this.html('bo-black');
    this.kurt = this.html('bo-kurt', '<i></i><i></i><b></b>');
    this.words = this.html('bo-words');
    // what's lying about in the dark (not right above each other)
    const spots = shuffle(rects.filter((q) => q.row % 2 === 1)).slice(0, T.darkFind.length);
    this.finds = spots.map((q, i) => ({ kind: i, x: q.x + q.w * rand(0.3, 0.7), y: i === 3 ? q.y + 6 : q.y + q.h - 12, seen: false, t: 0 }));
    const start: [number, number][] = [[430, 900], [1490, 900], [250, 720], [1670, 720]];
    let n = 0;
    for (const slot of [0, 1] as const) {
      for (const team of TEAM_IDS) {
        const [x, y] = start[n++];
        this.torches.push({ team, slot, x, y, vx: 0, vy: 0, k: 0, dim: rand(4, 10), on: false });
      }
    }
    const l = pick(this.ledges.filter((q) => q.row === 2 && Math.abs((q.x0 + q.x1) / 2 - 960) < 500)) ?? this.ledges[0];
    this.m.x = (l.x0 + l.x1) / 2;
    this.m.y = l.y;
  }

  /**
   * The light goes down for a moment, as when somebody has turned on the oven …
   * and then it's the way old televisions did it: the picture falls into a line,
   * and the line into a dot.
   */
  private async off(): Promise<void> {
    const b = this.black;
    b.className = 'bo-black blink';
    this.sound('hum', { pitch: 0.6, vol: 0.9 });
    this.sound('zap', { pitch: 0.5, vol: 0.35, delay: 0.1 });
    await this.tl.tween(1, (v) => {
      const k = Math.sin(v * Math.PI) * 0.55;
      b.style.opacity = k.toFixed(3);
      this.show.stage.bars(k);
    }, ease.inOutSine);
    await this.wait(0.45);
    b.className = 'bo-black';
    b.style.opacity = '';
    b.innerHTML = '<i class="top"></i><i class="bot"></i><i class="line"></i>';
    const [top, bot, line] = [...b.children] as HTMLElement[];
    this.stopped = true;
    this.show.audio.setMusic(null, 0.01);
    this.show.kurt.hide();
    this.sound('poweroff');
    this.rumble(0.9, 0.4, 260);
    await this.tl.tween(0.17, (v) => {
      top.style.height = bot.style.height = `${v * 538}px`;
      this.show.stage.bars(v);
      line.style.opacity = String(v);
      line.style.height = `${14 - v * 9}px`;
    }, ease.inQuad);
    this.cut = true;
    this.home.power(false);
    this.show.hud.setVisible(false);
    this.layer.insertBefore(this.things, this.kurt);
    this.layer.insertBefore(this.dark, this.kurt);
    await this.tl.tween(0.2, (v) => (line.style.width = `${Math.max(10, (1 - v) * 1920)}px`), ease.inQuad);
    await this.tl.tween(0.5, (v) => (line.style.opacity = String(1 - v)), ease.linear);
    b.innerHTML = '';
    this.paint();
  }

  /** Is it really broken? (Somebody usually gets up here.) */
  private async noSignal(): Promise<void> {
    const box = this.html('bo-sig', `<b>${esc(T.noSignal)}</b><span>${esc(T.noSignalSub)}</span>`);
    this.sig = { el: box, x: 700, y: 420, vx: 230, vy: 150 };
    await this.wait(5);
    this.sig = null;
    box.classList.add('out');
    await this.wait(0.3);
    box.remove();
  }

  /** Kurt's voice in the dark, with his words beside his eyes. */
  private async whisper(line: string): Promise<void> {
    this.words.textContent = line;
    this.words.classList.add('on');
    await this.say(line, { bubble: false });
    this.words.classList.remove('on');
  }

  private async caught(): Promise<void> {
    const m = this.m;
    const w = this.winner;
    this.hop = null;
    m.run = 0;
    if (w) {
      m.hands = true;
      m.plug = false;
      m.scared = 0;
      this.sound('squeak', { pitch: 1.5 });
      this.sound('squeak', { pitch: 1.8, delay: 0.25 });
      this.sound('clack', { delay: 0.35 });
      this.award(w, PRIZE, clamp(m.x, 260, 1660), clamp(m.y - 170, 180, 760));
    } else {
      m.visible = false;
      this.sound('squeak', { pitch: 1.3 });
      this.sound('clack', { delay: 0.3 });
    }
    await this.wait(1.1);
  }

  /** The plug goes in again. */
  private async on(): Promise<void> {
    this.sound('poweron');
    await this.wait(0.72);
    this.kurt.classList.remove('open');
    const b = this.black;
    this.things.remove();
    this.dark.remove();
    b.innerHTML = '<i class="top"></i><i class="bot"></i><i class="line"></i>';
    const [top, bot, line] = [...b.children] as HTMLElement[];
    top.style.height = bot.style.height = '538px';
    line.style.opacity = '1';
    await this.tl.tween(0.14, (v) => (line.style.width = `${v * 1920}px`), ease.outQuad);
    this.lights();
    this.rumble(0.8, 0.8, 200);
    await this.tl.tween(0.24, (v) => {
      top.style.height = bot.style.height = `${(1 - v) * 538}px`;
      this.show.stage.bars(1 - v);
      line.style.opacity = String(1 - v);
      line.style.height = `${5 + v * 60}px`;
    }, ease.outQuad);
    b.innerHTML = '';
  }

  private lights(): void {
    if (!this.cut && !this.stopped) return;
    this.cut = this.stopped = false;
    this.show.hud.setVisible(true);
    this.home.hide(false);
  }

  protected tidy(): void {
    this.show.stage.bars(0);
    this.lights();
  }

  // ───────────────────────────── every frame ─────────────────────────────

  protected update(dt: number): void {
    const s = this.sig;
    if (s) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x < 40 || s.x > 1920 - 560) s.vx = Math.abs(s.vx) * (s.x < 40 ? 1 : -1);
      if (s.y < 40 || s.y > 1080 - 230) s.vy = Math.abs(s.vy) * (s.y < 40 ? 1 : -1);
      s.el.style.transform = `translate(${s.x}px, ${s.y}px)`;
    }
    if (!this.cut) return;
    this.shine(dt);
    this.scurry(dt);
    this.look();
    this.paint();
  }

  private shine(dt: number): void {
    for (const t of this.torches) {
      const s = this.show.input.stick(t.team, t.slot);
      let sx = s.x;
      let sy = s.y;
      if (this.bots && this.hunting) {
        const d = Math.hypot(this.m.x - t.x, this.m.y - 40 - t.y);
        const wob = t.slot + (t.team === 'kids' ? 0 : 2);
        sx = clamp((this.m.x - t.x) / 260, -1, 1) * (d > 40 ? 0.62 : 0) + Math.sin(this.time * 2 + wob * 2) * 0.3;
        sy = clamp((this.m.y - 40 - t.y) / 260, -1, 1) * (d > 40 ? 0.62 : 0) + Math.cos(this.time * 1.7 + wob) * 0.3;
      }
      const k = 1 - Math.exp(-dt * 9);
      t.vx += (sx * 1250 - t.vx) * k;
      t.vy += (sy * 1250 - t.vy) * k;
      t.x = clamp(t.x + t.vx * dt, 40, 1880);
      t.y = clamp(t.y + t.vy * dt, 60, 1040);
      // now and then a torch has to be shaken
      t.dim -= dt;
      const weak = t.dim < 0 && t.dim > -0.8;
      if (t.dim < -0.8) t.dim = rand(6, 14);
      const want = !t.on ? 0 : weak ? 0.3 + 0.12 * Math.sin(this.time * 9) : 1;
      t.k += (want - t.k) * (1 - Math.exp(-dt * 9));
    }
    // what they find on the way
    for (const f of this.finds) {
      f.t += dt;
      if (f.seen || !this.hunting) continue;
      if (this.torches.some((t) => t.k > 0.5 && Math.hypot(t.x - f.x, t.y - (f.y - 45)) < 95)) {
        f.seen = true;
        f.t = 0;
        this.sound('pop', { pitch: 0.8, vol: 0.7 });
        if (f.kind === 1) void this.whisper(KURVE.darkBear).catch(() => {});
        if (f.kind === 3) this.sound('squeak', { pitch: 2.2, vol: 0.6 });
        if (f.kind === 5) this.sound('growl', { pitch: 1.5, vol: 0.5 });
      }
    }
  }

  private scurry(dt: number): void {
    const m = this.m;
    m.blink -= dt;
    if (m.blink < -0.1) m.blink = rand(1, 3);
    if (!m.visible) return;
    let lit = false;
    for (const t of TEAM_IDS) {
      const on = this.torches.some((q) => q.team === t && q.k > 0.4 && Math.hypot(q.x - m.x, q.y - (m.y - 35)) < REACH[t] * 0.66);
      if (!on || !this.hunting) continue;
      lit = true;
      this.got[t] += dt;
      if (this.got[t] >= NEED[t] && !this.winner) this.winner = t;
    }
    m.lit = lit ? m.lit + dt : Math.max(0, m.lit - dt * 0.5);
    m.scared += ((lit ? 1 : 0) - m.scared) * (1 - Math.exp(-dt * 10));
    if (this.winner || m.hands) return;
    if (this.hunting) this.patience -= dt;

    if (this.hop) {
      const h = this.hop;
      h.t += dt;
      const k = clamp(h.t / h.secs);
      m.x = h.x0 + (h.x1 - h.x0) * k;
      m.y = h.y0 + (h.y1 - h.y0) * k - Math.sin(k * Math.PI) * h.arc;
      m.stride += dt * 21;
      if (Math.floor(m.stride * 1.3) !== Math.floor((m.stride - dt * 21) * 1.3)) this.sound('tick', { vol: 0.5, pitch: rand(1.6, 2.2) });
      if (k >= 1) {
        this.hop = null;
        m.run = 0;
        m.sit = rand(0.7, 1.7);
        m.lit = 0;
      }
      return;
    }
    m.sit -= dt;
    this.gnaw -= dt;
    if (this.gnaw < 0) {
      this.gnaw = rand(0.5, 1.1);
      this.sound('gnaw', { vol: 0.7, pitch: rand(0.9, 1.2) });
    }
    // the light frightens it away – after a moment of staring into it
    if (m.lit > 0.62 || m.sit < 0) this.run();
  }

  private run(): void {
    const m = this.m;
    const far = (l: { x0: number; x1: number; y: number }): number => Math.hypot(clamp(m.x, l.x0, l.x1) - m.x, l.y - m.y);
    const here = this.ledges.reduce((a, b) => (far(b) < far(a) ? b : a)).row;
    // most often along the edge, now and then up or down to another
    const other = clamp(here + pick([-1, 1]), 0, Math.max(...this.ledges.map((l) => l.row)));
    const row = Math.random() < 0.55 ? here : other;
    const places = this.ledges.filter((l) => l.row === row);
    let l = places[0];
    let x = 0;
    for (let n = 0; n < 12; n++) {
      l = pick(places);
      x = rand(l.x0, l.x1);
      const lit = this.torches.some((t) => Math.hypot(t.x - x, t.y - l.y) < 330);
      if (Math.abs(x - m.x) > 380 && !lit) break;
    }
    const d = Math.hypot(x - m.x, l.y - m.y);
    if (m.lit > 0.3) this.sound('squeak', { pitch: rand(1.2, 1.7), vol: 0.8 });
    this.hop = { x0: m.x, y0: m.y, x1: x, y1: l.y, t: 0, secs: clamp(d / 1150, 0.28, 1.3), arc: row === here ? 0 : 90 };
    m.dir = x > m.x ? 1 : -1;
    m.run = 1;
  }

  /** Kurt's eyes follow the mouse. */
  private look(): void {
    const dx = clamp((this.m.x - 200) / 900, -1, 1) * 9;
    const dy = clamp((this.m.y - 900) / 500, -1, 1) * 9;
    this.kurt.style.setProperty('--ex', `${this.m.visible ? dx : 0}px`);
    this.kurt.style.setProperty('--ey', `${this.m.visible ? dy : 0}px`);
    this.kurt.style.setProperty('--mouth', String(0.12 + this.show.kurt.mouth * 1.1));
    this.kurt.classList.toggle('blink', this.m.blink < 0);
  }

  // ───────────────────────────── the picture ─────────────────────────────

  private paint(): void {
    const g = this.things.getContext('2d')!;
    g.clearRect(0, 0, 1920, 1080);
    for (const f of this.finds) drawFind(g, f.kind, f.x, f.y, this.time, f.seen);
    for (const f of this.finds) {
      if (!f.seen) continue;
      const k = clamp(f.t * 5);
      g.save();
      g.translate(f.x, f.y - 118);
      g.scale(k, k);
      g.font = '600 34px Fredoka, sans-serif';
      g.textAlign = 'center';
      g.lineWidth = 9;
      g.strokeStyle = 'rgba(8,4,24,.9)';
      g.strokeText(T.darkFind[f.kind], 0, 0);
      g.fillStyle = '#ffe9a8';
      g.fillText(T.darkFind[f.kind], 0, 0);
      g.restore();
    }
    const m = this.m;
    const look: MouseLook = { dir: m.dir, stride: m.stride, run: m.run, t: this.time, plug: m.plug, scared: m.scared, hands: m.hands, blink: m.blink < 0 };
    if (m.visible) drawMouse(g, m.x, m.y, look, 1.05);

    const d = this.dark.getContext('2d')!;
    d.setTransform(1, 0, 0, 1, 0, 0);
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, 960, 540);
    // pitch black until there's a torch: nobody must guess that it's a joke
    d.fillStyle = this.torches.some((t) => t.on) ? 'rgba(1, 2, 8, 0.985)' : '#000';
    d.fillRect(0, 0, 960, 540);
    d.scale(0.5, 0.5);
    for (const t of this.torches) {
      if (t.k < 0.02) continue;
      const r = REACH[t.team] * (0.97 + Math.sin(this.time * 7 + t.x) * 0.012);
      d.globalCompositeOperation = 'destination-out';
      const h = d.createRadialGradient(t.x, t.y, 0, t.x, t.y, r);
      h.addColorStop(0, `rgba(0,0,0,${t.k})`);
      h.addColorStop(0.6, `rgba(0,0,0,${0.94 * t.k})`);
      h.addColorStop(0.82, `rgba(0,0,0,${0.5 * t.k})`);
      h.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = h;
      d.beginPath();
      d.arc(t.x, t.y, r, 0, 7);
      d.fill();
    }
    d.globalCompositeOperation = 'lighter';
    for (const t of this.torches) {
      if (t.k < 0.02) continue;
      const r = REACH[t.team];
      const c = CONFIG.teams[t.team].color;
      // dust in the beam, from whoever is holding it
      const ox = t.team === 'kids' ? 380 + t.slot * 240 : 1540 - t.slot * 240;
      const a = Math.atan2(t.y - 1180, t.x - ox) + Math.PI / 2;
      const cone = d.createLinearGradient(ox, 1180, t.x, t.y);
      cone.addColorStop(0, 'rgba(255,240,205,0)');
      cone.addColorStop(1, `rgba(255,240,205,${0.1 * t.k})`);
      d.fillStyle = cone;
      d.beginPath();
      d.moveTo(ox - 12, 1180);
      d.lineTo(ox + 12, 1180);
      d.lineTo(t.x + Math.cos(a) * r * 0.86, t.y + Math.sin(a) * r * 0.86);
      d.lineTo(t.x - Math.cos(a) * r * 0.86, t.y - Math.sin(a) * r * 0.86);
      d.fill();
      const w = d.createRadialGradient(t.x, t.y, 0, t.x, t.y, r);
      w.addColorStop(0, `rgba(255,236,190,${0.16 * t.k})`);
      w.addColorStop(0.8, `rgba(255,226,170,${0.07 * t.k})`);
      w.addColorStop(1, 'rgba(255,226,170,0)');
      d.fillStyle = w;
      d.beginPath();
      d.arc(t.x, t.y, r, 0, 7);
      d.fill();
      d.globalAlpha = 0.85 * t.k;
      d.strokeStyle = c;
      d.lineWidth = 7;
      d.beginPath();
      d.arc(t.x, t.y, r * 0.93, 0, 7);
      d.stroke();
      d.globalAlpha = 1;
    }
    if (m.visible) {
      // two points of light where it's sitting, now and then
      if (m.blink > 0 && !m.hands && Math.sin(this.time * 1.9) > -0.5) {
        d.fillStyle = 'rgba(255,214,110,.95)';
        d.beginPath();
        d.arc(m.x + m.dir * 50, m.y - 50, 5, 0, 7);
        d.arc(m.x + m.dir * 38, m.y - 51, 4.4, 0, 7);
        d.fill();
      }
      // how close each team is
      TEAM_IDS.forEach((t, i) => {
        const k = clamp(this.got[t] / NEED[t]);
        if (k <= 0.01) return;
        d.strokeStyle = CONFIG.teams[t].color;
        d.lineWidth = 13;
        d.lineCap = 'round';
        d.beginPath();
        d.arc(m.x, m.y - 38, 92 + i * 18, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
        d.stroke();
      });
    }
    d.globalCompositeOperation = 'source-over';
  }
}

// ───────────────────────────── what's lying about ─────────────────────────────

/** In the order of KURVE_TEKST.darkFind: a sock, a teddy, false teeth, a bat, a cheese, a slide. */
function drawFind(g: CanvasRenderingContext2D, kind: number, x: number, y: number, t: number, seen: boolean): void {
  const S = Math.sin;
  g.save();
  g.translate(x, y);
  g.lineJoin = g.lineCap = 'round';
  const oval = (cx: number, cy: number, rx: number, ry: number, c: string, rot = 0) => {
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, rot, 0, 7);
    g.fill();
  };
  switch (kind) {
    case 0: {
      g.rotate(-0.12);
      g.beginPath();
      g.moveTo(-16, -84);
      g.lineTo(18, -84);
      g.lineTo(18, -36);
      g.quadraticCurveTo(20, -24, 44, -20);
      g.quadraticCurveTo(62, -14, 54, 0);
      g.lineTo(-2, 0);
      g.quadraticCurveTo(-20, -4, -16, -30);
      g.closePath();
      g.save();
      g.clip();
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? '#ffffff' : '#ff5577';
        g.fillRect(-40, -84 + i * 11, 120, 11);
      }
      g.fillStyle = '#36c6ff';
      g.fillRect(-40, -84, 120, 13);
      oval(56, -6, 16, 14, '#36c6ff');
      g.restore();
      // it has a hole, naturally
      oval(0, -30, 7, 5, '#2a1830', 0.4);
      break;
    }
    case 1: {
      // his teddy: it has an aerial, and the same party hat
      oval(-19, 0, 14, 9, '#b8793f');
      oval(19, 0, 14, 9, '#b8793f');
      oval(0, -28, 26, 28, '#c98a4b');
      oval(0, -24, 16, 18, '#f0cfa0');
      oval(-29, -36, 9, 17, '#b8793f', 0.7);
      oval(29, -36, 9, 17, '#b8793f', -0.7);
      oval(-20, -86, 10, 10, '#b8793f');
      oval(20, -86, 10, 10, '#b8793f');
      oval(0, -68, 27, 23, '#c98a4b');
      g.fillStyle = '#0b1530';
      g.beginPath();
      g.roundRect(-18, -80, 36, 22, 9);
      g.fill();
      oval(-8, -69, 4, seen ? 5 : 1.4, '#3df5ff');
      oval(8, -69, 4, seen ? 5 : 1.4, '#3df5ff');
      g.strokeStyle = '#8d8aa5';
      g.lineWidth = 3.5;
      g.beginPath();
      g.moveTo(0, -90);
      g.lineTo(7, -106);
      g.stroke();
      oval(7, -108, 6, 6, '#ff9f1c');
      break;
    }
    case 2: {
      // in a glass of water, chattering when somebody looks
      const open = seen ? 6 + Math.abs(S(t * 16)) * 9 : 5;
      g.fillStyle = 'rgba(150,215,255,.4)';
      g.beginPath();
      g.roundRect(-34, -74, 68, 74, 8);
      g.fill();
      g.strokeStyle = 'rgba(230,248,255,.9)';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(-36, -92);
      g.lineTo(-32, -2);
      g.lineTo(32, -2);
      g.lineTo(36, -92);
      g.stroke();
      for (const s of [-1, 1]) {
        g.fillStyle = '#ff7f95';
        g.beginPath();
        g.ellipse(0, -36 + s * open, 25, 12, 0, s > 0 ? 0 : Math.PI, s > 0 ? Math.PI : Math.PI * 2);
        g.fill();
        g.fillStyle = '#ffffff';
        for (let i = -3; i <= 3; i++) {
          g.beginPath();
          g.roundRect(i * 6.6 - 2.9, -36 + s * open - (s > 0 ? 0 : 1) * 0 - (s > 0 ? 9 : 0), 5.8, 9, 2);
          g.fill();
        }
      }
      break;
    }
    case 3: {
      // hanging from the edge above, asleep
      const w = seen ? 0.5 + S(t * 22) * 0.4 : 0.1;
      g.strokeStyle = '#3a3150';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(-8, 0);
      g.lineTo(-6, 20);
      g.moveTo(8, 0);
      g.lineTo(6, 20);
      g.stroke();
      for (const s of [-1, 1]) {
        g.fillStyle = '#4c4168';
        g.beginPath();
        g.moveTo(s * 8, 26);
        g.quadraticCurveTo(s * (30 + w * 70), 20 - w * 20, s * (22 + w * 80), 74 - w * 40);
        g.quadraticCurveTo(s * (18 + w * 40), 62, s * 8, 84);
        g.fill();
      }
      oval(0, 48, 18, 28, '#5f5280');
      oval(0, 84, 17, 15, '#6d5f92');
      oval(-11, 98, 5, 10, '#6d5f92', 0.3);
      oval(11, 98, 5, 10, '#6d5f92', -0.3);
      oval(-6, 82, 3.6, seen ? 4.6 : 1, seen ? '#ffffff' : '#241c38');
      oval(6, 82, 3.6, seen ? 4.6 : 1, seen ? '#ffffff' : '#241c38');
      break;
    }
    case 4: {
      g.fillStyle = '#ffc83a';
      g.beginPath();
      g.moveTo(-52, 0);
      g.lineTo(-52, -34);
      g.lineTo(46, -66);
      g.quadraticCurveTo(60, -36, 52, 0);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffe08a';
      g.beginPath();
      g.moveTo(-52, -34);
      g.lineTo(46, -66);
      g.quadraticCurveTo(54, -50, 56, -40);
      g.closePath();
      g.fill();
      for (const [a, b, r] of [[-28, -14, 9], [6, -26, 11], [32, -10, 8], [14, -4, 5]]) oval(a, b, r, r * 0.85, '#d99a1a');
      // it has been here for a while
      for (const [a, b, r] of [[-44, -6, 8], [40, -30, 9], [-10, -40, 7]]) oval(a, b, r, r * 0.7, 'rgba(110,190,120,.8)');
      g.strokeStyle = 'rgba(160,230,150,.75)';
      g.lineWidth = 3;
      for (const k of [-1, 0, 1]) {
        g.beginPath();
        for (let i = 0; i < 9; i++) g.lineTo(k * 26 + S(i * 1.1 + t * 3 + k) * 6, -76 - i * 5);
        g.stroke();
      }
      break;
    }
    default: {
      // one of the old slides has grown legs
      const run = seen ? S(t * 18) * 9 : 0;
      g.strokeStyle = '#c9c9d2';
      g.lineWidth = 6;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(s * 22, -26);
        g.lineTo(s * 24 + run * s, -2);
        g.lineTo(s * 24 + run * s + 11, -2);
        g.stroke();
      }
      g.translate(0, seen ? Math.abs(run) * -0.6 : 0);
      g.fillStyle = '#212121';
      g.strokeStyle = '#9aa0a6';
      g.lineWidth = 3;
      g.beginPath();
      g.rect(-54, -92, 108, 66);
      g.fill();
      g.stroke();
      g.fillStyle = '#ffffff';
      g.font = '15px Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText('Dagsorden', 0, -36);
      const wide = seen ? 9 : 2;
      oval(-17, -66, 9, wide, '#ffffff');
      oval(17, -66, 9, wide, '#ffffff');
      if (seen) {
        oval(-15, -65, 3.6, 4, '#17171c');
        oval(19, -65, 3.6, 4, '#17171c');
      }
    }
  }
  g.restore();
}
