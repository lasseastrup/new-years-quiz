import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { enableShadows } from '../engine/gfx/light.ts';
import { FONT_FUN } from '../engine/textures.ts';
import { Bag, ball, cone, cyl, dome, plate, ring, star, turned, type Kind } from '../figures/shapes.ts';
import { canvasTex, stripeTex } from '../games/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Kurt's shop: a market stall in the snow, with a striped awning, a sign with
//  light bulbs, and the goods on the counter. Kurt stands behind it, at
//  (0, 0.5, -1.7) seen from the stall.
//
//  It's built of loose pieces, because one evening a year something comes by
//  that sucks it up into the air.
// ─────────────────────────────────────────────────────────────────────────────

const WIDE = 10.4;
/** How bright the lamp under the awning is. */
const LAMP = 13;
const RED = '#ff2f55';
/** The cloth and the poles: a fun fair on New Year's Eve (red and white would be a stick of Christmas candy). */
const PINK = '#e2308c';
const VIOLET = '#5634c8';
const GOLD = '#ffcb45';
const CREAM = '#fff4e2';

interface Piece {
  root: THREE.Object3D;
  home: THREE.Vector3;
  turn: THREE.Euler;
  /** Flying: velocity, spin, and how long until it lets go. */
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  wait: number;
}

export class Stall {
  readonly root = new THREE.Group();
  readonly light = new THREE.PointLight('#ffca86', LAMP, 16, 1.3);
  private pieces: Piece[] = [];
  private bulbs: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private sign: THREE.MeshStandardMaterial;
  private maps: THREE.Texture[];
  private tags: THREE.MeshStandardMaterial[] = [];
  private eye: THREE.Vector3 | null = null;
  private t = 0;
  private lit = 1;
  private c = new THREE.Color();
  private readonly mats: Record<Kind, THREE.Material>;

