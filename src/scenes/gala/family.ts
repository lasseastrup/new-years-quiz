import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { KAARING as K, KAARING_TEKST as T } from '../../content/kaaring.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { type Btn, BTN_COLORS } from '../../engine/input.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { ease as E, el, esc, lerp, pick, rand, shuffle } from '../../engine/util.ts';
import type { Emote } from '../../figures/figure.ts';
import { cyl, ring } from '../../figures/shapes.ts';
import { box, Build, shot } from '../../games/worlds/kit.ts';
import { savedPhoto, takePhoto } from '../photo.ts';
import type { Star } from './cast.ts';
import type { Ceremony } from './ceremony.ts';
import { DRUM } from './drummer.ts';
import { Leftover, MESS, topOf } from './leftovers.ts';
import { disc, DESK, FLOOR, PODIUM, velvet } from './set.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE FAMILY PICTURE. When the evening began a picture was taken of them, and
//  they were so nice to look at. Now the camera stands on its tripod with the
//  self-timer running: eight seconds to find a pose – and eight seconds for
//  everything else that wants to be in the picture too.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
/** How long the self-timer runs. */
const SECS = 8;
/** The step for the ones at the back. */
const STEP = 1.5;
const TOP = PODIUM.top;
/** What the camera on the tripod sees. */
const FINDER = shot([0, FLOOR + 4.4, 13.2], [0, FLOOR + 3.75, -2], 37.5);
/** Kurt, behind all of them, with room for everybody in his arms. */
const KURT = new THREE.Vector3(0, FLOOR + 3.65, PODIUM.z - 1.15);
const HUG = { armL: [1.5, 0.5, 1], armR: [1.5, 0.5, 1], lean: 0, roll: 0, turn: 0, nod: 0.05 } as const;
/** The ones who live here, and where they lean in from. */
const BORGE = { x: -11.8, z: -9.6, turn: 0.62 };
const MISSER = { x: 12.2, z: -9.6, turn: -0.62 };

const POSES: [Emote, 'happy' | 'star' | 'smug' | 'effort' | 'scream' | 'stern' | 'wow'][] = [
  ['star', 'star'], ['flex', 'effort'], ['dab', 'smug'], ['disco', 'star'], ['arms', 'happy'], ['shock', 'scream'],
  ['robot', 'stern'], ['point', 'smug'], ['laugh', 'happy'], ['floss', 'happy'], ['jump', 'wow'], ['cheer', 'happy'],
];

interface Place {
  x: number;
  y: number;
  z: number;
  turn: number;
}

export class Family {
  /** How they look now. */
  after: HTMLCanvasElement | null = null;
  /** How they looked when it began (an address, or nothing if that was jumped over). */
  readonly before = savedPhoto();
  private readonly first = new Image();
  private readonly tier = new THREE.Group();
  private readonly tripod = new THREE.Group();
  private readonly mess: Leftover[] = [];
  private readonly duck: Leftover;
  private readonly finder: HTMLElement;
  private readonly count: HTMLElement;
  private readonly pics: HTMLElement;
  private tags: { star: Star; el: HTMLElement }[] = [];
  private readonly turn = new Map<Star, number>();
  private readonly homes: { borge: THREE.Vector3; misser: THREE.Vector3; borgeTurn: number; misserTurn: number };

