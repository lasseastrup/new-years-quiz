import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CONFIG, type TeamId } from '../config.ts';
import { skyEnvironment } from '../engine/gfx/light.ts';
import type { GameState, Member } from '../engine/state.ts';
import { EMOTES, Figure, type Emote } from './figure.ts';
import type { Mood } from './face.ts';
import type { Look } from './looks.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Photographs of the family's figures, cut out, for the 2D parts of the show:
//  the scoreboard, the "who plays now" card, the boards and the awards. Each is
//  taken once and kept until the figure changes its looks.
// ─────────────────────────────────────────────────────────────────────────────

export interface PhotoOpts {
  /** 'full' = head to toe, 'bust' = head and shoulders. */
  crop?: 'full' | 'bust';
  pose?: Emote;
  /** The moment of the move to freeze, in beats. */
  beat?: number;
  mood?: Mood;
  /** Height in pixels ('full' is 3:4, 'bust' is square). */
  size?: number;
  /** Turned towards the middle of the screen: radians. */
  turn?: number;
}

const DEVELOP = /* glsl */ `
  uniform sampler2D tSrc;
  varying vec2 vUv;
  vec3 fit(vec3 v) { return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081); }
  void main() {
    vec4 c = texture2D(tSrc, vUv);
    vec3 col = c.a > 0.001 ? c.rgb / c.a : vec3(0.0);
    const mat3 A = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
    const mat3 B = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
    col = clamp(B * fit(A * (col / 0.6)), 0.0, 1.0);
    col = mix(pow(col, vec3(0.41666)) * 1.055 - 0.055, col * 12.92, vec3(lessThanEqual(col, vec3(0.0031308))));
    gl_FragColor = vec4(col, c.a);
  }
`;

