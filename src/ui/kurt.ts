import { CONFIG } from '../config.ts';
import { Kurt3D } from '../engine/kurt3d.ts';
import { el, esc } from '../engine/util.ts';
import type { Show } from '../engine/show.ts';

/** How Kurt looks right now – he gets upgraded during the show. */
export type KurtLook = 'ascii' | 'svg' | 'none';

export interface SayOpts {
  /** Keep the bubble up this many seconds after speaking. */
  hold?: number;
  look?: KurtLook;
  /** Keep bubble visible after finishing (until next say/hide). Default true. */
  stay?: boolean;
  /** Show the subtitle bubble. Default true. (false = voice + mouth only) */
  bubble?: boolean;
  /** Somebody else is speaking (Kurt's own mouth is shut), at this speed: under 1 is slow and deep. */
  guest?: number;
  /** … and what they're called: it stands over the words instead of his own name. */
  who?: string;
  /** Said from outside the scene (the host's phone), also while the scene is standing still. */
  over?: boolean;
  /** The voice for it, if it has just been made (an mp3). */
  clip?: ArrayBuffer;
}

const ASCII_EYES = { open: 'O   O', blink: '-   -', happy: '^   ^' };

let drawings = 0;

/**
 * Kurt v2: a hand-drawn (well, AI-coded) SVG robot. (Every drawing has its own
 * names for its colours: they'd vanish if the one they were borrowed from was hidden.)
 */
export function kurtSvg(): string {
  const n = ++drawings;
  return `
<svg class="kurt-svg" viewBox="0 0 220 260" xmlns="http://www.w3.org/2000/svg" aria-label="Kunstige Kurt">
  <defs>
    <linearGradient id="kHead${n}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfd8ea"/>
    </linearGradient>
    <linearGradient id="kHat${n}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ff3b6b"/><stop offset="1" stop-color="#ff7a3b"/>
    </linearGradient>
    <filter id="kGlow${n}" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <g class="k-bob">
    <!-- antenna -->
    <line x1="52" y1="78" x2="36" y2="40" stroke="#9aa6c0" stroke-width="5" stroke-linecap="round"/>
    <circle class="k-antenna" cx="34" cy="36" r="9" fill="#ff9f1c" filter="url(#kGlow${n})"/>
    <!-- party hat -->
    <g class="k-hat">
      <polygon points="110,6 82,70 138,70" fill="url(#kHat${n})"/>
      <polygon points="104,20 116,20 122,34 98,34" fill="#ffd23f" opacity=".95"/>
      <polygon points="94,44 126,44 131,56 89,56" fill="#ffd23f" opacity=".95"/>
      <circle cx="110" cy="8" r="9" fill="#ffd23f"/>
    </g>
    <!-- ears -->
    <rect x="18" y="104" width="18" height="46" rx="8" fill="#9aa6c0"/>
    <rect x="184" y="104" width="18" height="46" rx="8" fill="#9aa6c0"/>
    <!-- head -->
    <rect x="30" y="66" width="160" height="124" rx="38" fill="url(#kHead${n})" stroke="#aab4cc" stroke-width="3"/>
    <rect x="48" y="84" width="124" height="88" rx="26" fill="#0b1530"/>
    <g filter="url(#kGlow${n})" fill="#3df5ff" stroke="#3df5ff">
      <ellipse class="k-eye" cx="86" cy="118" rx="12" ry="15"/>
      <ellipse class="k-eye" cx="134" cy="118" rx="12" ry="15"/>
      <path class="k-smile" d="M88 146 Q110 162 132 146" fill="none" stroke-width="6" stroke-linecap="round"/>
      <ellipse class="k-mouth" cx="110" cy="150" rx="13" ry="8" stroke="none"/>
    </g>
    <clipPath id="kScreen${n}"><rect x="48" y="84" width="124" height="88" rx="26"/></clipPath>
    <image class="k-picture" x="48" y="84" width="124" height="88" preserveAspectRatio="xMidYMid slice" clip-path="url(#kScreen${n})"/>
    <!-- body -->
    <rect x="70" y="194" width="80" height="54" rx="22" fill="url(#kHead${n})" stroke="#aab4cc" stroke-width="3"/>
    <text x="110" y="230" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="22" fill="#ff4d8d">AI</text>
    <rect class="k-arm-l" x="44" y="198" width="26" height="14" rx="7" fill="#9aa6c0"/>
    <g class="k-arm-r"><rect x="150" y="198" width="30" height="14" rx="7" fill="#9aa6c0"/><circle cx="184" cy="205" r="10" fill="#ffffff" stroke="#aab4cc" stroke-width="3"/></g>
  </g>
</svg>`;
}

