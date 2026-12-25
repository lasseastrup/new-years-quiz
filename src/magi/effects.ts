import { CONFIG } from '../config.ts';
import type { Show } from '../engine/show.ts';
import { TEAM_IDS } from '../engine/state.ts';
import { clamp, ease, el, rand } from '../engine/util.ts';
import { EFFEKTER } from '../content/magi.ts';
import type { EffectId } from '../remote/protocol.ts';
import { drawRoom, SCREEN } from './room.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT CAN HAPPEN TO THE WHOLE PICTURE: upside down, mirrored, drunk, shaken,
//  very old, very small, dark, slow or fast. The show knows nothing about it: its
//  picture is just turned and moved about in the window.
// ─────────────────────────────────────────────────────────────────────────────

/** How long it takes to turn the picture (seconds). */
const TURN = 0.75;

export class Effects {
  /** What's on, and for how long (seconds). */
  readonly left = new Map<EffectId, number>();
  /** Told when one begins or ends (the wand does the rest: snow, frost, disco …). */
  onChange: (id: EffectId, on: boolean) => void = () => {};
  private readonly tv = document.getElementById('tv')!;
  private readonly room = el('div', 'fit magi-room');
  private painted = false;
  /** 0 = not at all, 1 = all the way. */
  private readonly k: Partial<Record<EffectId, number>> = {};
  private t = 0;
  private jolt = 0;
  private aged = false;
  private readonly dark = el('div', 'magi-dark');
  private readonly night = el('div', 'magi-night');
  private readonly eyes: { d: HTMLElement; x: number; y: number; next: number; open: boolean }[] = [];
  private torch: { x: number; y: number; on: boolean; seen: number } = { x: 960, y: 600, on: false, seen: 0 };
  private readonly old = el('div', 'magi-old');
  private readonly set = el('div', 'magi-set');

  /** `low`: under the glass, so that a cat or a pie is in front of it. `dom`: in front of everything. */
  constructor(
    private readonly show: Show,
    dom: HTMLElement,
    low: HTMLElement,
  ) {
    this.room.hidden = this.dark.hidden = this.old.hidden = this.set.hidden = true;
    document.body.insertBefore(this.room, this.tv);
    low.append(this.old, this.set);
    dom.append(this.dark);
  }

  has(id: EffectId): boolean {
    return this.left.has(id);
  }

  /** The show's speed, if one of these has something to say about it. */
  get pace(): number {
    return this.has('langsom') ? 0.35 : this.has('turbo') ? 1.6 : 1;
  }

  /** On – or off, if it was on already. */
  toggle(id: EffectId): void {
    if (this.left.has(id)) {
      this.end(id);
      return;
    }
    if (id === 'langsom') this.end('turbo');
    if (id === 'turbo') this.end('langsom');
    this.left.set(id, EFFEKTER[id].secs ?? Infinity);
    this.begin(id);
    this.onChange(id, true);
  }
  end(id: EffectId): void {
    if (!this.left.delete(id)) return;
    const { audio } = this.show;
    if (id === 'vend' || id === 'spejl' || id === 'lille') audio.play('boing', { pitch: 1.2, vol: 0.7 });
    if (id === 'mørke') {
      audio.play('poweron', { vol: 0.8 });
      this.dark.hidden = true;
    }
    if (id === 'turbo' || id === 'langsom') audio.play('swoosh-up', { pitch: id === 'turbo' ? 0.7 : 1.3, vol: 0.5 });
    if (id === 'gammel') audio.play('clunk', { vol: 0.6 });
    this.onChange(id, false);
  }
  /** The show goes on to something else. */
  sceneChange(): void {
    this.end('langsom');
    this.end('turbo');
  }

