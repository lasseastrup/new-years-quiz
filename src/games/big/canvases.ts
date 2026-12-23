import * as THREE from 'three';
import { ball, cyl, ring } from '../../figures/shapes.ts';
import { canvasTex, Rng, tube } from '../kit.ts';
import { Build, box, fade, type Mats } from '../worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What Farvekampen is painted on: a "paint by numbers" canvas in a frame of
//  bamboo on the beach, the world's largest biscuit, a landing pad on the Moon.
// ─────────────────────────────────────────────────────────────────────────────

const PX = 80;

/** The drawing on the canvas: a holiday picture with a number in every field. */
export function numbersTexture(w: number, h: number): THREE.CanvasTexture {
  const rng = new Rng(11);
  return canvasTex(Math.round(w * PX), Math.round(h * PX), (g, W, H) => {
    g.fillStyle = '#efe6d2';
    g.fillRect(0, 0, W, H);
    const s = H / 100;
    g.strokeStyle = 'rgba(70, 92, 120, 0.62)';
    g.lineWidth = 0.42 * s;
    g.lineJoin = g.lineCap = 'round';
    const line = (pts: [number, number][], close = false) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s)));
      if (close) g.closePath();
      g.stroke();
    };
    const curve = (f: (t: number) => [number, number], n = 60) => line(Array.from({ length: n + 1 }, (_, i) => f(i / n)));
    const wide = W / s;
    // the sun with its rays
    for (const r of [13, 19, 26]) curve((t) => [wide * 0.5 + Math.cos(t * 6.284) * (r + Math.sin(t * 44) * (r > 13 ? 1.4 : 0)), 34 + Math.sin(t * 6.284) * (r + Math.sin(t * 44) * (r > 13 ? 1.4 : 0))], 160);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.284 + 0.1;
      line([[wide * 0.5 + Math.cos(a) * 29, 34 + Math.sin(a) * 29], [wide * 0.5 + Math.cos(a) * (i % 2 ? 40 : 60), 34 + Math.sin(a) * (i % 2 ? 40 : 60)]]);
    }
    // hills and waves
    curve((t) => [t * wide * 0.36, 62 - Math.sin(t * 3.1) * 30 - Math.sin(t * 9) * 4]);
    curve((t) => [wide - t * wide * 0.33, 62 - Math.sin(t * 3.1) * 24 - Math.sin(t * 7 + 1) * 5]);
    for (let k = 0; k < 4; k++) curve((t) => [t * wide, 63 + k * 9 + Math.sin(t * 30 + k * 2.2) * (1.6 + k * 0.5) + Math.sin(t * 13 + k) * 2], 140);
    // clouds
    for (const [cx, cy, k] of [[18, 16, 1], [wide - 24, 13, 1.25], [wide * 0.34, 10, 0.7], [wide * 0.71, 18, 0.75]]) {
      g.beginPath();
      for (const [dx, dy, r] of [[-8, 0, 5], [-1, -4, 6.5], [7, -1, 5.5]] as const) {
        g.moveTo((cx + (dx + r) * k) * s, (cy + dy * k) * s);
        g.arc((cx + dx * k) * s, (cy + dy * k) * s, r * k * s, 0, 6.284);
      }
      g.stroke();
    }
    // a boat with a flag, a palm tree, a whale
    const boat = wide * 0.27;
    line([[boat - 11, 70], [boat - 7, 77], [boat + 8, 77], [boat + 12, 70]], true);
    line([[boat, 70], [boat, 46], [boat + 12, 66], [boat, 66]]);
    line([[boat - 1, 50], [boat - 10, 66], [boat - 1, 66]], true);
    const palm = wide * 0.84;
    curve((t) => [palm + Math.sin(t * 1.4) * 7, 92 - t * 46]);
    curve((t) => [palm + 4 + Math.sin(t * 1.3) * 6, 92 - t * 46]);
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * 0.92 + (i / 6) * Math.PI * 1.16;
      const [ox, oy] = [palm + 8, 46];
      const at = (t: number, k: number): [number, number] => [ox + Math.cos(a) * 21 * t + k * Math.sin(t * 3.14) * 1.6, oy + Math.sin(a) * 15 * t + t * t * 13 + k * Math.sin(t * 3.14) * 2.4];
      curve((t) => at(t, 1), 20);
      curve((t) => at(t, -1), 20);
    }
    const whale = wide * 0.6;
    curve((t) => [whale + Math.cos(t * 3.14) * 13, 84 - Math.sin(t * 3.14) * 11]);
    line([[whale - 13, 84], [whale - 19, 74], [whale - 21, 80], [whale - 24, 76], [whale - 21, 86], [whale - 6, 86]]);
    curve((t) => [whale + 5 + Math.sin(t * 5) * 3, 72 - t * 7], 14);
    // the numbers
    g.fillStyle = 'rgba(70, 92, 120, 0.72)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < 74; i++) {
      const x = 4 + ((i * 37.7) % (wide - 8));
      const y = 5 + ((i * 61.8) % 90);
      g.font = `600 ${(2.6 + rng.next() * 0.8) * s}px Fredoka, sans-serif`;
      g.fillText(String(1 + Math.floor(rng.next() * 12)), x * s, y * s);
    }
  });
}

