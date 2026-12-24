import type * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { FINALE_TEKST as T } from '../../content/spil/finale.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { clamp, el } from '../../engine/util.ts';
import { cut, namesOf, sheetOf } from '../../magi/print.ts';
import type { HostPhoto } from '../../magi/photos.ts';
import { type Shot, shot } from './camera.ts';
import type { BigScreen } from './stadium.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE FAN CAMERA. The host takes a picture of whoever sits and cheers in the
//  living room, and there they are: on the big screen in the stadium, in front
//  of twenty thousand snowmen. The game goes on meanwhile (Kurt TV shows it in
//  the corner as well); between two rounds the camera flies all the way up to it.
// ─────────────────────────────────────────────────────────────────────────────

const [W, H] = [1024, 512];
/** How long it stays while a game is on. */
const SECS = 7;
/** How many can wait for their big moment. */
const MOST = 3;

/** Text that fits. */
function line(g: CanvasRenderingContext2D, text: string, x: number, y: number, room: number, size: number, ink: string, edge = 0.17): void {
  let px = size;
  do g.font = `700 ${px}px ${FONT_FUN}`;
  while (g.measureText(text).width > room && (px -= 3) > 26);
  g.lineWidth = px * edge;
  if (edge) g.strokeText(text, x, y);
  g.fillStyle = ink;
  g.fillText(text, x, y);
}

/** The photograph as Kurt TV shows it: nobody touches the picture itself, all the fun is round it. */
export function fanPicture(p: HostPhoto): HTMLCanvasElement {
  const [c, g] = sheetOf(W, H);
  const teams = [...new Set(p.who.map((k) => k.replace(/\d+$/, '') as TeamId))];
  g.fillStyle = (teams.length === 1 && CONFIG.teams[teams[0]]?.color) || '#7a2fd0';
  g.fillRect(0, 0, W, H);
  const h = 430;
  const w = Math.round(h * clamp(p.pic.width / p.pic.height, 0.74, 1.42));
  const [x, y] = [44, (H - h) / 2];
  g.fillStyle = 'rgba(255,255,255,.17)';
  for (let i = 0; i < 18; i++) {
    g.beginPath();
    g.moveTo(x + w / 2, H / 2);
    g.arc(x + w / 2, H / 2, W * 1.2, (i / 18) * Math.PI * 2, ((i + 0.5) / 18) * Math.PI * 2);
    g.fill();
  }
  // (darker behind the words, so that they can be read from the sofa)
  const dark = g.createLinearGradient(x + w * 0.6, 0, W, 0);
  dark.addColorStop(0, 'rgba(27,15,61,0)');
  dark.addColorStop(0.45, 'rgba(27,15,61,.5)');
  dark.addColorStop(1, 'rgba(27,15,61,.62)');
  g.fillStyle = dark;
  g.fillRect(0, 0, W, H);
  g.save();
  g.translate(x + w / 2, H / 2);
  g.rotate(-0.022);
  g.shadowColor = 'rgba(20,6,50,.55)';
  g.shadowBlur = 26;
  g.shadowOffsetY = 12;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(-w / 2 - 13, -h / 2 - 13, w + 26, h + 26, 30);
  g.fill();
  g.shadowColor = 'transparent';
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, 20);
  g.clip();
  g.imageSmoothingQuality = 'high';
  g.drawImage(cut(p, w * 1.5, h * 1.5), -w / 2, y - H / 2, w, h);
  g.restore();

  const left = x + w + 40;
  const room = W - left - 34;
  const mid = left + room / 2;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  // on the air
  g.font = `700 40px ${FONT_FUN}`;
  const tag = Math.min(room, g.measureText(T.fan).width + 92);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(mid - tag / 2 - 6, 44, tag + 12, 76, 26);
  g.fill();
  g.fillStyle = '#e0233a';
  g.beginPath();
  g.roundRect(mid - tag / 2, 50, tag, 64, 20);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(mid - tag / 2 + 32, 82, 12, 0, 7);
  g.fill();
  line(g, T.fan, mid + 20, 85, tag - 76, 40, '#ffffff', 0);
  // who it is: long names on two lines
  g.strokeStyle = '#1b0f3d';
  const name = (namesOf(p.who) || T.fanWho).toLocaleUpperCase('da-DK');
  const words = name.split(' ');
  const at = words.length > 1 ? words.reduce((best, _, i) => (i && Math.abs(words.slice(0, i).join(' ').length - name.length / 2) < Math.abs(words.slice(0, best).join(' ').length - name.length / 2) ? i : best), 1) : 0;
  if (at) {
    line(g, words.slice(0, at).join(' '), mid, 206, room, 108, '#ffe14d');
    line(g, words.slice(at).join(' '), mid, 312, room, 108, '#ffe14d');
  } else line(g, name, mid, 254, room, 150, '#ffe14d');
  line(g, T.fanWave, mid, 424, room, 82, '#ffffff');
  return c;
}