/**
 * Kurt the AI host: a speech bubble (subtitles) plus a small avatar whose
 * mouth follows the voice. In 3D scenes the avatar is hidden and the 3D model
 * reads `mouth` instead.
 */
interface Loan {
  home: HTMLElement;
  was: { look: KurtLook; html: string; hidden: boolean; line: string };
}

export class Kurt {
  look: KurtLook = 'svg';
  /** 0..1 mouth openness while speaking (read by the 3D model). */
  mouth = 0;
  speaking = false;
  /** It's somebody else who's speaking right now. */
  guest = false;
  /** The line that's being said (or was said last). */
  line = '';
  /** How fast his own voice is played: under 1 is slower and deeper (now and then he's very large). */
  voice = 1;
  private box: HTMLElement;
  private avatar: HTMLElement;
  private bubble: HTMLElement;
  private text: HTMLElement;
  private name: HTMLElement;
  private skipFn: (() => void) | null = null;
  private blinkT = 2;
  private token = 0;
  /** While the scene stands still, its lines wait here (see wait). */
  private readonly gates: Promise<void>[] = [];
  /** Who has borrowed the bubble, the latest one last (see lend). */
  private readonly loans: Loan[] = [];
  private typeTarget = '';
  private typePos = 0;

  constructor(private show: Show) {
    this.box = el('div', 'kurt hidden');
    this.avatar = el('div', 'kurt-avatar');
    this.bubble = el('div', 'kurt-bubble');
    this.bubble.innerHTML = `<div class="kurt-name">${esc(CONFIG.botName)}</div><div class="kurt-text"></div>`;
    this.text = this.bubble.querySelector('.kurt-text')!;
    this.name = this.bubble.querySelector('.kurt-name')!;
    this.box.append(this.avatar, this.bubble);
    show.stage.hudLayer.appendChild(this.box);
    this.setLook('svg');
  }

  setLook(look: KurtLook): void {
    this.look = look;
    this.box.dataset.look = look;
    this.worn = null;
    if (look === 'ascii') this.avatar.innerHTML = `<pre class="kurt-ascii"></pre>`;
    else if (look === 'svg') this.avatar.innerHTML = kurtSvg();
    else this.avatar.innerHTML = '';
    this.renderAscii();
  }

  /** His flat figure is on the screen. */
  get visible(): boolean {
    return this.look !== 'none' && !this.box.classList.contains('hidden');
  }

  /** The scene stands still: what it wants to say next has to wait. Gives back how to let it go on. */
  wait(): () => void {
    let open = () => {};
    const gate = new Promise<void>((r) => (open = r));
    this.gates.push(gate);
    return () => {
      const i = this.gates.indexOf(gate);
      if (i >= 0) this.gates.splice(i, 1);
      open();
    };
  }
  private get gate(): Promise<void> | undefined {
    return this.gates[this.gates.length - 1];
  }

  /**
   * Something else borrows Kurt's bubble for a while: it's moved to `layer`, and
   * looks as it did before when it's given back. It may be borrowed by several at
   * once, and they needn't give it back in the right order.
   */
  lend(layer: HTMLElement): () => void {
    const loan: Loan = {
      home: this.box.parentElement!,
      was: { look: this.look, html: this.text.innerHTML, hidden: this.box.classList.contains('hidden'), line: this.line },
    };
    this.loans.push(loan);
    layer.appendChild(this.box);
    this.box.classList.add('hidden');
    return () => {
      const i = this.loans.indexOf(loan);
      if (i < 0) return;
      this.loans.splice(i, 1);
      const next = this.loans[i];
      if (next) {
        // somebody has borrowed it from us in the meantime: they'll give it back to where we had it from
        Object.assign(next, loan);
        return;
      }
      const { home, was } = loan;
      this.token++;
      this.skip();
      this.speaking = false;
      this.setLook(was.look);
      this.text.innerHTML = was.html;
      this.typeTarget = '';
      this.line = was.line;
      this.box.classList.toggle('hidden', was.hidden);
      home.appendChild(this.box);
    };
  }