/** Baked dough with chocolate chips and a golden rim. */
export function biscuitTexture(w: number, h: number): THREE.CanvasTexture {
  const rng = new Rng(5);
  return canvasTex(Math.round(w * PX), Math.round(h * PX), (g, W, H) => {
    g.fillStyle = '#d9a566';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      const [x, y, r] = [rng.next() * W, rng.next() * H, (0.1 + rng.next() * 0.9) * PX];
      const c = g.createRadialGradient(x, y, 0, x, y, r);
      const dark = rng.next() < 0.5;
      c.addColorStop(0, dark ? 'rgba(176, 116, 58, 0.17)' : 'rgba(244, 204, 144, 0.2)');
      c.addColorStop(1, 'rgba(217, 165, 102, 0)');
      g.fillStyle = c;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // cracks in the crust
    g.strokeStyle = 'rgba(134, 82, 36, 0.4)';
    g.lineWidth = PX * 0.022;
    for (let i = 0; i < 46; i++) {
      let [x, y, a] = [rng.next() * W, rng.next() * H, rng.next() * 6.3];
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 9; k++) {
        a += (rng.next() - 0.5) * 1.3;
        x += Math.cos(a) * PX * 0.14;
        y += Math.sin(a) * PX * 0.14;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // chocolate chips, each with its own light and shadow
    for (let i = 0; i < 120; i++) {
      const [x, y, r] = [rng.next() * W, rng.next() * H, (0.13 + rng.next() * 0.2) * PX];
      g.fillStyle = 'rgba(98, 54, 22, 0.42)';
      blob(g, x + r * 0.16, y + r * 0.2, r * 1.22, rng);
      g.fillStyle = '#4a2613';
      blob(g, x, y, r, rng);
      g.fillStyle = 'rgba(160, 104, 66, 0.55)';
      blob(g, x - r * 0.28, y - r * 0.3, r * 0.34, rng);
    }
    // baked a little too long at the edge
    const e = PX * 0.8;
    for (const [x0, y0, x1, y1] of [[0, 0, e, 0], [W, 0, W - e, 0], [0, 0, 0, e], [0, H, 0, H - e]]) {
      const c = g.createLinearGradient(x0, y0, x1, y1);
      c.addColorStop(0, 'rgba(138, 78, 28, 0.62)');
      c.addColorStop(1, 'rgba(138, 78, 28, 0)');
      g.fillStyle = c;
      g.fillRect(0, 0, W, H);
    }
  });
}
function blob(g: CanvasRenderingContext2D, x: number, y: number, r: number, rng: Rng): void {
  g.beginPath();
  const p = rng.next() * 6;
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * 6.284;
    const q = r * (0.9 + 0.13 * Math.sin(a * 3 + p));
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.fill();
}

/** Dark plates with a landing circle, warning stripes and small print nobody reads. */
export function padTexture(w: number, h: number): THREE.CanvasTexture {
  const rng = new Rng(23);
  return canvasTex(Math.round(w * PX), Math.round(h * PX), (g, W, H) => {
    g.fillStyle = '#343b52';
    g.fillRect(0, 0, W, H);
    const cols = 12;
    const rows = 6;
    const [cw, ch] = [W / cols, H / rows];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const k = 0.94 + rng.next() * 0.16;
        g.fillStyle = `rgb(${50 * k}, ${57 * k}, ${80 * k})`;
        g.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
        g.fillStyle = 'rgba(12, 14, 24, 0.75)';
        for (const [dx, dy] of [[0.08, 0.08], [0.92, 0.08], [0.08, 0.92], [0.92, 0.92]]) {
          g.beginPath();
          g.arc((c + dx) * cw, (r + dy) * ch, 3.4, 0, 7);
          g.fill();
        }
      }
    }
    g.strokeStyle = 'rgba(10, 12, 20, 0.8)';
    g.lineWidth = 3;
    for (let c = 1; c < cols; c++) stroke(g, c * cw, 0, c * cw, H);
    for (let r = 1; r < rows; r++) stroke(g, 0, r * ch, W, r * ch);
    // the circle and its letter
    g.strokeStyle = 'rgba(214, 222, 240, 0.62)';
    g.lineWidth = 0.16 * PX;
    g.beginPath();
    g.arc(W / 2, H / 2, H * 0.34, 0, 7);
    g.stroke();
    g.setLineDash([PX * 0.5, PX * 0.32]);
    g.lineWidth = 0.07 * PX;
    g.beginPath();
    g.arc(W / 2, H / 2, H * 0.4, 0, 7);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = 'rgba(214, 222, 240, 0.62)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${H * 0.42}px Fredoka, sans-serif`;
    g.fillText('M', W / 2, H * 0.52);
    g.font = `600 ${0.36 * PX}px Fredoka, sans-serif`;
    for (const [x, y, t] of [[0.17, 0.12, 'LANDINGSPLADS 7'], [0.83, 0.12, 'KUN FOR TALLERKENER'], [0.17, 0.9, 'TØR SKOENE AF'], [0.83, 0.9, 'P-SKIVE PÅKRÆVET']] as const) g.fillText(t, W * x, H * y);
    // warning stripes along the edge
    g.save();
    const b = 0.3 * PX;
    g.beginPath();
    g.rect(0, 0, W, H);
    g.rect(b, b, W - 2 * b, H - 2 * b);
    g.clip('evenodd');
    g.fillStyle = '#d9a92e';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#1b1e2a';
    for (let x = -H; x < W + H; x += 0.62 * PX) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 0.31 * PX, 0);
      g.lineTo(x + 0.31 * PX - H, H);
      g.lineTo(x - H, H);
      g.fill();
    }
    g.restore();
  });
}
function stroke(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

/** The frame around it. The floor inside is at height `y`. */
export function easel(place: 'hav' | 'slik' | 'maane', mats: Mats, hx: number, hz: number, y: number): THREE.Group {
  const root = new THREE.Group();
  const b = new Build();
  if (place === 'hav') {
    // bamboo, tied together with rope
    const r = 0.36;
    const cane = (len: number, at: [number, number, number], turn: number) => {
      b.at(at, [0, turn, 0]);
      b.add(mats.get('varnish', 1.3), cyl(r, r, len, 18).rotateZ(Math.PI / 2), (x, _y, _z, c) => c.set(Math.abs((((x + 60) * 0.55) % 1) - 0.5) > 0.47 ? '#a5823c' : '#dcb765'));
      for (let x = -len / 2 + 0.9; x < len / 2; x += 1.82) b.add(mats.get('varnish', 1.3), ring(r, 0.05, 20, 8).rotateY(Math.PI / 2), '#b9924a', [x, 0, 0]);
      b.at();
    };
    const [X, Z] = [hx + r * 0.8, hz + r * 0.8];
    cane(2 * hx + 3, [0, y + 0.1, -Z], 0);
    cane(2 * hx + 3, [0, y + 0.1, Z], 0);
    cane(2 * hz + 3, [-X, y + 0.34, 0], Math.PI / 2);
    cane(2 * hz + 3, [X, y + 0.34, 0], Math.PI / 2);
    const rope = mats.get('knit', 0.35);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          b.add(rope, ring(r * 1.5, 0.075, 22, 8), '#efe2c4', [sx * X + (i - 1.5) * 0.13, y + 0.22, sz * Z], [0, Math.PI / 4, 0], [1, 1, 1]);
          b.add(rope, ring(r * 1.5, 0.075, 22, 8), '#e4d3ae', [sx * X, y + 0.22, sz * Z + (i - 1.5) * 0.13], [0, -Math.PI / 4, 0]);
        }
        b.add(rope, ball(0.2, 12, 10), '#efe2c4', [sx * X, y + 0.78, sz * Z]);
      }
    // … and the canvas is laced to it all the way round
    const lace = (x0: number, z0: number, x1: number, z1: number) => b.add(rope, tube([new THREE.Vector3(x0, y + 0.04, z0), new THREE.Vector3((x0 + x1) / 2, y + 0.62, (z0 + z1) / 2), new THREE.Vector3(x1, y + 0.1, z1)], 0.035, 10, 6), '#f4ead2');
    for (let x = -hx + 0.8; x < hx; x += 1.1) for (const s of [-1, 1]) lace(x, s * (hz - 0.22), x + 0.3, s * (Z + r * 0.9));
    for (let z = -hz + 0.8; z < hz; z += 1.1) for (const s of [-1, 1]) lace(s * (hx - 0.22), z, s * (X + r * 0.9), z + 0.3);
  } else if (place === 'slik') {
    // a biscuit with a wavy edge
    const s = new THREE.Shape();
    const [X, Z] = [hx + 0.5, hz + 0.5];
    const round = 1.4;
    const n = 260;
    for (let i = 0; i <= n; i++) {
      const [px, pz, nx, nz, d] = rounded((i / n) % 1, X, Z, round);
      const w = Math.abs(Math.sin(d * 1.62)) * 0.34;
      if (i === 0) s.moveTo(px + nx * w, pz + nz * w);
      else s.lineTo(px + nx * w, pz + nz * w);
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: y - 0.2, bevelEnabled: true, bevelSize: 0.26, bevelThickness: 0.16, bevelSegments: 5, curveSegments: 4 });
    g.rotateX(-Math.PI / 2);
    const low = new THREE.Color('#a86a30');
    const high = new THREE.Color('#dca868');
    b.add(mats.get('stone', 0.8, { tint: 0.3, bump: 0.35 }), g, (x, yy, z, c) => {
      const e = Math.min(1, Math.max(0, Math.max(Math.abs(x) - hx, Math.abs(z) - hz) * 1.3));
      c.copy(high).lerp(low, THREE.MathUtils.clamp(1 - yy / y + e * 0.55, 0, 1));
    });
    // holes along the edge, and grains of sugar
    const rng = new Rng(3);
    for (let i = 0; i < 210; i++) {
      const [px, pz, nx, nz] = rounded(rng.next(), hx + 0.42, hz + 0.42, round);
      const o = (rng.next() - 0.5) * 0.5;
      b.add(mats.get('sugar', 0.3), box(0.1, 0.08, 0.1, 0.02, 1), '#fff6e6', [px + nx * o, y + 0.03, pz + nz * o], [rng.next(), rng.next() * 3, rng.next()]);
    }
  } else {
    // a platform on short legs, with lamps along the edge
    const rim = 0.75;
    const steel = mats.get('metal', 1.4);
    const paint = mats.get('gloss');
    for (const s of [-1, 1]) {
      b.add(paint, box(2 * hx + 2 * rim, 0.62, rim, 0.14), '#cfd6e4', [0, y - 0.14, s * (hz + rim / 2)]);
      b.add(paint, box(rim, 0.62, 2 * hz, 0.14), '#cfd6e4', [s * (hx + rim / 2), y - 0.14, 0]);
      b.add(steel, box(2 * hx + 1, 0.4, 0.3, 0.05), '#626b80', [0, y - 0.45, s * (hz + 0.2)]);
    }
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        b.add(paint, cyl(0.62, 0.72, 0.9, 24), '#e2703a', [sx * (hx + rim / 2), y - 0.02, sz * (hz + rim / 2)]);
        b.add(mats.get('glow'), ball(0.3, 18, 12), sx < 0 ? '#ffb347' : '#6fb4ff', [sx * (hx + rim / 2), y + 0.5, sz * (hz + rim / 2)]);
      }
    for (let x = -hx + 1; x <= hx; x += 2) for (const s of [-1, 1]) b.add(mats.get('glow'), box(0.7, 0.06, 0.2, 0.03, 2), x < 0 ? '#ff9a2e' : '#4b97ff', [x, y + 0.19, s * (hz + rim / 2)]);
    for (let z = -hz + 1; z <= hz; z += 2) for (const s of [-1, 1]) b.add(mats.get('glow'), box(0.2, 0.06, 0.7, 0.03, 2), s < 0 ? '#ff9a2e' : '#4b97ff', [s * (hx + rim / 2), y + 0.19, z]);
  }
  b.into(root);
  return root;
}

