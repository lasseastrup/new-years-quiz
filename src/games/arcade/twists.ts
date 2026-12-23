import { ARKADE } from '../../content/spil/arkade.ts';
import { ease, el } from '../../engine/util.ts';
import { kurtSvg } from '../../ui/kurt.ts';
import type { ArcadeGame } from './arcade.ts';
import type { StyleName } from './gens.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURVEBOLDENE. When the graphics can't get any better, Kurt starts to
//  meddle: halfway through a game something happens to the picture, the time or
//  the controls. They work in every arcade game, because they only touch what
//  the games have in common. Each is used once before any comes again.
// ─────────────────────────────────────────────────────────────────────────────

export interface Twist {
  id: string;
  icon: string;
  /** In big letters across the screen. */
  name: string;
  line: string;
  /** Seconds it lasts (0 = the rest of the game). */
  secs: number;
  /** Can it be used in this game right now? */
  ok?(g: ArcadeGame): boolean;
  start?(g: ArcadeGame): void;
  /** `t` = seconds since it began, `k` = 0–1 how far in it is (glides in and out). */
  tick?(g: ArcadeGame, t: number, k: number, dt: number): void;
  stop?(g: ArcadeGame): void;
}

const look = (id: string, icon: string, name: string, line: string, style: StyleName): Twist => ({
  id,
  icon,
  name,
  line,
  secs: 0,
  start: (g) => void g.sweep(style),
  stop: (g) => {
    if (g.briefLooks) void g.sweep(g.homeStyle);
  },
});

export const TWISTS: readonly Twist[] = [
  {
    id: 'flip',
    icon: '🙃',
    name: 'PÅ HOVEDET',
    line: ARKADE.tw_flip,
    secs: 14,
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
    icon: '🪞',
    name: 'SPEJLVENDT',
    line: ARKADE.tw_mirror,
    secs: 14,
    ok: (g) => !g.fixedSides,
    start: (g) => {
      g.view.style.mirror = true;
      g.view.fx.flash = 1;
    },
    stop: (g) => {
      g.view.style.mirror = false;
      g.view.fx.flash = 0.8;
    },
  },
  {
    id: 'dark',
    icon: '🔦',
    name: 'STRØMSVIGT',
    line: ARKADE.tw_dark,
    secs: 14,
    start: (g) => g.sound('freeze', { pitch: 0.4 }),
    tick: (g, t, k) => {
      // the light flickers before it goes, and when it comes back
      const flick = k < 1 ? (Math.sin(t * 60) > 0.2 ? 1 : 0) : 1;
      g.view.style.dark = k > 0.1 ? Math.min(1, k * 1.4) * flick : 0;
    },
    stop: (g) => void (g.view.style.dark = 0),
  },
  {
    id: 'dvd',
    icon: '📺',
    name: 'PAUSESKÆRM',
    line: ARKADE.tw_dvd,
    secs: 17,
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
          g.comment(ARKADE.tw_dvdCorner, true);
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
    icon: '⛵',
    name: 'SØGANG',
    line: ARKADE.tw_spin,
    secs: 15,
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
    icon: '⚡',
    name: 'TURBO',
    line: ARKADE.tw_turbo,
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
    icon: '🐌',
    name: 'SLOW-MOTION',
    line: ARKADE.tw_slow,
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
    icon: '🔀',
    name: 'BYTTE-BYTTE',
    line: ARKADE.tw_swap,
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
    icon: '↕️',
    name: 'OMVENDT',
    line: ARKADE.tw_back,
    secs: 12,
    ok: (g) => !g.onBeat,
    start: (g) => {
      g.reversed = true;
      g.view.fx.flash = 0.7;
    },
    stop: (g) => void (g.reversed = false),
  },
  {
    id: 'tiles',
    icon: '👀',
    name: 'FIREDOBBELTSYN',
    line: ARKADE.tw_tiles,
    secs: 12,
    tick: (g, t, k) => {
      g.view.style.tiles = k >= 0.5 ? 2 : 1;
      g.view.style.zoom = k >= 0.5 ? 1 + 0.03 * Math.sin(t * 2) : 1 - k * 0.6;
    },
    stop: (g) => {
      g.view.style.tiles = 1;
      g.view.style.zoom = 1;
    },
  },
  look('heat', '🌡️', 'VARMEKAMERA', ARKADE.tw_heat, 'heat'),
  look('ascii', '🔡', 'KUN BOGSTAVER', ARKADE.tw_ascii, 'ascii'),
  look('pencil', '✏️', 'TEGNET I HÅNDEN', ARKADE.tw_pencil, 'pencil'),
  look('bricks', '🧱', 'BYGGET AF KLODSER', ARKADE.tw_bricks, 'bricks'),
  look('comic', '💥', 'TEGNESERIE', ARKADE.tw_comic, 'comic'),
  {
    id: 'ads',
    icon: '🪟',
    name: 'REKLAMER',
    line: ARKADE.tw_ads,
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
    icon: '🤖',
    name: 'KURT VIL OGSÅ SE',
    line: ARKADE.tw_kurt,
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
    id: 'retro',
    icon: '🕹️',
    name: 'TILBAGE TIL 1980',
    line: ARKADE.tw_retro,
    secs: 13,
    start: (g) => {
      g.sound('glitch');
      void g.sweep('onebit');
    },
    stop: (g) => void g.sweep(g.homeStyle),
  },
  {
    id: 'quake',
    icon: '🫨',
    name: 'JORDSKÆLV',
    line: ARKADE.tw_quake,
    secs: 11,
    tick: (g, t, k) => {
      g.shake(0.16 * k * (0.6 + 0.4 * Math.sin(t * 3.1)));
      g.view.style.turn = Math.sin(t * 23) * 0.012 * k;
      if (Math.sin(t * 5) > 0.97) g.sound('thud', { pitch: 0.5, vol: 0.5 });
    },
    stop: (g) => void (g.view.style.turn = 0),
  },
];

/** The next twist for a game: one that hasn't been used tonight, if there is one. */
export function nextTwist(g: ArcadeGame, not?: string): Twist | null {
  const forced = new URLSearchParams(location.search).get('twist');
  if (forced) {
    const t = TWISTS.find((x) => x.id === forced);
    if (t) return t;
  }
  const used = g.show2D.state.get<string[]>('arcade.twists', []);
  const fit = TWISTS.filter((t) => t.id !== not && !g.noTwists.includes(t.id) && (t.ok?.(g) ?? true));
  if (!fit.length) return null;
  const fresh = fit.filter((t) => !used.includes(t.id));
  const from = fresh.length ? fresh : fit;
  const t = from[Math.floor(Math.random() * from.length)];
  g.show2D.state.set('arcade.twists', fresh.length ? [...used, t.id] : [t.id]);
  return t;
}
