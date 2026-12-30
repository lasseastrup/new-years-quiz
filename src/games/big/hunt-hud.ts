import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { SKAT_TEKST } from '../../content/spil/skat.ts';
import { BTN_COLORS, type Btn } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { el, esc } from '../../engine/util.ts';
import type { Player } from '../arcade/arcade.ts';
import type { ArcadeView } from '../arcade/view.ts';
import { TAG_LOW, tagRoom } from './cells.ts';
import type { HuntField } from './hunt-field.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: what is written on top of the pictures. Everybody has a
//  detector with a face (it freezes, smiles, sweats and burns), one line that
//  says what to do right now, and arrows at the edge to what they can't see.
//  In the middle, where the four pictures meet, lies a small round map.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp } = THREE.MathUtils;
const v0 = new THREE.Vector3();

export interface Tip {
  text: string;
  btn?: Btn;
  /** Something is being filled (0–1): the hole. */
  fill?: number;
  /** It's urgent: red and trembling. */
  hot?: boolean;
}

export type MarkKind = 'gold' | 'mate' | 'home';

export interface Mark {
  kind: MarkKind;
  at: THREE.Vector3;
  color: string;
}

/** What one player's picture has to show right now. */
export interface EyeNow {
  /** How warm it is (0–1), or −1 when there's nothing to search for. */
  heat: number;
  /** Which way the treasure is, seen from the picture (0 = straight ahead, to the right positive); null = this one has no compass. */
  lead: number | null;
  tip: Tip | null;
  marks: Mark[];
  /** The others whose names can be seen: where their heads are. */
  names: { player: Player; at: THREE.Vector3; far: number }[];
}

/** One thing on the map. */
export interface Dot {
  x: number;
  z: number;
  kind: 'player' | 'chest' | 'gold' | 'danger';
  color: string;
  yaw?: number;
  r?: number;
}

const CHEST_ICON = '<svg viewBox="0 0 48 42"><path d="M4 18C4 8 10 3 18 3h12c8 0 14 5 14 15z" fill="#b8692e"/><path d="M4 20h40v16a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#93501f"/><path d="M3 17h42v6H3z" fill="#ffc93c"/><path d="M10 4.6C8 8 8 12 8 17v23h5V17c0-5 0-9 2-13.7zM38 4.6C40 8 40 12 40 17v23h-5V17c0-5 0-9-2-13.7z" fill="#ffc93c"/><rect x="18" y="14" width="12" height="14" rx="3" fill="#ffe59a"/><circle cx="24" cy="20" r="2.4" fill="#5a2d0c"/><path d="M23 20h2v5h-2z" fill="#5a2d0c"/></svg>';
const TENT_ICON = '<svg viewBox="0 0 48 42"><path d="M24 2 L46 40 H2 Z" fill="var(--c)"/><path d="M24 2 L33 40 H28 L24 14 L20 40 H15 Z" fill="#fff3dc"/><path d="M24 18 L30 40 H18 Z" fill="#3a1c10"/><circle cx="24" cy="3" r="3" fill="#ffc93c"/></svg>';

const polar = (r: number, a: number): string => `${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`;
/** A piece of the coloured arc: from a to b (radians from the top). */
const arc = (r0: number, r1: number, a: number, b: number): string => `M${polar(r1, a)}A${r1} ${r1} 0 0 1 ${polar(r1, b)}L${polar(r0, b)}A${r0} ${r0} 0 0 0 ${polar(r0, a)}Z`;
/** The needle goes this far to each side. */
const SWING = 2.05;

