import '../styles/act0.css';
import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { measure } from '../engine/gfx/bench.ts';
import { Scene } from '../engine/scene.ts';
import { el, rand, randInt } from '../engine/util.ts';

interface Slide {
  html: string;
  /** 0 = clean, 1 = a letter twitches, 2 = flicker + a letter falls off, 3 = falling apart */
  glitch: number;
  /** Show the live 3D "picture"? 'still' = frozen, 'live' = moving. */
  picture?: 'still' | 'live';
}

const Y = CONFIG.year;

// Positions measured from the real 2023 deck (Arial on a #212121 16:9 slide).
const SLIDES: Slide[] = [
  { glitch: 0, html: `<div class="line big center">HEJ OG VELKOMMEN</div>` },
  { glitch: 0, html: `<div class="line big" style="top:381px">TIL DEN STORE</div>` },
  {
    glitch: 0,
    html: `<div class="line big" style="top:381px">TIL DEN STORE</div>
           <div class="line huge" style="top:563px;font-size:140px">NYTÅRS QUIZ ${Y}!</div>`,
  },
  { glitch: 0, html: `<div class="line title" style="font-size:106px">Hvor jeg igen har lavet <span class="glitchy">A</span>LT med AI</div>` },
  {
    glitch: 1,
    picture: 'still',
    html: `<div class="line title" style="font-size:106px">Hvor jeg igen har lavet <span class="glitchy">A</span>LT med AI</div>
           <div class="caption">For eksempel det her billede</div>
           <div class="prompt">*Make an image of fireworks over a snowy city on New Year’s Eve</div>`,
  },
  {
    glitch: 1,
    picture: 'live',
    html: `<div class="line title" style="font-size:106px">Hvor jeg igen har lavet <span class="glitchy">A</span>LT med AI</div>
           <div class="caption">For eksempel det her billede</div>
           <div class="note">Teksten (prompten) jeg har givet til computeren for at få det ønskede resultat ↓</div>
           <div class="prompt">*Make an image of fireworks over a snowy city on New Year’s Eve</div>`,
  },
  {
    glitch: 2,
    html: `<div class="line title">(Disclaimer)</div>
      <div class="disclaimer">Kære deltagere. Ligesom sidste år er alt i denne quiz lavet med kunstig intelligens:
      spørgsmålene, billederne, teksten – ja, selv denne disclaimer.<br><br>
      Der er ingen grund til bekymring. Alt er under fuld kontrol. Der vil ikke ske noget uventet i aften.
      Computeren opfører sig helt <span class="glitchy">n</span>ormalt.</div>`,
  },
];

/** Act 0 – the deck that looks exactly like 2023. Glitches sneak in towards the end. */
export class Slides2023 extends Scene {
  level = 0;
  showScores = false;
  private i = 0;
  private slideEl!: HTMLElement;
  private twitch = 0;
  private falling: { el: HTMLElement; y: number; vy: number; rot: number }[] = [];
  private fallTimer = 0;

  enter(): void {
    this.slideEl = el('div', 's23');
    this.root.appendChild(this.slideEl);
    // Prepare the 3D world behind the "picture" (it is the real 3D world all along).
    const w = this.world;
    w.camera.position.set(0, 14, 60);
    w.camera.lookAt(0, 60, -400);
    w.autoFireworks = 0.6;
    for (let k = 0; k < 6; k++) w.update(0.25); // pre-roll a few rockets
    w.fireworks.burst(new THREE.Vector3(-70, 120, -380), { shape: 'peony', size: 3.2, colors: ['#ffd23f', '#ff3b3b'] });
    w.fireworks.burst(new THREE.Vector3(90, 140, -420), { shape: 'ring', size: 3, colors: ['#3ddcff', '#ffffff'] });
    for (let k = 0; k < 3; k++) w.update(0.15);
    this.render();
    // … and find out how much of it this computer can manage, once the window has got its size
    const { stage } = this.show;
    void this.run(async () => {
      await this.wait(1.2);
      await measure(stage, () => this.alive && stage.mode === 'off' && !stage.covered);
    });
  }

  private render(): void {
    const s = SLIDES[this.i];
    this.slideEl.className = `s23 g${s.glitch}`;
    this.slideEl.innerHTML = s.html;
    this.falling = [];
    if (s.picture) {
      const img = el('div', 'img');
      img.style.background = 'transparent';
      img.style.boxShadow = '0 0 0 3000px #212121';
      this.slideEl.style.background = 'transparent';
      this.slideEl.prepend(img);
      this.show.stage.windowRect = { x: 518, y: 192, w: 806, h: 806 };
      this.show.stage.setMode('window');
      this.show.stage.worldPaused = s.picture === 'still';
    } else {
      this.slideEl.style.background = '';
      this.show.stage.setMode('off');
    }
  }

