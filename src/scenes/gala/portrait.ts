import { CONFIG } from '../../config.ts';
import type { Show } from '../../engine/show.ts';
import { allMembers } from '../../engine/state.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { sheetOf } from '../../magi/print.ts';
import { RATIO } from './snaps.ts';

/**
 * Somebody from the family as a print like the others: for the lanterns, on an
 * evening when hardly any pictures have been taken (or somebody has jumped
 * straight to the end). Load `600 FONT_FUN` first.
 */
export function portrait(show: Show, i: number): HTMLCanvasElement {
  const m = allMembers()[i % allMembers().length];
  const team = CONFIG.teams[m.team];
  const W = 640;
  const [c, g] = sheetOf(W, Math.round(W * RATIO));
  g.fillStyle = '#fdfaf2';
  g.fillRect(0, 0, c.width, c.height);
  const e = W * 0.05;
  const [pw, ph] = [W - e * 2, (W - e * 2) * 0.75];
  g.save();
  g.beginPath();
  g.rect(e, e, pw, ph);
  g.clip();
  const l = g.createRadialGradient(W / 2, e + ph * 0.4, 20, W / 2, e + ph * 0.5, pw * 0.7);
  l.addColorStop(0, '#fff2c8');
  l.addColorStop(1, team.color);
  g.fillStyle = l;
  g.fillRect(e, e, pw, ph);
  g.globalAlpha = 0.22;
  g.fillStyle = '#fff';
  g.translate(W / 2, e + ph * 0.62);
  for (let k = 0; k < 12; k++) {
    g.rotate(Math.PI / 6);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(W, -W * 0.13);
    g.lineTo(W, W * 0.13);
    g.fill();
  }
  g.restore();
  const pic = show.photos.photo(m, { crop: 'bust', size: 480, mood: (['star', 'happy', 'smug', 'wow'] as const)[i % 4], turn: i % 2 ? 0.22 : -0.22 });
  const k = (ph * 0.96) / pic.height;
  g.drawImage(pic, W / 2 - (pic.width * k) / 2, e + ph - pic.height * k, pic.width * k, pic.height * k);
  let px = 50;
  do g.font = `600 ${(px -= 2)}px ${FONT_FUN}`;
  while (px > 22 && g.measureText(m.name).width > pw);
  g.fillStyle = '#2b2350';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText(m.name, W / 2, e + ph + 10 + px * 0.78, pw);
  return c;
}
