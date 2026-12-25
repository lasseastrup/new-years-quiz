import '../../styles/opening.css';
import '../../styles/teams.css';
import '../../styles/fairplay.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { RET, RET_TEKST as T } from '../../content/holdene.ts';
import { LINES } from '../../content/lines.ts';
import { DEFAULT_INTENSITY } from '../../engine/audio.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { Kurt3D, type KurtPose } from '../../engine/kurt3d.ts';
import { Scene } from '../../engine/scene.ts';
import { Script, calm } from '../../engine/script.ts';
import { TEAM_IDS, allMembers } from '../../engine/state.ts';
import { clamp, ease as E, el, esc, lerp } from '../../engine/util.ts';
import type { Mood } from '../../figures/face.ts';
import type { Emote } from '../../figures/figure.ts';
import type { ArcadeView } from '../../games/arcade/view.ts';
import { Particles } from '../../games/race/fx.ts';
import { Mats, shot } from '../../games/worlds/kit.ts';
import { Lens } from '../gala/lens.ts';
import { enterHall, leaveHall, type Stay } from '../hall/keep.ts';
import type { GameHall } from '../hall/set.ts';
import { Actor } from './actor.ts';
import { TeamSign, beam } from './podium.ts';
import { side } from './room.ts';
import { ARM, Seesaw, Tally, feather, gavel, jokerCard, lifeRing, wig, type Rider } from './seesaw.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Kurt's fair-play rules: five of them in less than a minute, with the whole
//  family on a seesaw. "A little bit of help" turns out to be quite a lot, and
//  at the end one sees what the judge has behind his back.
//
//  It runs by itself. "Next" jumps to the next rule; after the last one it
//  waits for the host.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const CONFETTI = ['#ffd23f', '#ff4d8d', '#3ddcff', '#7bd23f', '#ff8a1f', '#a66bff', '#ffffff'];
const NEON = ['#ff4fa3', '#ff8a3d', '#ffd23f', '#5fe07a', '#37cdff', '#a07bff'];

/** Kurt by himself (where the last scene stopped, and where the next one begins); all of it; and the judge. */
const HELLO = shot([0, 4.0, 19.5], [0, 3.5, 4], 31);
const ALL = shot([0, 5.4, 27], [0, 4.7, 0], 34);
const ALL2 = shot([0, 5.2, 25.4], [0, 4.6, 0], 34);
const JUDGE = shot([0.6, 6.0, 12.6], [0, 5.5, 0], 33);
const JUDGE2 = shot([-0.4, 5.9, 11], [0, 5.6, 0], 33);
/** What one wasn't meant to see. */
const BEHIND = shot([-5.2, 4.7, -9.4], [0.7, 2.7, 0], 42);
const BEHIND2 = shot([-4.5, 4.4, -9.4], [0.85, 2.5, 0], 40);
/** Where he hovers: over the middle, behind the plank – and beside the lever. */
const POST = V(0, 2.75, -2.05);
const SLY = V(2.35, 0.85, -2.5);
const SIZE = 1.32;
const FAIR = 3;
const REST: KurtPose = { armL: [0.35, 0, 1], armR: [0.35, 0, 1], lean: 0, roll: 0, turn: 0, nod: 0 };
const pose = (p: Partial<KurtPose>): KurtPose => ({ ...REST, ...p });
const tmp = new THREE.Vector3();

export class FairPlay extends Scene {
  level = 3;
  mode = 'game' as const;
  showScores = false;

  private stay!: Stay & { kept: boolean };
  private view!: ArcadeView;
  private hall!: GameHall;
  private lens!: Lens;
  private readonly mats = new Mats(0);
  private kurt!: Kurt3D;
  private readonly actors: Actor[] = [];
  private saw!: Seesaw;
  private tally!: Tally;
  private readonly bits = new Particles(1500, 'confetti', 1, 70);
  private readonly dust = new Particles(260, 'soft', 0.6, 300);
  private readonly beams = {} as Record<TeamId, THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>>;
  private readonly light = { kids: 0, adults: 0 };
  private readonly cards = {} as Record<TeamId, THREE.Group>;
  private feather!: THREE.Group;
  private ring!: THREE.Group;
  private wig!: THREE.Group;
  private gavel!: THREE.Group;
  /** What a field is worth, on both sides. */
  private readonly field = new THREE.Group();
  private readonly sums: TeamSign[] = [];
  private readonly s = new Script(() => this.show.scriptBroke());
  private flight = 0;
  private over = false;
  private gone = false;

