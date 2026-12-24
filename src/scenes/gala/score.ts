import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { KAARING as K, KAARING_TEKST as T } from '../../content/kaaring.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { ease as E, lerp, pick } from '../../engine/util.ts';
import type { Emote } from '../../figures/figure.ts';
import { cyl } from '../../figures/shapes.ts';
import { canvasTex } from '../../games/kit.ts';
import { box, Build, shot } from '../../games/worlds/kit.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { kransekage } from './cake.ts';
import type { Ceremony } from './ceremony.ts';
import { drama, type Slice, slices, winner } from './count.ts';
import { DESK, FLOOR, PODIUM } from './set.ts';
import { TOWER } from './towers.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE BIG PRIZE. Nobody has seen the points since the last round, and there's a
//  reason for that. Now each part of the evening pushes the teams' towers up
//  (and what they've bought pulls them down again), in the order that's hardest
//  on the nerves. The last part is told in the dark: both go up side by side,
//  and one of them stops.
//
//  Nobody is left down there. Whoever loses gets a kransekage, and a lift.
// ─────────────────────────────────────────────────────────────────────────────

/** How high above the stage the highest tower ends. */
const TOP = 16.5;
/** The winner's is at least this much higher, so that nobody has to measure. */
const CLEAR = 4.4;
const v = new THREE.Vector3();
const w = new THREE.Vector3();
type Both = Record<TeamId, number>;
const both = (kids: number, adults: number): Both => ({ kids, adults });
const HAPPY: Emote[] = ['cheer', 'jump', 'flex', 'floss', 'dab', 'disco', 'arms'];

/** The whole stage with both towers, when the higher one is so high. */
const WIDE = (y: number) => shot([0, 5.4 + y * 0.42, 32 + y * 0.42], [0, 4.2 + y * 0.56, -3], 46);
/** The winners, with room for a very big word underneath them. */
const WON = (side: number, y: number) => shot([side * 7.6, FLOOR + y + 1.0, 9.6], [side * 12.2, FLOOR + y - 0.5, -4], 45);
/** One team on its tower, from below. */
const NEAR = (side: number, y: number) => shot([side * 6.4, FLOOR + y + 0.9, 6.6], [side * 12.3, FLOOR + y + 1.75, -3.6], 40);

export class Score {
  private readonly list: Slice[];
  private readonly last: Slice | null;
  /** Points when everything has been counted, and before the last part. */
  private readonly end: Both;
  private readonly before: Both;
  readonly won: TeamId | null;
  /** Units of tower per point. */
  private readonly unit: number;
  private now: Both = both(0, 0);
  private readonly ice = new THREE.Group();
  readonly cake: THREE.Group;
  /** Both of them are over the stage's floor by so much. */
  private full: Both = both(0, 0);

  constructor(private readonly c: Ceremony) {
    const { hall } = c;
    const { state } = hall.show;
    const all = drama(slices(state.account));
    this.last = all.pop() ?? null;
    this.list = all;
    const sum = (list: Slice[]) => list.reduce((s, x) => both(s.kids + x.kids, s.adults + x.adults), both(0, 0));
    this.before = sum(all);
    // (the state has the last word: it's what the scoreboard would show)
    this.end = both(state.teams.kids.score, state.teams.adults.score);
    this.won = winner(this.end.kids, this.end.adults);
    let most = 1;
    let run = both(0, 0);
    for (const s of [...all, ...(this.last ? [this.last] : [])]) {
      run = both(run.kids + s.kids, run.adults + s.adults);
      most = Math.max(most, run.kids, run.adults);
    }
    this.unit = (TOP - CLEAR * 0.5) / most;
    this.cake = kransekage(hall.mats, 3.3);
    this.cake.visible = false;
    this.freezer();
    hall.root.add(this.cake);
    hall.press.root.add(this.ice);
  }

  // ───────────────────────────── the points, from the freezer ─────────────────────────────