/** The detector: a dial with a face that feels what it says. */
function gaugeSvg(): string {
  const cols = ['#4c7dff', '#46b8ff', '#5fe0c0', '#ffe14d', '#ff9f2e', '#ff3b30'];
  const w = (SWING * 2) / cols.length;
  const segs = cols.map((c, i) => `<path d="${arc(70, 90, -SWING + i * w + 0.025, -SWING + (i + 1) * w - 0.025)}" fill="${c}"/>`).join('');
  return `<svg viewBox="-128 -128 256 256">
    <g class="cmp"><path d="M0 -127 L25 -93 Q0 -104 -25 -93 Z"/></g>
    <circle r="98" fill="#17122c"/><circle r="98" fill="none" stroke="#f4f1ff" stroke-width="7"/>
    ${segs}
    <g class="nd"><path d="M-7 -30 L0 -92 L7 -30 Z" fill="#fff" stroke="#17122c" stroke-width="3" stroke-linejoin="round"/></g>
    <g class="fc"><circle r="55" class="skin"/><circle r="55" fill="url(#hn-shine)"/>
      <g class="f f0"><ellipse cx="-19" cy="-8" rx="7" ry="9"/><ellipse cx="19" cy="-8" rx="7" ry="9"/><path d="M-32 -26 L-10 -20 M32 -26 L10 -20" class="ln"/><path d="M-20 18 l7 -7 l7 9 l7 -9 l7 9 l7 -9 l5 7" class="ln"/><path d="M-6 38 q6 -8 12 0" class="ln"/></g>
      <g class="f f1"><ellipse cx="-19" cy="-8" rx="7" ry="10"/><ellipse cx="19" cy="-8" rx="7" ry="10"/><path d="M-20 14 Q0 32 20 14" class="ln"/></g>
      <g class="f f2"><ellipse cx="-19" cy="-9" rx="9" ry="12"/><ellipse cx="19" cy="-9" rx="9" ry="12"/><circle cx="-16" cy="-13" r="3.4" fill="#fff"/><circle cx="22" cy="-13" r="3.4" fill="#fff"/><path d="M-24 10 Q0 46 24 10 Z"/><path d="M-10 25 Q2 17 14 24 Q4 36 -10 25Z" fill="#ff7d92"/></g>
      <g class="f f3"><path d="M-30 -18 L-10 -8 L-30 2 M30 -18 L10 -8 L30 2" class="ln"/><path d="M-26 10 Q0 2 26 10 Q24 46 0 46 Q-24 46 -26 10Z"/><path d="M-13 33 Q0 20 13 33 Q10 45 0 45 Q-10 45 -13 33Z" fill="#ff7d92"/><path d="M-49 -30 q-10 -14 0 -26 q8 12 0 26M49 -30 q-10 -14 0 -26 q8 12 0 26" fill="#8fe3ff"/></g>
    </g></svg>`;
}

interface Eye {
  root: HTMLElement;
  gauge: HTMLElement;
  needle: SVGGElement;
  compass: SVGGElement;
  word: HTMLElement;
  tip: HTMLElement;
  marks: Record<MarkKind, HTMLElement>;
  /** Which side of the words an arrow that points backwards stands on (−1 or 1). */
  beside: Record<MarkKind, number>;
  names: Map<Player, HTMLElement>;
  /** What is shown, so the page only changes when it must. */
  level: number;
  tipKey: string;
  tipWide: number;
  needleAt: number;
  leadAt: number;
}

export class HuntHud {
  private readonly eyes: Eye[] = [];
  private readonly map: HTMLCanvasElement;
  private readonly slots: Record<TeamId, HTMLElement[]> = { kids: [], adults: [] };
  private readonly ground: HTMLCanvasElement;
  private time = 0;
  private mapT = 0;
  /** Where there are arrows in this picture already. */
  private readonly taken: [number, number][] = [];

  constructor(
    private readonly show: Show,
    layer: HTMLElement,
    private readonly view: ArcadeView,
    private readonly players: Player[],
    private readonly field: HuntField,
    toWin: number,
  ) {
    layer.classList.add('hunt');
    layer.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute"><defs><radialGradient id="hn-shine" cx=".35" cy=".25" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#200820" stop-opacity=".28"/></radialGradient></defs></svg>');
    for (const p of players) this.eyes[p.index] = this.eye(layer, p);
    // the brought-home treasures, as small chests next to the number
    for (const t of TEAM_IDS) {
      const box = layer.querySelector(`.ar-team.${t}`);
      const row = el('div', 'hn-slots');
      for (let i = 0; i < toWin; i++) {
        const s = el('i', '', CHEST_ICON);
        row.appendChild(s);
        this.slots[t].push(s);
      }
      box?.appendChild(row);
    }
    this.map = el('canvas', 'hn-map') as HTMLCanvasElement;
    this.map.width = this.map.height = 236;
    layer.appendChild(this.map);
    this.ground = this.drawGround();
  }