  private layer!: HTMLElement;
  private title: HTMLElement | null = null;
  private card: HTMLElement | null = null;
  private stamp: HTMLElement | null = null;

  // ═════════════════════════════ before the first rule ═════════════════════════════

  enter(): void {
    const { stage: st, audio, kurt, state } = this.show;
    this.root.classList.add('wide');
    this.stay = enterHall(this.show, { covered: true });
    const { view, hall } = this.stay;
    this.view = view;
    this.hall = hall;
    const { scene } = view;
    const lit = (o: THREE.Object3D) => hall.shadows(o);
    this.lens = new Lens(view.cam, true);
    this.lens.cut(HELLO);
    if (this.stay.kept) this.lens.sway = 0;
    else hall.lit = 0.5;
    hall.lights = 0.5;
    hall.lamp(0, V(-6, 9, 9), '#ffe2bd', 34);
    hall.lamp(1, V(6, 9, 9), '#ffe2bd', 34);

    const k = (this.kurt = new Kurt3D());
    k.root.visible = true;
    k.root.position.set(0, 0.4, 4.5);
    k.calm = this.stay.kept ? 1 : 0;
    this.wig = wig(this.mats);
    this.wig.visible = false;
    k.head.add(this.wig);
    this.gavel = gavel(this.mats);
    this.gavel.visible = false;
    k.handR.add(this.gavel);
    lit(k.root);

    for (const m of allMembers()) {
      const a = new Actor(m.team, m.index, m.name, state.look(m.team, m.index), SIZE, lit);
      a.put(side(m.team) * (16 + m.index * 1.5), 0, 2.2);
      this.actors.push(a);
      scene.add(a.root);
    }
    this.saw = new Seesaw(this.actors, this.mats);
    this.saw.root.visible = false;
    lit(this.saw.root);
    this.tally = new Tally(this.saw, FAIR);
    this.feather = feather(this.mats);
    this.ring = lifeRing(this.mats);
    const extra = jokerCard();
    extra.scale.setScalar(0.52);
    extra.rotation.y = Math.PI;
    this.ring.add(extra);
    for (const [i, sum] of T.felt.entries()) {
      const s = new TeamSign(sum, i ? '#ff5fa8' : '#ffd23f', this.mats);
      const turn = new THREE.Group();
      turn.rotation.y = i * Math.PI;
      turn.position.z = i ? -0.34 : 0.34;
      turn.add(s.root);
      this.field.add(turn);
      this.sums.push(s);
    }
    // (the joker that's laid on one side of it is on the other side as well: nobody sees that until it turns)
    const twin = jokerCard();
    twin.scale.setScalar(0.4);
    twin.position.set(1.12, -13.9, 0.42);
    twin.rotation.set(0, Math.PI, -0.24);
    this.sums[1].root.add(twin);
    this.field.scale.setScalar(1.55);
    this.field.position.set(0, 0, 0.6);
    for (const t of TEAM_IDS) {
      const c = (this.cards[t] = jokerCard());
      const b = (this.beams[t] = beam(CONFIG.teams[t].color, 1.7, 14));
      b.visible = false;
      c.visible = false;
      lit(c);
      scene.add(c, b);
    }
    for (const o of [this.feather, this.ring]) {
      o.visible = false;
      lit(o);
    }
    scene.add(k.root, this.saw.root, this.tally.root, this.feather, this.ring, this.field, this.bits.points, this.dust.points);
    view.beforeRender = (cam) => {
      this.bits.setScale(view.pixelHeight, cam.fov);
      this.dust.setScale(view.pixelHeight, cam.fov);
    };

    const { saw } = this;
    saw.onFloor = (t, hard) => {
      audio.play('clunk', { pitch: 0.7, vol: Math.min(1, hard / 7) });
      this.lens.shake(Math.min(0.9, hard * 0.08));
      this.puff(V(side(t) * (ARM - 1), 0.3, 1.4), 9, '#c9b8ff');
    };
    saw.onLand = (r, hard) => {
      audio.play(Math.random() < 0.5 ? 'bump' : 'squeak', { pitch: 0.9 + Math.random() * 0.5, vol: Math.min(0.7, hard / 16) });
      r.who.jolt(-Math.min(3.4, hard * 0.24));
      if (hard > 11) this.feel(r, 'dizzy', 'dizzy');
    };

    this.layer = this.html('fp tm');
    kurt.setLook('none');
    audio.setIntensity(0.35, 1);
    audio.setMusic('groove', 0.6);
    this.update(0);
    void this.s.run(async () => {
      await st.prepare(scene, view.cam);
      if (!this.alive) return;
      await this.rules();
    });
  }

