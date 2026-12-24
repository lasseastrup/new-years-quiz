import type * as THREE from 'three';
import type { Show } from '../engine/show.ts';
import { clamp, ease, esc, lerp } from '../engine/util.ts';
import { ArcadeView } from '../games/arcade/view.ts';
import { Particles } from '../games/race/fx.ts';
import { Mats } from '../games/worlds/kit.ts';
import { Lens } from '../scenes/gala/lens.ts';
import { Act } from './act.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  AN ACT THAT TAKES THE TV'S PLACE: broad stripes sweep across the picture, and
//  when they're gone, there's something else on. Afterwards they sweep the show
//  back in.
//
//  `SetAct` is one with a place of its own in 3D: a claw machine, a museum, Kurt's
//  living room. It's built while the show still goes on, bit by bit.
// ─────────────────────────────────────────────────────────────────────────────

const STRIPES = ['#ff9f1c', '#ffd23f', '#ff4d8d', '#3d8bff', '#1a0d4a'];

export abstract class TvAct extends Act {
  /** The host has seen enough: finish nicely. */
  protected bye = false;
  private readonly wipes = new Set<HTMLElement>();

  override onNext(): boolean {
    if (this.bye || !this.time) return false;
    this.bye = true;
    return true;
  }

  /** Stripes across the whole picture; what's behind them is changed while nobody can see it. */
  protected async wipe(word: string, change: () => void, out = false): Promise<void> {
    const w = this.html('tv-wipe', STRIPES.map((c) => `<i style="background:${c}"></i>`).join('') + `<b>${esc(word)}</b>`, this.layer.parentElement!);
    this.wipes.add(w);
    const stripes = [...w.querySelectorAll('i')];
    const text = w.querySelector('b')!;
    // (long words have to be smaller)
    text.style.fontSize = `${Math.min(330, Math.round(2350 / Math.max(1, word.length)))}px`;
    let changed = false;
    this.sound('whoosh', { pitch: 0.9 });
    this.sound('whoosh', { pitch: 1.25, delay: 0.12 });
    if (!out) this.sound('cymbal', { vol: 0.35, delay: 0.42 });
    try {
      await this.s.glide(1.25, (k) => {
        stripes.forEach((s, i) => {
          // the first half of the way in, stay for a moment, and out on the other side
          const a = ease.inOutCubic(clamp((k * 1.25 - i * 0.055) / 0.42));
          const b = ease.inOutCubic(clamp((k * 1.25 - 0.62 - (STRIPES.length - 1 - i) * 0.055) / 0.42));
          s.style.setProperty('--x', `${(lerp(-150, -12, a) + b * 150).toFixed(2)}%`);
        });
        const t = clamp((k - 0.22) / 0.56);
        text.style.setProperty('--x', `${((t - 0.5) ** 3 * 9000).toFixed(1)}px`);
        text.style.setProperty('--s', String(0.92 + t * 0.12));
        if (k > 0.5 && !changed) {
          changed = true;
          change();
          this.layer.style.opacity = out ? '0' : '1';
        }
      }, ease.linear);
    } finally {
      w.remove();
      this.wipes.delete(w);
    }
  }

  protected override tidy(): void {
    for (const w of this.wipes) w.remove();
  }
}

export abstract class SetAct extends TvAct {
  protected view!: ArcadeView;
  protected scene!: THREE.Scene;
  protected lens!: Lens;
  protected readonly mats = new Mats(0, '#ffe9d6');
  /** Sparks, confetti, dust. */
  protected glow!: Particles;
  protected bits!: Particles;
  protected dust!: Particles;
  /** What has to be thrown away besides the scene itself. */
  protected readonly waste: { dispose(): void }[] = [];
  private making: Promise<void> | null = null;
  private built = false;
  /** It's this scene one sees on the TV. */
  protected on = false;

  constructor(show: Show, id: string) {
    super(show, id);
    this.layer.style.opacity = '0';
  }

  /** Build the place. Take a breath now and then (`breathe`): the show still goes on. */
  protected abstract build(): Promise<void>;
  /** What happens in it, from the stripes that sweep it in (`enter`) till the ones that sweep it out. */
  protected abstract play3D(): Promise<void>;
  /** The last thing that happens, also when the host has seen enough. */
  protected farewell(): Promise<void> {
    return Promise.resolve();
  }
  /** Every frame, before the camera. */
  protected abstract move(dt: number): void;

  override prepare(): Promise<void> {
    return (this.making ??= this.make());
  }
  private async make(): Promise<void> {
    const { stage } = this.show;
    this.view = new ArcadeView(stage.renderer, 1);
    this.scene = this.view.scene;
    this.lens = new Lens(this.view.cam);
    this.glow = new Particles(420, 'glow', 1, 60);
    this.bits = new Particles(520, 'confetti', 1, 60);
    this.dust = new Particles(160, 'soft', 0.7, 300);
    this.scene.add(this.dust.points, this.bits.points, this.glow.points);
    await this.build();
    this.built = true;
    if (this.done) return this.scrap();
    this.move(0);
    this.lens.update(0);
    await stage.prepare(this.scene, this.view.cam);
  }

  protected async script(): Promise<void> {
    // (the wand doesn't wait for ever; a slow computer may need a little longer)
    await this.prepare();
    if (this.done) return;
    await this.s.part(() => this.play3D());
    if (!this.on) return;
    await this.farewell();
    await this.wipe('', () => this.uncover(), true);
  }
  /** The first "next": the stripes come at once. */
  override onNext(): boolean {
    return super.onNext() && this.s.skip();
  }

  /** The stripes sweep the set in. */
  protected enter(word: string): Promise<void> {
    return this.wipe(word, () => {
      this.on = true;
      this.show.stage.cover(this.view);
    });
  }
  private uncover(): void {
    if (!this.on) return;
    this.on = false;
    this.show.stage.cover(null);
  }

  protected override update(dt: number): void {
    if (!this.built) return;
    this.move(dt);
    this.lens.update(dt);
    const h = this.view.pixelHeight;
    for (const p of [this.dust, this.bits, this.glow]) {
      p.setScale(h, this.view.cam.fov);
      p.update(dt);
    }
    this.view.update(dt);
  }

  protected override tidy(): void {
    super.tidy();
    this.uncover();
    if (this.built) this.scrap();
  }
  private scrap(): void {
    for (const w of this.waste) w.dispose();
    this.waste.length = 0;
    this.view.dispose();
  }
}
