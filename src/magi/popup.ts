import * as THREE from 'three';
import { MAGI, MAGI_TEKST } from '../content/magi.ts';
import { Kurt3D, type KurtMood, type KurtPose } from '../engine/kurt3d.ts';
import type { Show } from '../engine/show.ts';
import { clamp, ease, el, esc, pick } from '../engine/util.ts';
import { kurtSvg } from '../ui/kurt.ts';
import type { Front, Tenant } from './front.ts';
import { HIGH, WIDE } from './glass.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURT FROM OUTSIDE. When the host lets him say something, he says it himself if
//  he's there already. Otherwise he pops up in the corner of the TV: flat for as
//  long as the family thinks he's flat, and round afterwards – leaning in over the
//  edge, with a shadow on whatever is being shown.
//
//  What the scene wants to say has to wait until he has finished, but nothing else
//  stops.
// ─────────────────────────────────────────────────────────────────────────────

const REST: KurtPose = { armL: [0.35, 0.1, 1], armR: [0.5, 0.5, 1], lean: 0.02, roll: 0, turn: 0, nod: 0 };
/** Seconds he waits for a question before he gives up. */
const PATIENCE = 120;

export class PopKurt implements Tenant {
  /** He's waiting for a question, with a hand behind his ear. */
  listening = false;
  private kurt: Kurt3D | null = null;
  private flat: HTMLElement | null = null;
  private readonly tag = el('div', 'magi-listen', `<b>👂 ${esc(MAGI_TEKST.listen)}</b><span>${esc(MAGI_TEKST.listenSub)}</span>`);
  /** 0 = away, 1 = here. */
  private here = 0;
  private want = false;
  private t = 0;
  private heard = 0;
  private job = 0;
  private open: (() => void) | null = null;
  private back: (() => void) | null = null;
  private mood: KurtMood = 'normal';

  constructor(
    private readonly show: Show,
    private readonly dom: HTMLElement,
    private readonly front: () => Front,
  ) {
    this.tag.hidden = true;
    dom.append(this.tag);
  }

  /** The family has seen that he's round. */
  get round(): boolean {
    return this.show.index > this.show.scenes.findIndex((s) => s.id === 'enter3d');
  }
  get busy(): boolean {
    return this.want || this.here > 0;
  }