  private async rules(): Promise<void> {
    const parts = [this.opening, this.whose, this.help, this.jokers, this.behind, this.judging];
    for (const p of parts) if (await this.s.part(() => p.call(this))) this.clear(p === this.judging);
    this.over = true;
  }

  /** The host has jumped over something: everything is where it would have been. */
  private clear(last: boolean): void {
    const { saw, kurt: k, lens } = this;
    const { audio } = this.show;
    this.show.kurt.skip();
    // (the courtroom has music and light of its own, and it goes quiet under the drum roll)
    audio.setMusic('groove', 0.3);
    audio.setIntensity(last ? 0.45 : 0.35, 0.4);
    this.hall.lamp(0, V(-6, 9, 9), '#ffe2bd', 34);
    this.flight++;
    this.setTitle(last ? T.klar : null);
    this.setCard(null);
    this.setStamp(null);
    this.tally.clear();
    this.hideCards();
    this.light.kids = this.light.adults = 0;
    this.feather.visible = this.ring.visible = false;
    for (const s of this.sums) s.y = 17;
    saw.root.visible = true;
    saw.settle();
    saw.lever.to = 0;
    for (const r of saw.all) this.feel(r, last ? 'happy' : 'neutral', last ? 'cheer' : 'idle');
    k.root.position.copy(POST);
    k.root.rotation.set(0, 0, 0);
    k.puppet(null);
    k.setMood('normal');
    k.calm = 0;
    this.wig.visible = this.gavel.visible = last;
    lens.sway = 0.05;
    this.open(false);
    lens.cut(ALL, ALL2, 12, E.outCubic);
  }

  /** Room for a camera where the machines stand (it looks the other way, so nobody misses them). */
  private open(on: boolean): void {
    for (const m of this.hall.machines) m.root.visible = !on;
  }

  // ═════════════════════════════ the rules ═════════════════════════════

  private async opening(): Promise<void> {
    const { s, saw, lens, kurt: k } = this;
    const { audio: a } = this.show;
    void s.glide(1, (v) => {
      k.calm = Math.min(k.calm, 1 - v);
      lens.sway = 0.05 * v;
    }, E.linear);
    const talk = this.talk(LINES.fair1, true);
    this.setTitle(T.titel);
    lens.go(ALL, 2.2);
    this.fly(POST, 1.4, 2.4);
    await s.pause(0.55);
    saw.root.visible = true;
    a.play('swoosh-up', { pitch: 0.6, vol: 0.7 });
    await s.glide(0.95, (v) => (saw.rise = v), E.outBack);
    a.play('clunk', { pitch: 0.7 });
    lens.shake(0.5);
    this.puff(V(0, 0.4, 2.4), 14, '#c9b8ff');
    // the children first, of course; whoever comes, tips it
    for (const t of TEAM_IDS) {
      saw.riders[t].forEach((r, i) => s.aside(async () => {
        await s.pause(i * 0.14);
        await this.climb(r);
        saw.to = side(t) * -0.75;
      }));
      await s.pause(1.05);
    }
    await s.pause(2.5, () => saw.all.every((r) => r.on));
    saw.to = 0;
    for (const r of saw.all) this.feel(r, 'happy', 'arms');
    await talk;
    this.setTitle(null);
    for (const r of saw.all) this.feel(r, 'neutral');
    await s.pause(0.25);
  }

  private async climb(r: Rider): Promise<void> {
    const { s, saw } = this;
    void r.who.go(V(r.x, 0, 2.7), 0.72);
    await s.pause(0.73);
    this.show.audio.play('boing', { pitch: 1 + Math.random() * 0.5, vol: 0.35 });
    void r.who.go(V(r.x, saw.height(r.x), r.z), 0.42, 1.5);
    await s.pause(0.42);
    saw.board(r);
  }

