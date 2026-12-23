import * as THREE from 'three';
import type { ExtraId, FaceId } from './looks.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The faces: eight expressions drawn next to each other on one picture. The
//  head shows one of them at a time.
// ─────────────────────────────────────────────────────────────────────────────

export const MOODS = ['neutral', 'blink', 'happy', 'wow', 'sad', 'angry', 'dizzy', 'effort'] as const;
export type Mood = (typeof MOODS)[number];

const C = 256;

export function faceTexture(face: FaceId, extra: ExtraId, skin: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = C * 4;
  c.height = C * 2;
  const g = c.getContext('2d')!;
  MOODS.forEach((m, i) => {
    g.save();
    g.beginPath();
    g.rect((i % 4) * C, Math.floor(i / 4) * C, C, C);
    g.clip();
    g.translate((i % 4) * C + C / 2, Math.floor(i / 4) * C + C / 2);
    drawFace(g, m, face, extra, skin);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.repeat.set(1 / 4, 1 / 2);
  return t;
}

export function showMood(t: THREE.Texture, m: Mood): void {
  const i = MOODS.indexOf(m);
  t.offset.set((i % 4) / 4, i < 4 ? 0.5 : 0);
}

const INK = '#1d1420';

function drawFace(g: CanvasRenderingContext2D, m: Mood, face: FaceId, extra: ExtraId, skin: string): void {
  const EX = 45;
  const EY = -14;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // rosy cheeks
  for (const s of [-1, 1]) {
    const r = g.createRadialGradient(s * 74, 34, 0, s * 74, 34, 27);
    r.addColorStop(0, 'rgba(255,90,110,0.42)');
    r.addColorStop(1, 'rgba(255,90,110,0)');
    g.fillStyle = r;
    g.fillRect(s * 74 - 30, 4, 60, 60);
  }
  if (extra === 'fregner') {
    g.fillStyle = 'rgba(150,75,40,0.55)';
    for (const s of [-1, 1]) {
      for (const [x, y] of [[58, 24], [70, 30], [82, 24], [64, 38], [78, 40]]) {
        g.beginPath();
        g.arc(s * x, y, 3.2, 0, 7);
        g.fill();
      }
    }
  }
  if (extra === 'maske') {
    g.fillStyle = '#1b1b2c';
    g.beginPath();
    g.moveTo(-104, -34);
    g.quadraticCurveTo(-60, -56, 0, -36);
    g.quadraticCurveTo(60, -56, 104, -34);
    g.quadraticCurveTo(98, 14, 52, 20);
    g.quadraticCurveTo(18, 20, 0, 0);
    g.quadraticCurveTo(-18, 20, -52, 20);
    g.quadraticCurveTo(-98, 14, -104, -34);
    g.fill();
  }

  // ── eyes ──
  const eye = (s: number) => {
    const x = s * EX;
    g.save();
    g.translate(x, EY);
    g.strokeStyle = g.fillStyle = extra === 'maske' ? '#ffffff' : INK;
    g.lineWidth = 9;
    if (m === 'blink') {
      g.beginPath();
      g.moveTo(-17, 2);
      g.quadraticCurveTo(0, 9, 17, 2);
      g.stroke();
    } else if (m === 'happy') {
      g.beginPath();
      g.moveTo(-18, 7);
      g.quadraticCurveTo(0, -21, 18, 7);
      g.stroke();
    } else if (m === 'effort') {
      g.beginPath();
      g.moveTo(-s * -15, -12);
      g.lineTo(-s * 13, 0);
      g.lineTo(-s * -15, 12);
      g.stroke();
    } else if (m === 'dizzy') {
      g.lineWidth = 6;
      g.beginPath();
      for (let a = 0; a < 15; a += 0.3) g.lineTo(Math.cos(a) * a * 1.5, Math.sin(a) * a * 1.5);
      g.stroke();
    } else if (face === 'robot') {
      g.fillStyle = '#25e8ff';
      g.shadowColor = '#25e8ff';
      g.shadowBlur = 16;
      const h = m === 'wow' ? 42 : m === 'angry' ? 18 : 30;
      g.beginPath();
      g.roundRect(-17, -h / 2, 34, h, 8);
      g.fill();
    } else if (face === 'store' || m === 'wow') {
      // big shiny eyes
      const k = m === 'wow' ? 1.18 : 1;
      g.fillStyle = '#ffffff';
      g.strokeStyle = INK;
      g.lineWidth = 5;
      g.beginPath();
      g.ellipse(0, 0, 25 * k, 30 * k, 0, 0, 7);
      g.fill();
      g.stroke();
      const iris = g.createRadialGradient(0, 4, 2, 0, 4, 19);
      iris.addColorStop(0, '#0f2a4a');
      iris.addColorStop(0.55, '#1f6fb5');
      iris.addColorStop(1, '#123a66');
      g.fillStyle = iris;
      g.beginPath();
      g.arc(-s * 3, 4, m === 'wow' ? 13 : 18, 0, 7);
      g.fill();
      g.fillStyle = '#0b0b16';
      g.beginPath();
      g.arc(-s * 3, 4, m === 'wow' ? 6 : 9, 0, 7);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(-s * 3 + 6, -4, 6, 0, 7);
      g.fill();
    } else {
      g.beginPath();
      g.ellipse(0, 0, 15, 22, 0, 0, 7);
      g.fill();
      g.fillStyle = extra === 'maske' ? '#1b1b2c' : '#ffffff';
      g.beginPath();
      g.arc(5, -8, 6.5, 0, 7);
      g.arc(-4, 8, 3, 0, 7);
      g.fill();
    }
    // eyelids and lashes
    if (m !== 'blink' && m !== 'happy' && m !== 'dizzy' && m !== 'effort' && m !== 'wow') {
      if (face === 'fraek' || face === 'sej') {
        g.fillStyle = extra === 'maske' ? '#1b1b2c' : skin;
        g.beginPath();
        if (face === 'fraek') g.rect(-26, -34, 52, 24);
        else {
          g.moveTo(-28, -36);
          g.lineTo(28, -36);
          g.lineTo(s * 28, -26);
          g.lineTo(-s * 28, -4);
          g.closePath();
        }
        g.fill();
      }
      if (face === 'vipper') {
        g.strokeStyle = INK;
        g.lineWidth = 5;
        for (const [dx, dy] of [[14, -14], [19, -5]]) {
          g.beginPath();
          g.moveTo(s * dx, dy);
          g.lineTo(s * (dx + 12), dy - 9);
          g.stroke();
        }
      }
    }
    g.restore();
    // eyebrows
    g.strokeStyle = extra === 'maske' ? 'rgba(0,0,0,0)' : 'rgba(45,25,20,0.8)';
    g.lineWidth = 7;
    g.beginPath();
    const by = EY - (m === 'wow' ? 50 : face === 'store' ? 44 : 38);
    if (m === 'angry' || m === 'effort' || (face === 'sej' && m === 'neutral')) {
      g.moveTo(s * (EX - 20), by + 14);
      g.lineTo(s * (EX + 18), by);
    } else if (m === 'sad') {
      g.moveTo(s * (EX - 18), by - 4);
      g.lineTo(s * (EX + 18), by + 10);
    } else if (face === 'fraek' && s > 0) {
      g.moveTo(s * (EX - 18), by - 2);
      g.quadraticCurveTo(s * EX, by - 14, s * (EX + 18), by - 4);
    } else {
      g.moveTo(s * (EX - 15), by + 2);
      g.quadraticCurveTo(s * EX, by - 5, s * (EX + 15), by + 3);
    }
    g.stroke();
  };
  eye(-1);
  eye(1);

  // ── mouth ──
  g.strokeStyle = INK;
  g.fillStyle = '#5c1528';
  g.lineWidth = 7;
  const MY = 52;
  g.beginPath();
  if (m === 'happy') {
    g.moveTo(-32, MY - 8);
    g.quadraticCurveTo(0, MY - 2, 32, MY - 8);
    g.quadraticCurveTo(26, MY + 30, 0, MY + 30);
    g.quadraticCurveTo(-26, MY + 30, -32, MY - 8);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#ff6f86';
    g.beginPath();
    g.ellipse(0, MY + 28, 19, 12, 0, 0, 7);
    g.fill();
    g.fillStyle = '#ffffff';
    g.fillRect(-40, MY - 12, 80, 13);
    g.restore();
  } else if (m === 'wow') {
    g.ellipse(0, MY + 10, 15, 20, 0, 0, 7);
    g.fill();
  } else if (m === 'sad') {
    g.moveTo(-20, MY + 16);
    g.quadraticCurveTo(0, MY - 6, 20, MY + 16);
    g.stroke();
  } else if (m === 'angry') {
    g.moveTo(-18, MY + 8);
    g.lineTo(18, MY + 5);
    g.stroke();
  } else if (m === 'dizzy') {
    g.moveTo(-26, MY + 6);
    for (let i = 0; i <= 26; i++) g.lineTo(-26 + i * 2, MY + 6 + Math.sin(i * 0.95) * 6);
    g.stroke();
  } else if (m === 'effort') {
    g.fillStyle = '#ffffff';
    g.roundRect(-24, MY - 4, 48, 20, 8);
    g.fill();
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-24, MY + 6);
    g.lineTo(24, MY + 6);
    for (const x of [-8, 8]) {
      g.moveTo(x, MY - 4);
      g.lineTo(x, MY + 16);
    }
    g.stroke();
  } else if (face === 'fraek') {
    g.moveTo(-18, MY + 4);
    g.quadraticCurveTo(6, MY + 16, 26, MY - 6);
    g.stroke();
  } else {
    g.moveTo(-24, MY - 2);
    g.quadraticCurveTo(0, MY + 20, 24, MY - 2);
    g.stroke();
  }
}