/** A point on a rounded rectangle: position, direction outwards, and the distance along the edge. */
function rounded(t: number, X: number, Z: number, r: number): [number, number, number, number, number] {
  const a = 2 * (X - r);
  const c = 2 * (Z - r);
  const q = (Math.PI / 2) * r;
  const total = 2 * a + 2 * c + 4 * q;
  let d = t * total;
  const at = d;
  const sides: [number, number, number, number, number][] = [
    [-X + r, -Z, 1, 0, a],
    [X, -Z + r, 0, 1, c],
    [X - r, Z, -1, 0, a],
    [-X, Z - r, 0, -1, c],
  ];
  for (const [x, z, dx, dz, len] of sides) {
    if (d <= len) return [x + dx * d, z + dz * d, dz, -dx, at];
    d -= len;
    if (d <= q) {
      const f = d / r;
      const [nx, nz] = [dz, -dx];
      // the corner's middle, and from there out
      const [cx, cz] = [x + dx * len - nx * r, z + dz * len - nz * r];
      const [ox, oz] = [nx * Math.cos(f) + dx * Math.sin(f), nz * Math.cos(f) + dz * Math.sin(f)];
      return [cx + ox * r, cz + oz * r, ox, oz, at];
    }
    d -= q;
  }
  return [-X + r, -Z, 0, -1, at];
}

