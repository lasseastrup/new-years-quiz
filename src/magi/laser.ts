import * as THREE from 'three';
import type { Show } from '../engine/show.ts';
import { clamp, rand } from '../engine/util.ts';
import { Cat } from '../games/worlds/cat.ts';
import type { Front, Tenant } from './front.ts';
import { EDGE, Glass, WIDE } from './glass.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE RED DOT. The host can point at anything on the TV with it. But every cat
//  knows what a red dot is for, and Misser is a cat: before long she comes
//  climbing up the front of the TV and has to CATCH it.
// ─────────────────────────────────────────────────────────────────────────────

const SIZE = 0.4;
/** How far below the dot she likes to stand, and how far beside it: right behind the paw that's going to hit it. */
const REACH = 3.1;
const BESIDE = 1.55;
const low = () => -EDGE.y - 7;

export class Laser implements Tenant {
  private readonly dot: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly place = new THREE.Vector3();
  private on = false;
  /** Seconds the dot has been there (or has been gone). */
  private t = 0;
  private cat: Cat | null = null;
  private building = false;
  private readonly at = new THREE.Vector2(0, low());
  private here = false;
  private cool = 1;
  private readonly prints: { m: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; t: number }[] = [];
  private print: THREE.CanvasTexture | null = null;
  private walk = 0;

