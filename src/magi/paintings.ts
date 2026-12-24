import { lerp, rand } from '../engine/util.ts';
import { FONT_HEAD } from '../engine/fonts.ts';
import { breathe, type Pen, sheetOf } from './print.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURT'S COLLECTION. Old masterpieces, more or less, with somebody one knows in
//  all of them. Each is first drawn quite plainly, and then it's painted: some
//  thousand brush strokes that take their colour from the drawing, follow its
//  edges where it has any, and get smaller where there's something to see.
// ─────────────────────────────────────────────────────────────────────────────

type P = [number, number];

/** Paint a drawing in oils. `flow`: which way the brush goes where nothing else decides it. */
async function oil(src: HTMLCanvasElement, o: { flow?: (x: number, y: number) => number; sizes?: number[]; wild?: number; age?: number } = {}): Promise<HTMLCanvasElement> {
  const { width: w, height: h } = src;
  const { flow = () => 0.6, sizes = [26, 13, 6, 3.4], wild = 9, age = 0.5 } = o;
  const d = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const light = new Float32Array(w * h);
  for (let i = 0; i < light.length; i++) light[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
  await breathe();
  const [out, g] = sheetOf(w, h);
  g.drawImage(src, 0, 0);
  g.lineCap = 'round';
  let n = 0;
  for (const [layer, size] of sizes.entries()) {
    const r = Math.max(1, Math.round(size * 0.45));
    const count = ((w * h) / (size * size)) * (layer ? 2.1 : 1.7);
    for (let i = 0; i < count; i++) {
      if (++n % 1300 === 0) await breathe();
      const x = Math.random() * w;
      const y = Math.random() * h;
      const [xi, yi] = [Math.min(w - 1 - r, Math.max(r, x | 0)), Math.min(h - 1 - r, Math.max(r, y | 0))];
      const at = yi * w + xi;
      const gx = light[at + r] - light[at - r];
      const gy = light[at + r * w] - light[at - r * w];
      const edge = Math.hypot(gx, gy);
      // the fine brushes are only for where something is going on
      if (layer > 1 && edge < 20 && Math.random() < 0.94) continue;
      const a = edge > 16 ? Math.atan2(gx, -gy) : flow(x / w, y / h);
      const long = size * rand(1.2, 2.6) * (edge > 16 ? 0.62 : 1);
      const j = rand(-wild, wild);
      const k = at * 4;
      const [cx, cy] = [Math.cos(a) * long * 0.5, Math.sin(a) * long * 0.5];
      const bend = rand(-0.3, 0.3) * long;
      const stroke = (dx: number, dy: number, add: number, width: number, alpha: number) => {
        g.strokeStyle = `rgba(${d[k] + j + add},${d[k + 1] + j + add},${d[k + 2] + j * 0.8 + add},${alpha})`;
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(x - cx + dx, y - cy + dy);
        g.quadraticCurveTo(x - (cy / long) * bend * 2 + dx, y + (cx / long) * bend * 2 + dy, x + cx + dx, y + cy + dy);
        g.stroke();
      };
      const wide = size * rand(0.55, 1);
      stroke(0, 0, 0, wide, 0.88);
      // thick paint catches the light along one side
      if (size > 4 && size < 20) stroke(-wide * 0.22, -wide * 0.24, 20, wide * 0.24, 0.35);
    }
    await breathe();
  }
  // a hundred years of varnish
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = `rgba(226,186,112,${0.36 * age})`;
  g.fillRect(0, 0, w, h);
  const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.6);
  v.addColorStop(0, 'rgba(60,30,10,0)');
  v.addColorStop(1, `rgba(60,30,10,${0.55 * age})`);
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  return out;
}

