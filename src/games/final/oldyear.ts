// ─────────────────────────────────────────────────────────────────────────────
//  THE OLD YEAR'S PORTRAIT, drawn. On the poster in front of the stadium he
//  looks the way he has done all evening: as if he'd rather be asleep. And when
//  he has been shot out and is all over the sky, he's smiling at last.
// ─────────────────────────────────────────────────────────────────────────────

import { pictureDots } from '../../engine/fire/pictures.ts';
import { textCanvas } from '../../engine/textures.ts';

const SKIN = '#f7b98d';
const CAP = ['#7a3fd0', '#ffffff'];

/** `r` = the radius of his face; with cap and beard he's about four times as tall. Happy ones wave as well. */
export function oldYear(c: CanvasRenderingContext2D, x: number, y: number, r: number, happy = false): void {
  // (fire has no pale blue: up there his beard would be turquoise)
  const WOOL = [happy ? '#e4e4e4' : '#eaf0ff', '#ffffff'];
  c.save();
  c.translate(x, y);
  c.scale(r / 176, r / 176);
  c.lineCap = 'round';
  const dot = (dx: number, dy: number, a: number, b: number, ink: string, turn = 0) => {
    c.fillStyle = ink;
    c.beginPath();
    c.ellipse(dx, dy, a, b, turn, 0, 7);
    c.fill();
  };
  const line = (ink: string, wide: number, path: () => void) => {
    c.strokeStyle = ink;
    c.lineWidth = wide;
    c.beginPath();
    path();
    c.stroke();
  };
  if (happy) {
    // a hand in a striped sleeve: goodbye!
    for (let i = 0; i < 4; i++) line(CAP[i % 2], 74, () => (c.moveTo(-196 - i * 13, 196 - i * 34), c.lineTo(-201 - i * 13, 184 - i * 34)));
    for (const [a, l] of [[-0.95, 58], [-0.42, 74], [0.04, 78], [0.48, 68]]) line(SKIN, 31, () => (c.moveTo(-262, 22), c.lineTo(-262 + Math.sin(a) * l * 1.25, 22 - Math.cos(a) * l * 1.25)));
    dot(-262, 34, 50, 48, SKIN);
  }
  // beard, face, cheeks
  for (let i = -5; i <= 5; i++) dot(i * 34, 128 + (25 - i * i) * 2.6, 40, 62, WOOL[Math.abs(i % 2)]);
  dot(0, 0, 176, 172, SKIN);
  for (let i = -4; i <= 4; i++) dot(i * 32, 104 + (16 - i * i) * 2.4, 34, 44, WOOL[Math.abs(i % 2)]);
  if (happy) {
    // (a laugh, right through the beard)
    c.fillStyle = '#8c1f3c';
    c.beginPath();
    c.ellipse(0, 92, 62, 62, 0, 0, Math.PI);
    c.fill();
    dot(0, 132, 30, 18, '#ff7d86');
  }
  for (const s of [-1, 1]) {
    dot(s * 104, 46, 40, 30, '#f0887a');
    if (happy) line('#1b2240', 19, () => c.arc(s * 62, -2, 34, Math.PI * 1.12, Math.PI * 1.88));
    else {
      dot(s * 62, -14, 40, 40, '#ffffff');
      dot(s * 58, -2, 21, 23, '#2f66d8');
      dot(s * 58, 0, 10, 11, '#10182c');
      c.fillStyle = '#eda478';
      c.fillRect(s * 62 - 44, -60, 88, 44);
    }
    dot(s * 48, 72, 60, 24, '#ffffff', s * 0.25);
    // the eyebrows: grumpy, or surprised that he's happy
    line('#ffffff', 17, () => (happy ? c.arc(s * 66, -26, 44, Math.PI * 1.2, Math.PI * 1.8) : (c.moveTo(s * 104, -74), c.lineTo(s * 32, -54))));
  }
  dot(0, 34, 36, 32, '#ee6a55');
  // the nightcap
  c.save();
  c.beginPath();
  c.moveTo(-184, -92);
  c.quadraticCurveTo(-120, -330, 90, -316);
  c.quadraticCurveTo(250, -300, 246, -130);
  c.quadraticCurveTo(190, -224, 176, -92);
  c.closePath();
  c.clip();
  for (let i = 0; i < 9; i++) {
    c.fillStyle = CAP[i % 2];
    c.fillRect(-200, -340 + i * 30, 480, 31);
  }
  c.restore();
  dot(246, -112, 36, 36, '#ffe9a8');
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.roundRect(-200, -122, 400, 56, 28);
  c.fill();
  c.restore();
}

/** The same on a picture of his own, for the fireworks: where there's paint, there will be stars. */
export function skyFace(): HTMLCanvasElement {
  const pic = document.createElement('canvas');
  pic.width = 680;
  pic.height = 690;
  oldYear(pic.getContext('2d')!, 368, 344, 176, true);
  // (worked out now, and not while everybody is looking up)
  pictureDots(pic, 9000, 2);
  return pic;
}
/** What he says up there. With so much air over the letters that an Å may keep its ring. */
export function skyWord(text: string): HTMLCanvasElement {
  const pic = textCanvas(text, { size: 220, padding: 36, color: '#ffc62e' });
  pictureDots(pic, 5200, 2);
  return pic;
}
