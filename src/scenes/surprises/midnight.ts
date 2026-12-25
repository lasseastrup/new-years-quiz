import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { KURVE, KURVE_TEKST } from '../../content/spil/kurve.ts';
import { clamp, ease, esc, lerp, pick, rand } from '../../engine/util.ts';
import { CLOCK_AT, clockLies } from '../../spectacle/landmarks.ts';
import { Stage3D, V } from './stage3d.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Kurt looks at the clock tower, and it says midnight. Countdown, fireworks,
//  happy new year – and then somebody looks at the time. Everything stops in
//  the middle of the air, and Kurt winds the whole thing back.
// ─────────────────────────────────────────────────────────────────────────────

/** The face of the clock, and a camera in front of it with room for the numbers. */
const DIAL = CLOCK_AT.clone().add(V(1.5, 25.3, 2.4));
const OUT = V(0.545, 0, 0.84);
const RIGHT = V(0.84, 0, -0.545);
const NEAR = { pos: DIAL.clone().addScaledVector(OUT, 14).addScaledVector(RIGHT, 1.2).add(V(0, -0.4, 0)), look: DIAL.clone().addScaledVector(RIGHT, 4.7).add(V(0, -0.5, 0)) };
const PARTY = { pos: V(-14, 25, -22), look: V(-58, 66, -230) };

/** Close to the real midnight nobody would laugh. */
export function midnightIsFar(): boolean {
  const d = new Date();
  const m = d.getHours() * 60 + d.getMinutes();
  return m < 23 * 60 + 15 && m > 40;
}

interface Frame {
  t: number;
  pos: THREE.Vector3;
  look: THREE.Vector3;
  kurt: THREE.Vector3;
  turn: number;
  clock: number;
}

export class FalseMidnight extends Stage3D {
  /** Where everything was, so that it can go back the same way. */
  private film: Frame[] = [];
  private filming = true;
  private truth = 0;
  private rockets = 0;
  private rocketT = 0;
  private grade0 = { ...this.home.world.pipe.grade };
  private auto0 = this.home.world.autoFireworks;