  constructor() {
    this.mats = {
      cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide }),
      skin: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 }),
      metal: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.15 }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    };
    this.buildCounter();
    this.buildPosts();
    this.buildAwning();
    [this.sign, this.bulbs] = this.buildSign();
    this.maps = [this.sign.map!, boring()];
    this.buildGoods();
    this.light.position.set(0, 4.9, 3.4);
    this.root.add(this.light);
    enableShadows(this.root);
  }

  private piece(x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    this.root.add(g);
    this.pieces.push({ root: g, home: g.position.clone(), turn: g.rotation.clone(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), wait: 0 });
    return g;
  }
  private build(bag: Bag, into: THREE.Object3D): void {
    for (const m of bag.build((k) => this.mats[k])) into.add(m);
  }

  private buildCounter(): void {
    const g = this.piece(0, 0, 0);
    const wood = (x: number, y: number, z: number, c: THREE.Color) => {
      const n = Math.sin(x * 3.1 + Math.sin(z * 2.3) * 1.2) * 0.5 + Math.sin(x * 17 + z * 5 + y) * 0.25;
      c.set('#9a5a33').lerp(new THREE.Color('#c98048'), 0.5 + n * 0.45);
    };
    const b = new Bag();
    b.add(new RoundedBoxGeometry(WIDE - 0.4, 0.26, 2.3, 4, 0.09), wood, [0, 1.72, 0]);
    // boards in front, in two colours, with a rounded top each
    const n = 14;
    const w = (WIDE - 1) / n;
    for (let i = 0; i < n; i++) b.add(new RoundedBoxGeometry(w - 0.05, 1.62, 0.16, 3, 0.05), i % 2 ? '#1fb8a6' : '#ffc53d', [(i - (n - 1) / 2) * w, 0.83, 0.98]);
    // (nobody can see through between them)
    b.add(new THREE.BoxGeometry(WIDE - 1, 1.56, 0.06), '#0d4a48', [0, 0.83, 0.92]);
    for (const x of [-1, 1]) b.add(new RoundedBoxGeometry(0.2, 1.6, 1.9, 3, 0.05), '#17877a', [x * (WIDE / 2 - 0.5), 0.82, 0]);
    b.add(new RoundedBoxGeometry(WIDE - 0.8, 0.22, 0.12, 3, 0.05), CREAM, [0, 1.36, 1.1]);
    b.add(new RoundedBoxGeometry(WIDE - 0.8, 0.2, 0.12, 3, 0.05), CREAM, [0, 0.24, 1.1]);
    this.build(b, g);
  }

  private buildPosts(): void {
    const map = stripeTex([VIOLET, GOLD], 1, 'd');
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1, 7);
    const mat = new THREE.MeshPhysicalMaterial({ map, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 });
    for (const x of [-1, 1]) {
      const g = this.piece(x * (WIDE / 2 - 0.35), 0, 1.35);
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 5.9, 20, 1).translate(0, 2.95, 0), mat));
      const b = new Bag();
      b.add(ball(0.26, 20, 14), '#ffd23f', [0, 5.98, 0], [0, 0, 0], 1, 'metal').add(cyl(0.3, 0.24, 0.3), '#17877a', [0, 0.15, 0]);
      this.build(b, g);
    }
  }

  private buildAwning(): void {
    const g = this.piece(0, 5.7, 0);
    const pos: number[] = [];
    const col: number[] = [];
    const n = 12;
    const w = WIDE / n;
    const shade = new THREE.Color();
    // the cloth sags a little between the poles
    const at = (x: number, k: number): [number, number, number] => {
      const s = Math.sin(k * Math.PI) * 0.16 + (1 - (x / (WIDE / 2)) ** 2) * 0.1;
      return [x, 1.25 - k * 1.2 - s, -2.1 + k * 4.3];
    };
    const put = (p: [number, number, number], c: THREE.Color, k = 1) => {
      pos.push(...p);
      col.push(c.r * k, c.g * k, c.b * k);
    };
    for (let i = 0; i < n; i++) {
      shade.set(i % 2 ? CREAM : PINK);
      const x0 = -WIDE / 2 + i * w;
      const x1 = x0 + w;
      for (let j = 0; j < 8; j++) {
        const [a, b] = [j / 8, (j + 1) / 8];
        for (const [x, k] of [[x0, a], [x0, b], [x1, b], [x0, a], [x1, b], [x1, a]]) put(at(x, k), shade);
      }
      // the edge hangs down in round tongues
      const mid = (x0 + x1) / 2;
      const y = (x: number) => at(x, 1)[1];
      const z = at(0, 1)[2];
      const flap = (a: number): [number, number, number] => [mid - Math.cos(a) * (w / 2), y(mid) - 0.34 - Math.sin(a) * w * 0.42, z + 0.05 + Math.sin(a) * 0.05];
      for (const [x, d] of [[x0, 0], [x0, 1], [x1, 1], [x0, 0], [x1, 1], [x1, 0]]) put([x, y(x) - d * 0.34, z + d * 0.05], shade, 0.94);
      for (let j = 0; j < 9; j++) {
        put([mid, y(mid) - 0.34, z + 0.05], shade, 0.94);
        put(flap((j / 9) * Math.PI), shade, 0.94);
        put(flap(((j + 1) / 9) * Math.PI), shade, 0.94);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, this.mats.cloth));
    // snow has settled on top
    const b = new Bag();
    for (let i = 0; i < 9; i++) {
      const x = -WIDE / 2 + 0.7 + i * 1.13 + Math.sin(i * 7) * 0.2;
      const k = 0.1 + 0.18 * Math.abs(Math.sin(i * 3.7));
      const [, py, pz] = at(x, k);
      b.add(ball(1, 18, 10), '#f4f8ff', [x, py + 0.02, pz], [0.26, 0, 0], [0.75 + 0.25 * Math.sin(i * 5), 0.17, 0.62]);
    }
    this.build(b, g);
  }

  private buildSign(): [THREE.MeshStandardMaterial, THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>] {
    const g = this.piece(0, 7.5, 0.4);
    g.rotation.x = 0.06;
    this.pieces[this.pieces.length - 1].turn.copy(g.rotation);
    const [w, h] = [6.6, 1.5];
    const b = new Bag();
    b.add(new RoundedBoxGeometry(w, h, 0.26, 5, 0.12), '#5b1fc4', [0, 0, 0], [0, 0, 0], 1, 'skin');
    for (const x of [-2.4, 2.4]) b.add(cyl(0.07, 0.07, 1.2, 12), '#8d93a8', [x, -0.95, -0.1], [0, 0, 0], 1, 'metal');
    this.build(b, g);
    const map = canvasTex(1320, 300, (c, W, H) => {
      const bg = c.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#7a37ff');
      bg.addColorStop(1, '#4314a0');
      c.fillStyle = bg;
      c.fillRect(0, 0, W, H);
      c.font = `700 176px ${FONT_FUN}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.lineWidth = 26;
      c.strokeStyle = '#1b0f3d';
      c.strokeText('KURTS BUTIK', W / 2, H / 2 + 12);
      c.fillStyle = '#ffe14d';
      c.fillText('KURTS BUTIK', W / 2, H / 2 + 12);
    });
    const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.4 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.5, h - 0.42), mat);
    face.position.z = 0.135;
    g.add(face);
    // light bulbs all the way round
    const spots: [number, number][] = [];
    const [bw, bh] = [w - 0.2, h - 0.18];
    for (let i = 0; i < 18; i++) for (const s of [-1, 1]) spots.push([-bw / 2 + (i / 17) * bw, (s * bh) / 2]);
    for (let i = 1; i < 4; i++) for (const s of [-1, 1]) spots.push([(s * bw) / 2, -bh / 2 + (i / 4) * bh]);
    const bulbs = new THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(ball(0.085, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), spots.length);
    spots.forEach(([x, y], i) => {
      bulbs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, y, 0.16));
      bulbs.setColorAt(i, new THREE.Color('#ffffff'));
    });
    bulbs.userData.noShadow = true;
    g.add(bulbs);
    return [mat, bulbs];
  }

  /** What's for sale: a rocket, a golden hat, a snow globe and a big bottle. */
  private buildGoods(): void {
    const top = 1.86;
    const tag = (g: THREE.Object3D, price: string, x: number) => {
      const draw = (font: string, ink: string, bg: string) => canvasTex(200, 110, (c, W, H) => {
        c.fillStyle = bg;
        c.fillRect(0, 0, W, H);
        c.font = `700 74px ${font}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = ink;
        c.fillText(price, W / 2, H / 2 + 5);
      });
      const m = new THREE.MeshStandardMaterial({ map: draw(FONT_FUN, '#d61a4a', '#fff8d8'), roughness: 0.6 });
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.03), m);
      card.position.set(x, 0.17, 0.72);
      card.rotation.x = -0.28;
      g.add(card);
      this.tags.push(m);
    };
    const at = (x: number, z = 0): THREE.Group => this.piece(x, top, z);

    // rocket
    let g = at(-4.05, -0.15);
    let b = new Bag();
    b.add(turned([[0, 0.28], [0.26, 0.3], [0.36, 0.75], [0.34, 1.25], [0.2, 1.75], [0, 2.02]], 30), (_x, y, _z, c) => void c.set(y > 1.5 ? RED : y > 0.42 ? '#f7f9ff' : '#8d93a8'), [0, 0, 0], [0, 0, 0], 1, 'skin');
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      b.add(plate((s) => void s.moveTo(0, 0.95).lineTo(0.42, 0.2).lineTo(0.42, 0).lineTo(0, 0.34), 0.07), RED, [Math.sin(a) * 0.24, 0, Math.cos(a) * 0.24], [0, a - Math.PI / 2, 0], 1, 'skin');
    }
    b.add(ball(0.13), '#39c7ff', [0, 1.2, 0.3], [0, 0, 0], [1, 1, 0.5], 'skin').add(ring(0.15, 0.035), '#ffd23f', [0, 1.2, 0.33], [0, 0, 0], 1, 'metal');
    this.build(b, g);
    tag(g, '1000', 0.1);

    // golden hat
    g = at(-2.75, 0.1);
    b = new Bag();
    b.add(cyl(0.62, 0.62, 0.07, 36), '#ffcf3a', [0, 0.05, 0], [0, 0, 0], 1, 'metal').add(turned([[0.38, 0.05], [0.36, 0.4], [0.42, 0.86], [0.4, 0.9], [0, 0.9]], 36), '#ffcf3a', [0, 0, 0], [0, 0, 0], 1, 'metal').add(cyl(0.4, 0.39, 0.16, 36, true), '#d6204c', [0, 0.2, 0], [0, 0, 0], 1.02);
    this.build(b, g);
    tag(g, '100', 0);

    // snow globe with a snowman
    g = at(2.6, 0.05);
    b = new Bag();
    b.add(turned([[0.52, 0], [0.55, 0.1], [0.44, 0.26], [0.4, 0.3]], 32), '#7b4a2b', [0, 0, 0], [0, 0, 0], 1, 'skin');
    b.add(dome(0.44, 1.2), '#f4f8ff', [0, 0.18, 0]).add(ball(0.17), '#ffffff', [0, 0.72, 0]).add(ball(0.12), '#ffffff', [0, 0.96, 0]).add(cone(0.03, 0.14, 8), '#ff8a1f', [0, 0.96, 0.15], [Math.PI / 2, 0, 0]).add(cyl(0.1, 0.1, 0.12), '#26262e', [0, 1.1, 0]);
    this.build(b, g);
    const glass = new THREE.Mesh(ball(0.55, 32, 22), new THREE.MeshPhysicalMaterial({ color: '#dff4ff', roughness: 0.04, transparent: true, opacity: 0.22, clearcoat: 1, clearcoatRoughness: 0.03 }));
    glass.position.y = 0.76;
    glass.userData.noShadow = true;
    g.add(glass);
    tag(g, '500', 0);

    // a big bottle for twelve o'clock
    g = at(4.0, -0.1);
    b = new Bag();
    b.add(turned([[0, 0], [0.34, 0.01], [0.38, 0.06], [0.38, 0.92], [0.33, 1.14], [0.16, 1.42], [0.14, 1.72], [0.19, 1.75], [0.19, 1.88], [0.12, 1.96], [0, 1.98]], 36), (_x, y, _z, c) => void c.set(y > 1.3 ? '#ffcf3a' : '#1f7a4d'), [0, 0, 0], [0, 0, 0], 1, 'skin');
    b.add(cyl(0.39, 0.39, 0.46, 36, true), CREAM, [0, 0.52, 0], [0, 0, 0], 1.01);
    b.add(plate((s) => star(s, 0.15, 0.5), 0.02), '#ffb52e', [0, 0.52, 0.4], [0, 0, 0], 1, 'metal');
    this.build(b, g);
    tag(g, '750', 0.1);

    // little things on strings under the awning: paper lanterns and stars (glass balls belong to another feast)
    const paper = turned(
      Array.from({ length: 25 }, (_, i): [number, number] => {
        const a = (i / 24) * Math.PI;
        return [Math.max(0.09, Math.sin(a) * 0.3 * (1 - 0.07 * Math.abs(Math.sin((i * Math.PI) / 4)))), -Math.cos(a) * 0.25];
      }),
      28,
    );
    b = new Bag();
    g = this.piece(0, 5.3, 1.5);
    for (const [i, x] of [-3.9, -2.6, 2.6, 3.9].entries()) {
      b.add(cyl(0.012, 0.012, 0.62, 6), '#d8dbe6', [x, -0.32, 0]);
      if (i % 2) b.add(plate((s) => star(s, 0.3, 0.5), 0.1), '#ffd23f', [x, -0.86, 0], [0, 0.3, 0.1], 1, 'metal');
      else {
        b.add(paper.clone(), i ? '#ff5fa8' : '#27c4b4', [x, -0.86, 0]);
        for (const y of [-0.62, -1.1]) b.add(cyl(0.1, 0.1, 0.05, 16), '#ffd23f', [x, y, 0], [0, 0, 0], 1, 'metal');
        b.add(cone(0.045, 0.24, 10), '#ffd23f', [x, -1.22, 0]);
      }
    }
    paper.dispose();
    this.build(b, g);
  }

  /** The fun has gone: the sign is in Arial now. */
  bore(): void {
    this.sign.map = this.sign.emissiveMap = this.maps[1];
    this.sign.emissiveIntensity = 0.3;
    this.lit = 0;
  }

  /** Everything is sucked up into the air, towards `eye`. Piece by piece, over `seconds`. */
  blow(eye: THREE.Vector3, seconds: number): void {
    this.eye = eye.clone();
    // the light stuff first, the counter last
    const last = this.pieces[0];
    this.pieces.forEach((p, i) => {
      p.wait = p === last ? seconds : ((this.pieces.length - i) / this.pieces.length) * seconds * 0.8 + Math.random() * 0.25;
      p.vel.set((Math.random() - 0.5) * 5, 5 + Math.random() * 5, -2);
      p.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(7);
    });
  }

  update(dt: number): void {
    this.t += dt;
    const n = this.bulbs.count;
    for (let i = 0; i < n; i++) {
      const on = (Math.floor(this.t * 5) + i) % 3 === 0 ? 1 : 0.28;
      this.bulbs.setColorAt(i, this.c.set(i % 2 ? '#ffd76a' : '#ffffff').multiplyScalar(this.lit ? on * 2.4 : 0.5));
    }
    this.bulbs.instanceColor!.needsUpdate = true;
    this.light.intensity += ((this.lit ? LAMP : 0) - this.light.intensity) * Math.min(1, dt * 3);
    if (!this.eye) return;
    for (const p of this.pieces) {
      p.wait -= dt;
      const r = p.root;
      if (p.wait > 0) {
        // it rattles before it lets go
        const k = Math.max(0, 1 - p.wait / 1.2) * 0.05;
        r.rotation.set(p.turn.x + Math.sin(this.t * 47 + p.home.x) * k, p.turn.y, p.turn.z + Math.sin(this.t * 41 + p.home.y) * k);
        continue;
      }
      const to = this.c3.copy(this.eye).sub(this.root.position).sub(r.position);
      const d = to.length();
      if (d < 5 || r.scale.x < 0.05) {
        r.visible = false;
        continue;
      }
      to.divideScalar(d);
      p.vel.addScaledVector(to, 42 * dt);
      p.vel.x += Math.sin(this.t * 3 + p.home.x) * 26 * dt;
      p.vel.multiplyScalar(Math.exp(-dt * 0.7));
      r.position.addScaledVector(p.vel, dt);
      r.rotation.x += p.spin.x * dt;
      r.rotation.y += p.spin.y * dt;
      r.rotation.z += p.spin.z * dt;
    }
  }
  private c3 = new THREE.Vector3();
}

/** The sign as it would have looked in 2023. */
function boring(): THREE.Texture {
  return canvasTex(1320, 300, (c, W, H) => {
    c.fillStyle = '#212121';
    c.fillRect(0, 0, W, H);
    c.font = '400 150px Arial, Helvetica, "Liberation Sans", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillText('BUTIK', W / 2, H / 2 + 8);
  });
}