/** Only the photograph, all of it: what's left over at the sides is the same picture, very much out of focus. */
export function wholePicture(p: HostPhoto): HTMLCanvasElement {
  const [c, g] = sheetOf(W, H);
  g.imageSmoothingQuality = 'high';
  g.drawImage(cut(p, 16, 8), 0, 0, W, H);
  g.fillStyle = 'rgba(16,8,44,.35)';
  g.fillRect(0, 0, W, H);
  const ratio = clamp(p.pic.width / p.pic.height, 0.72, W / H);
  const h = ratio > 1.7 ? H : H - 44;
  const w = Math.min(W, h * ratio);
  g.fillStyle = '#ffffff';
  if (h < H) g.fillRect((W - w) / 2 - 9, (H - h) / 2 - 9, w + 18, h + 18);
  g.drawImage(cut(p, w * 1.5, h * 1.5), (W - w) / 2, (H - h) / 2, w, h);
  return c;
}

/** From the ice over everybody's heads and up to the screen, until there's nothing else in the picture. */
export const upTo = (at: THREE.Vector3): Shot[] => [
  shot(-9, 6.4, 9, at.x - 1, at.y - 5, at.z, 46),
  shot(-6, at.y - 3.4, at.z + 27, at.x, at.y - 1, at.z, 42),
  shot(-1.6, at.y - 0.7, at.z + 16.4, at.x, at.y + 0.15, at.z, 38),
];

export class FanCam {
  private readonly queue: HTMLCanvasElement[] = [];
  private corner: HTMLElement | null = null;
  private left = 0;
  /** What was there before, and which drawing ours is. */
  private before: HTMLCanvasElement | null = null;
  private ours = -1;

  constructor(
    private readonly screen: BigScreen,
    private readonly root: HTMLElement,
  ) {}

  /** Somebody new: up on the big screen, and in the corner of the television. */
  add(photo: HostPhoto): void {
    const pic = fanPicture(photo);
    this.queue.push(pic);
    if (this.queue.length > MOST) this.queue.shift();
    this.put(pic, SECS);
    this.corner?.remove();
    const [small, g] = sheetOf(W, H);
    g.drawImage(pic, 0, 0);
    const box = (this.corner = el('div', 'fb-fan'));
    box.append(small);
    this.root.append(box);
  }

  /** On the big screen for so many seconds. Then comes what was there before – if nothing more important has come already. */
  put(pic: HTMLCanvasElement, secs: number): void {
    const { screen } = this;
    if (screen.drawn !== this.ours) {
      const [was, g] = sheetOf(screen.canvas.width, screen.canvas.height);
      g.drawImage(screen.canvas, 0, 0);
      this.before = was;
    }
    screen.draw((c, w, h) => c.drawImage(pic, 0, 0, w, h));
    this.ours = screen.drawn;
    this.left = secs;
  }

  /** Those who haven't had their big moment yet. */
  take(): HTMLCanvasElement[] {
    return this.queue.splice(0);
  }
  get waiting(): boolean {
    return this.queue.length > 0;
  }

  /** The picture in the corner goes away (the big one is about to come). */
  clear(): void {
    const box = this.corner;
    this.corner = null;
    if (!box) return;
    box.classList.add('out');
    window.setTimeout(() => box.remove(), 500);
  }

  update(dt: number): void {
    if (this.left <= 0) return;
    this.left -= dt;
    if (this.left < SECS - 5.2) this.clear();
    if (this.left > 0) return;
    const { screen, before } = this;
    if (before && screen.drawn === this.ours) screen.draw((c) => c.drawImage(before, 0, 0), false);
    this.before = null;
    this.ours = -1;
  }
}