const sky = (g: Pen, w: number, h: number, stops: [number, string][]) => {
  const s = g.createLinearGradient(0, 0, 0, h);
  for (const [k, c] of stops) s.addColorStop(k, c);
  g.fillStyle = s;
  g.fillRect(0, 0, w, h);
};
/** A closed shape through some points, soft all the way round. */
function blob(g: Pen, pts: P[], color: string): void {
  g.fillStyle = color;
  g.beginPath();
  const n = pts.length;
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  g.moveTo(...mid(pts[n - 1], pts[0]));
  pts.forEach((p, i) => g.quadraticCurveTo(...p, ...mid(p, pts[(i + 1) % n])));
  g.fill();
}
function land(g: Pen, w: number, h: number, base: number, amp: number, freq: number, seed: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w; x += 6) g.lineTo(x, base + Math.sin((x / w) * freq + seed) * amp + Math.sin((x / w) * freq * 2.7 + seed * 2.1) * amp * 0.45 + Math.sin((x / w) * freq * 6.1 + seed) * amp * 0.16);
  g.lineTo(w, h);
  g.fill();
}
const line = (g: Pen, pts: P[], width: number, color: string) => {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...pts[0]);
  if (pts.length === 4) g.bezierCurveTo(...pts[1], ...pts[2], ...pts[3]);
  else for (const p of pts.slice(1)) g.lineTo(...p);
  g.stroke();
};

/** She has been smiling like that for five hundred years. He's been doing it since last New Year. */
async function mona(kurt: CanvasImageSource): Promise<HTMLCanvasElement> {
  const [w, h] = [440, 610];
  const [c, g] = sheetOf(w, h);
  sky(g, w, h, [[0, '#7f9a8a'], [0.25, '#a9b58c'], [0.42, '#d9c98a'], [0.55, '#8d8a4c'], [1, '#4a3a1c']]);
  g.filter = 'blur(3px)';
  land(g, w, h, 205, 34, 7, 1.2, '#7d9689');
  land(g, w, h, 236, 26, 9, 4.1, '#66836f');
  land(g, w, h, 285, 20, 6, 2.2, '#6d7440');
  land(g, w, h, 340, 16, 5, 0.4, '#5a5a2c');
  g.filter = 'blur(1px)';
  line(g, [[-10, 330], [90, 300], [20, 270], [96, 246]], 15, '#c9a25c');
  line(g, [[96, 246], [120, 238], [96, 226], [112, 216]], 7, '#d9bb7a');
  line(g, [[450, 372], [340, 352], [430, 318], [352, 292]], 17, '#9fb39a');
  line(g, [[352, 292], [330, 284], [366, 270], [340, 258]], 8, '#c5d0ac');
  // the balcony
  g.fillStyle = '#3a2a16';
  g.fillRect(0, 392, w, 30);
  g.fillStyle = '#6a5228';
  g.fillRect(0, 390, w, 7);
  g.filter = 'none';
  // the hair, the dress, the hands
  blob(g, [[220, 92], [96, 118], [70, 250], [84, 380], [120, 470], [320, 470], [358, 380], [372, 250], [342, 118]], '#20140c');
  blob(g, [[220, 372], [128, 402], [52, 470], [26, 610], [30, 660], [410, 660], [416, 610], [390, 470], [312, 402]], '#241c10');
  blob(g, [[220, 372], [158, 396], [178, 442], [220, 458], [262, 442], [282, 396]], '#c9b08a');
  for (let i = 0; i < 9; i++) line(g, [[110 + i * 26, 430 + Math.abs(i - 4) * 5], [104 + i * 28, 500], [92 + i * 31, 560], [80 + i * 34, 612]], 5, i % 2 ? '#3c301c' : '#17110a');
  for (const [x, s] of [[78, 1], [362, -1]] as const) for (let i = 0; i < 7; i++) line(g, [[x + s * i * 9, 474 + i * 7], [x + s * (14 + i * 11), 500 + i * 6], [x + s * (30 + i * 11), 520 + i * 4], [x + s * (52 + i * 10), 528 + i * 6]], 6, i % 2 ? '#8a6a2c' : '#5e451a');
  g.fillStyle = '#e9e4d2';
  for (const [x, y, a] of [[250, 540, -0.2], [196, 552, 0.16]] as const) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.beginPath();
    g.ellipse(0, 0, 50, 24, 0, 0, 7);
    g.fill();
    for (let i = 0; i < 4; i++) line(g, [[(x > 220 ? -1 : 1) * 20, -14 + i * 9], [(x > 220 ? -1 : 1) * 58, -11 + i * 9]], 10, i % 2 ? '#e0d8c2' : '#efe9d8');
    g.restore();
  }
  // himself: only the head
  g.save();
  g.drawImage(kurt, 60, 0, 760, 800, 98, 92, 246, 259);
  g.restore();
  line(g, [[118, 190], [92, 260], [104, 330], [96, 400]], 15, '#20140c');
  line(g, [[326, 190], [352, 260], [338, 330], [348, 400]], 15, '#20140c');
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#ecd29a';
  g.fillRect(0, 0, w, h);
  return oil(c, { flow: (x, y) => 0.25 + Math.sin(x * 5 + y * 3) * 0.5, sizes: [24, 12, 5, 3], wild: 7, age: 0.8 });
}