  constructor(private readonly c: Ceremony) {
    const { hall } = c;
    const { mats, guests } = hall;
    if (this.before) this.first.src = this.before;
    // one step more for the ones at the back
    const b = new Build();
    const gold = mats.get('gold');
    b.add(mats.get('gloss'), disc(3.35, STEP - 0.04, 0, 0.06, 60), '#7a1226');
    b.add(velvet(mats), disc(3.2, 0.06, 0, 0.02, 60), '#c4163a', [0, STEP - 0.05, 0]);
    for (const y of [0.1, STEP - 0.08]) b.add(gold, ring(3.36, 0.07, 90, 8), '#ffc04a', [0, y, 0], [PI / 2, 0, 0]);
    b.into(this.tier);
    this.tier.position.set(0, TOP, PODIUM.z);
    this.tier.visible = false;
    // the tripod (its camera is the penguin's)
    const t = new Build();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * PI * 2 + 0.5;
      const foot = new THREE.Vector3(Math.sin(a) * 0.85, 0, Math.cos(a) * 0.85);
      t.add(mats.get('gloss'), new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, 1.95, 0), foot), 1, 0.05, 8), '#2b3150');
      t.add(gold, cyl(0.07, 0.07, 0.16, 10), '#ffc04a', [foot.x * 0.45, 1.95 * 0.55, foot.z * 0.45]);
    }
    t.add(mats.get('gloss'), box(0.36, 0.14, 0.36, 0.05), '#2b3150', [0, 1.98, 0]);
    t.into(this.tripod);
    this.tripod.visible = false;
    hall.root.add(this.tier, this.tripod);
    enableShadows(this.tier);
    enableShadows(this.tripod);
    hall.stars.forEach((_, i) => this.mess.push(new Leftover(MESS[i % MESS.length], mats, hall)));
    this.duck = new Leftover('duck', mats, hall, 1.35);
    this.homes = { borge: guests.borge.root.position.clone(), misser: guests.misser.root.position.clone(), borgeTurn: guests.borge.root.rotation.y, misserTurn: guests.misser.root.rotation.y };

    const put = (cls: string, html = ''): HTMLElement => {
      const e = el('div', cls);
      e.innerHTML = html;
      c.ui.root.appendChild(e);
      return e;
    };
    this.finder = put('ga-finder', `<i></i><i></i><i></i><i></i><u></u><b></b><p>${esc(T.pose)}</p><span>${esc(T.finder)}</span>`);
    this.count = this.finder.querySelector('b')!;
    this.pics = put('ga-pics');
  }

  /** The kids in front, the grown-ups on the step behind them. */
  private places(): Map<Star, Place> {
    const out = new Map<Star, Place>();
    for (const t of TEAM_IDS) {
      const team = this.c.hall.stars.filter((s) => s.team === t).sort((a, b) => a.seat - b.seat);
      const [R, gap, y] = t === 'kids' ? [3.9, 1.72, TOP] : [2.5, 2.0, TOP + STEP];
      team.forEach((s, i) => {
        const a = ((i - (team.length - 1) / 2) * gap) / R;
        const [x, z] = [Math.sin(a) * R, PODIUM.z + Math.cos(a) * R];
        out.set(s, { x, y, z, turn: Math.atan2(FINDER.pos.x - x, FINDER.pos.z - z) });
      });
    }
    return out;
  }

  // ───────────────────────────── eight seconds ─────────────────────────────

  async pose(): Promise<void> {
    const { c } = this;
    const { hall, script } = c;
    const { lens, light, press, stadium, stars } = hall;
    const kurt = hall.show.kurt3d;
    light.off();
    light.dark = 0;
    stadium.light = 0.75;
    c.music(0.4);
    // what they looked like when it began
    if (this.before && this.first.complete && this.first.naturalWidth) {
      stadium.screen.draw((g, w, h) => {
        g.fillStyle = '#5a2c00';
        g.fillRect(0, 0, w, h);
        const pw = (h * 16) / 9;
        g.fillStyle = '#ffc34a';
        g.fillRect((w - pw) / 2 - 8, 0, pw + 16, h);
        g.drawImage(this.first, (w - pw) / 2 + 12, 20, pw - 24, h - 40);
      });
      hall.eyes.set(0, 15, -28);
      lens.cut(shot([0.6, 12.4, 6], [0, 16.0, -30], 25), shot([0, 13.0, 2], [0, 16.2, -30], 24), 5);
      hall.sound('shutter', { vol: 0.6 });
    } else {
      stadium.screen.words('📸', T.family);
      lens.cut(shot([0, FLOOR + 6.4, 20], [0, FLOOR + 3.4, -2], 44));
    }
    let said = false;
    script.aside(async () => {
      await c.talk(K.picture1, { hold: 0.2 });
      hall.show.kurt.hide();
      said = true;
    });
    await script.pause(this.before ? 2.9 : 0.8);

    // into line, please, and stand as nicely as you did then
    hall.eyes.set(0, 4, 13);
    lens.go(shot([0, FLOOR + 5.6, 17.5], [0, FLOOR + 3.4, -2], 43), 1.25);
    this.tier.visible = true;
    hall.puff(0, TOP + 0.3, PODIUM.z + 2.6, { n: 12, size: 1.3 });
    hall.sound('pop');
    script.aside(() => script.glide(0.5, (k) => this.tier.scale.set(1, Math.max(0.02, k), 1), E.outBack));
    await script.pause(0.35);
    const places = this.places();
    [...stars].sort((a, b) => a.seat - b.seat).forEach((s, i) => {
      const p = places.get(s)!;
      s.hold(false);
      script.aside(async () => {
        await script.pause(0.12 + i * 0.2);
        hall.sound('swoosh-up', { vol: 0.4, pitch: 0.9 + i * 0.07 });
        await s.leap(script, hall.root, new THREE.Vector3(p.x, p.y, p.z), { secs: 0.9, high: 4.4, turns: s.team === 'kids' ? 2 : 1, turn: p.turn });
        hall.sound('thud', { vol: 0.35, pitch: 1.2 });
        s.calm = 'idle';
        s.fig.play('idle');
        s.fig.mood('happy', 60);
      });
    });
    const [from, yaw] = [kurt.root.position.clone(), kurt.root.rotation.y];
    script.aside(async () => {
      await script.pause(0.7);
      await script.glide(1.3, (k) => {
        kurt.root.position.lerpVectors(from, KURT, k).y += Math.sin(k * PI) * 2.6;
        kurt.root.rotation.y = lerp(yaw, 0, k);
      }, E.inOutSine);
      kurt.puppet({ ...HUG, armL: [...HUG.armL], armR: [...HUG.armR] });
      kurt.setMood('happy', 60);
    });
    await script.pause(3.0);
    await script.pause(6, () => said);

    // somebody has to press the button
    this.setTripod();
    press.place(0.25, 11.35, PI);
    press.eyes.set(0, 0, 9);
    hall.eyes.set(0, 3, 10);
    lens.cut(shot([6.4, 5.3, 12.6], [-0.3, 3.0, 10.1], 36), shot([6.0, 5.1, 12.4], [-0.3, 3.0, 10.1], 35), 3);
    await script.pause(0.85);
    hall.sound('click');
    hall.sound('beep', { pitch: 1.4, vol: 0.6 });
    press.click();
    await script.pause(0.55);

    // ── through the camera ──
    this.bright();
    lens.cut(FINDER);
    this.tripod.visible = false;
    lens.sway = 0.012;
    hall.eyes.set(0, 6, 14);
    this.finder.classList.add('on');
    // (what lies outside the 16:9 picture, too)
    hall.show.stage.bars(1, 'rgba(0, 0, 0, .36)');
    this.count.textContent = '';
    this.names();
    c.pads = 'pose';
    c.onPose = (team, slot, btn) => this.strike(team, slot, btn);
    // (what he says is written at the top of the picture: his box would be right on top of the kids)
    await c.talk(K.pose, { hold: 0, bubble: false });
    hall.show.kurt.hide();
    await this.timer();
    this.click();
    await script.pause(0.12);
  }

  /** Everything that happens while the numbers run down. */
  private async timer(): Promise<void> {
    const { c } = this;
    const { hall, script } = c;
    const { guests, press, drummer, stars, show } = hall;
    const cues: [number, () => void][] = [];
    const at = (s: number, fn: () => void) => void cues.push([s, fn]);
    shuffle([...stars]).forEach((s, i) => at(0.8 + i * 0.68, () => script.aside(() => this.mess[i].drop(s.fig.head, topOf(s.fig.head), s))));
    // whoever pressed the button wants to be in it too
    at(0.5, () => {
      press.place(3.2, 9.6, 0);
      press.eyes.set(0, 0, 9);
      press.walk(5.0, 2.5, 3.0, -0.25);
    });
    const { little } = drummer;
    if (little) {
      at(3.4, () => script.aside(async () => {
        hall.sound('boing', { vol: 0.6 });
        await script.glide(0.95, (k) => {
          little.root.position.set(lerp(DRUM.x, -5.0, k), FLOOR + Math.sin(k * PI) * 4.5, lerp(DRUM.z, 2.4, k));
          little.root.rotation.y = 0.42 + k * PI * 2;
        }, E.linear);
        little.root.rotation.y = 0.3;
        hall.sound('thud', { vol: 0.4 });
        drummer.cheer();
      }));
    }
    at(4.5, () => script.aside(async () => {
      hall.sound('growl', { vol: 0.5, pitch: 1.2 });
      const r = guests.borge.root;
      await script.glide(0.95, (k) => {
        r.position.x = lerp(this.homes.borge.x, BORGE.x, k);
        r.position.z = lerp(this.homes.borge.z, BORGE.z, k);
        r.rotation.y = lerp(this.homes.borgeTurn, BORGE.turn, k);
      }, E.outBack);
    }));
    at(5.1, () => script.aside(async () => {
      hall.sound('meow', { vol: 0.8 });
      const r = guests.misser.root;
      await script.glide(0.95, (k) => {
        r.position.x = lerp(this.homes.misser.x, MISSER.x, k);
        r.position.z = lerp(this.homes.misser.z, MISSER.z, k);
        r.rotation.y = lerp(this.homes.misserTurn, MISSER.turn, k);
      }, E.outBack);
    }));
    // and somebody from far away, who has misunderstood what a photo is
    const up = this.victim();
    const p = up?.fig.root.position.clone();
    if (up && p) {
      at(4.7, () => {
        hall.sound('wave', { vol: 0.5 });
        guests.fly(p.x * 1.35, FLOOR + 10.4, p.z - 0.4, 0.8);
      });
      at(6.0, () => {
        hall.sound('poweron', { pitch: 1.3 });
        script.each(() => hall.shine(new THREE.Vector3(p.x * 1.35, p.y - 0.1, p.z)));
        script.aside(() => script.glide(1.7, (k) => this.hang(up, p, k), E.outCubic));
      });
    }
    at(5.6, () => script.aside(async () => {
      this.finder.querySelector('p')!.textContent = T.say;
      await c.talk(K.picture2, { hold: 0, bubble: false });
    }));
    at(7.1, () => script.aside(() => this.duck.drop(show.kurt3d.head, this.kurtTop(), null)));
    at(7.45, () => {
      this.confetti();
      for (const x of [-1, 1]) hall.world.fireworks.burst(new THREE.Vector3(x * 34, 46, -100), { size: 2.2, shape: x < 0 ? 'heart' : 'peony', colors: x < 0 ? ['#ff5a8a', '#ffffff'] : ['#ffd23f', '#ffffff'], flash: 0.3 });
    });

    cues.sort((a, b) => a[0] - b[0]);
    let t = 0;
    let shown = SECS + 1;
    script.each((dt) => {
      t += dt;
      while (cues.length && cues[0][0] <= t) cues.shift()![1]();
      const n = Math.max(1, Math.ceil(SECS - t));
      if (n !== shown) {
        shown = n;
        this.count.textContent = String(n);
        this.count.classList.toggle('hot', n <= 3);
        this.count.animate([{ transform: 'scale(1.7)', opacity: 0.4 }, { transform: 'scale(1)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,1.5,.4,1)' });
        hall.sound('beep', { vol: n <= 3 ? 0.8 : 0.45, pitch: n <= 3 ? 1.5 : 1 });
      }
    });
    // (nobody just stands there, not even the ones without a controller)
    script.aside(async () => {
      await script.pause(2.6);
      for (const s of shuffle([...stars])) {
        if (!this.turn.has(s)) this.next(s, true);
        await script.pause(0.22);
      }
    });
    await script.pause(SECS + 1, () => t >= SECS);
  }

  /** Somebody at the end of a row (never in front of Kurt). */
  private victim(): Star | null {
    const at = this.places();
    const back = this.c.hall.stars.filter((s) => Math.abs(at.get(s)!.x) > 1.2);
    const old = back.filter((s) => s.team === 'adults');
    return old.length ? pick(old) : back.length ? pick(back) : null;
  }
  /** Up into the air, upside down. */
  private hang(s: Star, from: THREE.Vector3, k: number): void {
    s.busy = true;
    const a = PI * E.inOutSine(k) * Math.sign(from.x || 1);
    const r = s.fig.root;
    // (round the middle, not round the feet)
    const y = from.y + k * 2.5 + 1.15;
    r.position.set(lerp(from.x, from.x * 1.35, k) + Math.sin(a) * 1.15, y - Math.cos(a) * 1.15, from.z);
    r.rotation.z = a;
  }

  /** Both lamps on all of them: faces are what it's about. */
  private bright(): void {
    const { light, stadium } = this.c.hall;
    light.both(0, FLOOR + 3.4, -0.6, 6.4, true);
    light.left.strong = light.right.strong = 0.42;
    light.air = 0;
    stadium.light = 0.85;
    stadium.screen.smile();
  }

  private kurtTop(): number {
    return 1.18;
  }

  private confetti(): void {
    const { hall } = this.c;
    for (const x of [-6, 6]) hall.confetti(x, FLOOR + 1, 1.5, 90, undefined, 12);
  }

  private setTripod(): void {
    const { press } = this.c.hall;
    this.tripod.visible = true;
    this.tripod.position.set(0, FLOOR, 10);
    // (the camera keeps to its own place in front of whoever carries it, see Press)
    const holder = new THREE.Group();
    holder.position.set(0, 0.86, 0.98);
    holder.rotation.y = PI;
    holder.name = 'holder';
    this.tripod.getObjectByName('holder')?.removeFromParent();
    this.tripod.add(holder);
    holder.add(press.camera);
    press.camera.visible = true;
    press.broom.visible = false;
  }

  // ── the poses ──

  private strike(team: TeamId, slot: 0 | 1, btn: Btn): void {
    const s = this.c.mine(team, slot, btn);
    if (s) this.next(s);
  }
  private next(s: Star, quiet = false): void {
    const { hall } = this.c;
    const i = this.turn.has(s) ? (this.turn.get(s)! + 1) % POSES.length : Math.floor(Math.random() * POSES.length);
    this.turn.set(s, i);
    const [e, m] = POSES[i];
    s.calm = e;
    s.act(e, 60);
    s.fig.mood(m, 60);
    const tag = this.tags.find((t) => t.star === s)?.el;
    tag?.animate([{ scale: 1.35 }, { scale: 1 }], { duration: 220, easing: 'ease-out' });
    if (quiet) return;
    hall.sound('pop', { vol: 0.5, pitch: 0.85 + i * 0.05 });
    const f = s.face(new THREE.Vector3());
    hall.sparks(f.x, f.y, f.z + 0.3, 7, 3.4);
  }

  /** Who's who, and which button is whose. */
  private names(): void {
    const { hall } = this.c;
    const { input } = hall.show;
    this.dropNames();
    for (const s of hall.stars) {
      const two = input.padsOf(s.team).length > 1;
      const slot = (two ? Math.floor(s.seat / 2) : input.shared(s.team) ? 1 : 0) as 0 | 1;
      const btn = (two ? (s.seat % 2 ? 'B' : 'A') : (['A', 'B', 'X', 'Y'] as const)[s.seat % 4]) as 'A' | 'B' | 'X' | 'Y';
      const e = el('div', 'ga-tag');
      e.style.setProperty('--c', CONFIG.teams[s.team].color);
      e.innerHTML = `<em class="btn-dot" style="--c:${BTN_COLORS[btn]}">${esc(input.label(s.team, btn, slot))}</em>${esc(s.name)}`;
      this.finder.appendChild(e);
      this.tags.push({ star: s, el: e });
    }
  }
  private dropNames(): void {
    for (const t of this.tags) t.el.remove();
    this.tags = [];
  }

  // ───────────────────────────── click! ─────────────────────────────

  private click(): void {
    const { c } = this;
    const { hall } = c;
    const { show } = hall;
    this.finder.classList.remove('on');
    this.dropNames();
    c.pads = 'off';
    this.after = takePhoto(show, false, 1920);
    c.flash(1);
    hall.sound('shutter');
    hall.sound('shutter', { delay: 0.05, pitch: 0.8 });
    hall.stadium.flash(1);
    for (const t of TEAM_IDS) for (const s of [0, 1] as const) show.input.rumble(t, 0.4, 0.8, 160, s);
    // it belongs in the album with the others (one's enough)
    for (const s of show.album.snaps.filter((x) => x.kind === 'familie')) show.album.drop(s);
    const copy = document.createElement('canvas');
    copy.width = 1280;
    copy.height = 720;
    copy.getContext('2d')!.drawImage(this.after, 0, 0, 1280, 720);
    show.album.add({ kind: 'familie', title: T.family, icon: '📸', who: hall.stars.map((s) => s.key), why: 'group', worth: 99, visit: show.album.newVisit() }, copy);
  }

  /** The picture has been taken, whatever happened. */
  posed(): void {
    const { c } = this;
    const { hall } = c;
    const { guests, press, drummer, stars, show } = hall;
    const kurt = show.kurt3d;
    show.kurt.hide();
    c.ui.clear();
    c.onPose = () => {};
    if (!this.after) this.quick();
    // … and everybody goes back to where they were
    guests.borge.root.position.copy(this.homes.borge);
    guests.borge.root.rotation.y = this.homes.borgeTurn;
    guests.misser.root.position.copy(this.homes.misser);
    guests.misser.root.rotation.y = this.homes.misserTurn;
    guests.away();
    hall.shine(new THREE.Vector3(), 0);
    const at = this.places();
    for (const s of stars) {
      const p = at.get(s)!;
      s.stand(hall.root, p.x, p.y, p.z, p.turn);
      s.calm = pick(['laugh', 'cheer', 'wave', 'idle'] as const);
      s.act('laugh', 3);
      s.fig.mood('happy', 8);
    }
    kurt.puppet(null);
    kurt.setMood('happy', 6);
    drummer.little?.root.position.copy(DRUM);
    if (drummer.little) drummer.little.root.rotation.y = 0.42;
    this.tripod.visible = false;
    press.root.add(press.camera);
    press.camera.visible = false;
    press.place(5.0, 2.5, -0.25);
    hall.light.off();
    hall.light.air = 1;
    hall.lens.sway = 0.05;
    hall.lens.cut(FINDER);
    this.finder.classList.remove('on');
    this.dropNames();
    c.pads = 'off';
  }

  /** Somebody was in a hurry: then it's taken now, with everything in it all the same. */
  private quick(): void {
    const { hall } = this.c;
    const { guests, press, drummer, stars, show } = hall;
    const kurt = show.kurt3d;
    this.tier.visible = true;
    this.tier.scale.setScalar(1);
    const at = this.places();
    for (const s of stars) {
      const p = at.get(s)!;
      s.hold(false);
      s.stand(hall.root, p.x, p.y, p.z, p.turn);
    }
    kurt.root.position.copy(KURT);
    kurt.root.rotation.set(0, 0, 0);
    kurt.puppet({ ...HUG, armL: [...HUG.armL], armR: [...HUG.armR] });
    kurt.setMood('happy', 60);
    guests.borge.root.position.set(BORGE.x, 0, BORGE.z);
    guests.borge.root.rotation.y = BORGE.turn;
    guests.misser.root.position.set(MISSER.x, 0, MISSER.z);
    guests.misser.root.rotation.y = MISSER.turn;
    press.camera.visible = press.broom.visible = false;
    press.place(5.0, 2.5, -0.25);
    drummer.little?.root.position.set(-5.0, FLOOR, 2.4);
    shuffle([...stars]).forEach((s, i) => this.mess[i].on(s.fig.head, topOf(s.fig.head), s));
    this.duck.on(kurt.head, this.kurtTop(), null);
    this.confetti();
    this.bright();
    hall.lens.cut(FINDER);
    for (const s of stars) {
      this.next(s, true);
      s.fig.beat = rand(0, 4);
    }
    // (a pose takes a moment to get into)
    for (let i = 0; i < 24; i++) hall.update(1 / 30);
    kurt.update(1 / 30, 0, false);
    this.click();
  }

  // ───────────────────────────── before and after ─────────────────────────────

  async compare(): Promise<void> {
    const { c } = this;
    const { hall, script } = c;
    if (!this.after) return;
    c.music(0.5);
    this.pics.innerHTML = '';
    const two = !!this.before;
    const frame = (cls: string, pic: HTMLElement, name: string) => {
      const f = el('div', `ga-pic ${cls}`);
      f.appendChild(pic);
      if (name) f.appendChild(Object.assign(el('b', ''), { textContent: name }));
      this.pics.appendChild(f);
    };
    if (two) frame('was', this.first, T.before);
    frame(two ? 'is' : 'alone', this.after, two ? T.after : '');
    this.pics.className = 'ga-pics on';
    hall.show.stage.bars(1, 'rgba(13, 6, 34, .83)', 0.45);
    hall.sound('slap', { vol: 0.6 });
    if (two) hall.sound('slap', { vol: 0.8, pitch: 0.85, delay: 0.95 });
    script.aside(async () => {
      await script.pause(two ? 1.1 : 0.2);
      hall.sound('tada', { vol: 0.7 });
      hall.cheer('all', 1);
      hall.sound('cheer', { vol: 0.5 });
      hall.party(4);
    });
    await script.pause(0.5);
    await c.talk(two ? K.picture3 : K.noPicture, { hold: 0.4 });
    hall.show.kurt.hide();
    // there's a lot to look at in that one: closer
    this.pics.classList.add('big');
    hall.sound('swoosh-up', { vol: 0.5 });
    // (a good moment for making something that takes a moment)
    await script.pause(1);
    void c.poster.make();
    await c.linger(13);
  }

  compared(): void {
    this.pics.classList.remove('on');
    this.c.hall.show.stage.bars(0, '', 0.45);
    this.c.hall.show.kurt.hide();
  }

  update(): void {
    const { hall } = this.c;
    if (!this.tags.length) return;
    const v = new THREE.Vector3();
    for (const t of this.tags) {
      t.star.fig.head.getWorldPosition(v);
      // (under the chin: over the head there's a fish)
      v.y -= t.star.team === 'kids' ? 1.9 : 0.35;
      const p = hall.show.stage.project(v, hall.world.camera);
      t.el.style.transform = `translate(-50%, -50%) translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    }
  }

  /** Where Kurt goes back to. */
  static readonly HOME = DESK;
}
