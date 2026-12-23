import '../styles/act1.css';
import { CONFIG } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { Scene } from '../engine/scene.ts';
import type { Show } from '../engine/show.ts';
import type { TrackName } from '../engine/audio.ts';
import { el, esc } from '../engine/util.ts';

/** Shared look for the 2D acts: level 1 = colours only, level 2 = moving + music. */
export function applyLook(scene: Scene, show: Show, level: 1 | 2, music: TrackName | null = null): void {
  const b = show.stage.backdrop;
  b.mat.uniforms.uEnergy.value = level === 1 ? 0.0 : 1.0;
  b.setColors('#ff4d8d', '#3ddcff', '#a66bff', '#1a0b3d');
  show.audio.setMusic(level >= 2 ? music ?? 'groove' : null);
  show.kurt.setLook('svg');
  void scene;
}

// ───────────────────────────── Fair play ─────────────────────────────

export class FairnessScene extends Scene {
  level = 1;
  mode = 'backdrop' as const;
  private shown = 0;
  private list!: HTMLElement;
  /** [icon, text on the card, small print, what Kurt says] */
  private rules = [
    ['🔄', 'Kurt vælger, hvem der spiller.', 'Alle kommer lige meget til.', LINES.fairRule1],
    ['🧒', `${CONFIG.teams.kids.name} får en lille smule hjælp i spillene.`, 'Det er ikke snyd. Det er pædagogik.', LINES.fairRule2],
    ['🤝', 'Når to spiller sammen, skal de samarbejde.', 'Man må gerne råbe. Men kun pæne ting.', LINES.fairRule3],
    ['🃏', 'Hvert hold har en joker: dobbelt op på et felt – hvis I vinder det.', '', LINES.fairRule4],
    ['🛟', 'Er man langt bagud, får man en ekstra joker.', '', LINES.fairRule5],
    ['🤖', 'Kurt er dommer. Kurt er 100 % retfærdig.*', '*næsten', LINES.fairRule6],
  ];

  enter(): void {
    applyLook(this, this.show, 1);
    const root = this.html('fun');
    root.innerHTML = `<div class="fun-title pop-in" style="top:120px;font-size:100px">KURTS FAIR-PLAY-REGLER</div>`;
    this.list = el('div', 'rules');
    root.appendChild(this.list);
    this.run(() => this.say(LINES.fair1));
  }

  next(): boolean {
    if (this.skipLine()) return true;
    if (this.shown < this.rules.length) {
      const [icon, text, small, spoken] = this.rules[this.shown++];
      const r = el('div', 'rule pop-in', `<div class="ri">${icon}</div><div>${esc(text)}${small ? `<small>${esc(small)}</small>` : ''}</div>`);
      this.list.appendChild(r);
      this.show.audio.play('pop', { pitch: 0.8 + this.shown * 0.1 });
      // Kurt reads the rule out. The card is the subtitle, so no speech bubble to cover
      // the list; after the last rule comes the joke the last card already shows.
      const last = this.shown === this.rules.length;
      void this.run(async () => {
        await this.say(spoken, { bubble: false });
        if (last) await this.say(LINES.fair2, { bubble: false });
      });
      return true;
    }
    return false;
  }
}
