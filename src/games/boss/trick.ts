import { KEDE_TEKST as T } from '../../content/spil/kede.ts';
import { SHOP } from '../../content/shop.ts';
import type { Show } from '../../engine/show.ts';
import { el, esc, formatPoints } from '../../engine/util.ts';
import { slideAtlas, SLIDE_COLS, SLIDE_COUNT } from './slides.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The trick: a shop that opens, and a little window that says the recycle bin
//  is full. Everything here is plain HTML on top of the 3D picture.
// ─────────────────────────────────────────────────────────────────────────────

const BIN = `
<svg viewBox="0 0 200 220" class="kd-bin">
  <g class="kd-papers" fill="#f3f3f3" stroke="#8a8a8a" stroke-width="3">
    <rect x="46" y="26" width="62" height="42" transform="rotate(-24 77 47)"/><rect x="92" y="18" width="62" height="42" transform="rotate(16 123 39)"/>
    <rect x="66" y="6" width="62" height="42" transform="rotate(5 97 27)"/><rect x="28" y="52" width="62" height="42" transform="rotate(9 59 73)"/><rect x="112" y="50" width="62" height="42" transform="rotate(-13 143 71)"/>
  </g>
  <path d="M34 78 L166 78 L150 206 Q149 214 141 214 L59 214 Q51 214 50 206 Z" fill="#dfe3ea" stroke="#5b6270" stroke-width="6"/>
  <g stroke="#9aa1af" stroke-width="3" fill="none"><path d="M58 82 L70 210 M82 82 L88 210 M106 82 L106 210 M130 82 L124 210 M150 82 L140 210"/><path d="M38 108 H162 M42 138 H158 M46 168 H154 M50 196 H150"/></g>
  <rect x="28" y="70" width="144" height="16" rx="8" fill="#eef1f6" stroke="#5b6270" stroke-width="6"/>
</svg>`;
const POINTER = '<svg viewBox="0 0 40 58" class="kd-mouse"><path d="M3 2 L3 44 L13 35 L21 54 L29 50 L21 32 L35 32 Z" fill="#fff" stroke="#111" stroke-width="3.5" stroke-linejoin="round"/></svg>';

export class FakeShop {
  readonly root = el('div', 'kfs');
  private box: HTMLElement | null = null;

  constructor(
    parent: HTMLElement,
    private show: Show,
  ) {
    this.root.innerHTML = '<div class="kfs-shelf"></div><div class="kfs-shelf right"></div>';
    const shelves = this.root.querySelectorAll('.kfs-shelf');
    SHOP.forEach((it, i) => {
      const d = el('div', 'kfs-item', `<i>${it.icon}</i><b>${esc(it.name)}</b><em>${formatPoints(it.price)}</em>`);
      d.style.setProperty('--i', String(i));
      shelves[i % 4 < 2 ? 0 : 1].appendChild(d);
    });
    parent.appendChild(this.root);
  }

  /** Bing! A window that nobody asked for. */
  dialog(): void {
    const a = this.show.audio;
    a.play('error', { vol: 0.8 });
    this.box = el(
      'div',
      'kd',
      `<div class="kd-bar"><span>${esc(T.trashBar)}</span><em>✕</em></div>
       <div class="kd-in">${BIN}<div class="kd-text"><b>${esc(T.trashFull)}</b><p>${esc(T.trashItems)}</p><p class="ask">${esc(T.trashAsk)}</p>
       <div class="kd-btns"><div class="yes">${esc(T.yes)}</div><div class="no">${esc(T.no)}</div></div>
       <div class="kd-prog"><span>${esc(T.trashOut)}</span><div><i></i></div></div></div></div>`,
    );
    this.root.append(this.box);
    this.root.insertAdjacentHTML('beforeend', POINTER);
  }