  /** 1. Kurt decides who plays, and he keeps accounts. */
  private async whose(): Promise<void> {
    const { s, saw, tally, light, kurt: k } = this;
    const { audio: a } = this.show;
    this.setCard(0);
    const talk = this.talk(RET.regel1);
    k.setMood('happy', 5);
    k.puppet(pose({ armR: [0.6, 1.5, 1.15], roll: -0.05 }));
    // a light looks for somebody on each team …
    const at = {} as Record<TeamId, Rider>;
    for (let step = 0; step < 8; step++) {
      for (const t of TEAM_IDS) {
        const list = saw.riders[t];
        if (!list.length) continue;
        const r = list[(step * (t === 'kids' ? 1 : 2) + (t === 'kids' ? 1 : 0)) % list.length];
        at[t] = r;
        light[t] = 0.9;
        this.shineOn(t, r, 0.2);
      }
      a.play('tick', { pitch: 0.9 + step * 0.05, vol: 0.5 });
      await s.pause(0.22 + step * 0.03);
    }
    // … you two!
    a.play('perfect', { vol: 0.6 });
    for (const t of TEAM_IDS) {
      light[t] = 1.7;
      if (at[t]) {
        saw.hop(at[t], 8);
        this.feel(at[t], 'star', 'cheer');
      }
    }
    k.puppet(null);
    await s.pause(0.75);
    // everybody gets as many as everybody else
    light.kids = light.adults = 0;
    for (let round = 0; round < FAIR; round++) {
      for (const r of saw.all) {
        tally.add(r);
        a.play('coin', { pitch: 0.9 + round * 0.14, vol: 0.22 });
        if (!round) this.feel(r, 'happy');
        await s.pause(0.09);
      }
    }
    await talk;
    for (const r of saw.all) this.feel(r, 'happy', 'clap');
    await s.pause(0.6);
    tally.clear();
    this.setCard(null);
  }

  /** 2. A little bit of help. */
  private async help(): Promise<void> {
    const { s, saw, lens, kurt: k, feather: f } = this;
    const { audio: a } = this.show;
    const { kids, adults } = saw.riders;
    for (const r of saw.all) this.feel(r, 'neutral');
    this.setCard(1);
    const talk = this.talk(RET.regel2);
    const tip = -(ARM - 0.85);
    // he brings something along
    this.fly(V(tip + 1.6, 6.6, -1.7), 1.25);
    k.puppet(pose({ armL: [0.5, 1.5, 1.2], armR: [0.3, 1.2, 1] }));
    f.visible = true;
    a.play('sparkle', { vol: 0.45, pitch: 1.3 });
    const hold = () => {
      k.handL.getWorldPosition(f.position);
      f.position.add(tmp.set(-0.1, 0.1, 0.45));
    };
    const stop = s.each(hold);
    await s.glide(0.35, (v) => f.scale.setScalar(Math.max(0.01, v)), E.outBack);
    for (const r of kids) this.feel(r, 'happy', 'arms');
    await s.pause(1.35);
    stop();
    k.puppet(pose({ armL: [0.9, 1.4, 1], roll: 0.06 }));
    // as light as …
    const from = f.position.clone();
    const down = saw.height(tip) + 1.95;
    await s.glide(2.3, (v) => {
      const w = Math.sin(v * Math.PI * 3.2) * (1 - v * 0.75);
      f.position.set(lerp(from.x, tip, v) + w * 0.95, lerp(from.y, down, v) + Math.abs(w) * 0.35, lerp(from.z, 1.75, v));
      f.rotation.z = -Math.cos(v * Math.PI * 3.2) * 0.3 * (1 - v * 0.8);
    }, E.linear);
    a.play('plop', { pitch: 1.9, vol: 0.4 });
    f.rotation.z = 0;
    await talk;
    a.setIntensity(0, 0.1);
    for (const r of adults) this.feel(r, 'happy', 'laugh');
    await s.pause(0.55);
    // … a truck
    a.play('boom', { vol: 0.7 });
    a.play('slide', { vol: 0.6, pitch: 1.5 });
    s.each(() => f.position.setY(saw.height(tip) + 1.95));
    saw.to = 1;
    saw.stiff = 60;
    saw.slam('kids', 12);
    k.setMood('wow', 2);
    lens.shake(1);
    adults.forEach((r, i) => {
      saw.toss(r, 17.5 + i * 1.5, i % 2 ? -2 : 1);
      this.feel(r, 'scream', 'arms');
    });
    for (const r of kids) this.feel(r, 'wow', 'shock');
    await s.pause(0.9);
    for (const r of kids) this.feel(r, 'happy', 'laugh');
    const not = this.talk(RET.regel2ikke);
    k.puppet(pose({ armL: [1.2, 0.3, 1], armR: [1.2, 0.3, 1], roll: 0.05 }));
    await s.pause(3, () => saw.landed);
    await s.pause(0.35);
    this.setStamp(T.stempel);
    a.setIntensity(0.35, 0.4);
    await not;
    await s.pause(0.6);
    this.setStamp(null);
    this.setCard(null);
    // he takes it with him again
    a.play('svup', { pitch: 1.2, vol: 0.5 });
    await s.glide(0.25, (v) => f.scale.setScalar(Math.max(0.01, 1 - v)), E.inCubic);
    f.visible = false;
    saw.stiff = 26;
    saw.to = 0;
    k.puppet(null);
    this.fly(POST, 0.9);
    await s.pause(0.55);
  }