  private eye(layer: HTMLElement, p: Player): Eye {
    const root = el('div', `hn-eye ${p.team}${p.index > 1 ? ' low' : ''}`);
    root.style.setProperty('--team', p.color);
    const gauge = el('div', 'hn-gauge', `${gaugeSvg()}<b></b>`);
    const tip = el('div', 'hn-tip');
    const mark = (kind: MarkKind): HTMLElement => {
      const icon = kind === 'gold' ? CHEST_ICON : kind === 'home' ? TENT_ICON : '';
      const m = el('div', `hn-mark ${kind}`, `<u></u><i>${icon}</i>`);
      if (kind === 'mate') {
        const mate = this.players.find((q) => q.team === p.team && q !== p);
        if (mate) m.querySelector('i')!.appendChild(this.show.photos.photo(mate.member, { crop: 'bust', size: 96 }));
      }
      root.appendChild(m);
      return m;
    };
    root.append(gauge, tip);
    const marks = { gold: mark('gold'), mate: mark('mate'), home: mark('home') };
    const names = new Map<Player, HTMLElement>();
    for (const q of this.players) {
      if (q === p) continue;
      const n = el('div', 'hn-name', esc(q.name));
      n.style.setProperty('--team', q.color);
      root.appendChild(n);
      names.set(q, n);
    }
    layer.appendChild(root);
    return { root, gauge, needle: gauge.querySelector('.nd')!, compass: gauge.querySelector('.cmp')!, word: gauge.querySelector('b')!, tip, marks, beside: { gold: 1, mate: -1, home: 1 }, names, level: -2, tipKey: '-', tipWide: 0, needleAt: 0, leadAt: 0 };
  }

  /** Everything on. */
  set on(v: boolean) {
    for (const e of this.eyes) e?.root.classList.toggle('on', v);
    this.map.classList.toggle('on', v);
  }

  /** This picture is the whole height just now. */
  tall(p: Player, v: boolean): void {
    this.eyes[p.index]?.root.classList.toggle('tall', v);
  }

  /** The number of treasures at the top: one chest lights up for each. */
  score(team: TeamId, n: number): void {
    this.slots[team].forEach((s, i) => {
      const on = i < n;
      if (on && !s.classList.contains('on')) s.classList.add('on', 'new');
      else if (!on) s.classList.remove('on', 'new');
    });
  }

