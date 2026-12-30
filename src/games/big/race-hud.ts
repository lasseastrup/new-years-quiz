import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { LOEB_TEKST } from '../../content/spil/loeb.ts';
import { BTN_COLORS } from '../../engine/input.ts';
import { el, esc } from '../../engine/util.ts';
import type { ArcadeView } from '../arcade/view.ts';
import { Rng } from '../kit.ts';
import { TAG_LOW, tagRoom } from './cells.ts';
import type { Cart } from './race-drive.ts';
import { JOB, LINK, type Item } from './race-rules.ts';
import type { Race } from './race-sim.ts';
import type { Track } from './race-track.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What lies on top of the four pictures. Each shows three things: which
//  number one is, what one holds, and where the partner is. The map with the
//  four faces lies where the pictures meet, and at the top a tug of war shows
//  which team is winning right now – by the rule that counts: the last vehicle.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp } = THREE.MathUtils;
const T = LOEB_TEKST;

export interface HudPlayer {
  index: number;
  team: TeamId;
  name: string;
  color: string;
  /** The names of the buttons on this player's controller. */
  a: string;
  b: string;
  face: () => HTMLCanvasElement;
}

interface Part {
  p: HudPlayer;
  root: HTMLElement;
  place: HTMLElement;
  item: HTMLElement;
  pic: HTMLElement;
  count: HTMLElement;
  mate: HTMLElement | null;
  far: HTMLElement | null;
  cream: HTMLElement;
  word: HTMLElement;
  job: HTMLElement;
  /** What it shows now, so nothing is written twice. */
  was: { place: number; item: string; rect: string; cream: number; mate: string; word: number; job: string };
  names: { other: HudPlayer; tag: HTMLElement; at: string; wide: number }[];
}

const dot = (btn: 'A' | 'B', label: string) => `<em class="btn-dot" style="--c:${BTN_COLORS[btn]}">${esc(label)}</em>`;
const MAP = { w: 330, h: 236, room: 34 };
const v = new THREE.Vector3();
const w = new THREE.Vector3();

export class RaceHud {
  readonly root = el('div', 'rc');
  private readonly parts: Part[] = [];
  private readonly faces: HTMLElement[] = [];
  private readonly bottle: HTMLElement;
  private readonly lap: HTMLElement;
  private readonly rope: HTMLElement;
  private readonly to: (x: number, z: number) => [number, number];
  private rope_ = 0;
  private lapText = '';
  private readonly splats: HTMLCanvasElement[];