/** The printer has just said "paper jam". */
async function scream(): Promise<HTMLCanvasElement> {
  const [w, h] = [450, 600];
  const [c, g] = sheetOf(w, h);
  g.fillStyle = '#d8551f';
  g.fillRect(0, 0, w, h);
  const bands = ['#e8641f', '#f3a02c', '#d23a1c', '#f6c14a', '#e2521e', '#b92c1f', '#f0912a', '#e9d27a', '#d8481c', '#5a86a8', '#e2742a'];
  bands.forEach((color, i) => {
    const y = i * 23;
    const pts: P[] = [];
    for (let x = -20; x <= w + 20; x += 14) pts.push([x, y + Math.sin(x * 0.018 + i * 0.7) * 17 + Math.sin(x * 0.041 + i) * 7]);
    line(g, pts, 27, color);
  });
  // the fjord
  blob(g, [[120, 250], [470, 226], [480, 460], [360, 420], [250, 380], [150, 330]], '#1f3f5e');
  for (let i = 0; i < 9; i++) line(g, [[190 + i * 15, 262 + i * 12], [290, 250 + i * 16], [350, 290 + i * 13], [460, 262 + i * 18]], 9, ['#2f6488', '#122c48', '#4f8fa6', '#1b4a6c'][i % 4]);
  blob(g, [[250, 262], [330, 240], [470, 250], [470, 286], [340, 278]], '#27523c');
  // the bridge
  g.fillStyle = '#7a4a26';
  g.beginPath();
  g.moveTo(0, 262);
  g.lineTo(48, 268);
  g.lineTo(450, 560);
  g.lineTo(450, 600);
  g.lineTo(0, 600);
  g.fill();
  for (let i = 0; i < 13; i++) line(g, [[-10 + i * 4, 270 + i * 3], [i * 42 - 20, 610]], 7, i % 2 ? '#99632f' : '#5b341c');
  for (const [k, color] of [[0, '#4a2814'], [26, '#8f5a2c'], [58, '#3d2110']] as const) line(g, [[24, 262 + k * 0.32], [452, 470 + k * 1.5]], 13, color);
  // far behind: two printers out for a walk
  for (const [x, y, s] of [[40, 250, 1], [66, 262, 1.15]] as const) {
    g.fillStyle = '#d9d4c4';
    g.fillRect(x - 10 * s, y - 18 * s, 20 * s, 14 * s);
    g.fillStyle = '#ffffff';
    g.fillRect(x - 6 * s, y - 27 * s, 12 * s, 10 * s);
    g.fillStyle = '#1c1a22';
    g.fillRect(x - 8 * s, y - 12 * s, 16 * s, 4 * s);
    g.fillRect(x - 6 * s, y - 4 * s, 3 * s, 12 * s);
    g.fillRect(x + 3 * s, y - 4 * s, 3 * s, 12 * s);
  }
  // and he himself, in a panic
  blob(g, [[232, 392], [170, 430], [140, 520], [150, 640], [330, 640], [336, 520], [300, 430]], '#17233c');
  for (let i = 0; i < 5; i++) line(g, [[190 + i * 22, 440], [178 + i * 27, 500], [196 + i * 20, 550], [170 + i * 30, 612]], 6, i % 2 ? '#2b456b' : '#0d1524');
  g.save();
  g.translate(236, 306);
  g.rotate(-0.05);
  g.fillStyle = '#eee6cf';
  g.beginPath();
  g.roundRect(-76, -92, 152, 196, 58);
  g.fill();
  g.fillStyle = '#101b30';
  g.beginPath();
  g.roundRect(-58, -72, 116, 156, 42);
  g.fill();
  g.fillStyle = '#7ff2ff';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(s * 27, -28, 15, 21, 0, 0, 7);
    g.fill();
    g.fillStyle = '#101b30';
    g.beginPath();
    g.arc(s * 27, -25, 6, 0, 7);
    g.fill();
    g.fillStyle = '#7ff2ff';
  }
  g.beginPath();
  g.ellipse(0, 42, 17, 31, 0, 0, 7);
  g.fill();
  g.fillStyle = '#0a1222';
  g.beginPath();
  g.ellipse(0, 44, 9, 21, 0, 0, 7);
  g.fill();
  // the hat has fallen a little out of shape, too
  g.fillStyle = '#d8488a';
  g.beginPath();
  g.moveTo(-6, -90);
  g.quadraticCurveTo(34, -128, 26, -176);
  g.quadraticCurveTo(66, -130, 62, -78);
  g.fill();
  g.fillStyle = '#ffd23f';
  g.beginPath();
  g.arc(26, -178, 11, 0, 7);
  g.fill();
  g.restore();
  for (const s of [-1, 1]) {
    line(g, [[236 + s * 74, 470], [236 + s * 118, 440], [236 + s * 112, 372], [236 + s * 80, 330]], 27, '#1d2c4a');
    blob(g, [[236 + s * 70, 268], [236 + s * 96, 274], [236 + s * 98, 336], [236 + s * 78, 352], [236 + s * 62, 330]], '#f4eedc');
  }
  return oil(c, { flow: (x, y) => Math.sin(x * 7 + y * 4) * 0.45 + 0.1, sizes: [20, 11, 6, 3.4], wild: 14, age: 0.35 });
}