/** A big brush: dip it in `color`. The hand holds it at the origin; the hair points down (−y). */
export function brush(mats: Mats, color: string): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('varnish', 0.5), cyl(0.07, 0.1, 1.25, 14), fade('#c98b46', '#e7bd7c', -0.6, 0.6), [0, -0.1, 0]);
  b.add(mats.get('gold'), cyl(0.2, 0.15, 0.3, 18), '#ffd98a', [0, -0.82, 0]);
  b.add(mats.get('gloss'), new THREE.LatheGeometry([[0, -0.95], [0.12, -0.78], [0.24, -0.42], [0.26, -0.18], [0.19, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 20), (_x, y, _z, c) => c.set(y < -1.12 ? color : '#efe2c8'), [0, -0.94, 0]);
  b.into(g);
  return g;
}

/** A paint roller, for the wide strokes. */
export function roller(mats: Mats, color: string): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('gloss'), cyl(0.09, 0.09, 0.9, 14), '#d8433b', [0, 0, 0]);
  b.add(mats.get('metal'), tube([new THREE.Vector3(0, -0.4, 0), new THREE.Vector3(0, -0.75, 0), new THREE.Vector3(1.05, -0.95, 0), new THREE.Vector3(1.05, -1.4, 0), new THREE.Vector3(0.8, -1.42, 0)], 0.045, 40, 8), '#c9cfda');
  b.add(mats.get('knit', 0.5), cyl(0.3, 0.3, 1.8, 24).rotateZ(Math.PI / 2), color, [0, -1.42, 0]);
  b.into(g);
  return g;
}