  /** 3. The joker. */
  private async jokers(): Promise<void> {
    const { s, saw, cards, field, sums, lens } = this;
    const { audio: a } = this.show;
    for (const r of saw.all) this.feel(r, 'neutral');
    lens.cut(ALL, ALL2, 10, E.outCubic);
    this.setCard(2);
    const talk = this.talk(RET.regel3);
    // one for each team, with its back to us at first
    field.rotation.y = 0;
    sums[0].y = sums[1].y = 5.3;
    sums[0].on = sums[1].on = 1;
    for (const t of TEAM_IDS) {
      const c = cards[t];
      c.visible = true;
      c.scale.setScalar(1);
      c.rotation.set(0, 0, 0);
      a.play('whoosh', { pitch: 1.2, vol: 0.4 });
      s.aside(async () => {
        await s.glide(0.6, (v) => c.position.set(side(t) * 7.4, lerp(17, 9.6, v), 1.4), E.outBack);
        await s.pause(0.45);
        a.play('paper', { vol: 0.6 });
        await s.glide(0.55, (v) => (c.rotation.y = v * Math.PI), E.inOutCubic);
        a.play('sparkle', { vol: 0.4 });
        this.confetti(c.position.x, 9.6, 2.4, 14);
      });
      await s.pause(0.14);
    }
    await s.pause(1.6);
    for (const r of saw.all) this.feel(r, 'happy', 'cheer');
    await s.pause(4, () => !this.show.kurt.speaking);
    await talk;
    // the children lay theirs on a field
    const c = cards.kids;
    const from = c.position.clone();
    const to = V(1.7, 5.3 * 1.55 + 0.15, 1.45);
    a.play('swoosh-up', { pitch: 1.3, vol: 0.5 });
    await s.glide(0.5, (v) => {
      c.position.lerpVectors(from, to, v);
      c.position.y += Math.sin(v * Math.PI) * 1.3;
      c.position.z += Math.sin(v * Math.PI) * 1.8;
      c.rotation.set(0, Math.PI * (1 + v * 2), -0.24 * v);
      c.scale.setScalar(lerp(1, 0.62, v));
    }, E.inQuad);
    a.play('slap', { vol: 0.9 });
    lens.shake(0.4);
    this.puff(to, 5, '#fff3dc');
    // (it's glued to the field from here on)
    field.attach(c);
    const twice = this.talk(RET.regel3dobbelt);
    await s.pause(0.55);
    a.play('swoosh-up', { vol: 0.6 });
    await s.glide(1.05, (v) => (field.rotation.y = v * Math.PI * 3), E.outBack);
    a.play('tada', { vol: 0.6 });
    this.confetti(0, 8.6, 2, 46);
    for (const r of saw.riders.kids) {
      saw.hop(r, 6);
      this.feel(r, 'star', 'cheer');
    }
    for (const r of saw.riders.adults) this.feel(r, 'wow', 'clap');
    await twice;
    await s.pause(0.7);
    this.setCard(null);
    for (const x of sums) x.y = 17;
    a.play('svup', { pitch: 0.9, vol: 0.5 });
    const { adults } = cards;
    await s.glide(0.4, (v) => (adults.position.y = lerp(9.6, 17, v)), E.inCubic);
    this.hideCards();
  }

  private hideCards(): void {
    for (const t of TEAM_IDS) {
      const c = this.cards[t];
      this.view.scene.attach(c);
      c.visible = false;
    }
  }

