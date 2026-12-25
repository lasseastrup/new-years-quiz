import { MAGI, MAGI_TEKST as T } from '../content/magi.ts';
import { pictureDots } from '../engine/fire/pictures.ts';
import type { Show } from '../engine/show.ts';
import { pick } from '../engine/util.ts';
import type { Front } from './front.ts';
import { GlassAct } from './glass-act.ts';
import type { HostPhoto } from './photos.ts';
import { breathe, cut, namesOf, sheetOf } from './print.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SOMEBODY IN THE SKY. A rocket goes up in front of the TV, and when it bursts,
//  ten thousand sparks fly out to be a face. (And it comes back in
//  the fireworks that end the evening.)
// ─────────────────────────────────────────────────────────────────────────────

/** A photograph as something fire can draw: an oval, or a wide one if there are many in it. */
export function medal(photo: HostPhoto): HTMLCanvasElement {
  const many = photo.who.length > 2 || (!photo.who.length && photo.pic.width > photo.pic.height * 1.2);
  const [w, h] = many ? [820, 600] : [480, 600];
  const [c, g] = sheetOf(w, h);
  g.beginPath();
  if (many) g.roundRect(6, 6, w - 12, h - 12, 150);
  else g.ellipse(w / 2, h / 2, w / 2 - 6, h / 2 - 6, 0, 0, 7);
  g.clip();
  // (fire has fewer shades than a photograph)
  g.filter = 'contrast(1.18) brightness(1.06)';
  const p = cut(photo, w, h, many ? 1 : 1.12);
  g.drawImage(p, 0, 0);
  p.width = 0;
  return c;
}

export class Sky extends GlassAct {
  readonly title = T.sky;
  private pic!: HTMLCanvasElement;

  constructor(
    show: Show,
    front: Front,
    private readonly photo: HostPhoto,
  ) {
    super(show, 'himmel', front);
  }

  protected async make(): Promise<void> {
    this.pic = medal(this.photo);
    await breathe();
    pictureDots(this.pic, 10500, 1.75);
  }

  protected async script(): Promise<void> {
    const { s, front } = this;
    const { rockets } = front;
    this.dim(0.93, 0.9, '3, 4, 20');
    this.show.audio.setMusic('gala', 0.5, true);
    s.aside(() => this.say(pick(MAGI.sky)));
    await s.pause(0.5);
    rockets.fire({ x: -5.6, y: 1.8, shape: 'peony', flight: 0.8 });
    await s.pause(0.45);
    rockets.fire({ x: 5.6, y: 2.4, shape: 'peony', flight: 0.8 });
    await s.pause(0.75);
    // the big one takes its time
    rockets.fire({ x: 0, y: 0.55, picture: this.pic, height: 8.1, hold: 5.2, flight: 1.5, tail: 1.8 });
    await s.pause(1.5);
    front.throws.jolt(0.4);
    this.sound('cheer', { vol: 0.55, delay: 0.5 });
    await s.pause(1.1);
    const name = namesOf(this.photo.who);
    if (name) rockets.fire({ x: 0, y: -4.35, text: name.toLocaleUpperCase('da-DK'), height: 1.15, hold: 3.6, flight: 0.45 });
    await s.pause(0.6);
    for (const [x, y, shape] of [[-7.2, 2.2, 'heart'], [7.2, 1.6, 'heart'], [-7, -1.4, 'star'], [7.1, -1.9, 'star']] as const) {
      if (this.hurry) break;
      rockets.fire({ x, y, shape, flight: 0.7, size: 0.75 });
      await s.pause(0.42);
    }
    await this.rest(2.4);
    this.show.audio.setMusic(null, 1.2, true);
    await this.rest(1.3);
    this.dim(0, 1);
    await s.pause(0.7);
  }
}
