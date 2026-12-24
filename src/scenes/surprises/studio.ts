import * as THREE from 'three';
import { SunShadow, enableShadows, skyEnvironment } from '../../engine/gfx/light.ts';
import { FONT_FUN, disposeObject } from '../../engine/textures.ts';
import { Bag, ball, cone, cyl, ring, turned, type Kind } from '../../figures/shapes.ts';
import { ArcadeView } from '../../games/arcade/view.ts';
import { canvasTex, merge } from '../../games/kit.ts';
import { Particles } from '../../games/race/fx.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A television studio for Kurt's adverts: a wall that bends into the floor and
//  can change its colour, sunbeams turning on it, a turntable with bulbs for
//  what's being sold – and what's being sold.
//
//  Units: the floor is y = 0, the turntable stands in the middle, the wall is
//  at z = −9 and the camera looks from +z.
// ─────────────────────────────────────────────────────────────────────────────

const WALL = 9;

export class AdStudio {
  readonly view: ArcadeView;
  readonly scene: THREE.Scene;
  readonly table = new THREE.Group();
  /** Goes round with the turntable. */
  readonly plate = new THREE.Group();
  readonly glow = new Particles(260, 'glow', 1, 40);
  readonly bits = new Particles(260, 'confetti', 1, 40);
  readonly smoke = new Particles(260, 'soft', 0.85, 340);
  /** How fast the turntable goes round (radians a second). */
  spin = 0.6;
  private readonly wall: THREE.MeshStandardMaterial;
  private readonly beams = { uA: { value: new THREE.Color() }, uK: { value: 0 }, uTurn: { value: 0 } };
  private readonly bulbs: THREE.InstancedMesh;
  private readonly env: { texture: THREE.Texture; dispose(): void };
  private readonly shadow: SunShadow;
  private t = 0;
  private col = new THREE.Color();

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const view = (this.view = new ArcadeView(renderer, 1));
    const scene = (this.scene = view.scene);
    view.pipe.clearColor.set('#ff6aa8');
    view.pipe.bloom.strict = 1;
    view.pipe.setBloom([0.3, 0.5, 1.7]);
    view.pipe.setGrade({ saturation: 1.2, contrast: 0.16, vignette: 0.24 });
    view.exposure = 0.86;
    this.env = skyEnvironment(renderer, {
      top: '#dfe8ff',
      horizon: '#ffe6f0',
      ground: '#c58aa0',
      lamps: [
        { dir: [-0.7, 0.7, 0.6], color: '#ffffff', strength: 9, size: 0.35 },
        { dir: [0.9, 0.5, 0.35], color: '#fff2dc', strength: 7, size: 0.3 },
        { dir: [0, 0.4, 1], color: '#ffffff', strength: 2, size: 0.6 },
      ],
    });
    scene.environment = this.env.texture;
    scene.environmentIntensity = 0.34;
    scene.add(new THREE.HemisphereLight('#ffffff', '#c98aa8', 0.42));
    const sun = new THREE.DirectionalLight('#fff4e4', 2.6);
    scene.add(sun, sun.target);
    this.shadow = new SunShadow(sun, new THREE.Vector3(-0.55, 0.9, 0.75), { range: 9, softness: 5, strength: 0.72, depth: 40 });
    this.shadow.focus(new THREE.Vector3(0, 1.5, 0));