export class Photographer {
  private scene: THREE.Scene | null = null;
  private cam = new THREE.PerspectiveCamera(20, 1, 0.1, 60);
  private album = new Map<string, HTMLCanvasElement>();
  private readonly mat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: DEVELOP,
    depthTest: false,
    depthWrite: false,
    uniforms: { tSrc: { value: null } },
  });
  private readonly quad = new FullScreenQuad(this.mat);

  constructor(
    private renderer: THREE.WebGLRenderer,
    private state: GameState,
  ) {}

  /** A cut-out picture of someone, as a canvas to put straight into the page. */
  photo(who: { team: TeamId; index: number }, o: PhotoOpts = {}): HTMLCanvasElement {
    return copy(this.master(who.team, this.state.look(who.team, who.index), initialOf(who), o));
  }

  /** The same for a look nobody wears yet (the character creator). */
  photoOf(team: TeamId, look: Look, initial: string, o: PhotoOpts = {}): HTMLCanvasElement {
    return copy(this.master(team, look, initial, o));
  }

  private master(team: TeamId, look: Look, initial: string, o: PhotoOpts): HTMLCanvasElement {
    const key = JSON.stringify([team, look, initial, o]);
    let c = this.album.get(key);
    if (!c) {
      if (this.album.size > 90) this.album.clear();
      try {
        c = this.shoot(team, look, initial, o);
      } catch (err) {
        console.warn('Portrættet mislykkedes', err);
        c = document.createElement('canvas');
        c.width = c.height = 8;
      }
      // (the graphics card has just gone missing: a blank picture isn't worth keeping)
      if (!this.renderer.getContext().isContextLost()) this.album.set(key, c);
    }
    return c;
  }

  private studio(): THREE.Scene {
    if (this.scene) return this.scene;
    const s = new THREE.Scene();
    s.environment = skyEnvironment(this.renderer, {
      top: '#9fc0ff',
      horizon: '#ffe9d8',
      ground: '#6a5a78',
      lamps: [
        { dir: [0.5, 0.7, 0.8], color: '#ffffff', strength: 9, size: 0.35 },
        { dir: [-0.9, 0.3, 0.2], color: '#8fb0ff', strength: 5, size: 0.4 },
      ],
    }).texture;
    s.environmentIntensity = 0.55;
    const key = new THREE.DirectionalLight('#fff2e2', 2.3);
    key.position.set(2.5, 4, 5);
    const rim = new THREE.DirectionalLight('#9fc4ff', 2.6);
    rim.position.set(-3, 3, -4);
    const rim2 = new THREE.DirectionalLight('#ffc9e6', 1.6);
    rim2.position.set(4, 2, -4);
    s.add(key, rim, rim2, new THREE.HemisphereLight('#eaf0ff', '#a08898', 0.75));
    this.scene = s;
    return s;
  }

  private shoot(team: TeamId, look: Look, initial: string, o: PhotoOpts): HTMLCanvasElement {
    const crop = o.crop ?? 'full';
    const h = o.size ?? (crop === 'full' ? 720 : 256);
    const w = crop === 'full' ? Math.round(h * 0.75) : h;
    const scene = this.studio();
    const fig = new Figure(team, look, initial);
    fig.beatFree = false;
    if (o.pose) fig.pose(EMOTES[o.pose](o.beat ?? 0.5));
    if (o.mood) fig.mood(o.mood);
    for (let i = 0; i < 6; i++) fig.update(1 / 60);
    fig.settle();
    fig.root.rotation.y = o.turn ?? 0;
    scene.add(fig.root);
    const cam = this.aim(crop, w / h);
    try {
      return this.develop(w, h, () => this.renderer.render(scene, cam));
    } finally {
      scene.remove(fig.root);
      fig.dispose();
    }
  }

  /**
   * Many pictures of the same figure side by side, for a flat figure that moves. Each frame sets a
   * pose and answers which way the figure is turned.
   */
  film(who: { team: TeamId; index: number }, size: number, frames: ((f: Figure) => number)[]): HTMLCanvasElement {
    const scene = this.studio();
    const fig = new Figure(who.team, this.state.look(who.team, who.index), initialOf(who));
    fig.beatFree = false;
    scene.add(fig.root);
    const cam = this.aim('full', 1);
    const r = this.renderer;
    try {
      return this.develop(size * frames.length, size, (target) => {
        target.scissorTest = true;
        frames.forEach((set, i) => {
          fig.root.rotation.y = set(fig);
          fig.update(1 / 30);
          target.viewport.set(i * size, 0, size, size);
          target.scissor.set(i * size, 0, size, size);
          r.setRenderTarget(target);
          r.render(scene, cam);
        });
      });
    } finally {
      scene.remove(fig.root);
      fig.dispose();
    }
  }

  private aim(crop: 'full' | 'bust', aspect: number): THREE.PerspectiveCamera {
    const cam = this.cam;
    cam.aspect = aspect;
    const [y, half] = crop === 'full' ? [1.62, 1.75] : [2.02, 0.98];
    const d = half / Math.tan((cam.fov * Math.PI) / 360);
    cam.position.set(0, y + d * 0.1, d);
    cam.lookAt(0, y, 0);
    cam.updateProjectionMatrix();
    return cam;
  }

  /** Whatever `draw` renders, on a transparent canvas. */
  private develop(w: number, h: number, draw: (target: THREE.WebGLRenderTarget) => void): HTMLCanvasElement {
    const r = this.renderer;
    const old = { target: r.getRenderTarget(), color: r.getClearColor(new THREE.Color()).clone(), alpha: r.getClearAlpha(), auto: r.autoClear };
    const hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    const ldr = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    const px = new Uint8Array(w * h * 4);
    try {
      r.autoClear = true;
      r.setClearColor(0x000000, 0);
      r.setRenderTarget(hdr);
      r.clear(true, true, true);
      draw(hdr);
      this.mat.uniforms.tSrc.value = hdr.texture;
      r.setRenderTarget(ldr);
      r.clear(true, true, true);
      this.quad.render(r);
      r.readRenderTargetPixels(ldr, 0, 0, w, h, px);
    } finally {
      r.setRenderTarget(old.target);
      r.setClearColor(old.color, old.alpha);
      r.autoClear = old.auto;
      hdr.dispose();
      ldr.dispose();
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    const img = g.createImageData(w, h);
    for (let row = 0; row < h; row++) img.data.set(px.subarray((h - 1 - row) * w * 4, (h - row) * w * 4), row * w * 4);
    g.putImageData(img, 0, 0);
    return c;
  }
}

export function initialOf(who: { team: TeamId; index: number }): string {
  return (CONFIG.teams[who.team].members[who.index] ?? CONFIG.teams[who.team].name).slice(0, 1);
}

/** A figure of a family member, as they look right now. */
export function figureOf(state: GameState, m: Pick<Member, 'team' | 'index'>): Figure {
  return new Figure(m.team, state.look(m.team, m.index), initialOf(m));
}

/** Cut out along a white line, like a sticker. */
export function cutOut(photo: HTMLCanvasElement, edge = 6): HTMLCanvasElement {
  const white = copy(photo);
  const w = white.getContext('2d')!;
  w.globalCompositeOperation = 'source-in';
  w.fillStyle = '#fff';
  w.fillRect(0, 0, white.width, white.height);
  const out = document.createElement('canvas');
  out.width = photo.width;
  out.height = photo.height;
  const g = out.getContext('2d')!;
  for (let i = 0; i < 16; i++) g.drawImage(white, Math.cos((i / 8) * Math.PI) * edge, Math.sin((i / 8) * Math.PI) * edge);
  g.drawImage(photo, 0, 0);
  return out;
}

function copy(from: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = from.width;
  c.height = from.height;
  c.getContext('2d')!.drawImage(from, 0, 0);
  return c;
}
