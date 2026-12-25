import * as THREE from 'three';
import { machine, type StyleName } from '../../games/arcade/gens.ts';
import { StylePass } from '../../games/arcade/style.ts';
import { ease } from '../util.ts';

const SIZE = new THREE.Vector2();
/** Seconds it takes the line to sweep a new look in (the games are just as fast). */
const SWEEP = 1.1;

/**
 * Lets another computer draw what's on the screen, whatever it is: the finished
 * picture is taken back from the canvas and drawn again in the look the host has
 * chosen on the phone. (The games have the same pass inside their own view,
 * because they dress for the look as well.)
 */
export class LookPass {
  private readonly style = new StylePass();
  private copy: THREE.FramebufferTexture | null = null;
  private to: StyleName = 'ultra';
  /** How far the line has come (1 = all the way). */
  private k = 1;
  private time = 0;
  /** Seconds since the picture was copied: old computers were slow. */
  private since = Infinity;

  constructor(private readonly renderer: THREE.WebGLRenderer) {}

  /** The picture is as it should be without any help. */
  get idle(): boolean {
    return this.to === 'ultra' && this.k >= 1;
  }

  wear(look: StyleName, atOnce = false): void {
    const s = this.style;
    // (a line that's still on its way is there now)
    s.a = atOnce ? look : this.to;
    s.b = this.to = look;
    s.wipe = 0;
    this.k = atOnce ? 1 : 0;
    this.since = Infinity;
  }

  update(dt: number): void {
    this.time += dt;
    this.since += dt;
    if (this.k >= 1) return;
    this.k = Math.min(1, this.k + dt / SWEEP);
    this.style.wipe = ease.inOutSine(this.k);
    if (this.k >= 1) {
      this.style.a = this.style.b;
      this.style.wipe = 0;
    }
  }

  /** Call it when the picture has been drawn. */
  draw(): void {
    const r = this.renderer;
    r.getDrawingBufferSize(SIZE).floor();
    let c = this.copy;
    if (!c || c.image.width !== SIZE.x || c.image.height !== SIZE.y) {
      c?.dispose();
      c = this.copy = new THREE.FramebufferTexture(SIZE.x, SIZE.y);
      // (big pixels are the average of what's behind them: that's read from the smaller copies)
      c.minFilter = THREE.LinearMipmapLinearFilter;
      c.magFilter = THREE.LinearFilter;
      this.since = Infinity;
    }
    const { fps } = machine(this.to);
    if (this.k < 1 || !fps || this.since >= 1 / fps) {
      this.since = 0;
      r.setRenderTarget(null);
      r.copyFramebufferToTexture(c);
      const gl = r.getContext();
      r.state.bindTexture(gl.TEXTURE_2D, (r.properties.get(c) as { __webglTexture: WebGLTexture }).__webglTexture);
      gl.generateMipmap(gl.TEXTURE_2D);
      r.state.unbindTexture();
    }
    this.style.render(r, c, SIZE.x, SIZE.y, this.time);
  }

  dispose(): void {
    this.copy?.dispose();
    this.style.dispose();
  }
}
