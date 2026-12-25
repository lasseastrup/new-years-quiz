import { MAGI_TEKST } from '../content/magi.ts';
import type { Snap } from '../engine/album.ts';
import type { Show } from '../engine/show.ts';
import { breathe, cut } from './print.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE HOST'S OWN PHOTOGRAPHS. They come from the phone over the wifi, and all of
//  them go into the evening's album, so they're there at the prize-giving and when
//  the lanterns go up at the very end.
// ─────────────────────────────────────────────────────────────────────────────

/** The album's name for them. */
export const FOTO = 'foto';

export interface HostPhoto {
  /** What the relay calls it. */
  media: string;
  pic: HTMLCanvasElement;
  /** The most important place in it (0–1), usually a face. */
  focus: [number, number];
  who: string[];
  snap: Snap | null;
  /** It has been in the sky: it comes back in the big fireworks at the end. */
  sky?: boolean;
  /** The family has seen it. (The others are still a secret, and may only be shown at the prize-giving.) */
  seen?: boolean;
}

export class HostPhotos {
  /** The latest ones, large. */
  readonly list: HostPhoto[] = [];

  constructor(private readonly show: Show) {}

  /** Fetch one (or find it again: the same picture may be used for several things). */
  async get(media: string, focus: [number, number], who: string[]): Promise<HostPhoto> {
    const old = this.list.find((p) => p.media === media);
    if (old) {
      old.focus = focus;
      if (who.length) old.who = who;
      if (old.snap && who.length) old.snap.who = who;
      return old;
    }
    const res = await fetch(this.show.remote.media(media));
    if (!res.ok) throw new Error(`Billedet kom ikke frem (${res.status})`);
    const bits = await createImageBitmap(await res.blob());
    const pic = document.createElement('canvas');
    pic.width = bits.width;
    pic.height = bits.height;
    pic.getContext('2d')!.drawImage(bits, 0, 0);
    bits.close();
    const p: HostPhoto = { media, pic, focus, who, snap: null };
    this.list.push(p);
    if (this.list.length > 14) this.list.shift()!.pic.width = 0;
    await breathe();
    p.snap = this.keep(cut(p, 1280, 960), who);
    return p;
  }

  /** Into the album with it (it's emptied there). */
  keep(pic: HTMLCanvasElement, who: string[] = []): Snap | null {
    const { album } = this.show;
    return album.add({ kind: FOTO, title: MAGI_TEKST.caption, icon: '📱', who, why: FOTO, worth: 3.2, visit: album.newVisit() }, pic);
  }
}