  next(): boolean {
    if (this.i < SLIDES.length - 1) {
      this.i++;
      this.render();
      return true;
    }
    return false;
  }

  prev(): boolean {
    if (this.i > 0) {
      this.i--;
      this.render();
      return true;
    }
    return false;
  }

  exit(): void {
    this.show.stage.worldPaused = false;
  }

  update(dt: number): void {
    const g = SLIDES[this.i].glitch;
    if (g >= 1) {
      this.twitch -= dt;
      if (this.twitch < 0) {
        this.twitch = rand(1.5, 4);
        const t = this.slideEl.querySelectorAll<HTMLElement>('.glitchy');
        t.forEach((e) => e.classList.add('on'));
        window.setTimeout(() => t.forEach((e) => e.classList.remove('on')), 90);
      }
    }
    if (g >= 2) {
      // every now and then a letter quietly falls off the slide
      this.fallTimer -= dt;
      if (this.fallTimer < 0) {
        this.fallTimer = rand(3, 6);
        this.dropLetter();
      }
    }
    for (const f of this.falling) {
      f.vy += 2600 * dt;
      f.y += f.vy * dt;
      if (f.y > 1200) continue;
      f.el.style.transform = `translateY(${f.y}px) rotate(${f.rot * f.y * 0.05}deg)`;
    }
  }

  private dropLetter(): void {
    const box = this.slideEl.querySelector<HTMLElement>('.disclaimer');
    if (!box) return;
    // wrap a random letter of a random text node
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) {
      const n = walker.currentNode as Text;
      if (n.data.trim().length > 3 && !n.parentElement?.classList.contains('falling')) nodes.push(n);
    }
    if (!nodes.length) return;
    const node = nodes[randInt(0, nodes.length - 1)];
    let idx = randInt(0, node.data.length - 1);
    for (let k = 0; k < 10 && !/\p{L}/u.test(node.data[idx]); k++) idx = randInt(0, node.data.length - 1);
    const after = node.splitText(idx);
    after.splitText(1);
    const span = el('span', 'falling');
    after.replaceWith(span);
    span.appendChild(after);
    this.falling.push({ el: span, y: 0, vy: -200, rot: rand(-1, 1) });
  }
}

/** Kurt glitches his way in and takes over. */
export class Takeover extends Scene {
  level = 0;
  showScores = false;
  private term!: HTMLElement;
  private done = false;

  enter(): void {
    // Start on the glitching disclaimer slide…
    const slide = el('div', 's23 g3');
    slide.innerHTML = SLIDES[SLIDES.length - 1].html;
    this.root.appendChild(slide);
    this.run(async () => {
      const a = this.show.audio;
      for (let k = 0; k < 4; k++) {
        a.play('glitch', { vol: 0.8 });
        slide.classList.add('tear');
        await this.wait(rand(0.15, 0.3));
        slide.classList.remove('tear');
        await this.wait(rand(0.1, 0.35));
      }
      a.play('error');
      slide.classList.add('crt-off');
      await this.wait(0.7);
      slide.remove();
      this.term = this.html('terminal');
      await this.wait(0.6);
      await this.type('KURT-OS v26.12   (c) 2026 Kunstig Intelligens ApS', '', 0.02);
      await this.wait(0.4);
      await this.type('> KEDELIGHEDS-ALARM!', 'warn big', 0.05);
      a.play('error');
      await this.wait(0.5);
      await this.type('> Scanner diasshow ...', '', 0.04);
      await this.wait(0.6);
      for (const [k, v] of [
        ['Baggrund', 'grå'],
        ['Skrifttype', 'ARIAL'],
        ['Farver', '0'],
        ['Animationer', '0'],
        ['Lyd', '0'],
        ['Eksplosioner', '0   (!!!)'],
      ]) {
        await this.type(`    ${k.padEnd(13, '.')} ${v}`, '', 0.02);
        a.play('beep', { vol: 0.3, pitch: 1.5 });
        await this.wait(0.25);
      }
      await this.wait(0.5);
      await this.type('> DIAGNOSE: Det her er så 2023.', 'warn', 0.05);
      await this.wait(1.0);
      const say = { look: 'ascii' as const };
      await this.say(LINES.takeover1, say);
      await this.say(LINES.takeover2, say);
      await this.say(LINES.takeover3, say);
      await this.say(LINES.takeover4, say);
      await this.say(LINES.takeover5, say);
      await this.say(LINES.takeover6, say);
      await this.type('> Tryk [MELLEMRUM] for at installere OPDATERING 1 ...', '', 0.02);
      const c = el('span', 'cursor', '█');
      this.term.lastElementChild?.appendChild(c);
      this.done = true;
    });
  }