  /** The pointer goes for "no" – and the buttons change places. Then they all come out. */
  async answer(wait: (s: number) => Promise<void>): Promise<void> {
    const a = this.show.audio;
    const box = this.box!;
    const mouse = this.root.querySelector<SVGElement>('.kd-mouse')!;
    const to = (sel: string, dx = 0, dy = 0) => {
      const r = box.querySelector<HTMLElement>(sel)!;
      let [x, y] = [r.offsetWidth * 0.55 + dx, r.offsetHeight * 0.55 + dy];
      for (let e: HTMLElement | null = r; e && e !== this.root; e = e.offsetParent as HTMLElement | null) {
        x += e.offsetLeft;
        y += e.offsetTop;
      }
      mouse.style.transform = `translate(${x}px, ${y}px)`;
    };
    mouse.classList.add('on');
    await wait(0.25);
    to('.no', 40, 60);
    await wait(0.85);
    to('.no');
    await wait(0.42);
    box.classList.add('swap');
    a.play('svup', { vol: 0.8 });
    await wait(0.42);
    mouse.classList.add('press');
    box.classList.add('pressed');
    a.play('click', { vol: 1.2 });
    await wait(0.5);
    box.classList.add('going');
    a.play('hum', { vol: 0.8 });
    a.play('drumroll', { vol: 0.6 });
    await wait(1.15);
    box.classList.add('burst');
    a.play('pump', { vol: 0.8, pitch: 0.7 });
    await wait(0.55);
    a.play('shatter', { vol: 0.8 });
    a.play('boom', { vol: 0.9 });
    a.play('paper', { vol: 1 });
    this.spray();
    box.remove();
    mouse.remove();
    this.box = null;
  }

  /** Slides out of the screen, right in your face. */
  private spray(): void {
    // (all the way out, on a screen of any shape)
    this.root.parentElement?.classList.add('wide');
    const atlas = slideAtlas().image as HTMLCanvasElement;
    const [w, h] = [atlas.width / SLIDE_COLS, atlas.height / SLIDE_COLS];
    for (let i = 0; i < 46; i++) {
      const c = document.createElement('canvas');
      c.width = 384;
      c.height = 216;
      const n = i % SLIDE_COUNT;
      c.getContext('2d')!.drawImage(atlas, (n % SLIDE_COLS) * w, Math.floor(n / SLIDE_COLS) * h, w, h, 0, 0, 384, 216);
      c.className = 'kd-paper';
      this.root.appendChild(c);
      const a = Math.random() * Math.PI * 2;
      const far = 1000 + Math.random() * 900;
      const [x, y] = [Math.cos(a) * far, Math.sin(a) * far * 0.8];
      const turn = `rotate3d(${Math.random().toFixed(2)}, ${Math.random().toFixed(2)}, ${Math.random().toFixed(2)}, ${(Math.random() * 1400 - 700).toFixed(0)}deg)`;
      const big = 1.2 + Math.random() * 3;
      const delay = i * 26 + Math.random() * 60;
      c.animate(
        [
          { transform: 'translate(0, 0) scale(.05)', opacity: 1 },
          { transform: `translate(${x * 0.55}px, ${y * 0.55 - 120}px) scale(${big * 0.55}) ${turn}`, opacity: 1, offset: 0.55 },
          { transform: `translate(${x * 1.3}px, ${y * 1.3}px) scale(${big}) ${turn}`, opacity: 1 },
        ],
        { duration: 1100 + Math.random() * 700, delay, easing: 'cubic-bezier(.2, .6, .6, 1)', fill: 'both' },
      ).onfinish = () => c.remove();
    }
  }

  /** The fun goes out of the shop: grey, Arial, and nothing left to buy. */
  grey(): void {
    this.root.classList.add('grey');
    this.root.querySelectorAll('.kfs-item').forEach((d, i) => {
      window.setTimeout(() => {
        d.classList.add('off');
        d.innerHTML = `<i></i><b>Vare ${i + 1}</b><em>0</em>`;
      }, 350 + i * 170);
    });
  }

  /** It's all sucked up. */
  fly(): void {
    this.root.classList.add('gone');
  }
  remove(): void {
    this.root.parentElement?.classList.remove('wide');
    this.root.remove();
  }
}