  /** Get his figure ready (it takes a moment the first time). */
  async prepare(): Promise<void> {
    if (!this.round || this.kurt) return;
    const front = this.front();
    const k = new Kurt3D();
    const glass = front.glass.scene;
    k.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const m = o.material as THREE.Material;
        // (light is only added to the show: the glass itself must stay clear)
        if (m.blending === THREE.AdditiveBlending) {
          Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
        } else o.castShadow = true;
      }
    });
    // his own lamps would mean new shaders for everything in the glass
    const lamps: THREE.Object3D[] = [];
    k.root.traverse((o) => o instanceof THREE.Light && lamps.push(o));
    for (const l of lamps) l.removeFromParent();
    k.root.scale.setScalar(1.32);
    this.kurt = k;
    k.root.visible = true;
    await front.glass.prepare(k.root);
    k.root.visible = false;
    glass.add(k.root);
    front.tenants.add(this);
  }

  /** The scene's own Kurt is on the screen (and hasn't been stopped): then he's the one who speaks. */
  private get present(): boolean {
    return !this.listening && this.show.kurtHere && !this.show.wand.still;
  }

  /** He says this, whatever is going on. `clip`: the voice for it, when it's ready. */
  async say(line: string, clip?: Promise<ArrayBuffer | null>): Promise<void> {
    const { kurt } = this.show;
    const job = ++this.job;
    this.shut();
    const own = this.present;
    const from = performance.now();
    if (!own) {
      this.mood = clip ? 'hang' : 'normal';
      await this.enter();
    }
    const voice = clip ? await clip : null;
    // he may finish the sentence he's in the middle of
    while (!this.back && kurt.speaking && performance.now() - from < 2600) await frame();
    if (job !== this.job) return;
    this.mood = pick(['normal', 'happy', 'normal', 'brave'] as const);
    const look = kurt.look;
    this.back ??= kurt.lend(own ? this.show.stage.hudLayer : this.dom);
    this.dom.classList.toggle('popup', !own);
    await kurt.say(line, { over: true, look: own ? look : 'none', stay: false, hold: 0.5, clip: voice ?? undefined });
    if (job !== this.job) return;
    this.mood = 'normal';
    this.heard = 0;
    if (!this.listening) this.leave();
    else this.giveBack();
  }

  /** He's all ears – or he isn't any more. */
  async listen(on: boolean): Promise<void> {
    if (on === this.listening) return;
    if (!on) {
      this.listening = false;
      this.tag.hidden = true;
      if (!this.show.kurt.speaking) this.leave();
      return;
    }
    this.listening = true;
    this.heard = 0;
    this.show.audio.play('whip', { vol: 0.35, pitch: 1.4 });
    const job = this.job;
    await this.say(pick([...MAGI.listen]));
    if (this.listening && this.job === job + 1) this.shut();
  }

  /** The scene's lines wait. */
  private shut(): void {
    this.open ??= this.show.kurt.wait();
  }
  private giveBack(): void {
    this.back?.();
    this.back = null;
  }
  private leave(): void {
    this.want = false;
    this.giveBack();
    this.open?.();
    this.open = null;
  }

  private async enter(): Promise<void> {
    if (this.want) return;
    this.want = true;
    if (this.round) await this.prepare();
    else if (!this.flat) {
      this.flat = el('div', 'magi-flat', kurtSvg());
      this.dom.append(this.flat);
    }
    if (!this.want) return;
    this.t = this.here = 0;
    this.show.audio.play('swoosh-up', { pitch: 1.1, vol: 0.5 });
    if (this.kurt && this.round) this.kurt.root.visible = true;
    const from = performance.now();
    while (this.want && this.here < 0.7 && performance.now() - from < 900) await frame();
  }

  /** Away with him at once: the show goes on to something else. */
  cancel(): void {
    this.job++;
    this.listening = false;
    this.tag.hidden = true;
    this.leave();
    this.here = 0;
    this.pose();
  }

  /** (Also called while the glass is empty: he may be flat.) */
  tick(dt: number): void {
    if (!this.busy) return;
    this.t += dt;
    this.here = clamp(this.here + (this.want ? dt / 0.55 : -dt / 0.35));
    if (this.listening) {
      const waiting = !this.show.kurt.speaking;
      this.heard += waiting ? dt : 0;
      this.tag.hidden = !waiting || this.heard < 0.3;
      if (this.heard > PATIENCE) void this.listen(false);
    }
    this.pose();
  }

  private pose(): void {
    const k = this.want ? ease.outBack(this.here) : this.here * this.here;
    const flat = this.flat;
    if (flat && (!this.round || !this.kurt)) {
      flat.hidden = this.here <= 0;
      flat.style.transform = `translateY(${((1 - k) * 560).toFixed(1)}px) rotate(${(-4 + Math.sin(this.t * 2) * 1.5).toFixed(2)}deg)`;
      flat.classList.toggle('ears', this.listening && !this.show.kurt.speaking);
      const { mouth, speaking } = this.show.kurt;
      const m = flat.querySelector<SVGElement>('.k-mouth')!;
      const open = speaking ? mouth : 0;
      m.setAttribute('ry', String(2 + open * 14));
      m.style.opacity = open > 0.05 ? '1' : '0';
      flat.querySelector<SVGElement>('.k-smile')!.style.opacity = open > 0.05 ? '0' : '1';
      return;
    }
    if (!this.kurt) return;
    const r = this.kurt.root;
    r.visible = this.here > 0;
    r.position.set(WIDE / 2 - 2.9, -HIGH / 2 - 0.75 - (1 - k) * 6.6, 2.1);
    r.rotation.set(0.04, -0.34, 0.06 * (2 - k));
  }

  /** The figure in the glass. */
  update(dt: number): void {
    const { kurt } = this;
    if (!kurt?.root.visible) return;
    const { mouth, speaking } = this.show.kurt;
    if (kurt.mood !== this.mood) kurt.setMood(this.mood);
    const ears = this.listening && !speaking;
    if (ears) {
      const ear = kurt.head.localToWorld(new THREE.Vector3(1.55, 0.12, 0.35));
      kurt.puppet({ armL: [0.7, 0.75, 1], armR: kurt.reachFor(1, ear), lean: 0.12, roll: 0.13 + Math.sin(this.t * 1.7) * 0.03, turn: -0.42, nod: 0.05 });
    } else {
      const wave = speaking ? mouth : 0;
      kurt.puppet({ ...REST, armR: [0.5 + wave * 0.7, 0.6 + wave * 0.8, 1], armL: [0.45 + wave * 0.4, 0.3 + wave * 0.6, 1], roll: Math.sin(this.t * 2.6) * 0.03 });
    }
    kurt.poseSpeed = 9;
    kurt.update(dt, speaking ? mouth : 0, speaking);
  }
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