  constructor(
    private readonly layer: HTMLElement,
    private readonly view: ArcadeView,
    track: Track,
    players: readonly HudPlayer[],
    private readonly icons: Record<Item, HTMLCanvasElement>,
  ) {
    this.splats = [1, 2, 3, 4].map(splat);
    const both = players.length > 2;
    for (const p of players) {
      const root = el('div', `rc-part ${p.index % 2 ? 'right' : 'left'} ${p.index > 1 ? 'low' : 'high'}`);
      root.style.setProperty('--team', p.color);
      const add = (cls: string, html = '') => {
        const d = el('div', cls, html);
        root.appendChild(d);
        return d;
      };
      const cream = add('rc-cream');
      const place = add('rc-place');
      const item = add('rc-item', `<div class="pic"></div><b></b>${dot('A', p.a)}`);
      let mate: HTMLElement | null = null;
      if (both) {
        mate = add('rc-mate', '<i></i><span></span>');
        mate.prepend(players.find((q) => q !== p && q.team === p.team)!.face());
      }
      const job = add('rc-job');
      const word = add('rc-word');
      const names = players
        .filter((q) => q !== p)
        .map((q) => {
          const tag = el('div', 'rc-name', esc(q.name));
          tag.style.setProperty('--team', q.color);
          root.appendChild(tag);
          return { other: q, tag, at: '', wide: 0 };
        });
      this.root.appendChild(root);
      this.parts.push({ p, root, place, item, pic: item.querySelector('.pic')!, count: item.querySelector('b')!, mate, far: mate?.querySelector('span') ?? null, cream, word, job, names, was: { place: 0, item: '-', rect: '', cream: 0, mate: '', word: 0, job: '' } });
    }
    // ── the map ──
    const m = track.map(MAP.w, MAP.h, MAP.room);
    this.to = m.to;
    const box = el('div', 'rc-map');
    const d = `M${m.path.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
    const [sx, sy] = m.to(track.x[0], track.z[0]);
    const turn = (Math.atan2(track.dz[0], track.dx[0]) * 180) / Math.PI;
    const gifts = track.def.gifts.map((g) => {
      const i = track.index(track.at(g));
      const [x, y] = m.to(track.x[i], track.z[i]);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" class="gift"/>`;
    });
    box.innerHTML = `<svg viewBox="0 0 ${MAP.w} ${MAP.h}"><path d="${d}" class="edge"/><path d="${d}" class="road"/>${gifts.join('')}<rect x="-3" y="-15" width="6" height="30" class="goal" transform="translate(${sx.toFixed(1)} ${sy.toFixed(1)}) rotate(${turn.toFixed(0)})"/></svg>`;
    this.bottle = el('div', 'rc-bottle', '🍾');
    const c = track.cannon().home;
    const [bx, by] = m.to(c.x, c.z);
    this.move(this.bottle, clamp(bx, 30, MAP.w - 30), clamp(by, 32, MAP.h - 32));
    box.appendChild(this.bottle);
    for (const p of players) {
      const f = el('div', 'rc-face');
      f.style.setProperty('--team', p.color);
      f.appendChild(p.face());
      box.appendChild(f);
      this.faces[p.index] = f;
    }
    // ── the top ──
    const top = el('div', 'rc-top');
    const [k, a] = [CONFIG.teams.kids, CONFIG.teams.adults];
    top.innerHTML = `<i class="e">${k.emoji}</i><div class="m"><b></b><div class="rope"><i></i></div></div><i class="e">${a.emoji}</i>`;
    top.style.setProperty('--kids', k.color);
    top.style.setProperty('--adults', a.color);
    this.lap = top.querySelector('b')!;
    this.rope = top.querySelector('.rope i')!;
    this.root.append(box, top);
    layer.appendChild(this.root);
  }

  private move(e: HTMLElement, x: number, y: number): void {
    e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }

  /** A few big words on one player's own picture. */
  word(i: number, text: string, cls = '', secs = 1.1): void {
    const q = this.parts.find((x) => x.p.index === i);
    if (!q) return;
    q.word.innerHTML = `<span>${text}</span>`;
    q.word.className = 'rc-word';
    void q.word.offsetWidth;
    q.word.className = `rc-word show ${cls}`;
    q.was.word = secs;
  }

  /** Whipped cream all over the glass. */
  splash(i: number): void {
    const q = this.parts.find((x) => x.p.index === i);
    if (!q) return;
    q.cream.innerHTML = '';
    const rng = new Rng(Math.floor(Math.random() * 1e6));
    // one in the middle of everything, the others around it
    for (let n = 0; n < 9; n++) {
      const c = document.createElement('canvas');
      const src = this.splats[n % this.splats.length];
      c.width = c.height = src.width;
      c.getContext('2d')!.drawImage(src, 0, 0);
      const size = n === 0 ? 470 : rng.range(210, 370);
      const [x, y] = n === 0 ? [rng.range(330, 620), rng.range(190, 330)] : [rng.range(20, 940), rng.range(20, 480)];
      c.style.cssText = `width:${size}px;height:${size}px;left:${x - size / 2}px;top:${y - size / 2}px;--r:${rng.range(0, 360).toFixed(0)}deg;--f:${rng.range(0.5, 1.5).toFixed(2)};animation-delay:${(n * 0.035).toFixed(2)}s`;
      q.cream.appendChild(c);
    }
  }

  /** `left` = seconds until the time limit (only shown when it's close). */
  update(dt: number, race: Race, carts: readonly Cart[], left: number, playing: boolean): void {
    this.measure();
    const { view } = this;
    // ── the top ──
    const lap = clamp(race.lapNow, 0, race.laps - 1);
    const last = race.laps > 1 && lap === race.laps - 1;
    const text = left < 30 ? `⏱ ${Math.max(0, Math.ceil(left))}` : last ? T.sidste : `${T.lap} ${lap + 1}<s>/${race.laps}</s>`;
    if (text !== this.lapText) {
      this.lapText = text;
      this.lap.innerHTML = text;
      this.lap.parentElement!.parentElement!.classList.toggle('last', last || left < 30);
    }
    const lead = race.reach(race.rear('kids')) - race.reach(race.rear('adults'));
    this.rope_ += (clamp(lead / 45, -1, 1) - this.rope_) * (1 - Math.exp(-dt * 3));
    this.rope.style.width = `${(50 + this.rope_ * 44).toFixed(1)}%`;
    // ── the map ──
    this.bottle.classList.toggle('on', race.bottle.open);
    for (const c of carts) {
      const [x, y] = this.to(c.kart.pos.x, c.kart.pos.z);
      const f = this.faces[c.kart.index];
      this.move(f, x, y);
      f.style.zIndex = String(5 - c.kart.place);
      f.classList.toggle('big', race.isGiant(c.kart));
      f.classList.toggle('home', !c.kart.racing);
    }
    // ── each picture ──
    for (const q of this.parts) {
      const i = q.p.index;
      const k = race.karts[i];
      const r = view.frameRect(i);
      const rect = `${r.x.toFixed(0)},${r.y.toFixed(0)},${r.w.toFixed(0)},${r.h.toFixed(0)}`;
      if (rect !== q.was.rect) {
        q.was.rect = rect;
        q.root.style.cssText += `;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
        q.root.classList.toggle('gone', r.h < 300 || r.w < 500);
      }
      // (a word runs out even while its picture is away)
      if (q.was.word > 0 && (q.was.word -= dt) <= 0) q.word.classList.remove('show');
      if (r.h < 40) continue;
      if (k.place !== q.was.place && playing) {
        const up = k.place < q.was.place;
        q.was.place = k.place;
        q.place.className = `rc-place n${k.place}`;
        q.place.innerHTML = `${k.place}<i>.</i>`;
        void q.place.offsetWidth;
        q.place.classList.add(up ? 'up' : 'down');
      }
      // what one holds
      const has = k.unwrap > 0 ? 'wrap' : k.item ? `${k.item}${k.ammo}` : k.mail > 0 ? 'mail' : '';
      if (has !== q.was.item) {
        q.was.item = has;
        q.item.className = `rc-item${has === 'wrap' || has === 'mail' ? ' wrap' : has ? ' on' : ''}`;
        q.count.textContent = k.item && k.ammo > 1 ? `×${k.ammo}` : '';
        if (k.item && k.unwrap <= 0) {
          const c = document.createElement('canvas');
          c.width = c.height = this.icons[k.item].width;
          c.getContext('2d')!.drawImage(this.icons[k.item], 0, 0);
          q.pic.replaceChildren(c);
        } else if (has) q.pic.textContent = '🎉';
      }
      // the partner
      this.partner(q, race, carts, i);
      // the job
      const j = k.job;
      const job = j ? `${j.load <= 0 ? 1 : 0}${j.turbo <= 0 ? 1 : 0}` : '';
      if (job !== q.was.job) {
        q.was.job = job;
        const m = race.mate(k);
        const mate = this.parts.find((x) => x.p.index === m?.index)?.p.name ?? '';
        q.job.innerHTML = j ? `<span class="${j.load <= 0 ? 'ok' : ''}">${dot('A', q.p.a)}${T.skyd}</span><span class="${j.turbo <= 0 ? 'ok' : ''}">${dot('B', q.p.b)}${T.turbo_til} ${esc(mate)}</span>` : '';
        q.root.classList.toggle('job', !!j);
      }
      if (j) q.job.style.setProperty('--t', String(clamp(1 - j.turbo / JOB.turbo, 0, 1)));
      // cream on the glass slides down as it goes away
      const cream = Math.round(k.cream * 100) / 100;
      if (cream !== q.was.cream) {
        q.was.cream = cream;
        q.cream.style.setProperty('--k', String(cream));
        q.cream.classList.toggle('on', cream > 0);
        if (cream <= 0) q.cream.innerHTML = '';
      }
      this.tags(q, race, carts, r, playing);
    }
  }

  /** How wide the names are: pixel letters (when Kurt changes the look) take twice the room. */
  private measure(): void {
    const look = this.layer.dataset.style ?? '';
    if (look === this.look) return;
    this.look = look;
    for (const q of this.parts) {
      for (const n of q.names) {
        n.wide = n.tag.offsetWidth;
        if (!n.wide) this.look = '?'; // (not on the screen yet: try again)
      }
    }
  }
  private look = '?';

  /** Names over the others. Two that would lie on top of each other are stacked, the nearest at the bottom. */
  private tags(q: Part, race: Race, carts: readonly Cart[], r: { x: number; y: number; w: number; h: number }, playing: boolean): void {
    const { view } = this;
    const i = q.p.index;
    const cam = view.cams[i];
    const set: { n: Part['names'][number]; x: number; y: number; d: number }[] = [];
    // one's own vehicle as it stands in the picture: the name of somebody in front of it would lie on its back
    const own = race.rides(race.karts[i]) ? race.mate(race.karts[i])! : race.karts[i];
    const tall = race.isGiant(own) ? 5.2 : 2.7;
    const mid = { ...view.project(v.copy(own.pos).setY(own.pos.y + tall * 0.5), w, i) };
    const size = Math.abs(view.project(v.copy(own.pos).setY(own.pos.y + tall), w, i).y - mid.y);
    for (const n of q.names) {
      const c = carts[n.other.index];
      if (!playing || !c.root.visible || (race.rides(c.kart) && c.kart.team === q.p.team) || (race.isGiant(c.kart) && c.kart.team === q.p.team)) continue;
      c.top(v);
      v.y += 0.75 + (race.rides(c.kart) ? 0.5 : 0);
      const d = cam.position.distanceTo(v);
      const s = view.project(v, w, i);
      if (!s.visible || d > 85 || d < 6.2 || race.karts[i].cream >= 0.35) continue;
      const [x, y] = [s.x - r.x, clamp(s.y - r.y, 48, r.h - 30)];
      // (a name has to be there in full, and in the outer corner is one's own name, with what one holds under it)
      const wide = n.wide / 2 + 10;
      const out = i % 2 ? r.w - x : x;
      if (Math.min(x, r.w - x) < wide || (y < TAG_LOW + 42 && out < tagRoom(q.p.name) + wide) || (q.was.item && y < 277 && out < 190 + wide)) continue;
      if (mid.visible && Math.hypot((s.x - mid.x) / (size + wide * 0.4), (s.y - mid.y) / size) < 1) continue;
      set.push({ n, x, y, d });
    }
    set.sort((a, b) => a.d - b.d);
    // piles of names that would lie on top of each other
    let piles: (typeof set)[] = [];
    set.forEach((t, j) => {
      const under: typeof set = [];
      for (let k = 0; k < j; k++) {
        const o = set[k];
        if (Math.abs(o.x - t.x) >= (o.n.wide + t.n.wide) / 2 + 12 || Math.abs(o.y - t.y) >= 34) continue;
        t.y = o.y - 35;
        under.push(o);
        // (up here it may lie on top of another one: look at all of them again)
        k = -1;
      }
      const mine = piles.filter((p) => p.some((o) => under.includes(o)));
      piles = [...piles.filter((p) => !mine.includes(p)), [...mine.flat(), t]];
    });
    // each stays under the edge of the picture, and under the partner's face if it's up there
    for (const p of piles) {
      const roof = q.was.mate.startsWith('ahead') && p.some((t) => Math.abs(t.x - r.w / 2) < 210) ? 140 : 48;
      const down = roof - Math.min(...p.map((t) => t.y));
      if (down > 0) for (const t of p) t.y += down;
    }
    for (const n of q.names) {
      const t = set.find((x) => x.n === n);
      const at = t ? `translate(${t.x.toFixed(0)}px, ${t.y.toFixed(0)}px) scale(${clamp(1.12 - t.d * 0.004, 0.88, 1.08).toFixed(2)})` : '';
      if (at === n.at) continue;
      n.at = at;
      n.tag.classList.toggle('on', !!at);
      if (at) n.tag.style.transform = at;
    }
  }

  /** The partner's face at the edge of the picture: which way, how far – and "come closer". */
  private partner(q: Part, race: Race, carts: readonly Cart[], i: number): void {
    if (!q.mate || !q.far) return;
    const k = race.karts[i];
    const m = race.mate(k);
    let state = '';
    if (m && m.racing && k.racing && !race.giants[k.team] && race.time > 2) {
      const d = m.dist - k.dist;
      const s = this.view.project(carts[m.index].top(v), w, i);
      const seen = s.visible && Math.abs(d) < 60 && w.z < 1;
      const L = race.links[k.team];
      const near = Math.abs(d) > LINK.near - 2 && Math.abs(d) < LINK.near + 14 && L.rest <= 0 && !L.on;
      if (!seen || near) state = `${d >= 0 ? 'ahead' : 'behind'}|${near ? 'near' : ''}|${Math.round(Math.abs(d))}`;
      if (L.on) state = '';
    }
    if (state === q.was.mate) return;
    q.was.mate = state;
    const [dir, near, far] = state.split('|');
    q.mate.className = `rc-mate${state ? ` on ${dir} ${near}` : ''}`;
    if (state) q.far.textContent = `${far} m`;
  }

  dispose(): void {
    this.root.remove();
  }
}

/** A splash of whipped cream, seen from inside the glass: a few soft hills with folds from the whisk, lit from above. */
function splat(seed: number): HTMLCanvasElement {
  const N = 240;
  const rng = new Rng(seed * 31);
  const blobs: [number, number, number][] = [[0, 0, 0.36]];
  const arms = 6 + Math.floor(rng.next() * 3);
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const far = rng.range(0.36, 0.62);
    const r = rng.range(0.13, 0.23);
    blobs.push([Math.cos(a) * far * 0.6, Math.sin(a) * far * 0.6, r * 1.2], [Math.cos(a) * far, Math.sin(a) * far, r]);
    if (rng.chance(0.7)) blobs.push([Math.cos(a + 0.12) * (far + 0.24), Math.sin(a + 0.12) * (far + 0.24), rng.range(0.04, 0.085)]);
  }
  // the folds are part of a big spiral whose middle lies outside the splash
  const [ox, oy] = [Math.cos(seed * 2.1) * 0.95, Math.sin(seed * 2.1) * 0.95];
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const [u, w] = [(x / (N - 1)) * 2 - 1, (y / (N - 1)) * 2 - 1];
      let f = 0;
      for (const [bx, by, r] of blobs) {
        const d = ((u - bx) ** 2 + (w - by) ** 2) / (r * r);
        if (d < 4) f += (1 - d / 4) ** 3 * 2.2;
      }
      h[y * N + x] = f;
    }
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const img = g.createImageData(N, N);
  // steep at the edge, nearly flat on top, and there the folds
  const at = (x: number, y: number) => {
    const [i, j] = [clamp(x, 0, N - 1), clamp(y, 0, N - 1)];
    const f = Math.max(0, h[j * N + i] - 0.92);
    const [u, w] = [(i / (N - 1)) * 2 - 1 - ox, (j / (N - 1)) * 2 - 1 - oy];
    const q = Math.hypot(u, w);
    const fold = Math.sin(q * 17 + Math.sin(Math.atan2(w, u) * 5) * 1.1);
    return 0.34 * (1 - Math.exp(-f * 2.1)) + 0.017 * fold * Math.min(1, f * 1.4);
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const f = h[y * N + x];
      const i = (y * N + x) * 4;
      const alpha = clamp((f - 0.92) * 14, 0, 1);
      if (alpha <= 0) continue;
      const nx = (at(x - 1, y) - at(x + 1, y)) * N * 0.24;
      const ny = (at(x, y - 1) - at(x, y + 1)) * N * 0.24;
      const l = 1 / Math.hypot(nx, ny, 1);
      const light = clamp((nx * -0.36 + ny * -0.62 + 0.72) * l, 0, 1);
      const shine = Math.pow(clamp((nx * -0.3 + ny * -0.52 + 0.8) * l, 0, 1), 30);
      // warm white where the light falls, and vanilla in the folds
      const k = Math.pow(light, 0.8);
      img.data[i] = Math.min(255, 226 + 32 * k + shine * 20);
      img.data[i + 1] = Math.min(255, 206 + 49 * k + shine * 24);
      img.data[i + 2] = Math.min(255, 186 + 62 * k + shine * 30);
      img.data[i + 3] = 255 * alpha;
    }
  g.putImageData(img, 0, 0);
  return c;
}
