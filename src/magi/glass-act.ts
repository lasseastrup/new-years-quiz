import * as THREE from 'three';
import type { Show } from '../engine/show.ts';
import { rand } from '../engine/util.ts';
import { Act } from './act.ts';
import type { Front, Tenant } from './front.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  AN ACT IN THE GLASS: things made of paper, foil and iron in front of the TV's
//  frozen picture, with real light and real shadows on it.
// ─────────────────────────────────────────────────────────────────────────────

export abstract class GlassAct extends Act {
  override readonly behind = false;
  /** Everything it puts into the glass. */
  protected readonly root = new THREE.Group();
  /** The host has seen enough: say goodbye nicely, now. */
  protected hurry = false;
  private ready: Promise<void> | null = null;
  /** (It's the wand that tells an act about the time; the front only has to know that the glass is needed.) */
  private readonly tenant: Tenant = { busy: true, update() {} };

  constructor(
    show: Show,
    id: string,
    protected readonly front: Front,
  ) {
    super(show, id);
  }

  /** Print, build and cut (while the show still goes on). */
  protected abstract make(): Promise<void>;

  override prepare(): Promise<void> {
    return (this.ready ??= this.make().then(() => this.front.glass.prepare(this.root)));
  }
  override play(into: HTMLElement): Promise<void> {
    this.front.glass.scene.add(this.root);
    this.front.tenants.add(this.tenant);
    return super.play(into);
  }
  protected override tidy(): void {
    this.dim(0);
    this.front.tenants.delete(this.tenant);
    this.root.removeFromParent();
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
        m.map?.dispose();
        m.dispose();
      }
      o.customDepthMaterial?.dispose();
    });
  }
  override onNext(): boolean {
    if (this.hurry) return false;
    this.hurry = true;
    return true;
  }

  /** A moment to look at it – or less, if the host has seen enough. */
  protected rest(secs: number): Promise<void> {
    return this.s.pause(this.hurry ? 0 : secs, () => this.hurry);
  }
  /** Turn the lights down behind it (0–1). */
  protected dim(k: number, secs = 0.4, color = '4, 3, 16'): void {
    const { style } = this.front.shade;
    style.transition = `background-color ${secs}s`;
    style.backgroundColor = `rgba(${color}, ${k})`;
  }
  /** Somebody in the crowd takes a picture. */
  protected flash(): void {
    const d = this.html('act-flash');
    const left = Math.random() < 0.5;
    d.style.left = `${left ? rand(-60, 330) : rand(1590, 1980)}px`;
    d.style.top = `${rand(40, 1000)}px`;
    d.style.setProperty('--s', String(rand(0.6, 1.25)));
    d.addEventListener('animationend', () => d.remove());
    this.sound('shutter', { vol: 0.35, pitch: rand(0.9, 1.3) });
  }
}
