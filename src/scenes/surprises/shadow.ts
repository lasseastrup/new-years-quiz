import * as THREE from 'three';
import { KURVE, KURVE_TEKST } from '../../content/spil/kurve.ts';
import { clamp, ease, lerp, rand } from '../../engine/util.ts';
import type { Cube } from './homes.ts';
import { PaperBat } from './paperbat.ts';
import { Flock, Shade } from './shade.ts';
import { Stage3D, V } from './stage3d.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Heavy steps, and the boxes jump on their shelves. Kurt wonders what it was,
//  and behind him something as tall as the moon walks past the town. When he turns round, it
//  has ducked. "Behind you!" It's the last warning before the fight.
// ─────────────────────────────────────────────────────────────────────────────

/** A direction: degrees to the right of straight ahead, and degrees up. */
const way = (az: number, el = 0) => {
  const a = THREE.MathUtils.degToRad(az);
  const e = THREE.MathUtils.degToRad(el);
  return V(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
};

/** Beside the board, with a free view of the city and the big moon. */
const EYE = V(17, 3.3, -7);
const LOOK = EYE.clone().addScaledVector(way(-24, 6.5), 100);
const KURT = EYE.clone().addScaledVector(way(-6.5), 10).setY(0.55);
/** How far away it walks, how tall it is, and from where to where (degrees). */
const FAR = 780;
const TALL = 3.05;
const FROM = 9;
const TO = -27.5;
const STEPS = 6;

export class Shadow extends Stage3D {
  private shade = new Shade();
  private az = FROM;
  /** 0 = it has ducked, 1 = it stands up. */
  private up = 1;
  private flock: Flock | null = null;
  private sheet: PaperBat | null = null;
  private hops: { c: Cube; y: number; v: number; wait: number; shake: number }[] = [];
  private hopping = false;
  private had = this.home.world.spectacle.active;
  private auto0 = this.home.world.autoFireworks;

  protected async script(): Promise<void> {
    const { show } = this;
    const a = show.audio;
    const kurt = show.kurt3d;
    this.shade.root.scale.setScalar(TALL);
    this.set.add(this.shade.root);
    this.place();
    this.ready();
    this.shade.root.visible = false;
    this.home.meter(false);
    this.home.world.autoFireworks = 0;
    a.setIntensity(0.1, 0.8);

    // ── steps ──
    // (seen from up where the mirror ball has just been hung: that's the last one before this. In a shorter round it's something else)
    void this.cam(V(7.5, 17, 21.5), V(-1, 6.4, -2), 1.3);
    this.hops = this.home.cubes().map((c) => ({ c, y: 0, v: 0, wait: 0, shake: 0 }));
    for (const h of this.hops) this.home.hold(h.c, true);
    this.hopping = true;
    await this.wait(0.7);
    this.foot(0.35);
    await this.wait(1.05);
    this.foot(0.65);
    kurt.setMood('wow', 2.5);
    kurt.eyeLook.set(-0.7, 0.3);
    a.setMusic(null, 0.7);
    await this.wait(1.05);
    this.foot(1);
    this.dusk(0.62, 1.2);
    this.sound('poweroff', { pitch: 0.7, vol: 0.5 });
    // (the dragon lives round the moon: it has left)
    this.home.world.spectacle.setActive(this.had.filter((id) => id !== 'dragon' && id !== 'airballoon'));
    await this.wait(0.75);

    // ── "What was that?" ──
    const k0 = kurt.root.position.clone();
    const face = Math.atan2(EYE.x - KURT.x, EYE.z - KURT.z);
    void this.tl.tween(2, (k) => {
      kurt.root.position.lerpVectors(k0, KURT, k);
      kurt.root.position.x += Math.sin(clamp(k) * Math.PI) * 1.2;
      kurt.root.rotation.y = lerp(-0.5, face - Math.PI * 2, k);
    }, ease.inOutCubic).then(() => (kurt.root.rotation.y = face));
    this.sound('whoosh', { pitch: 0.8 });
    show.hud.setVisible(false);
    await this.cam(EYE, LOOK, 2.1, ease.inOutCubic, 42);
    this.hopping = false;
    kurt.setMood('wow', 2.2);
    const said = this.say(KURVE.big1, { bubble: false });
    said.catch(() => {});
    this.shade.root.visible = true;
    // it walks past behind Kurt, who looks everywhere else
    for (let i = 0; i < STEPS; i++) {
      const look = [0.55, -0.6, 0.5, -0.45, 0.3, 0][i];
      void this.tl.tween(0.5, (k) => (kurt.root.rotation.y = face + lerp([0, 0.55, -0.6, 0.5, -0.45, 0.3][i], look, k)), ease.inOutSine);
      kurt.eyeLook.set(look, 0.25);
      if (i === 1) kurt.puppet({ armL: [0.9, 0.5, 1], armR: [0.9, 0.5, 1], lean: 0, roll: 0, turn: 0, nod: 0 });
      const from = lerp(FROM, TO, i / STEPS);
      const to = lerp(FROM, TO, (i + 1) / STEPS);
      await this.tl.tween(0.78, (k) => {
        this.az = lerp(from, to, k);
        this.shade.stride = i + clamp(k, 0, 0.9999);
      }, ease.inOutSine);
      this.shade.stride = i + 1;
      this.foot(0.45 + i * 0.07);
      kurt.bounce();
    }
    // it has seen us
    await this.tl.tween(0.55, (k) => (this.shade.turn = k), ease.inOutCubic);
    this.sound('growl', { pitch: 0.42, vol: 1.2 });
    this.rumble(0.7, 0.1, 900);
    void this.tl.tween(0.35, (k) => (this.shade.eyes = k), ease.outBack);
    await this.wait(1.7);

    // ── he turns round, and there's nothing there ──
    void this.tl.tween(0.24, (k) => (this.up = 1 - k), ease.inCubic);
    this.sound('whip', { pitch: 0.7 });
    await this.tl.tween(0.42, (k) => (kurt.root.rotation.y = face + Math.PI * k), ease.inOutCubic);
    this.home.rig.shake(0.2);
    await this.wait(1.1);
    await this.tl.tween(0.6, (k) => (kurt.root.rotation.y = face + Math.PI * (1 - k)), ease.inOutCubic);
    kurt.eyeLook.set(0, 0);
    kurt.puppet({ armL: [1.1, 0.4, 1.1], armR: [1.1, 0.4, 1.1], lean: 0, roll: 0.14, turn: 0, nod: 0.08 });
    kurt.setMood('normal');
    await this.wait(0.35);
    // up again, eyes first
    void this.tl.tween(2.6, (k) => (this.up = k), ease.outQuad);
    this.sound('growl', { pitch: 0.36, vol: 1.2 });
    this.sound('growl', { pitch: 0.42, vol: 0.9, delay: 1.1 });
    this.rumble(0.35, 0, 2400);
    await this.wait(0.7);
    await this.say(KURVE.big2, { bubble: false });
    kurt.setMood('wow', 4);
    kurt.puppet({ armL: [0.4, 0.2, 0.9], armR: [0.4, 0.2, 0.9], lean: 0, roll: 0, turn: 0, nod: 0 });
    await this.wait(0.8);

    // ── a flock of paper ──
    void this.tl.tween(0.32, (k) => (kurt.root.rotation.y = face + Math.PI * k), ease.outCubic);
    const root = this.shade.root;
    const away = way(35, 0).multiplyScalar(46);
    const flock = new Flock(210, () => this.shade.spot(), away, 3.9);
    flock.mesh.position.copy(root.position);
    flock.mesh.quaternion.copy(root.quaternion);
    flock.mesh.scale.copy(root.scale);
    this.set.add(flock.mesh);
    this.flock = flock;
    root.visible = false;
    this.sound('whoosh', { pitch: 0.55, vol: 1.2 });
    for (let i = 0; i < 9; i++) this.sound('flap', { pitch: rand(0.7, 1.3), delay: i * 0.13 + rand(0, 0.08), vol: 0.6 });
    this.home.rig.shake(0.5);
    this.dusk(1, 2.6);
    await this.wait(1.9);

    // ── and one of the pages is for them ──
    const t = KURVE_TEKST.shadowSlide;
    const sheet = new PaperBat(t[0], t.slice(1));
    sheet.look('');
    sheet.span = 0.16;
    sheet.beat = 4;
    this.sheet = sheet;
    this.set.add(sheet.root);
    const fwd = LOOK.clone().sub(EYE).normalize();
    const right = fwd.clone().cross(V(0, 1, 0)).normalize();
    const up = right.clone().cross(fwd);
    const at = EYE.clone().addScaledVector(fwd, 4.1).addScaledVector(up, 0.1).addScaledVector(right, -0.45);
    this.sound('paper', { vol: 0.8 });
    await this.tl.tween(2.3, (k) => {
      const s = (1 - k) * 1.5;
      const swing = Math.sin(k * 9) * s;
      sheet.root.position.copy(at).addScaledVector(up, (1 - k) * 3.4 + Math.abs(swing) * 0.22).addScaledVector(right, swing);
      sheet.aim(right, 0, 0, fwd.clone().negate());
      sheet.root.rotateZ(Math.cos(k * 9) * s * 0.3 + 0.05);
      sheet.root.rotateX(-(1 - k) * 0.7);
    }, ease.outQuad);
    this.sound('stamp', { pitch: 0.7, vol: 0.7 });
    sheet.span = 0.05;
    await this.wait(0.6);
    await this.tl.tween(0.6, (k) => (kurt.root.rotation.y = face + Math.PI * (1 - k)), ease.inOutCubic);
    kurt.setMood('sad', 3);
    await this.wait(2);

    // ── home ──
    this.sound('whoosh', { pitch: 1.2, vol: 0.6 });
    void this.tl.tween(0.5, (k) => {
      sheet.root.position.copy(at).addScaledVector(up, -k * 3.2).addScaledVector(right, -k * 1.5);
      sheet.root.rotateZ(0.05);
    }, ease.inCubic).then(() => (sheet.root.visible = false));
    kurt.puppet(null);
    show.hud.setVisible(true);
    void this.tl.tween(1.5, (k) => {
      kurt.root.position.lerpVectors(KURT, k0, k);
      kurt.root.rotation.y = lerp(face, -0.5, k);
    }, ease.inOutCubic, 0.25);
    await this.wait(0.3);
    await this.camHome(1.6, ease.inOutCubic);
  }

  /** Its foot comes down, out there. */
  private foot(k: number): void {
    this.sound('step', { pitch: 0.5, vol: 0.5 + k });
    this.sound('boom', { pitch: 0.42, vol: 0.15 + k * 0.45 });
    this.rumble(0.35 + k * 0.6, 0, 200);
    this.home.rig.shake(0.1 + 0.4 * k);
    if (!this.hopping) return;
    // (they're on shelves: a little hop, and then they rattle)
    for (const h of this.hops) {
      h.v = 1.9 * k;
      h.shake = rand(0.7, 1.1) * k;
      h.wait = (h.c.home.x + 8.9) * 0.012;
    }
    // the family gets a jolt as well, and the lamps
    const { fair } = this.home;
    for (const r of fair.crew.all) {
      r.hop(1.6 + 2 * k);
      if (k > 0.5) r.fig.mood('wow', 2);
    }
    void this.tl.tween(0.5, (t) => (fair.lights = fair.strings = 1 - 0.55 * k * (1 - t)));
    // and snow falls from the signs
    for (const r of fair.rides) this.snow.emit(r.root.position.clone().add(V(0, 9.6, 1.4)), { count: Math.round(5 + 9 * k), jitter: 1.7, spread: 0.7, vel: V(0, -0.5, 0.6), colors: ['#dfe8ff', '#b9c8f2'], size: [0.25, 0.7], life: [0.8, 1.6], gravity: -5, drag: 1.2, grow: 0.8 });
  }

  private place(): void {
    const r = this.shade.root;
    const d = way(this.az);
    r.position.copy(EYE).addScaledVector(d, FAR);
    r.position.y = lerp(-104 * TALL, 0, this.up);
    r.rotation.y = -THREE.MathUtils.degToRad(this.az);
  }

  protected update(dt: number): void {
    this.place();
    this.shade.update(dt);
    this.flock?.update(dt);
    this.sheet?.update(dt);
    for (const h of this.hops) {
      if ((h.wait -= dt) > 0) continue;
      h.shake *= Math.exp(-dt * 5);
      h.v -= 26 * dt;
      h.y += h.v * dt;
      if (h.y < 0) {
        h.y = 0;
        h.v = h.v < -2 ? h.v * -0.3 : 0;
      }
      const { mesh, home, yaw } = h.c;
      const rattle = h.shake * Math.sin(this.time * 34 + h.c.col * 2 + h.c.row);
      mesh.position.set(home.x, home.y + h.y, home.z);
      mesh.rotation.set(0, yaw + rattle * 0.05, rattle * 0.045);
    }
  }

  protected tidy(): void {
    this.home.fair.lights = this.home.fair.strings = 1;
    this.home.world.spectacle.setActive(this.had);
    this.home.world.autoFireworks = this.auto0;
    this.show.hud.setVisible(true);
    if (this.show.kurt3d.pose) this.show.kurt3d.puppet(null);
    this.show.kurt3d.setMood('normal');
    this.show.kurt3d.eyeLook.set(0, 0);
    super.tidy();
  }
}