  private begin(id: EffectId): void {
    const { audio } = this.show;
    switch (id) {
      case 'vend':
      case 'spejl':
        audio.play('whoosh', { pitch: 0.7 });
        break;
      case 'slingre':
        audio.play('svup', { pitch: 0.6 });
        break;
      case 'skælv':
        audio.play('growl', { pitch: 0.45, vol: 1.2 });
        audio.play('rattle', { pitch: 0.6 });
        for (const t of TEAM_IDS) this.show.input.rumble(t, 1, 0.8, 3200);
        break;
      case 'gammel':
        if (!this.old.firstChild) this.old.append(snowy(), el('i'));
        audio.play('clunk', { vol: 0.7 });
        audio.play('poweron', { pitch: 0.7, vol: 0.5 });
        break;
      case 'lille':
        audio.play('svup', { pitch: 0.7 });
        if (!this.painted) {
          this.painted = true;
          drawRoom(this.room, this.set);
        }
        break;
      case 'mørke':
        audio.play('poweroff');
        this.torch = { x: 960, y: 620, on: false, seen: 0 };
        this.dark.hidden = false;
        this.dark.replaceChildren(this.night);
        this.eyes.length = 0;
        break;
      case 'langsom':
        audio.play('poweroff', { pitch: 0.6, vol: 0.5 });
        break;
      case 'turbo':
        audio.play('riser', { pitch: 1.3, vol: 0.5 });
        break;
    }
  }

  /** Something heavy has hit the TV. */
  hit(amount: number): void {
    this.jolt = Math.min(1.5, this.jolt + amount);
  }

  /** The torch, in the dark (0–1 from the top left; null = the finger is lifted). */
  point(at: [number, number] | null): void {
    this.torch.on = at !== null;
    if (at) [this.torch.x, this.torch.y] = [at[0] * 1920, at[1] * 1080];
  }

  /** How far an effect has come in or out. */
  private ramp(id: EffectId, dt: number, secs = TURN): number {
    const v = clamp((this.k[id] ?? 0) + ((this.has(id) ? 1 : -1) * dt) / secs);
    this.k[id] = v;
    return v;
  }

  update(dt: number): void {
    this.t += dt;
    const { t } = this;
    for (const [id, s] of [...this.left]) {
      if (s - dt <= 0) this.end(id);
      else this.left.set(id, s - dt);
    }
    // ── the picture's place in the window ──
    const px = this.show.stage.scale;
    const turn = ease.inOutCubic(this.ramp('vend', dt));
    const flip = ease.inOutCubic(this.ramp('spejl', dt));
    const sway = ease.inOutSine(this.ramp('slingre', dt, 1.4));
    const quake = this.has('skælv') ? Math.min(1, (this.left.get('skælv') ?? 0) / 1.2) : 0;
    const small = ease.inOutCubic(this.ramp('lille', dt, 1.1));
    const old = this.ramp('gammel', dt, 0.25);
    this.jolt *= Math.exp(-dt * 9);
    const parts: string[] = [];
    // (the earthquake is ordered on the phone, but it needn't be the worst one ever)
    const shiver = quake * 15 + this.jolt * 15 * CONFIG.look.shake;
    let [x, y] = [0, 0];
    let rot = turn * 180;
    let size = 1;
    if (small > 0) {
      x += (SCREEN.x - 960) * small;
      y += (SCREEN.y - 540) * small;
      size *= 1 + (SCREEN.w / 1920 - 1) * small;
    }
    if (shiver > 0.3) {
      x += Math.sin(t * 31) * shiver * 0.7 + Math.sin(t * 53) * shiver * 0.3;
      y += Math.cos(t * 37) * shiver * 0.7 + Math.sin(t * 59) * shiver * 0.3;
      rot += Math.sin(t * 27) * shiver * 0.045;
      size *= 1 + shiver * 0.0016;
    }
    if (sway > 0) {
      rot += sway * (Math.sin(t * 1.35) * 4.4 + Math.sin(t * 2.3) * 1.6);
      x += sway * Math.sin(t * 0.9) * 55;
      y += sway * Math.cos(t * 1.15) * 30;
      // (so much larger that one never sees past the corners)
      size *= 1 + sway * (0.3 + Math.sin(t * 1.9) * 0.03);
    }
    if (turn > 0 && turn < 1) size *= 1 - Math.sin(turn * Math.PI) * 0.3;
    // (an old set loses its picture now and then)
    const roll = old > 0 ? Math.max(0, Math.sin(t * 0.83) * 8 - 7.2) : 0;
    if (old > 0) y += roll * 260 + Math.sin(t * 47) * 0.9;
    if (x || y) parts.push(`translate(${(x * px).toFixed(1)}px, ${(y * px).toFixed(1)}px)`);
    if (flip > 0) parts.push(`perspective(${2600 * px}px) rotateY(${(flip * 180).toFixed(2)}deg)`);
    if (rot) parts.push(`rotate(${rot.toFixed(3)}deg)`);
    if (size !== 1) parts.push(`scale(${size.toFixed(4)})`);
    const now = parts.join(' ');
    if (this.tv.style.transform !== now) this.tv.style.transform = now;
    // ── what's around it ──
    this.room.hidden = this.set.hidden = small <= 0;
    this.room.style.opacity = this.set.style.opacity = String(clamp(small * 1.6 - 0.5));
    this.old.hidden = old <= 0;
    this.old.style.opacity = String(old);
    const filter = old > 0 ? `grayscale(${old}) sepia(${0.35 * old}) contrast(${1 + 0.2 * old}) brightness(${(1 + old * 0.05).toFixed(3)})` : '';
    if (this.tv.style.filter !== filter) this.tv.style.filter = filter;
    if (old > 0.5 !== this.aged) {
      this.aged = old > 0.5;
      this.show.audio.setAge(this.aged ? 0.6 : this.show.wand.looks.crush);
    }
    if (this.has('mørke')) this.gloom(dt);
  }

