import { quality } from '../engine/gfx/quality.ts';
import { revive } from '../engine/gfx/revive.ts';
import type { Show } from '../engine/show.ts';
import { el } from '../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURT FAINTS. The graphics card can lose everything it has been told (see
//  gfx/revive.ts). It gets a new start after a moment, but until then the picture
//  is gone, and a white screen on New Year's Eve looks like the end of the show.
//  So Kurt shuts his eyes, the game stands still, and then it goes on from where
//  it was. If the picture stays away, the host starts the page again: everything
//  has been saved.
// ─────────────────────────────────────────────────────────────────────────────

/** Seconds we wait for the picture before we ask the host for help. */
const PATIENCE = 9;

export class Faint {
  /** There's nothing to draw on. */
  private out = false;
  /** The picture is on its way back: so many frames still have to be drawn in secret. */
  private waking = 0;
  private since = 0;
  private box: HTMLElement | null = null;
  private stuck = false;

  constructor(private readonly show: Show) {
    const canvas = show.stage.renderer.domElement;
    canvas.addEventListener('webglcontextlost', () => this.sleep());
    // (three.js has listened longer, so it's ready when we get to know)
    canvas.addEventListener('webglcontextrestored', () => this.wake());
  }

  /** No use drawing anything. */
  get blind(): boolean {
    return this.out;
  }

  /** The show has to wait for its picture. (The grey slides don't need one.) */
  get still(): boolean {
    return (this.out || this.waking > 0) && (this.show.stage.mode !== 'off' || this.show.stage.covered);
  }

  private sleep(): void {
    this.out = true;
    this.waking = 0;
    this.stuck = false;
    this.since = performance.now();
    console.warn('Grafikkortet har glemt alt og bliver startet igen …');
  }

  private wake(): void {
    // it may have been too much for it
    quality.ease();
    revive(this.show.stage.renderer);
    this.out = false;
    this.waking = 2;
  }

  /** A picture has been drawn. (The first one takes a while: every shader has to be made again.) */
  drawn(): void {
    if (this.waking > 0 && --this.waking === 0) this.show.hud.toast('😴 Undskyld! Jeg kom til at blinke.', 3200);
  }

  /** Every frame. */
  update(): void {
    const { still } = this;
    if (still === !this.box) {
      if (still) this.open();
      else this.close();
    }
    if (still && this.out && !this.stuck && performance.now() - this.since > PATIENCE * 1000) {
      this.stuck = true;
      this.box!.querySelector('p')!.innerHTML = 'Jeg kan ikke få øjnene op! Tryk på <b>mellemrum</b> på computeren, så starter jeg igen, hvor vi var. Alt er gemt.';
    }
  }

  /** The host presses something. */
  next(): boolean {
    if (!this.still) return false;
    if (this.stuck) location.reload();
    return true;
  }

  private open(): void {
    this.box = el('div', 'faint', '<div class="faint-face"><i></i><i></i><b></b></div><h2>Øjeblik!</h2><p>Jeg skal lige lukke øjnene et sekund …</p>');
    this.show.stage.hostLayer.appendChild(this.box);
    document.body.dataset.faint = '1';
  }

  private close(): void {
    const { box } = this;
    this.box = null;
    delete document.body.dataset.faint;
    if (!box) return;
    box.classList.add('out');
    window.setTimeout(() => box.remove(), 700);
  }
}