  /** Say something. Resolves when the line is finished (or skipped with T). */
  async say(text: string, o: SayOpts = {}): Promise<void> {
    while (this.gate && !o.over) await this.gate;
    if (o.look && o.look !== this.look) this.setLook(o.look);
    const token = ++this.token;
    if (o.bubble === false) this.box.classList.add('hidden');
    else this.box.classList.remove('hidden');
    this.bubble.classList.remove('pop');
    void this.bubble.offsetWidth;
    this.bubble.classList.add('pop');
    if (this.look === 'ascii') {
      this.typeTarget = text;
      this.typePos = 0;
      this.text.textContent = '';
    } else {
      this.text.innerHTML = text;
    }
    this.name.textContent = o.who ?? CONFIG.botName;
    this.bubble.classList.toggle('guest', !!o.who);
    this.speaking = true;
    this.line = text;
    this.guest = o.guest !== undefined;
    let skipped = false;
    const skip = new Promise<void>((r) => {
      this.skipFn = () => {
        skipped = true;
        r();
      };
    });
    await Promise.race([this.show.audio.speak(text, o.guest ?? this.voice, o.clip), skip]);
    // (the show has been stopped in the middle of it: what comes after the line has to wait as well)
    while (this.gate && !o.over) await this.gate;
    if (token !== this.token) return;
    this.speaking = false;
    if (this.look === 'ascii') this.text.textContent = text;
    if (o.hold && !skipped) await Promise.race([sleep(o.hold * 1000), skip]);
    if (token !== this.token) return;
    if (o.stay === false) this.hide();
  }

  skip(): void {
    this.show.audio.stopVoice();
    this.skipFn?.();
    this.skipFn = null;
  }

  hide(): void {
    this.token++;
    this.speaking = false;
    this.skipFn?.();
    this.box.classList.add('hidden');
  }

  update(dt: number): void {
    this.mouth = this.show.audio.mouth();
    if (this.speaking && this.mouth === 0 && this.look === 'ascii') this.mouth = 0.4 + 0.4 * Math.sin(performance.now() / 70);
    this.blinkT -= dt;
    const blinking = this.blinkT < 0.12;
    if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 3;

    if (this.look === 'svg') {
      const svg = this.avatar.querySelector('svg');
      if (svg) {
        if (this.worn !== Kurt3D.picture) this.wear(svg, Kurt3D.picture);
        svg.classList.toggle('blink', blinking);
        svg.classList.toggle('talking', this.speaking);
        const m = svg.querySelector<SVGEllipseElement>('.k-mouth');
        if (m) {
          m.setAttribute('ry', String(2 + this.mouth * 14));
          m.style.opacity = this.mouth > 0.05 ? '1' : '0';
        }
        const smile = svg.querySelector<SVGPathElement>('.k-smile');
        if (smile) smile.style.opacity = this.mouth > 0.05 ? '0' : '1';
      }
    } else if (this.look === 'ascii') {
      if (this.typePos < this.typeTarget.length) {
        const before = this.typePos;
        this.typePos = Math.min(this.typeTarget.length, this.typePos + dt * 38);
        if (Math.floor(this.typePos) !== Math.floor(before) && Math.random() < 0.5) this.show.audio.play('type', { vol: 0.5 });
        this.text.textContent = this.typeTarget.slice(0, Math.floor(this.typePos)) + '█';
      }
      this.renderAscii(blinking);
    }
  }

  private worn: HTMLCanvasElement | null = null;
  /** A photograph on his screen (see Kurt3D.picture). */
  private wear(svg: SVGSVGElement, picture: HTMLCanvasElement | null): void {
    this.worn = picture;
    const image = svg.querySelector('.k-picture');
    if (picture) image?.setAttribute('href', picture.toDataURL('image/jpeg', 0.85));
    else image?.removeAttribute('href');
  }

  private renderAscii(blinking = false): void {
    const pre = this.avatar.querySelector('.kurt-ascii');
    if (!pre) return;
    const eyes = blinking ? ASCII_EYES.blink : this.speaking ? ASCII_EYES.open : ASCII_EYES.happy;
    const mouth = this.mouth > 0.55 ? ' (O) ' : this.mouth > 0.2 ? ' (o) ' : ' \\_/ ';
    pre.textContent = [
      '    _|_    ',
      ' .-------. ',
      ` | ${eyes} | `,
      ` | ${mouth} | `,
      " '-------' ",
      '   /| |\\   ',
    ].join('\n');
  }
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