  protected async script(): Promise<void> {
    const { show } = this;
    const world = this.home.world;
    const a = show.audio;
    const kurt = show.kurt3d;
    const now = new Date();
    this.truth = (now.getHours() % 12) * 60 + now.getMinutes();
    const before = this.truth > 11 * 60 + 58 ? this.truth - 720 : this.truth;
    clockLies.minutes = before;
    this.home.meter(false);
    world.autoFireworks = 0;
    this.ready();

    // ── the clock strikes ──
    a.setIntensity(0.05, 0.4);
    this.sound('gong', { pitch: 0.62 });
    this.rumble(0.6, 0.2, 500);
    kurt.setMood('wow', 4);
    await this.wait(1.1);
    this.sound('gong', { pitch: 0.62 });
    kurt.eyeLook.set(-0.8, 0.5);
    this.say(KURVE.mid1, { bubble: false }).catch(() => {});
    void this.tl.tween(3.2, (k) => (clockLies.minutes = lerp(before, 720 - 1.4, k)), ease.inOutCubic);
    this.sound('whoosh', { pitch: 0.7, delay: 0.3 });
    // over there, both of them
    const k0 = kurt.root.position.clone();
    const dir = NEAR.look.clone().sub(NEAR.pos).normalize();
    const spot = NEAR.pos.clone().addScaledVector(dir, 8.4).addScaledVector(RIGHT, -0.75).add(V(0, -3.3, 0));
    const face = Math.atan2(NEAR.pos.x - spot.x, NEAR.pos.z - spot.z);
    void this.tl.tween(2.9, (k) => {
      kurt.root.position.lerpVectors(k0, spot, k);
      kurt.root.position.y += Math.sin(clamp(k) * Math.PI) * 9;
      kurt.root.rotation.y = lerp(-0.5, face, k) + Math.sin(clamp(k) * Math.PI) * 1.4;
    }, ease.inOutCubic);
    await this.cam(V(-13, 19, 8), V(-50, 22, -80), 1.5, ease.inCubic);
    await this.cam(NEAR.pos, NEAR.look, 1.9, ease.outCubic);
    a.setMusic('tension', 0.2);
    a.setIntensity(0.4, 0);

    // ── ten, nine, eight … ──
    show.kurt.skip();
    for (let n = 10; n > 0; n--) {
      const d = this.html('mid-n', `<b>${n}</b>`);
      if (n <= 3) d.classList.add('hot');
      this.sound('gong', { pitch: 0.7 + (10 - n) * 0.035, vol: 0.9 });
      this.sound('tick', { pitch: 1.2 });
      this.rumble(0.25 + (10 - n) * 0.07, 0.4, 180);
      this.home.rig.shake(0.08 + (10 - n) * 0.02);
      a.setIntensity(0.4 + (10 - n) * 0.066, 0.4);
      kurt.setMood(n > 3 ? 'happy' : 'wow', 1.4);
      kurt.bounce();
      const m = clockLies.minutes ?? 0;
      void this.tl.tween(0.25, (k) => (clockLies.minutes = lerp(m, 720 - (n - 1) * 0.14, k)), ease.outBack);
      const up = n % 2 ? 1 : -1;
      kurt.puppet({ armL: [2.4, 0.3, 1.1], armR: [2.4, 0.3, 1.1], lean: 0, roll: 0.16 * up, turn: 0, nod: -0.1 });
      await this.wait(1);
      d.remove();
    }

    // ── happy new year! ──
    clockLies.minutes = 720;
    a.setMusic('finale', 0);
    a.setIntensity(1, 0);
    for (const s of ['tada', 'cheer', 'boom'] as const) this.sound(s);
    this.rumble(1, 1, 1000);
    show.hud.setVisible(false);
    this.dusk(1.12, 0.1);
    const flash = this.html('mid-flash');
    void this.tl.tween(0.9, (k) => (flash.style.opacity = String(CONFIG.look.flash * (1 - k))));
    const happy = this.html('mid-happy', [...KURVE_TEKST.midHappy].map((c, i) => `<i style="--i:${i}">${c === ' ' ? '&nbsp;' : esc(c)}</i>`).join(''));
    this.rockets = 1;
    for (let i = 0; i < 6; i++) void this.wait(i * 0.7).then(() => show.stage.fx.confetti(rand(200, 1720), rand(100, 500), 110, 1.3));
    const away = PARTY.look.clone().sub(PARTY.pos).normalize();
    const k1 = kurt.root.position.clone();
    const spot2 = PARTY.pos.clone().addScaledVector(away, 9).add(V(3.2, -4.4, 1.6));
    const face2 = Math.atan2(PARTY.pos.x - spot2.x, PARTY.pos.z - spot2.z);
    void this.cam(PARTY.pos, PARTY.look, 2.4, ease.inOutCubic);
    void this.tl.tween(2.4, (k) => {
      kurt.root.position.lerpVectors(k1, spot2, k);
      kurt.root.rotation.y = lerp(face, face2 + Math.PI * 4, k);
    }, ease.inOutCubic).then(() => kurt.twirl());
    kurt.setMood('happy', 9);
    const line = this.say(KURVE.mid2, { bubble: false });
    line.catch(() => {});
    for (let i = 0; i < 9; i++) {
      const up = i % 2 ? 1 : -1;
      kurt.puppet({ armL: [2.7 + up * 0.35, 0.2, 1.2], armR: [2.7 - up * 0.35, 0.2, 1.2], lean: 0, roll: 0.2 * up, turn: 0, nod: -0.2 });
      this.sound('gong', { pitch: 0.62, vol: 0.5 });
      // gold sprays out of the tower every time the bell strikes
      world.fireworks.emit(CLOCK_AT.clone().add(V(0, 37, 0)), { count: 220, speed: 11, size: 0.3, colors: ['#ffd23f', '#fff3b0', '#ff9a3c'], life: 1.9, grav: 0.7, drag: 0.5, sparkle: true });
      if (i % 3 === 1) this.sound('cheer', { vol: 0.6 });
      await this.wait(0.62);
    }
    await this.until(() => !show.kurt.speaking, 2.5);
    // as many as possible in the air when it stops
    this.rockets = 3;
    await this.wait(1.7);

    // ── stop ──
    this.rockets = 0;
    this.filming = false;
    world.speed = 0;
    a.setMusic(null, 0);
    this.sound('scratch', { vol: 1.3 });
    show.stage.fx.clear();
    world.pipe.setGrade({ ...this.grade0, saturation: 0.3 });
    this.dusk(0.8, 0.1);
    kurt.puppet({ armL: [2.5, 0.2, 1.2], armR: [2.5, 0.2, 1.2], lean: 0, roll: 0.2, turn: 0, nod: -0.2 });
    kurt.setMood('wow', 60);
    happy.classList.add('dead');
    await this.wait(1.5);
    const time = `${String(now.getHours()).padStart(2, '0')}.${String(now.getMinutes()).padStart(2, '0')}`;
    const says = this.html('mid-time', `<small>${esc(KURVE_TEKST.midNot)}</small><b>${time}</b>`);
    this.sound('plop', { pitch: 0.6 });
    await this.wait(1.4);
    // his arms come down, one at a time
    await this.tl.tween(0.5, (k) => kurt.puppet({ armL: [lerp(2.5, 0.2, k), 0.2, 1], armR: [2.5, 0.2, 1.2], lean: 0, roll: lerp(0.2, 0.05, k), turn: 0, nod: -0.1 }));
    await this.tl.tween(0.5, (k) => kurt.puppet({ armL: [0.2, 0.2, 1], armR: [lerp(2.5, 0.2, k), 0.2, 1], lean: 0, roll: 0.05, turn: 0, nod: lerp(-0.1, 0.12, k) }));
    kurt.setMood('sad', 60);
    await this.say(KURVE.mid3, { bubble: false });
    await this.say(KURVE.mid4, { bubble: false });
    kurt.puppet(null);
    says.remove();
    happy.remove();

    // ── and back again ──
    const tape = this.html('mid-tape', `<b>◀◀</b><i>${'<s></s>'.repeat(7)}</i>`);
    this.sound('stamp', { pitch: 1.4 });
    this.sound('scratch', { pitch: 1.5, delay: 0.1 });
    for (let i = 0; i < 9; i++) this.sound('squeak', { pitch: 1.6 + (i % 3) * 0.25, delay: 0.25 + i * 0.27, vol: 0.4 });
    world.speed = -1.6;
    world.pipe.setGrade({ ...this.grade0, saturation: 0.7 });
    this.dusk(1, 0.3);
    const film = this.film;
    const end = film.length ? film[film.length - 1].t : 0;
    let i = film.length - 1;
    await this.tl.tween(3.1, (k) => {
      const t = end * (1 - k);
      while (i > 0 && film[i].t > t) i--;
      const f = film[i];
      if (!f) return;
      this.home.rig.pos.copy(f.pos);
      this.home.rig.target.copy(f.look);
      kurt.root.position.copy(f.kurt);
      kurt.root.rotation.y = f.turn;
      clockLies.minutes = f.clock;
    }, ease.inOutSine);
    world.speed = 1;
    tape.remove();
    this.sound('stamp', { pitch: 1.1 });
    world.pipe.setGrade(this.grade0);
    show.hud.setVisible(true);
    // whistling, and looking the other way
    kurt.setMood('normal');
    kurt.eyeLook.set(0.9, 0.5);
    for (const [p, d] of [[1.0, 0], [1.26, 0.3], [1.5, 0.6], [1.26, 0.85]] as const) this.sound('whistle', { pitch: p, delay: d, vol: 0.4 });
    await this.wait(1.7);
    kurt.eyeLook.set(0, 0);
  }