  /** 4. Far behind. */
  private async behind(): Promise<void> {
    const { s, saw, ring } = this;
    const { audio: a } = this.show;
    const { kids, adults } = saw.riders;
    this.setCard(3);
    const talk = this.talk(RET.regel4);
    a.setIntensity(0, 0.4);
    saw.stiff = 5;
    saw.damp = 3.2;
    saw.to = -1;
    a.play('slide', { pitch: 0.7, vol: 0.4 });
    for (const r of adults) this.feel(r, 'sad', 'sad');
    for (const r of kids) this.feel(r, 'happy', 'laugh');
    await talk;
    await s.pause(0.35);
    // help from above
    const x = 6.15;
    ring.visible = true;
    a.play('whoosh', { pitch: 0.8, vol: 0.6 });
    const more = this.talk(RET.regel4joker);
    await s.glide(1, (v) => {
      ring.position.set(x, lerp(17, 7.1, v), 1.7);
      ring.rotation.z = Math.sin(v * 8) * 0.13 * (1 - v * 0.6);
    }, E.outBounce);
    a.play('tada', { vol: 0.7 });
    a.setIntensity(0.7, 0.1);
    this.confetti(x, 7.4, 2.4, 40);
    for (const r of adults) {
      saw.hop(r, 6);
      this.feel(r, 'star', 'cheer');
    }
    for (const r of kids) this.feel(r, 'wow');
    await more;
    // … and up they come
    saw.stiff = 26;
    saw.damp = 3.4;
    saw.to = 0;
    a.play('swoosh-up', { vol: 0.6 });
    await s.glide(0.8, (v) => (ring.position.y = lerp(7.1, 18, v)), E.inCubic);
    ring.visible = false;
    this.setCard(null);
    saw.damp = 2.6;
    a.setIntensity(0.35, 0.6);
  }

  /** 5. And who's the judge? */
  private async judging(): Promise<void> {
    const { s, saw, lens, kurt: k, hall } = this;
    const { audio: a } = this.show;
    for (const r of saw.all) this.feel(r, 'neutral');
    this.setCard(4);
    a.setMusic('ret', 0.3);
    a.setIntensity(0.3, 0);
    lens.go(JUDGE, 0.9);
    const talk = this.talk(RET.regel5);
    // the wig comes down on him
    this.wig.visible = true;
    await s.glide(0.55, (v) => (this.wig.position.y = 9 * (1 - v)), E.inQuad);
    a.play('plop', { pitch: 0.8 });
    k.bounce();
    this.puff(tmp.copy(k.root.position).add(V(0, 4.4, 0.4)), 12, '#fff6e6');
    this.gavel.visible = true;
    await s.glide(0.25, (v) => this.gavel.scale.setScalar(Math.max(0.01, v)), E.outBack);
    k.setMood('brave', 3);
    for (let i = 0; i < 3; i++) await this.bang();
    k.puppet(null);
    await talk;
    lens.go(JUDGE2, 3);
    let at = 0;
    const clock = s.each((dt) => (at += dt));
    const oath = this.talk(LINES.fair2);
    k.setMood('happy', 3);
    const until = (t: number) => s.pause(12, () => at >= t || !this.show.kurt.speaking);
    await until(3.05);
    // … round the corner
    this.setCard(null);
    a.setIntensity(0.05, 0.2);
    this.flight++;
    k.root.position.copy(SLY);
    k.root.rotation.set(0, -0.25, 0);
    k.poseSpeed = 14;
    const reach = s.each(() => k.puppet(pose({ armL: k.reachFor(0, saw.lever.knob.getWorldPosition(tmp)), lean: 0.12 })));
    saw.lever.to = 0;
    this.open(true);
    lens.cut(BEHIND, BEHIND2, 5, E.inOutSine);
    hall.lamp(0, V(1, 5, -5), '#fff0dc', 12);
    a.play('squeak', { pitch: 0.7, vol: 0.35 });
    await until(4.55);
    saw.lever.to = 1;
    a.play('clack', { pitch: 1.2, vol: 0.7 });
    saw.slam('kids', 0.8);
    await until(5.5);
    saw.lever.to = 2;
    a.play('clack', { pitch: 1.5, vol: 0.7 });
    saw.slam('kids', 1.4);
    await until(6.25);
    // (somebody's looking)
    const turn = -2.15;
    reach();
    k.poseSpeed = 11;
    k.puppet(pose({ armL: [0.5, 0.5, 1.1], turn, nod: 0.08 }));
    k.setMood('wow', 0.7);
    a.play('ooh', { vol: 0.25, pitch: 1.4 });
    await oath;
    clock();
    await s.pause(0.5);
    await this.everywhere();
  }

