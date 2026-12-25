import '../styles/keepsakes.css';
import { CONFIG } from '../config.ts';
import { KAARING_TEKST as T } from '../content/kaaring.ts';
import type { Show } from '../engine/show.ts';
import { el, esc } from '../engine/util.ts';
import { download, zip, type ZipFile } from '../engine/zip.ts';
import { drawPoster, lastPicture } from './gala/poster.ts';
import { caption, clockOf } from './gala/snaps.ts';
import { savedPhoto } from './photo.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT ONE CAN TAKE HOME. From the moment the poster has been shown, and for as
//  long as the show lasts, the host's D key saves it in print size – and pressed
//  again, all of the evening's pictures, in one file.
//
//  Everything is made here in the browser. Nothing is sent anywhere.
// ─────────────────────────────────────────────────────────────────────────────

/** A4 at 300 dots per inch. */
const PRINT = 2480;
/** (What a file on any computer may be called.) */
const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim();

const toBlob = (c: HTMLCanvasElement, type: string, q?: number): Promise<Blob | null> => new Promise((ok) => c.toBlob(ok, type, q));

export class Keepsakes {
  private readonly chip: HTMLElement;
  /** What the key does next. */
  private what: 'poster' | 'photos' = 'poster';
  private busy = false;
  private on = false;
  private poster: Blob | null = null;

  constructor(
    private readonly show: Show,
    parent: HTMLElement,
  ) {
    this.chip = el('div', 'keep');
    parent.appendChild(this.chip);
    this.label();
  }

  /** An evening from an older version of the show can't go on, but one can still take its pictures home. */
  static async rescue(show: Show): Promise<void> {
    const k = new Keepsakes(show, el('div'));
    k.what = 'photos';
    await k.save();
  }

  /** From now on the key works, and a small sign says so. */
  offer(): void {
    this.on = true;
    this.label();
    this.chip.classList.add('on');
  }

  /** The sign is in the way for a while (the key goes on working). */
  hush(): void {
    this.chip.classList.remove('on');
  }

  private label(): void {
    this.chip.innerHTML = this.busy ? esc(T.keeping) : `<kbd>D</kbd>${esc(this.what === 'poster' ? T.keepPoster : T.keepPhotos)}`;
  }

  onKey(e: KeyboardEvent): boolean {
    if (!this.on || e.code !== 'KeyD' || (e.isTrusted && this.show.input.typing)) return false;
    if (!e.repeat && !this.busy) void this.save();
    return true;
  }

  private async save(): Promise<void> {
    const { what, show } = this;
    this.busy = true;
    this.label();
    try {
      this.poster ??= await drawPoster(show, { width: PRINT }).then((c) => toBlob(c, 'image/png'), (e) => (console.warn('Ingen plakat', e), null));
      if (what === 'poster') {
        if (!this.poster) throw new Error('ingen plakat');
        download(this.poster, `${T.file}-plakat.png`);
        show.hud.toast(esc(T.keptPoster), 7000);
      } else {
        download(await zip(await this.everything()), `${T.file}-billeder.zip`);
        show.hud.toast(esc(T.keptPhotos), 7000);
      }
      show.audio.play('tada', { vol: 0.5 });
      this.what = what === 'poster' ? 'photos' : 'poster';
    } catch (e) {
      console.warn('Kunne ikke gemme', e);
      show.hud.toast('⚠️ Det lykkedes ikke at gemme. Prøv igen.', 6000);
    }
    this.busy = false;
    this.label();
  }

  private async everything(): Promise<ZipFile[]> {
    const { album } = this.show;
    await album.ready;
    const top = safe(`Nytårsquizzen ${CONFIG.year}`);
    const out: ZipFile[] = [];
    if (this.poster) out.push({ name: `${top}/Plakaten.png`, data: this.poster });
    const before = savedPhoto();
    if (before) out.push({ name: `${top}/Familiebilledet - før.jpg`, data: await (await fetch(before)).blob() });
    const last = await lastPicture(this.show);
    if (last) {
      const c = document.createElement('canvas');
      c.width = last.width;
      c.height = last.height;
      c.getContext('2d')!.drawImage(last, 0, 0);
      last.close();
      const b = await toBlob(c, 'image/jpeg', 0.93);
      if (b) out.push({ name: `${top}/Familiebilledet - efter.jpg`, data: b });
    }
    for (const s of [...album.snaps].sort((a, b) => a.at - b.at)) {
      const data = s.kind === 'familie' ? undefined : album.blob(s);
      if (data) out.push({ name: `${top}/${safe(T.albumTitle)}/${clockOf(s.at)} ${safe(`${s.title} - ${caption(s)}`)}.jpg`, data, at: new Date(s.at) });
    }
    return out;
  }
}
