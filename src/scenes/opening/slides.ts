import '../../styles/act0.css';
import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { measure } from '../../engine/gfx/bench.ts';
import { Scene } from '../../engine/scene.ts';
import { el, rand, randInt } from '../../engine/util.ts';
import { OldTown } from '../tivoli/oldtown.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The deck that looks exactly like the one from 2023: grey, in Arial, without
//  a sound. Towards the end small things begin to go wrong with it.
// ─────────────────────────────────────────────────────────────────────────────

interface Slide {
  html: string;
  /** 0 = clean, 1 = a letter twitches, 2 = flicker + a letter falls off, 3 = falling apart */
  glitch: number;
  /** Show the live 3D "picture"? 'still' = frozen, 'live' = moving. */
  picture?: 'still' | 'live';
}

const Y = CONFIG.year;

// Positions measured from the real 2023 deck (Arial on a #212121 16:9 slide).
export const SLIDES: Slide[] = [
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
      <div class="disclaimer">Kære deltagere. Ligesom i 2023 er alt i denne quiz lavet med kunstig intelligens:
      spørgsmålene, billederne, teksten – ja, selv denne disclaimer.<br><br>
      Der er ingen grund til bekymring. Alt er under fuld kontrol. Der vil ikke ske noget uventet i aften.
      Computeren opfører sig helt <span class="glitchy">n</span>ormalt.</div>`,
  },
];

export class Slides2023 extends Scene {
  level = 0;
  showScores = false;
  private i = 0;
  private slideEl!: HTMLElement;
  /** What's in the "picture". */
  private town!: OldTown;
  private twitch = 0;
  private falling: { el: HTMLElement; y: number; vy: number; rot: number }[] = [];
  private fallTimer = 0;

  enter(): void {
    this.slideEl = el('div', 's23');
    this.root.appendChild(this.slideEl);
    // Prepare the 3D world behind the "picture" (it is the real 3D world all along).
    const w = this.world;
    this.town = new OldTown(w);
    this.town.update(0);
    this.add3D(this.town.root);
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
    // (only when one can see it: how fast the computer is, is measured on the woods, like always)
    this.town.shown = !!s.picture;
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
    this.town.dispose();
  }

  update(dt: number): void {
    if (!this.show.stage.worldPaused) this.town.update(dt);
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