  constructor(
    private readonly show: Show,
    private readonly front: Front,
  ) {
    this.dot = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.7),
      new THREE.ShaderMaterial({
        name: 'LaserDot', transparent: true, depthTest: false, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        uniforms: { uT: { value: 0 } },
        vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy / 0.85; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vQ;
          uniform float uT;
          float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          void main() {
            float r = length(vQ);
            // laser light always looks a little grainy
            float grain = 0.75 + 0.5 * h(floor(vQ * 34.0) + floor(uT * 24.0));
            float glow = pow(max(0.0, 1.0 - r), 3.2) * 0.75 * grain;
            float core = 1.0 - smoothstep(0.1, 0.17, r);
            gl_FragColor = vec4(vec3(1.0, 0.05, 0.08) * (glow + core) + vec3(0.0, 0.75, 0.72) * core * 0.8, 0.0);
          }`,
      }),
    );
    this.dot.renderOrder = 40;
    this.dot.visible = false;
    front.glass.scene.add(this.dot);
    front.tenants.add(this);
  }

  get busy(): boolean {
    return this.on || this.here || this.prints.length > 0;
  }

  point(at: [number, number] | null): void {
    if (!at) {
      if (this.on) this.t = 0;
      this.on = false;
      return;
    }
    if (!this.on) {
      this.t = 0;
      this.show.audio.play('click', { pitch: 1.7, vol: 0.4 });
      void this.fetch();
    }
    this.on = true;
    this.place.copy(Glass.at(at[0], at[1], 0.03));
  }

  /** She's asleep somewhere: it takes a moment. */
  private async fetch(): Promise<void> {
    if (this.cat || this.building) return;
    this.building = true;
    const cat = new Cat();
    cat.root.scale.setScalar(SIZE);
    // the TV is her floor: we see her back
    cat.root.rotation.set(Math.PI / 2, Math.PI, 0);
    cat.root.position.set(0, low(), 0);
    cat.awake = 1;
    cat.bow = 0.72;
    cat.spread(4.1, 7.4);
    await this.front.glass.prepare(cat.root);
    cat.root.visible = false;
    this.front.glass.scene.add(cat.root);
    this.cat = cat;
  }

  /** (The rest happens in the glass: see update.) */
  tick(dt: number): void {
    this.t += dt;
  }

  update(dt: number): void {
    const { audio } = this.show;
    this.dot.visible = this.on;
    this.dot.material.uniforms.uT.value = this.t;
    this.dot.position.set(this.place.x + rand(-0.012, 0.012), this.place.y + rand(-0.012, 0.012), 0.03);
    const cat = this.cat;
    if (cat) {
      if (!this.here && this.on && this.t > 1.1) {
        this.here = true;
        this.at.set(this.place.x + (this.place.x > 0 ? -2.5 : 2.5), low());
        this.cool = 1.6;
        audio.play('meow', { pitch: 1.05 });
      }
      if (this.here) this.hunt(dt, cat);
      cat.root.visible = this.here;
    }
    for (const p of [...this.prints]) {
      p.t += dt;
      p.m.material.opacity = 0.62 * clamp((9 - p.t) / 2);
      if (p.t < 9) continue;
      p.m.removeFromParent();
      p.m.material.dispose();
      this.prints.splice(this.prints.indexOf(p), 1);
    }
  }

  private hunt(dt: number, cat: Cat): void {
    const bored = !this.on && this.t > 3.4;
    // (she stays on the side of the dot where she is, unless it's too near the edge of the TV)
    const side = Math.abs(this.place.x) > WIDE / 2 - 3 ? -Math.sign(this.place.x) : this.at.x < this.place.x ? -1 : 1;
    const to = bored
      ? new THREE.Vector2(this.at.x, low() - 1)
      : new THREE.Vector2(this.place.x + side * BESIDE, Math.max(this.place.y - REACH, -EDGE.y - 2.2));
    const d = to.sub(this.at);
    const far = d.length();
    // (while a paw is in the air she stands still)
    const speed = cat.threat > 0 ? 0 : Math.min(far * 1.9, bored ? 7 : 6.5);
    if (far > 0.01) this.at.addScaledVector(d, (Math.min(far, speed * dt)) / far);
    this.walk += speed * dt;
    cat.root.position.set(this.at.x + Math.sin(this.walk * 3) * 0.07 * Math.min(1, speed), this.at.y, 0);
    cat.root.rotation.z = Math.sin(this.walk * 3) * 0.02 * Math.min(1, speed);
    if (this.on) cat.watch(new THREE.Vector3(this.place.x, this.place.y, 0));
    else {
      // where did it go?
      const s = Math.sin(this.t * 3.1);
      cat.watch(new THREE.Vector3(this.at.x + s * 6, this.at.y + REACH + 1, 0.5));
    }
    cat.update(dt);
    this.cool -= dt;
    if (this.on && this.cool < 0 && far < 1.1) {
      this.cool = rand(1.9, 3.2);
      const spot = new THREE.Vector3(this.place.x, this.place.y, 0);
      void cat.strike(spot, () => this.slap(spot), 0.35);
    }
    if (bored && this.at.y < low() + 0.3) {
      this.here = false;
      this.show.audio.play('meow', { pitch: 0.85, vol: 0.4 });
    }
  }

  private slap(at: THREE.Vector3): void {
    const { audio } = this.show;
    audio.play('slap', { pitch: 0.7 });
    audio.play('thud', { vol: 0.5 });
    this.front.throws.jolt(0.55);
    this.print ??= pawPrint();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: this.print, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }));
    m.position.set(at.x, at.y, 0.006 + this.prints.length * 0.0005);
    m.rotation.z = rand(-0.4, 0.4);
    m.renderOrder = -6;
    this.front.glass.scene.add(m);
    this.prints.push({ m, t: 0 });
    // she has got it! Hasn't she?
    if (this.on && Math.random() < 0.3) audio.play('meow', { pitch: 1.3, vol: 0.5, delay: 0.5 });
  }
}

function pawPrint(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5b4632';
  g.filter = 'blur(1.5px)';
  g.beginPath();
  g.ellipse(128, 166, 56, 44, 0, 0, 7);
  g.ellipse(128, 142, 34, 34, 0, 0, 7);
  g.fill();
  for (const [x, y, r] of [[52, 112, 23], [97, 68, 25], [159, 68, 25], [204, 112, 23]]) {
    g.beginPath();
    g.ellipse(x, y, r, r * 1.25, 0, 0, 7);
    g.fill();
  }
  // a little dry
  g.filter = 'none';
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(0,0,0,${rand(0.1, 0.8)})`;
    g.fillRect(rand(0, 256), rand(0, 256), rand(1, 4), rand(1, 4));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