  update(dt: number, now: (EyeNow | null)[]): void {
    this.time += dt;
    for (const p of this.players) {
      const e = this.eyes[p.index];
      const n = now[p.index];
      const r = this.view.frameRect(p.index);
      const shown = !!n && r.h > 120 && r.w > 300;
      e.root.style.visibility = shown ? 'visible' : 'hidden';
      if (!shown) continue;
      e.root.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)`;
      e.root.style.width = `${r.w.toFixed(1)}px`;
      e.root.style.height = `${r.h.toFixed(1)}px`;
      this.gauge(e, n, dt);
      this.tip(e, p, n.tip);
      this.taken.length = 0;
      // (none in a picture that is on its way to melt into the one above)
      for (const k of ['gold', 'mate', 'home'] as const) this.mark(e, k, r.h > 340 ? n.marks.find((m) => m.kind === k) : undefined, p, r);
      // the nearest ones first: where two names would lie on top of each other, only the nearest can be read
      const taken: { x: number; y: number; w: number }[] = [];
      n.names.sort((a, b) => a.far - b.far);
      for (const at of n.names) {
        const tag = e.names.get(at.player);
        if (!tag) continue;
        const s = this.view.project(at.at, v0, p.index);
        const k = clamp(15 / at.far, 0.8, 1.15);
        const w = (22 + at.player.name.length * 17) * k;
        const [x, y] = [s.x - r.x, s.y - r.y];
        const on = s.visible && x > 50 && x < r.w - 50 && y > (p.index < 2 ? 118 : 44) && y < r.h - 30 && !taken.some((t) => Math.abs(t.x - x) < (t.w + w) / 2 && Math.abs(t.y - y) < 40) && this.room(e, p, r, x, y, w);
        tag.classList.toggle('on', on);
        if (!on) continue;
        taken.push({ x, y, w });
        tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${k.toFixed(2)})`;
      }
      for (const [q, tag] of e.names) if (!n.names.some((x) => x.player === q)) tag.classList.remove('on');
    }
  }

  /** Is there room for a name here, or would it lie on top of something more important? */
  private room(e: Eye, p: Player, r: { x: number; y: number; w: number; h: number }, x: number, y: number, w: number): boolean {
    const on = (cx: number, cy: number, rx: number, ry: number) => Math.abs(x - cx) < rx + w / 2 && Math.abs(y - 25 - cy) < ry + 17;
    if (e.tipWide && on(r.w / 2, r.h - (r.h > 700 || p.index > 1 ? 112 : 50), e.tipWide / 2, 30)) return false;
    if (!e.gauge.classList.contains('off') && on(p.team === 'kids' ? 125 : r.w - 125, r.h - 123, 84, 96)) return false;
    const own = tagRoom(p.name) / 2;
    if (on(p.team === 'kids' ? own : r.w - own, TAG_LOW / 2, own, TAG_LOW / 2)) return false;
    return !on(960 - r.x, 540 - r.y, 98, 98) && !this.taken.some(([mx, my]) => on(mx, my, 34, 34));
  }

  private gauge(e: Eye, n: EyeNow, dt: number): void {
    const off = n.heat < 0;
    e.gauge.classList.toggle('off', off);
    if (off) return;
    const h = n.heat;
    const level = h > 0.86 ? 3 : h > 0.62 ? 2 : h > 0.34 ? 1 : 0;
    if (level !== e.level) {
      e.level = level;
      e.gauge.className = `hn-gauge h${level}`;
      e.word.textContent = SKAT_TEKST.heat[level];
    }
    const k = 1 - Math.exp(-dt * 9);
    e.needleAt += (h - e.needleAt) * k;
    const jitter = level === 3 ? Math.sin(this.time * 40) * 0.07 : level === 0 ? Math.sin(this.time * 23) * 0.02 : 0;
    e.needle.setAttribute('transform', `rotate(${(((e.needleAt * 2 - 1) * SWING + jitter) * 57.296).toFixed(1)})`);
    e.compass.style.display = n.lead === null ? 'none' : '';
    if (n.lead !== null) {
      e.leadAt += Math.atan2(Math.sin(n.lead - e.leadAt), Math.cos(n.lead - e.leadAt)) * k;
      e.compass.setAttribute('transform', `rotate(${(e.leadAt * 57.296).toFixed(1)})`);
    }
  }

  private tip(e: Eye, p: Player, tip: Tip | null): void {
    const key = tip ? `${tip.text}|${tip.btn ?? ''}|${tip.hot ? 1 : 0}|${tip.fill === undefined ? '' : 'f'}` : '';
    if (key !== e.tipKey) {
      e.tipKey = key;
      if (!tip) e.tip.classList.remove('on');
      else {
        const btn = tip.btn ? `<em class="btn-dot" style="--c:${BTN_COLORS[tip.btn]}">${esc(this.show.input.label(p.team, tip.btn, p.slot))}</em>` : '';
        e.tip.innerHTML = `${tip.fill === undefined ? '' : '<s><u></u></s>'}<span>${esc(tip.text)}</span>${btn}`;
        e.tip.className = `hn-tip on${tip.hot ? ' hot' : ''}${tip.fill === undefined ? '' : ' fill'}`;
      }
      e.tipWide = tip ? e.tip.offsetWidth : 0;
    }
    if (tip?.fill !== undefined) (e.tip.querySelector('u') as HTMLElement).style.width = `${(clamp(tip.fill, 0, 1) * 100).toFixed(0)}%`;
  }

  /** An arrow at the edge of the picture towards something that isn't in it. */
  private mark(e: Eye, kind: MarkKind, o: Mark | undefined, p: Player, r: { x: number; y: number; w: number; h: number }): void {
    const m = e.marks[kind];
    const cam = p.index;
    if (!o) {
      m.classList.remove('on');
      return;
    }
    const c = this.view.cams[cam];
    v0.copy(o.at).applyMatrix4(c.matrixWorldInverse);
    const f = 1 / Math.tan((c.fov * Math.PI) / 360);
    const inFront = v0.z < -0.5;
    const nx = inFront ? (v0.x * f) / c.aspect / -v0.z : 9;
    const ny = inFront ? (v0.y * f) / -v0.z : 9;
    if (inFront && Math.abs(nx) < 0.86 && Math.abs(ny) < 0.95) {
      m.classList.remove('on');
      return;
    }
    // where on the edge does it belong? (−1 to 1 from the left to the right, and from the top to the bottom)
    const a = Math.atan2(v0.x, -v0.z);
    const [sx, sy] = [Math.sin(a), -Math.cos(a)];
    const k = 1 / Math.max(Math.abs(sx), Math.abs(sy));
    let [ex, ey] = [sx * k, sy * k];
    if (inFront) [ex, ey] = Math.abs(nx) < 0.86 ? [nx, -Math.sign(ny)] : [Math.sign(a), (Math.abs(a) / Math.PI) * 0.7 - 0.35];
    const aside = Math.abs(ex) >= Math.abs(ey);
    // (above are the scores, and what Kurt says is written at the very bottom)
    const [mx, top, low] = [52, cam < 2 ? 128 : 56, cam > 1 || r.h > 700 ? 112 : 70];
    let [x, y] = [r.w / 2 + ex * (r.w / 2 - mx), r.h / 2 + ey * (r.h / 2 - (ey < 0 ? top : low))];
    // not on top of the words, the detector or the map in the middle
    const words = e.tipWide && y > r.h - 196 ? e.tipWide / 2 + 52 : 0;
    if (Math.abs(ex) > 0.12) e.beside[kind] = Math.sign(ex);
    if (Math.abs(x - r.w / 2) < words) x = r.w / 2 + e.beside[kind] * words;
    const out = p.team === 'kids' ? x : r.w - x;
    const gauge = out < 270 && !e.gauge.classList.contains('off');
    if (gauge) y = Math.min(y, r.h - 284);
    // (under one's own name in the corner)
    if (out < tagRoom(p.name) + 40) y = Math.max(y, TAG_LOW + 70);
    const [gx, gy] = [r.x + x - 960, r.y + y - 540];
    const d = Math.hypot(gx, gy);
    if (d < 172 && d > 1) {
      x += (gx / d) * (172 - d);
      y += (gy / d) * (172 - d);
    }
    // two of them side by side, not on top of each other
    for (const [tx, ty] of this.taken) {
      if (Math.hypot(x - tx, y - ty) > 78) continue;
      const to = tx + 80 * (words ? e.beside[kind] : tx > r.w / 2 ? -1 : 1);
      if (aside || gauge || to < mx || to > r.w - mx) y = ty + (gauge || ty > r.h / 2 ? -80 : 80);
      else x = to;
    }
    this.taken.push([x, y]);
    m.style.setProperty('--c', o.color);
    m.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    (m.firstElementChild as HTMLElement).style.transform = `rotate(${(Math.atan2(ex, -ey) * 57.296).toFixed(1)}deg)`;
    m.classList.add('on');
  }

  // ───────────────────────────── the map ─────────────────────────────

  private readonly R = 106;
  private get k(): number {
    return (this.R - 9) / Math.max(this.field.plan.hx, this.field.plan.hz);
  }

  /** The land from above, drawn once: light from the left, bridges, the camps' colours. */
  private drawGround(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = 236;
    const g = c.getContext('2d')!;
    const { plan } = this.field;
    const { k, R } = this;
    const base = new THREE.Color(plan.style.map[0]);
    const img = g.createImageData(236, 236);
    for (let j = 0; j < 236; j++)
      for (let i = 0; i < 236; i++) {
        const [x, z] = [(i - 118) / k, (j - 118) / k];
        const d = Math.hypot(i - 118, j - 118);
        if (d > R) continue;
        const e = this.field.edge(x, z);
        const s = clamp((this.field.ground(x - 0.8, z - 0.8) - this.field.ground(x + 0.8, z + 0.8)) * 0.34, -0.5, 0.5);
        const l = (e > 0 ? 0.24 : 0.72 - s * 0.9 + this.field.ground(x, z) * 0.035) * 0.86;
        img.data.set([clamp(base.r * l, 0, 1) ** 0.4545 * 255, clamp(base.g * l, 0, 1) ** 0.4545 * 255, clamp(base.b * l, 0, 1) ** 0.4545 * 255, 255], (j * 236 + i) * 4);
      }
    g.putImageData(img, 0, 0);
    g.translate(118, 118);
    // what one can hide behind
    for (const b of [...this.field.shades, ...this.field.blocks]) {
      const [low, h] = [b.y0, b.y1].map((y) => y - this.field.ground(b.x, b.z));
      if (b.r < 0.7 || h < 1 || this.field.edge(b.x, b.z) > (b.box ? 14 : 6)) continue;
      // (a table is only a shadow: one can walk under it)
      g.fillStyle = low > 2.5 ? 'rgba(16,8,22,.3)' : h > 4 ? plan.style.map[1] : 'rgba(40,40,70,.42)';
      g.beginPath();
      if (b.box) {
        g.save();
        g.translate(b.x * k, b.z * k);
        g.rotate(-Math.atan2(b.box.s, b.box.c));
        g.rect(-b.box.hx * k, -b.box.hz * k, b.box.hx * 2 * k, b.box.hz * 2 * k);
        g.restore();
      } else g.arc(b.x * k, b.z * k, Math.max(2.2, b.r * k), 0, 7);
      g.fill();
    }
    if (plan.world === 'stue') drawCat(g, 9.4 * k);
    g.fillStyle = plan.style.wood;
    g.strokeStyle = 'rgba(20,10,20,.7)';
    for (const d of plan.decks) {
      g.save();
      g.translate(d.x * k, d.z * k);
      g.rotate(-d.rot);
      g.fillRect(-d.wide * k, -d.half * k, d.wide * 2 * k, d.half * 2 * k);
      g.strokeRect(-d.wide * k, -d.half * k, d.wide * 2 * k, d.half * 2 * k);
      g.restore();
    }
    for (const t of TEAM_IDS) {
      const [x, z] = plan.camps[t];
      g.fillStyle = CONFIG.teams[t].color;
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x * k, z * k, 11, 0, 7);
      g.fill();
      g.stroke();
      g.fillStyle = '#fff3dc';
      g.beginPath();
      g.moveTo(x * k, z * k - 7);
      g.lineTo(x * k + 7, z * k + 5);
      g.lineTo(x * k - 7, z * k + 5);
      g.fill();
    }
    return c;
  }

  draw(dt: number, dots: Dot[]): void {
    this.mapT -= dt;
    if (this.mapT > 0) return;
    this.mapT = 1 / 30;
    const g = this.map.getContext('2d')!;
    const { k, R } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, 236, 236);
    g.save();
    g.beginPath();
    g.arc(118, 118, R, 0, 7);
    g.clip();
    g.drawImage(this.ground, 0, 0);
    g.translate(118, 118);
    for (const d of dots) {
      const [x, y] = [d.x * k, d.z * k];
      if (d.kind === 'danger') {
        g.strokeStyle = d.color;
        g.lineWidth = 4;
        g.globalAlpha = 0.65 + 0.35 * Math.sin(this.time * 7);
        g.beginPath();
        g.arc(x, y, Math.max(7, (d.r ?? 3) * k), 0, 7);
        g.stroke();
        g.globalAlpha = 1;
      } else if (d.kind === 'player') {
        g.save();
        g.translate(x, y);
        g.rotate(-(d.yaw ?? 0) + Math.PI);
        g.fillStyle = d.color;
        g.strokeStyle = '#fff';
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(0, -11);
        g.lineTo(8, 7);
        g.lineTo(0, 3.5);
        g.lineTo(-8, 7);
        g.closePath();
        g.stroke();
        g.fill();
        g.restore();
      } else {
        const s = (d.kind === 'gold' ? 13 : 9) * (1 + 0.14 * Math.sin(this.time * 9));
        g.fillStyle = 'rgba(255,214,70,.35)';
        g.beginPath();
        g.arc(x, y, s * 1.5, 0, 7);
        g.fill();
        g.fillStyle = '#ffcf3a';
        g.strokeStyle = '#5a2d0c';
        g.lineWidth = 2;
        g.beginPath();
        g.roundRect(x - s, y - s * 0.75, s * 2, s * 1.5, 3);
        g.fill();
        g.stroke();
        g.fillStyle = '#93501f';
        g.fillRect(x - s * 0.7, y - s * 0.12, s * 1.4, s * 0.62);
      }
    }
    g.restore();
    g.strokeStyle = '#f4f1ff';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(118, 118, R + 2, 0, 7);
    g.stroke();
    g.strokeStyle = '#14102a';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(118, 118, R + 7.5, 0, 7);
    g.stroke();
  }
}

/** The cat on the map, curled up and asleep. */
function drawCat(g: CanvasRenderingContext2D, r: number): void {
  g.fillStyle = '#2b7f88';
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fill();
  g.fillStyle = '#e8822e';
  g.beginPath();
  g.arc(0, 0, r * 0.82, 0, 7);
  g.fill();
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * r * 0.2, r * 0.02);
    g.lineTo(s * r * 0.62, -r * 0.24);
    g.lineTo(s * r * 0.66, r * 0.4);
    g.fill();
  }
  g.fillStyle = '#ffb066';
  g.beginPath();
  g.ellipse(0, r * 0.36, r * 0.58, r * 0.44, 0, 0, 7);
  g.fill();
  g.strokeStyle = '#4a1c08';
  g.lineWidth = 2.2;
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(s * r * 0.25, r * 0.26, r * 0.13, 0.3, Math.PI - 0.3);
    g.stroke();
  }
}
