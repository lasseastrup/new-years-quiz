import { HJOERNE } from '../../content/kaos.ts';
import { ease, el, pick } from '../../engine/util.ts';
import { CURVES, type CurveId } from '../../remote/protocol.ts';
import { kurtSvg } from '../../ui/kurt.ts';
import type { ArcadeGame } from './arcade.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURVEBOLDENE: something happens to the picture, the time or the controls in
//  the middle of a game. The host throws them from the phone (under Kaos), one at
//  a time. They work in nearly every game, because they only touch what the games
//  have in common. Names and what Kurt says: content/kaos.ts.
// ─────────────────────────────────────────────────────────────────────────────

export interface Twist {
  id: CurveId;
  /** Seconds it lasts (0 = the rest of the game, unless the host stops it). */
  secs: number;
  /** It turns, shrinks or darkens the picture: that only works when everybody looks at the same one. */
  whole?: true;
  /** Can it be used in this game right now? */
  ok?(g: ArcadeGame): boolean;
  start?(g: ArcadeGame): void;
  /** `t` = seconds since it began, `k` = 0–1 how far in it is (glides in and out). */
  tick?(g: ArcadeGame, t: number, k: number, dt: number): void;
  stop?(g: ArcadeGame): void;
}

export const TWISTS: readonly Twist[] = [
  {
    id: 'flip',
    secs: 14,
    whole: true,
    tick: (g, _t, k) => {
      g.view.style.turn = Math.PI * ease.inOutCubic(k);
      g.view.style.zoom = 1 - Math.sin(ease.inOutCubic(k) * Math.PI) * 0.35;
    },
    stop: (g) => {
      g.view.style.turn = 0;
      g.view.style.zoom = 1;
    },
  },
  {
    id: 'mirror',
    secs: 14,
    whole: true,
    ok: (g) => !g.fixedSides,
    start: (g) => {
      g.view.style.mirror = true;
      g.view.fx.flash = 0.3;
    },
    stop: (g) => {
      g.view.style.mirror = false;
      g.view.fx.flash = 0.3;
    },
  },
  {
    id: 'dark',
    secs: 14,
    whole: true,
    start: (g) => g.sound('freeze', { pitch: 0.4 }),
    // (it fades: no flickering)
    tick: (g, _t, k) => void (g.view.style.dark = ease.inOutSine(k)),
    stop: (g) => void (g.view.style.dark = 0),
  },
  {
    id: 'dvd',
    secs: 17,
    whole: true,
    tick: (g, t, k, dt) => {
      const w = g.view.style.window;
      const s = 1 - 0.46 * ease.inOutCubic(k);
      w.size = s;
      const m = s / 2;
      const d = g.dvd;
      if (t < 0.9) {
        d.x = d.y = 0.5;
        d.vx = 0.17;
        d.vy = 0.23;
        d.hit = false;
      } else if (k >= 1) {
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        // it has to hit the corner exactly before it's over: everybody has waited for it since 1998
        if (t > 11.5 && !d.aim) {
          d.aim = true;
          const cx = d.vx > 0 ? 1 - m : m;
          const cy = d.vy > 0 ? 1 - m : m;
          const T = 2.6;
          d.vx = (cx - d.x) / T;
          d.vy = (cy - d.y) / T;
        }
        const wall = d.x < m || d.x > 1 - m;
        const roof = d.y < m || d.y > 1 - m;
        if (wall) d.vx = Math.abs(d.vx) * (d.x < 0.5 ? 1 : -1);
        if (roof) d.vy = Math.abs(d.vy) * (d.y < 0.5 ? 1 : -1);
        if (wall || roof) g.sound('tick', { pitch: 0.7, vol: 1.5 });
        if (d.aim && !d.hit && (wall || roof)) {
          d.hit = true;
          d.x = d.x < 0.5 ? m : 1 - m;
          d.y = d.y < 0.5 ? m : 1 - m;
          g.show2D.stage.fx.confetti(d.x < 0.5 ? 120 : 1800, d.y < 0.5 ? 1000 : 120, 320, 1.5);
          g.sound('fanfare');
          g.sound('cheer', { vol: 0.8 });
          g.comment(HJOERNE, true);
        }
      }
      d.x = Math.min(1 - m, Math.max(m, d.x));
      d.y = Math.min(1 - m, Math.max(m, d.y));
      // gliding in and out of the middle
      w.x = k >= 1 ? d.x : 0.5 + (d.x - 0.5) * k;
      w.y = k >= 1 ? d.y : 0.5 + (d.y - 0.5) * k;
    },
    stop: (g) => {
      Object.assign(g.view.style.window, { x: 0.5, y: 0.5, size: 1 });
      g.dvd.aim = false;
    },
  },
  {
    id: 'spin',
    secs: 15,
    whole: true,
    tick: (g, t, k) => {
      g.view.style.turn = Math.sin(t * 1.15) * 0.3 * k;
      g.view.style.zoom = 1 + 0.02 * k + Math.sin(t * 0.8) * 0.05 * k;
      g.view.fx.wobble = 0.5 * k;
    },
    stop: (g) => {
      g.view.style.turn = 0;
      g.view.style.zoom = 1;
      g.view.fx.wobble = 0;
    },
  },
  {
    id: 'turbo',
    secs: 0,
    ok: (g) => !g.onBeat,
    tick: (g, _t, k) => {
      g.twistSpeed = 1 + 0.45 * k;
      g.view.fx.zoom = Math.max(g.view.fx.zoom, 0.07 * k);
    },
    stop: (g) => {
      g.twistSpeed = 1;
      g.view.fx.zoom = 0;
    },
  },
  {
    id: 'slow',
    secs: 11,
    ok: (g) => !g.onBeat,
    tick: (g, _t, k) => {
      g.twistSpeed = 1 - 0.55 * k;
      g.view.fx.chroma = Math.max(g.view.fx.chroma, 0.5 * k);
    },
    stop: (g) => {
      g.twistSpeed = 1;
      g.view.fx.chroma = 0;
    },
  },
  {
    id: 'swap',
    secs: 13,
    ok: (g) => g.perTeam === 2 && !g.sharedPads,
    start: (g) => {
      g.swapped = true;
      g.sound('swoosh-up');
    },
    stop: (g) => void (g.swapped = false),
  },
  {
    id: 'back',
    secs: 12,
    ok: (g) => !g.onBeat,
    start: (g) => {
      g.reversed = true;
      g.sound('swoosh-up', { pitch: 0.7 });
    },
    stop: (g) => void (g.reversed = false),
  },
  {
    id: 'tiles',
    secs: 12,
    whole: true,
    tick: (g, t, k) => {
      g.view.style.tiles = k >= 0.5 ? 2 : 1;
      g.view.style.zoom = k >= 0.5 ? 1 + 0.03 * Math.sin(t * 2) : 1 - k * 0.6;
    },
    stop: (g) => {
      g.view.style.tiles = 1;
      g.view.style.zoom = 1;
    },
  },
  {
    id: 'ads',
    secs: 13,
    start: (g) => void (g.adsLeft = 7),
    tick: (g, t) => {
      if (g.adsLeft > 0 && t > (7 - g.adsLeft) * 1.25 + 0.4) {
        g.adsLeft--;
        g.popAd();
      }
    },
    stop: (g) => g.closeAds(),
  },
  {
    id: 'kurt',
    secs: 12,
    start: (g) => {
      const box = el('div', 'ar-peek', kurtSvg());
      g.layer.appendChild(box);
      g.peek = box;
      g.sound('boot', { vol: 0.5 });
    },
    tick: (g, t, k) => {
      if (!g.peek) return;
      const x = 960 + Math.sin(t * 0.55) * 420;
      const y = 1080 - k * (610 + Math.sin(t * 1.3) * 60);
      g.peek.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) rotate(${(Math.sin(t * 0.9) * 9).toFixed(1)}deg)`;
    },
    stop: (g) => {
      g.peek?.remove();
      g.peek = null;
    },
  },
  {
    id: 'quake',
    secs: 11,
    tick: (g, t, k) => {
      // (it rolls more than it shakes)
      g.view.style.turn = (Math.sin(t * 7.3) + Math.sin(t * 11.9)) * 0.011 * k;
      g.view.style.zoom = 1 + 0.03 * k;
      if (Math.sin(t * 5) > 0.97) g.sound('thud', { pitch: 0.5, vol: 0.5 });
    },
    stop: (g) => {
      g.view.style.turn = 0;
      g.view.style.zoom = 1;
    },
  },
];

/** The ones a game can take. (`?twist=` in the address: only this one, for tests.) */
export function fitting(g: ArcadeGame): Twist[] {
  const only = new URLSearchParams(location.search).get('twist');
  return CURVES.map((id) => TWISTS.find((t) => t.id === id)!).filter((t) => (!only || t.id === only) && !(t.whole && g.split) && !g.noTwists.includes(t.id) && (t.ok?.(g) ?? true));
}

/** Kurt chooses one: one that hasn't been used tonight, if there is one. */
export function anyTwist(g: ArcadeGame): Twist | null {
  const fit = fitting(g);
  if (!fit.length) return null;
  const used = g.show2D.state.get<string[]>('arcade.twists', []);
  const fresh = fit.filter((t) => !used.includes(t.id));
  return pick(fresh.length ? fresh : fit);
}