/** One could almost think it was over Skive. */
export async function night(kurt: CanvasImageSource): Promise<HTMLCanvasElement> {
  const [w, h] = [640, 480];
  const [c, g] = sheetOf(w, h);
  sky(g, w, h, [[0, '#122a6a'], [0.35, '#2a5aa8'], [0.62, '#6a9ec4'], [1, '#1a2c58']]);
  const swirl = (x: number, y: number, r: number) => {
    for (let i = 0; i < 9; i++) {
      g.strokeStyle = ['#8fc4e6', '#dfeef2', '#2f62b4', '#f2e6a0'][i % 4];
      g.lineWidth = r * 0.11;
      g.beginPath();
      g.arc(x, y, r * (0.14 + i * 0.1), i * 0.8, i * 0.8 + 4.4);
      g.stroke();
    }
  };
  swirl(300, 176, 96);
  swirl(418, 214, 58);
  const glow = (x: number, y: number, r: number, color = '255,220,110') => {
    const s = g.createRadialGradient(x, y, 0, x, y, r);
    s.addColorStop(0, `rgba(${color},1)`);
    s.addColorStop(0.3, `rgba(${color},.9)`);
    s.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = s;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  for (const [x, y, r] of [[196, 60, 34], [270, 40, 26], [360, 74, 34], [450, 50, 28], [170, 140, 26], [500, 140, 30], [222, 236, 24], [88, 84, 24], [474, 262, 20]]) glow(x, y, r);
  // the moon has a face one knows
  glow(562, 82, 92, '255,200,70');
  g.fillStyle = '#f7c948';
  g.beginPath();
  g.arc(562, 82, 47, 0, 7);
  g.fill();
  g.drawImage(kurt, 130, 220, 620, 560, 520, 44, 84, 76);
  // hills, a village and a church
  land(g, w, h, 340, 26, 6, 2.4, '#1f4a86');
  land(g, w, h, 372, 18, 5, 0.6, '#163a62');
  land(g, w, h, 410, 10, 7, 1.6, '#1c3a34');
  for (let i = 0; i < 19; i++) {
    const [x, y, s] = [180 + (i % 10) * 45 + (i > 9 ? 20 : 0), 402 + (i > 9 ? 36 : 0) + Math.sin(i * 2.2) * 8, 15 + (i % 3) * 3];
    g.fillStyle = ['#3c5a7e', '#54708c', '#2f4a6a'][i % 3];
    g.fillRect(x, y, s * 1.5, s);
    g.fillStyle = '#7d3a2a';
    g.beginPath();
    g.moveTo(x - 4, y);
    g.lineTo(x + s * 0.75, y - s * 0.8);
    g.lineTo(x + s * 1.5 + 4, y);
    g.fill();
    if (i % 3 !== 1) {
      g.fillStyle = '#ffd860';
      g.fillRect(x + s * 0.4, y + s * 0.3, s * 0.4, s * 0.42);
    }
  }
  g.fillStyle = '#6f8aa0';
  g.fillRect(352, 356, 22, 58);
  g.fillStyle = '#24405e';
  g.beginPath();
  g.moveTo(346, 358);
  g.lineTo(363, 288);
  g.lineTo(380, 358);
  g.fill();
  // the dark tree in front (it's a cypress. In Skive it's a spruce)
  blob(g, [[92, 20], [66, 120], [40, 250], [18, 400], [14, 520], [172, 520], [160, 400], [128, 250], [112, 120]], '#10241c');
  for (let i = 0; i < 12; i++) line(g, [[92 + Math.sin(i * 2) * 5, 40 + i * 14], [70 + (i % 4) * 14, 150 + i * 16], [40 + (i % 5) * 22, 280 + i * 12], [34 + (i % 6) * 22, 480]], 8, i % 2 ? '#1f4a32' : '#0a1812');
  const pull = (x: number, y: number, cx: number, cy: number, r: number) => Math.exp(-((x - cx) ** 2 * 1.8 + (y - cy) ** 2) / (r * r));
  return oil(c, {
    flow: (x, y) => {
      // round and round in the two whirls, and otherwise with the wind
      const a = pull(x, y, 0.47, 0.37, 0.24);
      const b = pull(x, y, 0.655, 0.45, 0.15);
      const m = pull(x, y, 0.88, 0.17, 0.16);
      const wind = Math.sin(x * 6 + y * 3) * 0.4;
      const [k, cx, cy] = a > b && a > m ? [a, 0.47, 0.37] : b > m ? [b, 0.655, 0.45] : [m, 0.88, 0.17];
      return lerp(wind, Math.atan2((y - cy) * 0.75, x - cx) + Math.PI / 2, Math.min(1, k * 2.4));
    },
    sizes: [17, 10, 7],
    wild: 20,
    age: 0.15,
  });
}

/** A quiet room in Copenhagen. Somebody stands there with their back to us, and is plugged in. */
async function quiet(): Promise<HTMLCanvasElement> {
  const [w, h] = [450, 560];
  const [c, g] = sheetOf(w, h);
  sky(g, w, h, [[0, '#8f8d83'], [0.7, '#77766e'], [0.71, '#4f4335'], [1, '#625240']]);
  // light from a window one can't see
  g.filter = 'blur(26px)';
  g.fillStyle = 'rgba(206,202,186,.62)';
  g.beginPath();
  g.moveTo(-40, 60);
  g.lineTo(190, 130);
  g.lineTo(230, 400);
  g.lineTo(-40, 420);
  g.fill();
  g.filter = 'blur(1px)';
  const panel = (x: number, y: number, pw: number, ph: number) => {
    line(g, [[x, y], [x + pw, y], [x + pw, y + ph], [x, y + ph], [x, y]], 4, '#77756c');
    line(g, [[x + 4, y + 4], [x + pw - 4, y + 4]], 3, '#c3c0b2');
    line(g, [[x + 4, y + 4], [x + 4, y + ph - 4]], 3, '#bab7a9');
  };
  g.fillStyle = '#98958a';
  g.fillRect(0, 300, w, 92);
  line(g, [[0, 300], [w, 300]], 6, '#cbc8ba');
  line(g, [[0, 392], [w, 392]], 9, '#d2cebf');
  for (const x of [14, 158, 304]) panel(x, 316, 128, 60);
  // a white door that's always shut
  g.fillStyle = '#aeaba0';
  g.fillRect(300, 60, 116, 336);
  panel(314, 78, 88, 120);
  panel(314, 214, 88, 160);
  g.fillStyle = '#8c7a4a';
  g.beginPath();
  g.arc(312, 232, 5, 0, 7);
  g.fill();
  // a picture nobody can make out
  g.fillStyle = '#3c342a';
  g.fillRect(60, 100, 96, 74);
  g.fillStyle = '#8d8a78';
  g.fillRect(68, 108, 80, 58);
  g.fillStyle = '#6c6a5a';
  g.fillRect(68, 142, 80, 24);
  // the table with a bowl on it
  g.fillStyle = '#33271c';
  g.fillRect(-10, 420, 150, 14);
  g.fillRect(104, 430, 10, 140);
  blob(g, [[34, 396], [28, 418], [58, 426], [96, 418], [90, 396]], '#dedacb');
  // the dress and the back of a television
  blob(g, [[226, 330], [170, 352], [150, 450], [132, 600], [326, 600], [306, 450], [284, 352]], '#17161a');
  for (let i = 0; i < 6; i++) line(g, [[182 + i * 17, 372], [176 + i * 20, 440], [168 + i * 24, 520], [156 + i * 29, 566]], 5, i % 2 ? '#2b2a30' : '#0d0c10');
  line(g, [[196, 372], [214, 404], [236, 404], [258, 372]], 7, '#2f2e35');
  g.fillStyle = '#d7d3c5';
  g.fillRect(214, 306, 26, 40);
  g.fillStyle = 'rgba(40,36,32,.55)';
  g.beginPath();
  g.roundRect(146, 192, 168, 134, 38);
  g.fill();
  g.fillStyle = '#f1eee4';
  g.beginPath();
  g.roundRect(152, 196, 152, 122, 34);
  g.fill();
  g.fillStyle = '#c4c1b6';
  g.beginPath();
  g.roundRect(176, 216, 104, 80, 20);
  g.fill();
  for (let i = 0; i < 6; i++) line(g, [[192, 230 + i * 10], [264, 230 + i * 10]], 4.4, '#4e4b44');
  g.fillStyle = '#5e5b54';
  for (const x of [146, 298]) g.fillRect(x, 236, 13, 42);
  g.fillStyle = '#4b4854';
  g.beginPath();
  g.moveTo(224, 200);
  g.lineTo(262, 116);
  g.lineTo(290, 204);
  g.fill();
  // … and the cable, down to the socket
  line(g, [[228, 296], [300, 380], [250, 470], [398, 452]], 5, '#26242a');
  line(g, [[398, 452], [420, 440], [424, 424], [424, 410]], 5, '#26242a');
  g.fillStyle = '#ddd9cb';
  g.fillRect(410, 396, 26, 26);
  return oil(c, { flow: (x, y) => (y > 0.7 ? 0 : 1.2 + Math.sin(x * 4) * 0.3), sizes: [22, 11, 5, 3], wild: 5, age: 0.5 });
}

/** Straight lines, three colours – and him. */
function squares(kurt: CanvasImageSource): HTMLCanvasElement {
  const [w, h] = [500, 500];
  const [c, g] = sheetOf(w, h);
  g.fillStyle = '#f1ede0';
  g.fillRect(0, 0, w, h);
  const put = (x: number, y: number, pw: number, ph: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(x, y, pw, ph);
  };
  put(170, 0, 330, 300, '#d4231f');
  put(0, 0, 160, 110, '#e8e4d8');
  put(0, 310, 160, 190, '#1f4aa8');
  put(420, 420, 80, 80, '#f2c61f');
  put(170, 310, 240, 190, '#efe9da');
  g.drawImage(kurt, 20, 0, 840, 860, 208, 318, 166, 170);
  g.fillStyle = '#17161a';
  for (const [x, y, pw, ph] of [[158, 0, 14, 500], [0, 298, 500, 16], [0, 106, 160, 18], [408, 310, 14, 190], [410, 408, 90, 16]]) g.fillRect(x, y, pw, ph);
  // (a little unevenly painted, so one can see it isn't printed)
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${rand(0.01, 0.05)})`;
    g.fillRect(rand(0, w), rand(0, h), rand(8, 46), rand(1, 4));
  }
  return c;
}

/** Well, then what is it? */
async function cake(text: string): Promise<HTMLCanvasElement> {
  const [w, h] = [600, 460];
  const [c, g] = sheetOf(w, h);
  sky(g, w, h, [[0, '#e6cf9c'], [1, '#d3b679']]);
  for (let i = 0; i < 12; i++) {
    const [y, rx] = [318 - i * 21, 96 - i * 7.2];
    g.fillStyle = '#8d5722';
    g.beginPath();
    g.ellipse(300, y + 6, rx, 14, 0, 0, 7);
    g.fill();
    g.fillStyle = i % 2 ? '#d99a4a' : '#cf8c3c';
    g.beginPath();
    g.ellipse(300, y, rx, 14, 0, 0, 7);
    g.fill();
    g.strokeStyle = '#fffaf0';
    g.lineWidth = 3.4;
    g.beginPath();
    for (let a = 0; a <= 26; a++) {
      const t = (a / 26) * Math.PI;
      g.lineTo(300 - Math.cos(t) * rx * 0.97, y + Math.sin(t) * 9 + (a % 2 ? 7 : -3));
    }
    g.stroke();
  }
  // flags, of course
  for (const [x, y, s] of [[248, 190, -1], [352, 214, 1], [300, 70, 1]] as const) {
    line(g, [[x, y + 30], [x, y - 14]], 2.6, '#5c3a1a');
    g.fillStyle = '#d0202c';
    g.fillRect(x, y - 14, s * 30, 20);
    g.fillStyle = '#fffaf0';
    g.fillRect(x + s * 9, y - 14, s * 4, 20);
    g.fillRect(x, y - 6, s * 30, 4);
  }
  const out = await oil(c, { flow: () => 0.1, sizes: [22, 10, 4.4, 2.8], wild: 6, age: 0.35 });
  const p = out.getContext('2d')!;
  p.fillStyle = '#2b1c10';
  p.textAlign = 'center';
  p.font = `italic 700 40px ${FONT_HEAD}`;
  p.fillText(text, w / 2, 412);
  return out;
}

export interface Paintings {
  mona: HTMLCanvasElement;
  scream: HTMLCanvasElement;
  night: HTMLCanvasElement;
  quiet: HTMLCanvasElement;
  squares: HTMLCanvasElement;
  cake: HTMLCanvasElement;
}
/** All of them (it takes about a second, in small bites). `kurt`: his portrait (880 × 1040, see print.ts); `text` is what's written under the cake. */
export async function paintAll(kurt: CanvasImageSource, text: string): Promise<Paintings> {
  return { mona: await mona(kurt), scream: await scream(), night: await night(kurt), quiet: await quiet(), squares: squares(kurt), cake: await cake(text) };
}