    // the wall and the floor are one piece
    const g = new THREE.PlaneGeometry(70, 46, 1, 60);
    const p = g.attributes.position as THREE.BufferAttribute;
    const R = 6;
    for (let i = 0; i < p.count; i++) {
      let s = 23 - p.getY(i); // 0 = the front edge … how far along the cloth
      s = 46 - s;
      const flat = 18 + WALL - R;
      const arc = (Math.PI / 2) * R;
      let y = 0;
      let z = 0;
      if (s < flat) z = 18 - s;
      else if (s < flat + arc) {
        const a = (s - flat) / R;
        z = -WALL + R - Math.sin(a) * R;
        y = R - Math.cos(a) * R;
      } else {
        z = -WALL;
        y = R + (s - flat - arc);
      }
      p.setXYZ(i, p.getX(i), y, z);
    }
    g.computeVertexNormals();
    this.wall = new THREE.MeshStandardMaterial({ color: '#ff6aa8', roughness: 0.7, side: THREE.DoubleSide });
    this.wall.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.beams);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vPos = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n varying vec3 vPos;\n uniform vec3 uA;\n uniform float uK;\n uniform float uTurn;')
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          {
            // sunbeams on the wall, from behind what's being sold
            vec2 q = vec2(vPos.x, vPos.y - 3.4);
            float a = atan(q.x, q.y) / 6.2831853 * 18.0 + uTurn;
            float w = max(fwidth(a), 1e-4);
            float saw = abs(fract(a) - 0.5) * 2.0;
            float beam = smoothstep(0.5 - w, 0.5 + w, saw);
            float r = length(q);
            // (where all the beams meet they'd only be a mess)
            diffuseColor.rgb = mix(diffuseColor.rgb, uA, beam * uK * smoothstep(1.2, 3.2, vPos.y) * smoothstep(0.3, 2.0, r));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.35 * exp(-r * r * 0.03) * smoothstep(0.0, 3.0, vPos.y));
          }`,
        );
    };
    const cloth = new THREE.Mesh(g, this.wall);
    cloth.receiveShadow = true;
    scene.add(cloth);

    // the turntable
    const white = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15 });
    const gold = new THREE.MeshStandardMaterial({ color: '#ffcf4a', roughness: 0.25, metalness: 0.9 });
    const side = new THREE.Mesh(cyl(2.05, 1.95, 0.42, 64), white);
    side.position.y = 0.21;
    const rim = new THREE.Mesh(merge(ring(2.0, 0.06, 80, 12).rotateX(Math.PI / 2).translate(0, 0.42, 0), ring(2.08, 0.07, 80, 12).rotateX(Math.PI / 2).translate(0, 0.05, 0)), gold);
    this.bulbs = new THREE.InstancedMesh(ball(0.085, 14, 10), new THREE.MeshBasicMaterial(), 28);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      m.makeTranslation(Math.sin(a) * 2.07, 0.23, Math.cos(a) * 2.07);
      this.bulbs.setMatrixAt(i, m);
      this.bulbs.setColorAt(i, new THREE.Color('#ffffff'));
    }
    this.plate.position.y = 0.42;
    this.table.add(side, rim, this.bulbs, this.plate);
    scene.add(this.table);
    this.smoke.floor = 0;
    scene.add(this.smoke.points, this.glow.points, this.bits.points);
  }

  /** The colour of the wall, and of the sunbeams on it (none = a plain wall). */
  paint(wall: string, beam?: string): void {
    this.wall.color.set(wall);
    this.view.pipe.clearColor.set(wall);
    this.beams.uK.value = beam ? 1 : 0;
    if (beam) this.beams.uA.value.set(beam);
  }

  shadows(): void {
    enableShadows(this.table);
  }

  update(dt: number): void {
    this.t += dt;
    this.plate.rotation.y += this.spin * dt;
    this.beams.uTurn.value = this.t * 0.55;
    for (let i = 0; i < 28; i++) {
      const on = (i + Math.floor(this.t * 5)) % 3 === 0;
      this.bulbs.setColorAt(i, on ? this.col.setRGB(3.4, 2.7, 1.3) : this.col.setRGB(0.62, 0.42, 0.2));
    }
    this.bulbs.instanceColor!.needsUpdate = true;
    const c = this.view.cam;
    for (const p of [this.glow, this.bits, this.smoke]) {
      p.setScale(this.renderer.domElement.height, c.fov);
      p.update(dt);
    }
  }

  dispose(): void {
    this.shadow.dispose();
    this.env.dispose();
    this.bulbs.dispose();
    this.scene.environment = null;
    for (const o of [...this.scene.children]) {
      disposeObject(o);
      o.removeFromParent();
    }
    this.view.dispose();
  }
}

// ───────────────────────────── what's being sold ─────────────────────────────

const mats = (extra: Partial<Record<Kind, THREE.Material>> = {}) => {
  const made = new Map<Kind, THREE.Material>();
  return (k: Kind): THREE.Material => {
    let m = extra[k] ?? made.get(k);
    if (!m) {
      m = k === 'metal'
        ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.92, roughness: 0.24 })
        : new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.25 });
      made.set(k, m);
    }
    return m;
  };
};

function berry(g: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(r, r);
  g.fillStyle = '#ff2f4f';
  g.beginPath();
  g.moveTo(0, 1.15);
  g.bezierCurveTo(-1.35, 0.35, -1.1, -0.95, 0, -0.62);
  g.bezierCurveTo(1.1, -0.95, 1.35, 0.35, 0, 1.15);
  g.fill();
  g.fillStyle = '#ffe08a';
  for (const [a, b] of [[-0.45, -0.2], [0.1, -0.25], [0.55, -0.1], [-0.2, 0.2], [0.35, 0.3], [0, 0.65], [-0.55, 0.18]]) {
    g.beginPath();
    g.ellipse(a, b, 0.06, 0.1, 0, 0, 7);
    g.fill();
  }
  g.fillStyle = '#2fae4e';
  for (let i = 0; i < 5; i++) {
    g.save();
    g.translate(0, -0.66);
    g.rotate(-1.2 + i * 0.6);
    g.beginPath();
    g.ellipse(0, -0.2, 0.15, 0.36, 0, 0, 7);
    g.fill();
    g.restore();
  }
  g.restore();
}

/** The label goes all the way round, so the name is on it twice. */
function label(name: string[], small: string): THREE.CanvasTexture {
  return canvasTex(2048, 1024, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#ff4f9a');
    sky.addColorStop(0.55, '#ff86b9');
    sky.addColorStop(1, '#ffe3ee');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    for (const half of [0, 1]) {
      const x = w * (0.25 + half * 0.5);
      g.fillStyle = 'rgba(255,255,255,.16)';
      for (let i = 0; i < 16; i++) {
        g.beginPath();
        g.moveTo(x, 390);
        g.arc(x, 390, 760, (i / 16) * Math.PI * 2, ((i + 0.5) / 16) * Math.PI * 2);
        g.fill();
      }
      berry(g, x - 360, 800, 88, -0.35);
      berry(g, x + 365, 820, 78, 0.4);
      berry(g, x - 250, 900, 58, 0.2);
      berry(g, x + 255, 915, 54, -0.3);
      // a face that has gone very quiet: a dummy where the mouth was
      g.fillStyle = '#ffd9b8';
      g.beginPath();
      g.arc(x, 800, 128, 0, 7);
      g.fill();
      g.strokeStyle = '#3a2230';
      g.lineWidth = 11;
      g.lineCap = 'round';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(x + s * 48, 780, 21, Math.PI * 1.1, Math.PI * 1.9);
        g.stroke();
      }
      g.fillStyle = '#36c6ff';
      g.beginPath();
      g.ellipse(x, 848, 44, 27, 0, 0, 7);
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 9;
      g.beginPath();
      g.arc(x, 872, 22, 0, 7);
      g.stroke();
      g.textAlign = 'center';
      g.lineJoin = 'round';
      const word = (t: string, y: number, size: number, fill: string, edge: string, width: number) => {
        g.font = `700 ${size}px ${FONT_FUN}`;
        g.strokeStyle = edge;
        g.lineWidth = width;
        g.strokeText(t, x, y);
        g.fillStyle = fill;
        g.fillText(t, x, y);
      };
      word(name[0], 260, 214, '#ffffff', '#b3125f', 40);
      word(name[1], 470, 262, '#ffe14d', '#b3125f', 44);
      word(small, 610, 74, '#b3125f', 'rgba(255,255,255,.95)', 24);
    }
  });
}

/** A spray can, 3.3 tall, standing on y = 0. */
export function sprayCan(name: string[], small: string): THREE.Group {
  const g = new THREE.Group();
  const bag = new Bag();
  bag.add(turned([[0.0, 0.02], [0.66, 0.02], [0.74, 0.08], [0.74, 0.16], [0.7, 0.2]], 56), '#e9edf6', [0, 0, 0], [0, 0, 0], 1, 'metal');
  bag.add(turned([[0.7, 2.4], [0.74, 2.44], [0.74, 2.5], [0.68, 2.56], [0.5, 2.72], [0.4, 2.76], [0.38, 2.82], [0.3, 2.84]], 56), '#e9edf6', [0, 0, 0], [0, 0, 0], 1, 'metal');
  bag.add(turned([[0.3, 2.82], [0.36, 2.86], [0.36, 3.06], [0.3, 3.12], [0, 3.12]], 40), '#ffffff');
  bag.add(turned([[0.17, 3.1], [0.17, 3.24], [0.14, 3.3], [0, 3.31]], 28), '#ff4f9a');
  bag.add(cyl(0.035, 0.035, 0.05, 12), '#4b2338', [0, 3.2, 0.17], [Math.PI / 2, 0, 0]);
  g.add(...bag.build(mats()));
  const wrap = new THREE.Mesh(
    cyl(0.71, 0.71, 2.22, 72, true).rotateY(Math.PI / 2).translate(0, 1.3, 0),
    new THREE.MeshPhysicalMaterial({ map: label(name, small), roughness: 0.32, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.12 }),
  );
  g.add(wrap);
  return g;
}

/** A strawberry of the size of a fist, 1 tall. */
export function strawberry(): THREE.Group {
  const g = new THREE.Group();
  const bag = new Bag();
  const red = new THREE.Color('#ff2646');
  const pale = new THREE.Color('#ff7a6a');
  bag.add(turned([[0, -0.52], [0.13, -0.47], [0.3, -0.24], [0.41, 0.04], [0.41, 0.24], [0.3, 0.38], [0.1, 0.4], [0, 0.38]], 36), (_x, y, _z, o) => void o.copy(red).lerp(pale, Math.max(0, y - 0.18) * 1.6));
  for (let i = 0; i < 46; i++) {
    const y = -0.4 + ((i + 0.5) / 46) * 0.66;
    const r = y < -0.24 ? 0.13 + (y + 0.47) * 0.74 : y < 0.04 ? 0.3 + (y + 0.24) * 0.4 : 0.41;
    const a = i * 2.39996;
    bag.add(ball(0.026, 8, 6), '#ffe08a', [Math.sin(a) * r, y, Math.cos(a) * r], [0, a, 0], [0.7, 1.3, 0.6]);
  }
  for (let i = 0; i < 7; i++) bag.add(cone(0.1, 0.36, 5), '#2fae4e', [Math.sin(i * 0.9) * 0.16, 0.42, Math.cos(i * 0.9) * 0.16], [Math.cos(i * 0.9) * 1.25, 0, -Math.sin(i * 0.9) * 1.25], [1, 1, 0.4]);
  bag.add(cyl(0.03, 0.045, 0.2, 8), '#2fae4e', [0, 0.5, 0], [0.2, 0, 0.1]);
  g.add(...bag.build(mats()));
  return g;
}

/** A lollipop, 2.4 tall. */
export function lollipop(a: string, b: string): THREE.Group {
  const g = new THREE.Group();
  const swirl = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = a;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = b;
    c.lineWidth = 34;
    for (const s of [0, Math.PI]) {
      c.beginPath();
      for (let i = 0; i <= 130; i++) {
        const q = i / 13;
        const r = 4 + q * 27;
        const x = w / 2 + Math.cos(q + s) * r;
        const y = h / 2 + Math.sin(q + s) * r;
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.stroke();
    }
  });
  const sugar = new THREE.MeshPhysicalMaterial({ map: swirl, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 });
  const edge = new THREE.MeshPhysicalMaterial({ color: a, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 });
  const disc = new THREE.Mesh(cyl(0.6, 0.6, 0.2, 56).rotateX(Math.PI / 2), [edge, sugar, sugar]);
  const rim = new THREE.Mesh(ring(0.6, 0.1, 56, 14), edge);
  const head = new THREE.Group();
  head.add(disc, rim);
  head.position.y = 1.75;
  const stick = new THREE.Mesh(cyl(0.05, 0.05, 1.3, 12), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }));
  stick.position.y = 0.6;
  g.add(head, stick);
  return g;
}

/** A dummy for a grown-up (its back is at z = 0). */
export function dummy(): THREE.Group {
  const g = new THREE.Group();
  const bag = new Bag();
  bag.add(ball(0.2, 28, 18), '#36c6ff', [0, 0, 0.03], [0, 0, 0], [1.15, 0.74, 0.3]);
  bag.add(ball(0.085, 18, 12), '#ffffff', [0, 0, 0.09], [0, 0, 0], [1, 1, 0.7]);
  bag.add(ring(0.1, 0.025, 28, 10), '#ffe14d', [0, -0.07, 0.14], [0.35, 0, 0]);
  g.add(...bag.build(mats()));
  return g;
}