  /** The lever has been pulled a little too far. */
  private async everywhere(): Promise<void> {
    const { s, saw, lens, kurt: k, hall } = this;
    const { audio: a } = this.show;
    a.play('clunk', { pitch: 1.1 });
    k.poseSpeed = 9;
    k.puppet(pose({ armL: [2.2, 0.2, 1.1], armR: [2.2, 0.2, 1.1] }));
    k.root.position.copy(POST);
    k.root.rotation.set(0, 0, 0);
    k.setMood('wow', 2.6);
    hall.lamp(0, V(-6, 9, 9), '#ffe2bd', 34);
    this.open(false);
    lens.cut(ALL, ALL2, 9, E.outCubic);
    a.setMusic('groove', 0.1);
    a.setIntensity(0.8, 0);
    a.play('hooter', { vol: 0.45 });
    saw.stiff = 90;
    saw.damp = 1.6;
    for (const r of saw.all) this.feel(r, 'scream', 'shock');
    for (let i = 0; i < 4; i++) {
      saw.to = i % 2 ? -1 : 1;
      const up = saw.riders[i % 2 ? 'kids' : 'adults'];
      await s.pause(0.17);
      for (const r of up) saw.toss(r, 9 + Math.random() * 3 + i * 0.7, Math.random() < 0.5 ? 1 : -1);
      a.play('boing', { pitch: 0.8 + i * 0.12, vol: 0.5 });
      await s.pause(0.34);
    }
    saw.to = 0;
    saw.stiff = 26;
    saw.damp = 4;
    saw.lever.to = 0;
    await s.pause(2, () => saw.landed);
    await this.bang();
    k.puppet(null);
    k.setMood('happy', 4);
    this.setTitle(T.klar);
    a.play('fanfare', { vol: 0.7 });
    a.setIntensity(0.45, 1);
    for (const x of [-7, 0, 7]) this.confetti(x, 9, 1.5, 46);
    for (const r of saw.all) this.feel(r, 'happy', 'cheer');
  }

  private async bang(): Promise<void> {
    const { s, saw, kurt: k } = this;
    k.poseSpeed = 22;
    k.puppet(pose({ armR: [0.35, 2.5, 1] }));
    await s.pause(0.17);
    k.puppet(pose({ armR: [0.1, 1.0, 1.1], lean: 0.1 }));
    await s.pause(0.1);
    this.show.audio.play('gavel', { vol: 0.9 });
    this.lens.shake(0.3);
    for (const r of saw.all) saw.hop(r, 2.6);
    await s.pause(0.13);
    k.poseSpeed = 9;
  }

  // ═════════════════════════════ stage hands ═════════════════════════════

  /** On with the show: the floor is cleared, and the hall stays where it is. */
  private async leave(): Promise<void> {
    const { saw, kurt: k, lens } = this;
    const { audio: a } = this.show;
    this.gone = true;
    this.s.stop();
    this.setTitle(null);
    a.play('whoosh', { pitch: 0.9 });
    k.puppet(null);
    k.setMood('normal');
    lens.go(HELLO, 1.4);
    const sway = lens.sway;
    // (off with the wig: it goes the same way it came)
    void this.tl.tween(0.5, (v) => (this.wig.position.y = 12 * v), E.inQuad).then(() => (this.wig.visible = false));
    void this.tl.tween(0.3, (v) => this.gavel.scale.setScalar(Math.max(0.01, 1 - v)), E.inQuad).then(() => (this.gavel.visible = false));
    for (const r of saw.all) {
      saw.leave(r);
      void r.who.go(V(side(r.who.team) * (16 + r.who.index * 1.6), 0, 1.5), 1.05, 1.6);
    }
    void this.tl.tween(0.75, (v) => (saw.rise = 1 - v), E.inCubic, 0.3);
    const from = k.root.position.clone();
    void this.tl.tween(1.3, (v) => {
      k.root.position.lerpVectors(from, V(0, 0.4, 4.5), v);
      k.root.position.y += Math.sin(v * Math.PI) * 2.2;
      // (so that the next scene can go on from exactly here)
      k.calm = v;
      lens.sway = sway * (1 - v);
    }, E.inOutCubic);
    await this.wait(1.45);
    this.show.next();
  }

  /** Kurt flies somewhere, and leans into it. A new flight takes over from the old one. */
  private fly(to: THREE.Vector3, secs: number, arc = 0.8): void {
    const { root } = this.kurt;
    const id = ++this.flight;
    const from = root.position.clone();
    const lean = clamp((to.x - from.x) * -0.06, -0.4, 0.4);
    // (not a part of the rule: he may still be on his way when the next one begins)
    void this.tl.tween(secs, (v) => {
      if (id !== this.flight) return;
      const up = Math.sin(v * Math.PI);
      root.position.lerpVectors(from, to, v);
      root.position.y += up * arc;
      root.rotation.z = lean * up;
      root.rotation.y = -lean * 1.6 * up;
    }, E.inOutCubic);
  }