  /** Dark, but for the torch – and whoever lives in there. */
  private gloom(dt: number): void {
    const o = this.torch;
    o.seen += ((o.on ? 1 : 0) - o.seen) * (1 - Math.exp(-dt * (o.on ? 14 : 5)));
    const r = 60 + 270 * o.seen + Math.sin(this.t * 21) * 3 * o.seen;
    const { x, y } = this.show.stage.beyond;
    this.night.style.background = `radial-gradient(circle ${r.toFixed(0)}px at ${(o.x + x).toFixed(0)}px ${(o.y + y).toFixed(0)}px, rgba(255,236,190,${(0.1 * o.seen).toFixed(3)}) 0, rgba(4,4,12,${(1 - 0.97 * o.seen).toFixed(3)}) 55%, rgba(4,4,12,.72) 82%, rgba(3,3,9,.965) 100%)`;
    if (this.eyes.length < 7 && Math.random() < dt * 0.9) {
      const d = el('div', 'magi-eyes', '<i><b></b></i><i><b></b></i>');
      const e = { d, x: rand(120, 1800), y: rand(140, 960), next: this.t + rand(1.5, 5), open: true };
      if (Math.hypot(e.x - o.x, e.y - o.y) > 380 && this.eyes.every((q) => Math.hypot(q.x - e.x, q.y - e.y) > 230)) {
        d.style.cssText = `left:${e.x}px;top:${e.y}px;--size:${rand(0.6, 1.35).toFixed(2)};--iris:${['#ffd23f', '#8dff57', '#ff9f1c', '#ffffff'][Math.floor(rand(0, 4))]}`;
        this.dark.append(d);
        this.eyes.push(e);
      }
    }
    for (const e of [...this.eyes]) {
      const [dx, dy] = [o.x - e.x, o.y - e.y];
      const far = Math.hypot(dx, dy) || 1;
      e.d.style.setProperty('--x', `${((dx / far) * 9).toFixed(1)}px`);
      e.d.style.setProperty('--y', `${((dy / far) * 9).toFixed(1)}px`);
      // found: they're off
      if ((o.seen > 0.5 && far < 330) || this.t > e.next + 9) {
        e.d.classList.add('gone');
        window.setTimeout(() => e.d.remove(), 260);
        this.eyes.splice(this.eyes.indexOf(e), 1);
        if (far < 330) this.show.audio.play(Math.random() < 0.5 ? 'squeak' : 'psst', { pitch: rand(1.3, 1.9), vol: 0.45 });
      }
    }
  }

  /** Everything as it was, at once. */
  reset(): void {
    for (const id of [...this.left.keys()]) this.end(id);
  }
}

/** The noise an old set makes of nothing: a small tile, moved about. */
function snowy(): HTMLElement {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const v = Math.random() * 255;
    img.data.set([v, v, v, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  const d = el('b');
  d.style.backgroundImage = `url(${c.toDataURL()})`;
  return d;
}