  protected update(dt: number): void {
    const r = this.home.rig;
    if (this.filming) {
      const k = this.show.kurt3d.root;
      this.film.push({ t: this.time, pos: r.pos.clone(), look: r.target.clone(), kurt: k.position.clone(), turn: k.rotation.y, clock: clockLies.minutes ?? 0 });
    }
    if (this.rockets) {
      this.rocketT -= dt * this.rockets;
      if (this.rocketT < 0) {
        this.rocketT = rand(0.16, 0.42);
        const far = rand(120, 330);
        const side = rand(-0.62, 0.62);
        const f = PARTY.look.clone().sub(PARTY.pos).setY(0).normalize();
        const x = V(-f.z, 0, f.x);
        const to = PARTY.pos.clone().addScaledVector(f, far).addScaledVector(x, side * far).setY(far * rand(0.18, 0.62) + 20);
        this.home.world.fireworks.launch({ from: to.clone().add(V(rand(-14, 14), 0, 0)).setY(Math.max(0, to.y - rand(60, 110))), to, size: far / 78, shape: pick(['peony', 'peony', 'ring', 'willow', 'crackle', 'palm', 'heart']), flash: 0.25 });
      }
    }
  }

  protected tidy(): void {
    clockLies.minutes = null;
    const w = this.home.world;
    w.speed = 1;
    w.pipe.setGrade(this.grade0);
    w.autoFireworks = this.auto0;
    w.fireworks.clear();
    this.show.stage.fx.clear();
    if (this.show.kurt3d.pose) this.show.kurt3d.puppet(null);
    this.show.kurt3d.setMood('normal');
    this.show.hud.setVisible(true);
    super.tidy();
  }
}