  private shineOn(t: TeamId, r: Rider, secs: number): void {
    const b = this.beams[t];
    const from = b.position.x;
    b.position.y = this.saw.height(r.x);
    void this.s.glide(secs, (v) => b.position.set(lerp(from, r.x, v), this.saw.height(r.x), r.z), E.outCubic);
  }

  private feel(r: Rider, mood: Mood, play: Emote = 'idle'): void {
    r.who.fig.mood(mood);
    r.who.fig.play(play);
  }

  /** Kurt says something. (What stands on the rule's card needn't stand in a bubble as well.) */
  private talk(line: string, bubble = false): Promise<void> {
    let done = false;
    void this.show.kurt.say(line, { look: 'none', bubble }).then(() => (done = true));
    return calm(this.s.pause(60, () => done));
  }

  /** Neon letters. */
  private setTitle(text: string | null): void {
    this.title = this.swap(this.title);
    if (!text) return;
    let n = 0;
    const words = text.split(' ').map((w) => `<span>${[...w].map((c) => `<i style="--c:${NEON[n % NEON.length]};--d:${(n++ * 0.03).toFixed(2)}s">${esc(c)}</i>`).join('')}</span>`);
    this.title = el('div', 'tm-title', `<div>${words.join(' ')}</div>`);
    this.layer.appendChild(this.title);
  }
  private setCard(i: number | null): void {
    this.card = this.swap(this.card);
    if (i === null) return;
    const [icon, rule, small] = T.regler[i];
    this.card = el('div', 'fp-card', `<u>${esc(T.regel)} ${i + 1}</u><div class="ic">${icon}</div><div><b>${esc(rule)}</b>${small ? `<small>${esc(small)}</small>` : ''}</div>`);
    this.layer.appendChild(this.card);
    this.show.audio.play('pop', { pitch: 1.2, vol: 0.4 });
  }
  /** Bang! */
  private setStamp(text: string | null): void {
    this.stamp = this.swap(this.stamp);
    if (!text) return;
    this.stamp = el('div', 'fp-stamp', esc(text));
    this.layer.appendChild(this.stamp);
    this.show.audio.play('stamp', { vol: 1, delay: 0.1 });
  }
  private swap(old: HTMLElement | null): null {
    if (old) {
      old.classList.add('out');
      window.setTimeout(() => old.remove(), 380);
    }
    return null;
  }

  private confetti(x: number, y: number, z: number, count: number): void {
    this.bits.emit(tmp.set(x, y, z), { count, jitter: 0.6, vel: V(0, 4, 1.5), spread: 6, colors: CONFETTI, size: [0.18, 0.34], life: [1.6, 3], gravity: 8, drag: 1.4 });
  }
  private puff(at: THREE.Vector3, count: number, color: string): void {
    this.dust.emit(at, { count, jitter: 0.5, vel: V(0, 1.1, 0), spread: 2.6, colors: [color], size: [1, 2], life: [0.8, 1.7], gravity: -0.4, drag: 2, grow: 1.6 });
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  update(dt: number): void {
    if (!this.tally) return;
    const { audio, kurt } = this.show;
    const beat = audio.beats() ?? this.time * 1.9;
    this.s.update(dt);
    this.saw.update(dt);
    Actor.budget = 1;
    for (const a of this.actors) a.update(dt, beat);
    this.tally.update(dt);
    for (const x of this.sums) x.update(dt);
    for (const t of TEAM_IDS) {
      const u = this.beams[t].material.uniforms.uK;
      u.value += (this.light[t] - u.value) * (1 - Math.exp(-dt * 9));
      this.beams[t].visible = u.value > 0.01;
    }
    const k = this.kurt;
    k.update(dt, kurt.mouth, kurt.speaking);
    this.hall.update(dt);
    this.bits.update(dt);
    this.dust.update(dt);
    this.lens.update(dt);
    this.view.fx.decay(dt);
  }

  /** (In the picture he says himself what the phone wants said.) */
  override get hasKurt(): boolean {
    return !!this.kurt && this.view.project(this.kurt.head.getWorldPosition(new THREE.Vector3())).visible;
  }

  next(): boolean {
    if (this.gone) return false;
    if (this.over) void this.leave();
    else {
      this.show.kurt.skip();
      this.s.skip();
    }
    return true;
  }

  exit(): void {
    this.s.stop();
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
    if (!this.stay) return;
    this.open(false);
    leaveHall(this.stay, () => {
      for (const a of this.actors) a.dispose();
    });
    quality.settle();
  }
}