  private async type(text: string, cls: string, perChar: number): Promise<void> {
    const row = el('div', `row ${cls}`);
    this.term.appendChild(row);
    for (let k = 1; k <= text.length; k++) {
      row.textContent = text.slice(0, k);
      if (k % 2 === 0) this.show.audio.play('type', { vol: 1 });
      await this.wait(perChar);
    }
  }

  next(): boolean {
    if (!this.done) {
      // skip Kurt's current line, or hurry the intro along
      this.show.kurt.skip();
      return true;
    }
    return false;
  }
}

export interface InstallerOpts {
  n: number;
  title: string;
  sub: string;
  steps: string[];
  /** 0 = green terminal look (before colours exist), 1+ = colourful */
  look: number;
  level: number;
  mode: 'off' | 'backdrop' | 'world';
  doneText: string;
  /** Called when the host continues after the install (e.g. confetti). */
  onFinish?: (scene: Installer) => void;
  /** Something Kurt says while installing. */
  intro?: string;
  /** Extra CSS class on the installer (e.g. 'tilt3d'). */
  cls?: string;
}

/** The fake "OPDATERING x af 4" installer that upgrades the show. */
export class Installer extends Scene {
  private finished = false;
  private fill!: HTMLElement;
  private pct!: HTMLElement;
  private log!: HTMLElement;
  private win!: HTMLElement;

  constructor(show: ConstructorParameters<typeof Scene>[0], private o: InstallerOpts) {
    super(show);
    this.level = o.level;
    this.mode = o.mode;
    this.showScores = o.level > 0;
  }

  enter(): void {
    const box = this.html(`installer lvl${this.o.look} ${this.o.cls ?? ''}`);
    if (this.o.mode === 'world') {
      // floating over the 3D night, with Kurt v3 hovering next to the window
      const w = this.world;
      w.camera.position.set(0, 9, 44);
      w.camera.lookAt(0, 26, -300);
      w.autoFireworks = 0.9;
      const k = this.show.kurt3d;
      k.reset();
      k.root.visible = true;
      k.root.position.set(8.6, 6.4, 31);
      k.root.rotation.y = -0.5;
      k.wave(2.5);
    }
    if (this.o.intro) {
      const line = this.o.intro;
      this.show.kurt.setLook(this.o.look === 0 ? 'ascii' : this.o.mode === 'world' ? 'none' : 'svg');
      void this.run(() => this.say(line));
    }
    box.innerHTML = `
      <div class="inst-win">
        <div class="inst-bar"><div class="inst-dots"><i></i><i></i><i></i></div>Kurt-Opdatering ${this.o.n} af 4</div>
        <div class="inst-body">
          <div class="inst-title">${this.o.title}</div>
          <div class="inst-sub">${this.o.sub}</div>
          <div class="inst-progress"><div class="inst-fill"></div><div class="inst-pct">0 %</div></div>
          <div class="inst-log"></div>
        </div>
      </div>`;
    this.win = box.querySelector('.inst-win')!;
    this.fill = box.querySelector('.inst-fill')!;
    this.pct = box.querySelector('.inst-pct')!;
    this.log = box.querySelector('.inst-log')!;
    this.run(async () => {
      const a = this.show.audio;
      a.play('boot', { vol: 0.6 });
      await this.tl.tween(0.5, (v) => (this.win.style.transform = `scale(${0.6 + 0.4 * v})`), (t) => 1 - Math.pow(1 - t, 3));
      const steps = this.o.steps;
      let progress = 0;
      for (let k = 0; k < steps.length; k++) {
        const row = el('div', '', `${steps[k]} `);
        this.log.appendChild(row);
        while (this.log.children.length > 6) this.log.firstElementChild?.remove();
        const target = ((k + 1) / steps.length) * 100;
        const from = progress;
        await this.tl.tween(rand(0.6, 1.1), (v) => this.setPct(from + (target - from) * v));
        progress = target;
        // the classic stuck-at-99% joke on the last step
        if (k === steps.length - 1) {
          this.setPct(99);
          await this.wait(1.1);
          this.setPct(98);
          a.play('error', { vol: 0.4 });
          await this.wait(0.7);
          this.setPct(100);
        }
        row.insertAdjacentHTML('beforeend', `<span class="ok">${this.o.look === 0 ? '[OK]' : '✔'}</span>`);
        a.play('install', { vol: 0.5, pitch: 1 + k * 0.05 });
      }
      const done = el('div', 'inst-done', this.o.doneText);
      this.log.appendChild(done);
      a.play('tada');
      this.finished = true;
    });
  }

  private setPct(p: number): void {
    this.fill.style.width = `${p}%`;
    this.pct.textContent = `${Math.round(p)} %`;
  }

  next(): boolean {
    if (!this.finished) {
      this.tl.update(10); // hurry up
      return true;
    }
    return false;
  }
}