  /** A block of ice with gold in it, and what else was in that drawer. */
  private freezer(): void {
    const { mats } = this.c.hall;
    const b = new Build();
    b.add(mats.get('glass'), box(1.7, 1.15, 1.15, 0.14), '#a8dcff');
    const gold = mats.get('gold');
    for (let i = 0; i < 11; i++) {
      const [x, y, z] = [Math.sin(i * 2.4) * 0.55, Math.sin(i * 1.7) * 0.34, 0.1 + Math.cos(i * 3.1) * 0.32];
      b.add(gold, cyl(0.2, 0.2, 0.07, 24), '#ffc04a', [x, y, z], [1.2 + Math.sin(i) * 0.5, i, 0.4]);
    }
    b.into(this.ice);
    const peas = canvasTex(256, 160, (g, W, H) => {
      g.fillStyle = '#1f9d4d';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#7fe0a0';
      for (let i = 0; i < 46; i++) {
        g.beginPath();
        g.arc((i * 61) % W, 96 + ((i * 37) % 60), 12, 0, 7);
        g.fill();
      }
      g.fillStyle = '#ffffff';
      g.font = `700 62px ${FONT_FUN}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('ÆRTER', W / 2, 50);
    });
    const bag = new THREE.Mesh(box(0.95, 0.6, 0.2, 0.08), new THREE.MeshStandardMaterial({ color: '#1f9d4d', roughness: 0.6 }));
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.52), new THREE.MeshStandardMaterial({ map: peas, roughness: 0.6 }));
    label.position.z = 0.104;
    bag.add(label);
    bag.position.set(0.15, 0.82, 0.1);
    bag.rotation.set(-0.25, 0.1, -0.12);
    this.ice.add(bag);
    this.ice.position.set(0, 1.35, 1.25);
    this.ice.visible = false;
    enableShadows(this.ice);
  }

  async open(): Promise<void> {
    const { c } = this;
    const { hall, script, ui } = c;
    const { lens, light, press, podium } = hall;
    light.off();
    light.dark = 0;
    hall.stadium.light = 0.6;
    hall.stadium.screen.words('?', T.scoreTitle);
    hall.show.audio.setIntensity(0.45, 0.8);
    ui.sign(T.scoreTitle, '🏆');
    // something stands on the podium, and nobody may see it
    hall.cup.visible = hall.cloth.visible = true;
    podium.height = -4.3;
    podium.open = 1;
    light.both(0, FLOOR + 3, PODIUM.z, 3.4);
    lens.cut(shot([-2.2, 3.6, 9.6], [0, 4.6, -3], 44), shot([2.0, 4.0, 10.4], [0, 4.6, -3], 44), 7);
    hall.eyes.set(0, 5, PODIUM.z);
    hall.sound('hum', { vol: 0.7 });
    script.aside(async () => {
      await script.glide(2.4, (k) => {
        podium.height = lerp(-4.3, 0, k);
        const s = lerp(0.55, 1, E.inCubic(k));
        hall.cloth.scale.set(s, 1, s);
      }, E.inOutSine);
      hall.sound('clunk');
      hall.thump(0.25);
      hall.cheer('all', 0.4);
    });
    await c.talk(K.score1, { hold: 0.3 });
    ui.sign(null);

    // the penguin has been to the kitchen
    press.camera.visible = press.broom.visible = false;
    press.sweeping = 0;
    this.ice.visible = true;
    press.place(1.4, 7.6, 0);
    press.walk(DESK.x + 3.1, DESK.z + 2.0, 1.9, -0.9);
    light.off();
    light.left.on = 1;
    light.left.wide = 3.4;
    light.left.to.set(DESK.x + 1.6, FLOOR + 2, DESK.z + 0.8);
    hall.stadium.screen.words('❄️', T.frozen);
    lens.cut(shot([-2.6, 4.5, 12.2], [-5.6, 3.3, 2.2], 38), shot([-3.4, 4.3, 11.0], [-6.0, 3.3, 2.2], 36), 6);
    hall.eyes.set(-5, 3, 3);
    await c.talk(K.score2, { hold: 0.1 });
    hall.show.kurt.hide();
    // knock, knock
    const at = this.ice.getWorldPosition(new THREE.Vector3());
    for (const k of [0, 1]) {
      hall.sound('crunch', { pitch: 1.3 + k * 0.2, vol: 0.7 });
      hall.sparks(at.x, at.y + 0.4, at.z + 0.4, 10, 3, ['#dff2ff', '#9fd4ff']);
      await script.pause(0.24);
    }
    this.thaw(at);
    await script.pause(0.5);
  }

  /** The ice gives way, and the gold knows where it's going. */
  private thaw(at: THREE.Vector3): void {
    const { hall, script } = this.c;
    if (!this.ice.visible) return;
    this.ice.visible = false;
    hall.sound('shatter');
    hall.sound('sparkle');
    hall.thump(0.5);
    hall.puff(at.x, at.y, at.z, { n: 12, size: 1.2, colors: ['#a9c8e8', '#8fb0d8', '#c8dcf0'] });
    hall.bits.emit(at, { count: 80, jitter: 0.5, spread: 6, vel: v.set(0, 5, 1), colors: ['#dff2ff', '#9fd4ff', '#ffffff'], size: [0.12, 0.4], life: [0.7, 1.6], gravity: -12, drag: 0.6 });
    for (const side of [-1, 1]) {
      const to = new THREE.Vector3(side * TOWER.x, FLOOR + 2, TOWER.z);
      let n = 0;
      script.aside(() => script.glide(1.1, (k) => {
        const p = new THREE.Vector3().lerpVectors(at, to, k);
        p.y += Math.sin(k * Math.PI) * 5;
        hall.glow.emit(p, { count: 5, jitter: 0.25, spread: 0.9, colors: ['#ffd36a', '#fff2c0', '#ffb02e'], size: [0.14, 0.42], life: [0.4, 1.0], gravity: -3, drag: 1.2 });
        if (++n % 4 === 0) hall.sound('coin', { vol: 0.16, pitch: 0.9 + k * 0.7 });
      }, E.inOutSine));
    }
  }

  // ───────────────────────────── up ─────────────────────────────

  async count(): Promise<void> {
    const { c } = this;
    const { hall, ui } = c;
    const { lens, light } = hall;
    light.off();
    c.pads = 'hop';
    ui.sums(true);
    for (const t of TEAM_IDS) ui.total(t, 0);
    ui.help(T.jump);
    lens.go(WIDE(3), 1.3);
    hall.eyes.set(0, 6, 0);
    hall.stadium.screen.words(T.scoreTitle, '');
    for (const s of hall.stars) s.act('wave', 2.5);
    await c.talk(K.score3, { hold: 0.2 });
    hall.show.kurt.hide();
    hall.show.audio.setIntensity(0.8, 0.5);
    for (const s of this.list) await this.slice(s);
    ui.chapter(null);
    ui.help(null);
  }

  private async slice(s: Slice): Promise<void> {
    const { c, unit } = this;
    const { hall, script, ui } = c;
    const { towers, lens } = hall;
    ui.chapter(s.id);
    hall.stadium.screen.words(...((([name, icon]) => [icon, name]) (T.parts[s.id] ?? T.parts.other) as [string, string]));
    hall.sound('stamp');
    const high = () => Math.max(towers.kids.height, towers.adults.height);
    lens.go(WIDE(Math.max(3, high())), 0.6);
    const line = { board1: K.board1, board2: K.board2, boss: K.boss, shop: K.shop, bumper: K.bumper }[s.id] ?? K.other;
    let said = false;
    script.aside(async () => {
      await c.talk(line, { hold: 0.2 });
      said = true;
    });
    await script.pause(0.9);
    const from = both(towers.kids.height, towers.adults.height);
    const start = { ...this.now };
    const to = { ...from };
    for (const t of TEAM_IDS) {
      const d = s[t];
      ui.add(t, d);
      if (d > 0) {
        towers[t].add(s.id, d, d * unit);
        to[t] = towers[t].full;
      } else if (d < 0) {
        to[t] = Math.max(TOWER.low, from[t] + d * unit);
        for (const x of hall.stars) if (x.team === t) x.fig.mood('scream', 1.6);
        hall.sound('whistle', { pitch: 0.7, vol: 0.4 });
      }
    }
    await this.move(from, to, start, both(start.kids + s.kids, start.adults + s.adults), 2.3);
    for (const t of TEAM_IDS) if (s[t] < 0) towers[t].cut(-s[t] * unit);
    this.now = both(start.kids + s.kids, start.adults + s.adults);
    // who's laughing?
    const lead = Math.sign(this.now.kids - this.now.adults);
    if (lead) {
      const t: TeamId = lead > 0 ? 'kids' : 'adults';
      hall.cheer(t, 0.8);
      hall.sound('cheer', { vol: 0.4 });
      for (const x of hall.stars) {
        x.act(x.team === t ? pick(HAPPY) : pick(['point', 'shock', 'arms'] as const), 1.7);
        x.fig.mood(x.team === t ? 'smug' : 'wow', 1.7);
      }
      const n = NEAR(towers[t].side, towers[t].height);
      lens.cut(n, shot([n.pos.x + towers[t].side * 0.9, n.pos.y + 0.1, n.pos.z - 0.8], n.look.toArray(), 38), 3);
      await script.pause(1.7);
    }
    await script.pause(3, () => said);
    hall.show.kurt.hide();
  }

  /** Both at the same speed: whoever gets less stops first. */
  private async move(from: Both, to: Both, a: Both, b: Both, secs: number): Promise<void> {
    const { hall, script, ui } = this.c;
    const { towers, lens } = hall;
    const far = Math.max(0.01, ...TEAM_IDS.map((t) => Math.abs(to[t] - from[t])));
    const done = both(0, 0);
    let ticks = 0;
    lens.follow((q) => {
      const y = Math.max(3, towers.kids.height, towers.adults.height);
      const n = WIDE(y);
      q.pos.copy(n.pos);
      q.look.copy(n.look);
      q.fov = n.fov;
    }, 4);
    await script.glide(secs, (k) => {
      let moving = 0;
      for (const t of TEAM_IDS) {
        const d = Math.abs(to[t] - from[t]);
        const u = d < 0.001 ? 1 : Math.min(1, (k * far) / d);
        towers[t].height = lerp(from[t], to[t], u);
        ui.total(t, lerp(a[t], b[t], d < 0.001 ? k : u));
        if (u < 1) moving = Math.max(moving, towers[t].height);
        if (u >= 1 && !done[t] && d >= 0.001) {
          done[t] = 1;
          towers[t].shove(0.7);
          hall.sound('clunk', { vol: 0.8, pitch: t === 'kids' ? 1.1 : 0.9 });
          hall.thump(0.22, 120);
          for (const s of hall.stars) if (s.team === t) s.hop(0.7);
        }
      }
      if (moving && ++ticks % 4 === 0) hall.sound('tick', { vol: 0.35, pitch: 0.6 + (moving / TOP) * 1.3 });
    }, E.inOutSine);
  }

  /** As it stands before the last part. */
  counted(): void {
    const { c } = this;
    const { hall, ui } = c;
    this.build(this.list, both(0, 0));
    this.now = { ...this.before };
    this.ice.visible = false;
    ui.clear();
    ui.sums(true);
    for (const t of TEAM_IDS) ui.total(t, this.before[t]);
    hall.press.camera.visible = true;
    hall.press.place(DESK.x + 3.1, DESK.z + 2.0, -0.9);
    hall.cup.visible = hall.cloth.visible = true;
    hall.cloth.scale.setScalar(1);
    hall.podium.open = 1;
    hall.podium.height = 0;
    hall.light.off();
    hall.light.dark = 0;
    hall.stadium.screen.words(T.scoreTitle, '');
    hall.show.kurt.hide();
    c.pads = 'off';
    for (const s of hall.stars) if (s.fig.root.visible === false) hall.onTower(s);
  }

  /** The towers with these parts in them, all the way up (plus so much extra at the bottom of the last one). */
  private build(list: Slice[], extra: Both): void {
    const { towers } = this.c.hall;
    for (const t of TEAM_IDS) {
      const tower = towers[t];
      tower.clear();
      let left = 0;
      list.forEach((s, i) => {
        const more = i === list.length - 1 ? extra[t] : 0;
        if (s[t] * this.unit + more > 0.02) tower.add(s.id, s[t], s[t] * this.unit + more);
        else left -= s[t] * this.unit;
      });
      if (left > 0) tower.cut(left);
      this.full[t] = tower.full;
      tower.height = tower.full;
    }
  }

  // ───────────────────────────── in the dark ─────────────────────────────

  /** How high they really are in the end: one can see who has won. */
  private extra(): Both {
    const { won, unit, end } = this;
    if (!won) return both(0, 0);
    const other: TeamId = won === 'kids' ? 'adults' : 'kids';
    const gap = Math.max(0, end[won]) * unit - Math.max(0, end[other]) * unit;
    const x = both(0, 0);
    x[won] = Math.max(0, CLEAR - gap);
    return x;
  }

  async dark(): Promise<void> {
    const { c, end } = this;
    const { hall, script, ui } = c;
    const { towers, lens, light } = hall;
    const last = this.last?.id ?? 'other';
    c.pads = 'hop';
    lens.go(WIDE(Math.max(6, towers.kids.height, towers.adults.height)), 0.9);
    ui.chapter(last);
    hall.show.audio.setIntensity(0.3, 0.6);
    await c.talk(last === 'bumper' ? K.bumper : K.other, { hold: 0.1 });
    // lights out
    hall.sound('poweroff');
    hall.show.audio.setMusic(null, 0.5);
    light.dark = 0.93;
    hall.stadium.light = 0;
    ui.chapter(null);
    for (const t of TEAM_IDS) ui.total(t, null);
    light.left.on = light.right.on = 1;
    light.left.quick = light.right.quick = 12;
    light.left.strong = light.right.strong = 2.4;
    hall.stadium.screen.words('?', '');
    const lamp = script.each(() => {
      // one lamp each
      for (const [f, t] of [[light.left, 'kids'], [light.right, 'adults']] as const) {
        towers[t].at(v);
        f.wide = 3.3;
        f.to.set(v.x, v.y + 1.2, v.z + 0.6);
      }
    });
    let beat = 0;
    let pace = 0.95;
    const heart = script.each((dt) => {
      if ((beat -= dt) > 0) return;
      beat = pace;
      hall.sound('heart', { vol: 0.9 });
      hall.thump(0.1, 90);
    });
    const from = both(towers.kids.height, towers.adults.height);
    script.aside(() => script.glide(2.2, (k) => {
      for (const t of TEAM_IDS) towers[t].height = lerp(from[t], TOWER.low, k);
    }, E.inOutCubic));
    lens.go(shot([0, 3.6, 25], [0, 4.4, -4], 46), 2.4);
    for (const s of hall.stars) {
      s.calm = 'idle';
      s.fig.mood('wow', 30);
    }
    await c.talk(K.dark, { hold: 0.3 });
    hall.show.kurt.hide();
    // everything they have, from the beginning – and both of them just as fast
    this.build(this.last ? [...this.list, this.last] : this.list, this.extra());
    for (const t of TEAM_IDS) towers[t].height = TOWER.low;
    const least = Math.max(0, Math.min(end.kids, end.adults));
    const stop = Math.max(TOWER.low, Math.min(this.full.kids, this.full.adults));
    script.aside(async () => {
      await script.pause(3.2);
      await c.talk(K.close, { hold: 0.2 });
      hall.show.kurt.hide();
    });
    let ticks = 0;
    const all = (stiff: number) => lens.follow((q) => {
      const y = towers.kids.height;
      q.pos.set(0, 3.6 + y * 0.55, 25 + y * 0.42);
      q.look.set(0, 4.4 + y * 0.66, -4);
      q.fov = 46;
    }, stiff);
    /** Their faces, all the way up. */
    const faces = (t: TeamId) => {
      const { side } = towers[t];
      const near = () => shot([side * 9.4, FLOOR + towers[t].height + 1.9, 3.4], [side * 12.4, FLOOR + towers[t].height + 1.75, -3.8], 40);
      lens.cut(near());
      lens.follow((q) => {
        const n = near();
        q.pos.copy(n.pos);
        q.look.copy(n.look);
        q.fov = n.fov;
      }, 30);
    };
    all(5);
    script.aside(async () => {
      await script.pause(2.6);
      faces('kids');
      await script.pause(1.7);
      faces('adults');
      await script.pause(1.7);
      const y = towers.kids.height;
      lens.cut(shot([0, 3.6 + y * 0.55, 25 + y * 0.42], [0, 4.4 + y * 0.66, -4], 46));
      all(5);
    });
    await script.glide(9.8, (k) => {
      for (const t of TEAM_IDS) {
        towers[t].height = lerp(TOWER.low, stop, k);
        ui.total(t, least * k);
      }
      pace = lerp(0.95, 0.42, k);
      if (++ticks % 5 === 0) hall.sound('tick', { vol: 0.3, pitch: 0.6 + k * 1.2 });
    }, (k) => 1 - Math.pow(1 - k, 1.9));
    // … and there one of them stopped
    for (const t of TEAM_IDS) {
      towers[t].shove(1);
      ui.total(t, least);
    }
    hall.sound('clunk', { vol: 1, pitch: 0.7 });
    hall.thump(0.5, 200);
    heart();
    c.pads = 'off';
    lens.shake(0.2);
    await script.pause(1.7);
    lamp();
  }

  /** Everything is counted. (Also if somebody was in a hurry.) */
  settled(): void {
    const { hall, ui } = this.c;
    const { towers, light } = hall;
    this.build(this.last ? [...this.list, this.last] : this.list, this.extra());
    const stop = Math.max(TOWER.low, Math.min(this.full.kids, this.full.adults));
    for (const t of TEAM_IDS) {
      towers[t].height = stop;
      ui.total(t, Math.max(0, Math.min(this.end.kids, this.end.adults)));
    }
    light.left.quick = light.right.quick = 7;
    ui.clear();
    ui.sums(true);
    hall.show.kurt.hide();
    this.c.pads = 'off';
  }

  // ───────────────────────────── … and the winner ─────────────────────────────

  async winner(): Promise<void> {
    const { c, won, end } = this;
    const { hall, script, ui } = c;
    const { towers, lens, light, podium } = hall;
    const up = won ? [won] : [...TEAM_IDS];
    const from = both(towers.kids.height, towers.adults.height);
    const least = Math.max(0, Math.min(end.kids, end.adults));
    const color = won ? CONFIG.teams[won].color : '#ffd23f';
    const colors = won ? [color, '#ffffff', '#ffd23f'] : undefined;
    let follow: { to: THREE.Vector3; quick: number } | null = null;
    // one of them goes on
    hall.sound('launch', { vol: 0.8 });
    hall.sound('riser', { vol: 0.5 });
    if (won) {
      const side = towers[won].side;
      const lamp = light[side < 0 ? 'left' : 'right'];
      light[side < 0 ? 'right' : 'left'].on = 0;
      lamp.on = 1;
      lamp.strong = 2.4;
      lamp.quick = 20;
      follow = lamp;
      lens.follow((q) => {
        const y = towers[won].height;
        q.pos.set(side * 4.6, FLOOR + y * 0.55 + 1.2, 12.5);
        q.look.set(side * 11.4, FLOOR + y + 0.9, -3.6);
        q.fov = 46;
      }, 6);
    }
    await script.glide(1.5, (k) => {
      for (const t of up) {
        towers[t].height = lerp(from[t], Math.max(from[t], this.full[t]) + (won ? 0 : 3 * k), k);
        ui.total(t, lerp(least, end[t], k));
        towers[t].at(v);
        follow?.to.set(v.x, v.y + 1.2, v.z + 0.6);
        hall.glow.emit(v.setY(FLOOR + 0.4).add(w.set((Math.random() - 0.5) * 5, 0, 2.8)), { count: 3, jitter: 0.3, spread: 1.5, vel: w.set(0, 6, 1), colors: colors ?? ['#ffd36a', '#ffffff'], size: [0.12, 0.34], life: [0.4, 0.9], gravity: -6, drag: 0.6 });
      }
    }, E.inOutCubic);
    if (!won) this.full = both(towers.kids.height, towers.adults.height);
    for (const t of TEAM_IDS) ui.total(t, end[t]);
    light.left.quick = light.right.quick = 7;

    // LIGHT, and everything that can make a noise
    c.flash(0.8);
    light.off();
    light.dark = 0;
    hall.stadium.light = 0.85;
    c.music(1, 0.05);
    hall.sound('fanfare');
    hall.sound('boom', { vol: 0.8, pitch: 0.8 });
    hall.sound('cheer');
    hall.thump(0.7, 500);
    hall.cheer(won ?? 'all', 1);
    for (const x of hall.stars) {
      const mine = !won || x.team === won;
      x.calm = mine ? pick(HAPPY) : 'clap';
      x.act(mine ? 'jump' : 'clap', 3);
      x.fig.mood(mine ? 'star' : 'happy', 6);
    }
    for (const t of up) {
      towers[t].at(v);
      hall.confetti(v.x - 3, v.y + 0.5, v.z + 1, 140, colors, 9);
      hall.confetti(v.x + 3, v.y + 0.5, v.z + 1, 140, colors, 9);
    }
    hall.party(9);
    hall.rockets(16, 7, colors);
    ui.shout(won ? `${CONFIG.teams[won].name} ${T.wins}!`.toUpperCase() : `${T.tie}!`, T.winSub, color);
    hall.stadium.screen.words(won ? CONFIG.teams[won].emoji : '🏆', won ? `${CONFIG.teams[won].name} ${T.wins}!`.toUpperCase() : T.tie, color);
    const jets = script.each((dt) => hall.fountains(dt, 1.1));
    const y = Math.max(towers.kids.height, towers.adults.height);
    const far = WIDE(y);
    if (won) {
      const n = WON(towers[won].side, y);
      lens.cut(n, shot([n.pos.x + towers[won].side * 1.4, n.pos.y + 0.2, n.pos.z - 1.6], [n.look.x, n.look.y + 0.15, n.look.z], 44), 7);
    } else lens.cut(shot([0, FLOOR + y * 0.8, 24], [0, FLOOR + y * 0.86, -4], 50), far, 6);
    c.pads = 'hop';
    await c.talk(won === 'kids' ? K.winKids : won ? K.winAdults : K.winBoth, { hold: 0.8 });
    hall.show.kurt.hide();
    ui.shout(null);
    // and once from far away, with everything there is in the sky
    hall.rockets(9, 1.8, colors);
    lens.go(far, 1.3);
    await script.pause(2.6);
    jets();

    // ── the cup ──
    hall.show.audio.setIntensity(0.45, 0.8);
    light.both(0, FLOOR + 3.4, PODIUM.z, 3.4);
    hall.stadium.light = 0.45;
    light.dark = 0.25;
    ui.sums(false);
    lens.cut(shot([-2.6, 3.9, 8.6], [0, 4.5, -3], 46), shot([-0.6, 4.3, 7.6], [0, 4.6, -3], 45), 6);
    hall.eyes.set(0, 5, PODIUM.z);
    await script.pause(0.5);
    hall.sound('svup');
    hall.sound('swoosh-up');
    script.aside(() => script.glide(0.95, (k) => {
      hall.cloth.position.set(Math.sin(k * 5) * 1.2, k * k * 19, k * 2.5);
      hall.cloth.rotation.set(k * 0.9, k * 4, Math.sin(k * 9) * 0.3);
      hall.cloth.scale.set(1 - k * 0.45, 1 + k * 0.5, 1 - k * 0.45);
    }, E.linear).then(() => void (hall.cloth.visible = false)));
    hall.sound('tada');
    hall.sparks(0, FLOOR + 3.6, PODIUM.z + 1.4, 60, 6);
    let turned = 0;
    const shine = script.each((dt) => {
      turned += dt;
      hall.cup.rotation.y = Math.sin(turned * 0.9) * 0.5;
      if (Math.random() < dt * 9) hall.glow.emit(v.set((Math.random() - 0.5) * 3.4, FLOOR + 1.6 + Math.random() * 4.2, PODIUM.z + 1.2), { count: 1, jitter: 0, spread: 0, colors: ['#fff6d8'], size: [0.5, 1.1], life: [0.2, 0.45], drag: 0, grow: 0.2 });
    });
    await c.talk(K.cup, { hold: 0.2 });
    hall.show.kurt.hide();
    if (!won) {
      // (one cup, and seven who have won it)
      shine();
      await script.pause(0.6);
      return;
    }
    // … is fetched by somebody who has the equipment for it
    shine();
    const other: TeamId = won === 'kids' ? 'adults' : 'kids';
    await this.beamTo(hall.cup, new THREE.Vector3(0, FLOOR + 0.9, PODIUM.z), won, new THREE.Vector3(0, 0, -1.55), true);
    for (const x of hall.stars) if (x.team === won) x.act(pick(HAPPY), 3);
    hall.confetti(towers[won].side * TOWER.x, FLOOR + towers[won].height + 1, TOWER.z, 160, colors, 9);
    hall.sound('cheer', { vol: 0.8 });
    hall.cheer(won, 1);
    await script.pause(0.9);

    // ── the cake ──
    podium.height = 0;
    this.cake.visible = true;
    hall.root.add(this.cake);
    this.cake.position.set(0, FLOOR + 0.9, PODIUM.z);
    this.cake.rotation.set(0, 0, 0);
    this.cake.scale.setScalar(1);
    hall.puff(0, FLOOR + 1.4, PODIUM.z + 0.8, { n: 10, size: 1.2 });
    hall.sound('pop');
    light.both(0, FLOOR + 2.8, PODIUM.z, 3);
    lens.cut(shot([1.9, 3.8, 6.4], [0, 3.5, -3], 42), shot([0.7, 4.0, 5.8], [0, 3.6, -3], 41), 5);
    hall.eyes.set(0, 4, PODIUM.z);
    await c.talk(K.cake, { hold: 0.1 });
    hall.show.kurt.hide();
    await this.beamTo(this.cake, this.cake.position.clone(), other, new THREE.Vector3(0, 0, -1.4), false);
    for (const x of hall.stars) if (x.team === other) x.act(pick(['jump', 'cheer', 'floss'] as const), 3);
    hall.sound('cheer', { vol: 0.8 });
    hall.cheer(other, 1);
    await script.pause(1.0);

    // ── and up with them ──
    hall.show.audio.setIntensity(0.85, 0.5);
    light.off();
    light.dark = 0;
    hall.stadium.light = 0.75;
    hall.guests.away();
    lens.go(WIDE(towers[won].height), 1.0);
    script.aside(async () => {
      await script.pause(1.0);
      const a = towers[other].height;
      const b = towers[won].height;
      // (there's no block for that. It's on the house)
      const more = b - a;
      if (more > 0.05) towers[other].add('other', 0, more);
      hall.sound('hum', { vol: 0.8, pitch: 1.2 });
      await script.glide(1.6, (k) => (towers[other].height = lerp(a, b, k)), E.inOutCubic);
      towers[other].shove(0.8);
      hall.sound('clunk');
      hall.thump(0.3);
      hall.cheer('all', 1);
      hall.rockets(7, 2.4);
      hall.party(4);
      for (const x of hall.stars) x.act('cheer', 3);
    });
    await c.talk(K.up, { hold: 0 });
    hall.show.kurt.hide();
    await script.pause(2.2);
  }

  /** Zorp fetches something and puts it down on a team's tower. */
  private async beamTo(thing: THREE.Object3D, from: THREE.Vector3, team: TeamId, to: THREE.Vector3, heavy: boolean): Promise<void> {
    const { hall, script } = this.c;
    const { guests, lens, towers, light } = hall;
    const tower = towers[team];
    const side = tower.side;
    const tall = heavy ? 5.6 : 4.4;
    guests.fly(from.x, from.y + tall + 4.2, from.z, 0.8);
    hall.sound('wave', { vol: 0.7 });
    lens.go(shot([side * -2.5, 5.2, 14.5], [0, 7.4, -3], 48), 0.9);
    await script.pause(1.0);
    hall.sound('poweron', { pitch: 1.2 });
    if (thing.parent !== hall.root) {
      // (off the lift: it goes its own ways now)
      hall.root.attach(thing);
      hall.podium.open = 0;
    }
    const at = from.clone();
    const goal = new THREE.Vector3();
    let turned = 0;
    const shine = script.each((dt) => {
      hall.shine(v.copy(at).setY(at.y - 0.1));
      thing.position.copy(at);
      turned = Math.min(1, turned + dt / 3.1);
      thing.rotation.y = E.inOutSine(turned) * Math.PI * 2;
    });
    await script.glide(0.9, (k) => (at.y = lerp(from.y, from.y + 2.6, k)), E.inOutSine);
    hall.sound('hum', { vol: 0.6, pitch: 1.4 });
    const start = at.clone();
    const deck = tower.at(new THREE.Vector3());
    guests.fly(deck.x + to.x, deck.y + tall + 4.2, deck.z + to.z, 1.3);
    lens.follow((q) => {
      q.pos.set(side * 3.4, lerp(5, deck.y + 2.4, 0.75), 12.8);
      q.look.set(side * 9.4, lerp(at.y, deck.y + 1.6, 0.6), -3.6);
      q.fov = 46;
    }, 3);
    hall.eyes.copy(deck);
    light.both(deck.x, deck.y + 1.5, deck.z, 3.8);
    await script.glide(1.8, (k) => {
      tower.at(goal).add(to);
      at.set(lerp(start.x, goal.x, k), lerp(start.y, goal.y + 2.8, k) + Math.sin(k * Math.PI) * 1.2, lerp(start.z, goal.z, k));
    }, E.inOutSine);
    await script.glide(0.55, (k) => (at.y = lerp(goal.y + 2.8, goal.y, k)), E.inQuad);
    shine();
    hall.shine(at, 0);
    tower.deck.attach(thing);
    thing.position.copy(to);
    thing.rotation.set(0, -side * 0.2, 0);
    hall.sound(heavy ? 'thud' : 'plop');
    hall.thump(heavy ? 0.5 : 0.15);
    tower.shove(heavy ? 1 : 0.3);
    for (const x of hall.stars) if (x.team === team) x.hop(heavy ? 1.6 : 0.7);
    hall.sparks(deck.x, deck.y + 1, deck.z + 1, 50, 6);
  }

  /** All of it is over: the towers are down again, and the cup and the cake wait where family.ts wants them. */
  done(): void {
    const { hall, ui } = this.c;
    const { towers, podium, cup, cloth, light } = hall;
    hall.shine(v, 0);
    this.ice.visible = false;
    for (const t of TEAM_IDS) towers[t].clear();
    cloth.visible = false;
    cloth.position.set(0, 0, 0);
    cloth.rotation.set(0, 0, 0);
    podium.open = 0;
    podium.height = 0;
    cup.visible = this.cake.visible = false;
    hall.guests.away();
    light.off();
    light.dark = 0;
    hall.stadium.light = 0.7;
    ui.clear();
    ui.sums(false);
    hall.show.kurt.hide();
    this.c.pads = 'off';
  }
}
