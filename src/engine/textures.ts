import * as THREE from 'three';

export interface TextOpts {
  font?: string;
  size?: number;
  weight?: number | string;
  color?: string;
  stroke?: string;
  strokeWidth?: number;
  padding?: number;
  maxWidth?: number;
  lineHeight?: number;
  align?: CanvasTextAlign;
  bg?: string;
  radius?: number;
  shadow?: string;
  shadowBlur?: number;
}

export const FONT_FUN = 'Fredoka, "Arial Rounded MT Bold", Arial, sans-serif';
export const FONT_PIXEL = '"Press Start 2P", monospace';

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(' ');
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && line) {
        out.push(line);
        line = w;
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

/** Render text (multi-line, wrapped) into a canvas sized to fit. */
export function textCanvas(text: string, o: TextOpts = {}): HTMLCanvasElement {
  const size = o.size ?? 96;
  const pad = o.padding ?? Math.round(size * 0.35);
  const font = `${o.weight ?? 700} ${size}px ${o.font ?? FONT_FUN}`;
  const lh = (o.lineHeight ?? 1.15) * size;
  const c = document.createElement('canvas');
  let ctx = c.getContext('2d')!;
  ctx.font = font;
  const lines = wrap(ctx, text, o.maxWidth ?? 4000);
  const w = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2 + (o.strokeWidth ?? 0) * 2);
  const h = Math.ceil(lines.length * lh + pad * 2);
  c.width = Math.max(4, w);
  c.height = Math.max(4, h);
  ctx = c.getContext('2d')!;
  if (o.bg) {
    ctx.fillStyle = o.bg;
    const r = o.radius ?? size * 0.4;
    ctx.beginPath();
    ctx.roundRect(0, 0, c.width, c.height, r);
    ctx.fill();
  }
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = o.align ?? 'center';
  const x = ctx.textAlign === 'left' ? pad : ctx.textAlign === 'right' ? c.width - pad : c.width / 2;
  lines.forEach((line, i) => {
    const y = pad + lh * i + lh / 2;
    if (o.shadow) {
      ctx.shadowColor = o.shadow;
      ctx.shadowBlur = o.shadowBlur ?? size * 0.25;
    }
    if (o.stroke && o.strokeWidth) {
      ctx.lineJoin = 'round';
      ctx.strokeStyle = o.stroke;
      ctx.lineWidth = o.strokeWidth * 2;
      ctx.strokeText(line, x, y);
    }
    ctx.fillStyle = o.color ?? '#ffffff';
    ctx.fillText(line, x, y);
    ctx.shadowBlur = 0;
  });
  return c;
}

export function canvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

/** A flat mesh showing text. `height` is in world units; width follows the aspect ratio. */
export function textMesh(text: string, height: number, o: TextOpts = {}): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const c = textCanvas(text, o);
  const tex = canvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false });
  const geo = new THREE.PlaneGeometry((height * c.width) / c.height, height);
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 10;
  return m;
}

/** Sample points where text is drawn – used to make fireworks spell words. */
export function textPoints(text: string, count: number, o: TextOpts = {}): { x: number; y: number }[] {
  const c = textCanvas(text, { size: 220, padding: 10, ...o });
  const ctx = c.getContext('2d')!;
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
  const pts: { x: number; y: number }[] = [];
  const step = 3;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (data[(y * width + x) * 4 + 3] > 128) pts.push({ x: x / height - width / height / 2, y: 0.5 - y / height });
    }
  }
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < count && pts.length; i++) out.push(pts[Math.floor(Math.random() * pts.length)]);
  return out;
}

export function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const mm of mats) {
      for (const v of Object.values(mm)) if (v instanceof THREE.Texture) v.dispose();
      mm.dispose();
    }
  });
}
