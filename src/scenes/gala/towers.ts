import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { KAARING_TEKST as T } from '../../content/kaaring.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { formatPoints } from '../../engine/util.ts';
import { ball, cyl, ring } from '../../figures/shapes.ts';
import { bulbs, string } from '../../games/final/bulbs.ts';
import { canvasTex } from '../../games/kit.ts';
import { box, Build, type Mats } from '../../games/worlds/kit.ts';
import { disc, FLOOR } from './set.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE TOWERS. Each team stands on one, and what they've won during the evening
//  pushes it up from below, one block for each part of the show. What they've
//  bought pulls it down again.
//
//  A tower is one long column that comes up through the floor: the first block
//  is the uppermost, and a new one is put on at the bottom, where nobody sees it.
// ─────────────────────────────────────────────────────────────────────────────

export const TOWER = { x: 12.6, z: -4.2, r: 2.75, deck: 3.35, low: 0.55 } as const;
const PI = Math.PI;
const GOLD = '#ffc04a';

interface Block {
  root: THREE.Group;
  side: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>;
  /** From how far below the top it goes, and how long it is (now, and when it was new). */
  from: number;
  long: number;
  whole: number;
}

export class Tower {
  readonly root = new THREE.Group();
  /** Whoever stands on this goes up with it. */
  readonly deck = new THREE.Group();
  /** How high the top is above the stage. */
  height: number = TOWER.low;
  private readonly column = new THREE.Group();
  private blocks: Block[] = [];
  /** How long the column is altogether. */
  private long: number = TOWER.low;
  private wobble = 0;
  private t = 0;
  readonly side: 1 | -1;

  constructor(mats: Mats, readonly team: TeamId) {
    this.side = team === 'kids' ? -1 : 1;
    const color = CONFIG.teams[team].color;
    const gloss = mats.get('gloss');
    const gold = mats.get('gold');
    const dark = new THREE.Color(color).multiplyScalar(0.42).getStyle();

    // the collar it comes up through
    const c = new Build();
    c.add(gloss, disc(4.0, 0.34, TOWER.r + 0.12, 0.06), (x, y, z, o) => o.set(y > 0.3 && Math.floor((Math.atan2(x, z) / PI) * 14 + 40) % 2 ? '#fff6e6' : color));
    c.add(gold, ring(TOWER.r + 0.16, 0.07, 80, 8), GOLD, [0, 0.34, 0], [PI / 2, 0, 0]);
    c.into(this.root);
    const around: THREE.Vector3Tuple[] = [];
    for (let i = 0; i <= 40; i++) around.push([Math.sin((i / 40) * PI * 2) * 4.02, 0.16, Math.cos((i / 40) * PI * 2) * 4.02]);
    this.root.add(bulbs(string(around, 0.55), 0.09));

    // the deck: a rail at the back, and a sign in front so nobody can be in doubt
    const d = new Build();
    d.add(gloss, disc(TOWER.deck, 0.34, 0, 0.07), (x, y, z, o) => o.set(y > 0.28 && Math.hypot(x, z) < TOWER.deck - 0.4 ? dark : color), [0, -0.34, 0]);
    d.add(gold, ring(TOWER.deck - 0.02, 0.07, 90, 8), GOLD, [0, -0.02, 0], [PI / 2, 0, 0]);
    const posts = 7;
    for (let i = 0; i < posts; i++) {
      const a = PI * 0.62 + (i / (posts - 1)) * PI * 0.76;
      const [x, z] = [Math.sin(a) * 3.12, Math.cos(a) * 3.12];
      d.add(gold, cyl(0.06, 0.05, 1.15, 10), GOLD, [x, 0.55, z]);
      d.add(gold, ball(0.12, 14, 10), GOLD, [x, 1.18, z]);
    }
    d.add(mats.get('cloth', 0.7), new THREE.TorusGeometry(3.12, 0.07, 8, 50, PI * 0.76).rotateX(PI / 2).rotateY(-PI * 0.12), color, [0, 1.0, 0], [0, PI, 0]);
    d.into(this.deck);
    const rim: THREE.Vector3Tuple[] = [];
    for (let i = 0; i <= 40; i++) rim.push([Math.sin((i / 40) * PI * 2) * (TOWER.deck + 0.02), -0.17, Math.cos((i / 40) * PI * 2) * (TOWER.deck + 0.02)]);
    this.deck.add(bulbs(string(rim, 0.5), 0.085));
    const sign = canvasTex(768, 168, (g, w, h) => {
      g.fillStyle = color;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#fff6e6';
      g.lineWidth = 12;
      g.strokeRect(12, 12, w - 24, h - 24);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ffffff';
      const name = CONFIG.teams[team].name.toUpperCase();
      let z = 104;
      do g.font = `700 ${z}px ${FONT_FUN}`;
      while (g.measureText(name).width > w - 90 && (z -= 4) > 30);
      // (in the middle, also when there's an Å with a ring on top)
      const m = g.measureText(name);
      g.fillText(name, w / 2, h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    });
    const plaque = new THREE.Mesh(box(4.3, 0.94, 0.16, 0.07), new THREE.MeshStandardMaterial({ color, roughness: 0.4 }));
    plaque.position.set(0, -0.42, TOWER.deck + 0.02);
    const text = new THREE.Mesh(new THREE.PlaneGeometry(4.16, 0.91), new THREE.MeshStandardMaterial({ map: sign, emissiveMap: sign, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.5 }));
    text.position.set(0, -0.42, TOWER.deck + 0.115);
    text.userData.noShadow = true;
    this.deck.add(plaque, text);

    // under the deck there's always a bit of a plain foot
    const f = new Build();
    f.add(gloss, cyl(TOWER.r, TOWER.r, TOWER.low, 60, true), dark, [0, -TOWER.low / 2, 0]);
    f.into(this.column);
    this.column.add(this.deck);
    this.root.add(this.column);
    this.root.position.set(this.side * TOWER.x, FLOOR, TOWER.z);
    this.place();
  }

  /** Where number `i` of `n` stands on the deck. */
  spot(i: number, n: number): THREE.Vector3 {
    const gap = n > 3 ? 1.38 : 1.75;
    const k = i - (n - 1) / 2;
    // (with room in the middle, if there's an even number of them: something will be standing there)
    const x = k * gap + (n % 2 ? 0 : Math.sign(k) * 0.28);
    return new THREE.Vector3(x, 0, 1.15 - Math.abs(x) * 0.28);
  }

  /** A block for a part of the evening: `units` high. It's put on below the floor, so one has to raise the tower to see it. */
  add(id: string, points: number, units: number): void {
    const [name, icon] = T.parts[id] ?? T.parts.other;
    const n = this.blocks.length;
    const base = new THREE.Color(CONFIG.teams[this.team].color);
    const tex = canvasTex(1024, Math.round(THREE.MathUtils.clamp(units * 112, 96, 1024)), (g, w, h) => {
      const c0 = base.clone().lerp(new THREE.Color(n % 2 ? '#ffffff' : '#000000'), n % 2 ? 0.16 : 0.1);
      const c1 = c0.clone().multiplyScalar(0.62);
      const fill = g.createLinearGradient(0, 0, 0, h);
      fill.addColorStop(0, c0.getStyle());
      fill.addColorStop(1, c1.getStyle());
      g.fillStyle = fill;
      g.fillRect(0, 0, w, h);
      // every part has its own wallpaper
      g.fillStyle = 'rgba(255,255,255,.1)';
      const step = 64;
      for (let y = -1; y < h / step + 1; y++) {
        for (let x = 0; x < w / step + 1; x++) {
          const [px, py] = [x * step + (y % 2 ? step / 2 : 0), y * step + 20];
          g.beginPath();
          if (n % 3 === 0) g.arc(px, py, 13, 0, 7);
          else if (n % 3 === 1) g.rect(px - 11, py - 11, 22, 22);
          else {
            g.moveTo(px, py - 17);
            g.lineTo(px + 17, py + 13);
            g.lineTo(px - 17, py + 13);
          }
          g.fill();
        }
      }
      // what it was, and what it gave. (Two lines if there's room for them.)
      const sum = `${points > 0 ? '+' : ''}${formatPoints(points)}`;
      const two = h > 210;
      const lines = two ? [`${icon} ${name}`, sum] : [`${icon} ${name}  ${sum}`];
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      lines.forEach((text, i) => {
        let z = two ? (i ? 118 : 74) : Math.min(76, h * 0.62);
        do g.font = `700 ${z}px ${FONT_FUN}`;
        while (g.measureText(text).width > w * 0.5 && (z -= 3) > 20);
        const y = two ? 78 + i * 104 : h / 2 + 4;
        g.lineWidth = z * 0.2;
        g.strokeStyle = 'rgba(20,10,50,.75)';
        g.strokeText(text, w / 2, y);
        g.fillStyle = i ? '#ffe14d' : '#ffffff';
        g.fillText(text, w / 2, y);
      });
    });
    const geo = new THREE.CylinderGeometry(TOWER.r, TOWER.r, 1, 72, 1, true);
    // the picture is on the half that turns towards the viewers (and once more behind)
    const [p, uv] = [geo.attributes.position, geo.attributes.uv];
    for (let i = 0; i < p.count; i++) {
      const u = (i % 73) / 72; // 0 = straight at the viewers, all the way round
      const a = u > 0.5 ? u - 1 : u;
      uv.setX(i, 0.5 + a * 2);
    }
    const side = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.16, roughness: 0.42, metalness: 0.05 }));
    side.castShadow = side.receiveShadow = true;
    const root = new THREE.Group();
    const trim = new THREE.Mesh(ring(TOWER.r + 0.02, 0.08, 72, 8).rotateX(PI / 2), this.trims());
    trim.castShadow = true;
    root.add(side, trim);
    const block: Block = { root, side, from: this.long, long: units, whole: units };
    this.blocks.push(block);
    this.long += units;
    this.lay(block);
    this.column.add(root);
  }
  private trim: THREE.MeshStandardMaterial | null = null;
  private trims(): THREE.Material {
    return (this.trim ??= new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.9, roughness: 0.28, envMapIntensity: 1.6 }));
  }

  private lay(b: Block): void {
    b.root.position.y = -b.from;
    b.side.scale.y = b.long;
    b.side.position.y = -b.long / 2;
    b.root.visible = b.long > 0.01;
    // (what's left of the picture stays as it was)
    const uv = b.side.geometry.attributes.uv;
    for (let i = 73; i < uv.count; i++) uv.setY(i, 1 - b.long / b.whole);
    uv.needsUpdate = true;
  }

  /** A piece of the column is taken away at the bottom (it has to be under the floor by then). */
  cut(units: number): void {
    let left = Math.min(units, this.long - TOWER.low);
    for (let i = this.blocks.length - 1; i >= 0 && left > 0; i--) {
      const b = this.blocks[i];
      const k = Math.min(left, b.long);
      b.long -= k;
      this.long -= k;
      left -= k;
      this.lay(b);
    }
  }

  /** As if nothing had happened yet. */
  clear(): void {
    for (const b of this.blocks) {
      b.root.removeFromParent();
      b.side.geometry.dispose();
      b.side.material.map?.dispose();
      b.side.material.dispose();
    }
    this.blocks = [];
    this.long = this.height = TOWER.low;
    this.place();
  }

  /** How high it is when all of it is over the floor. */
  get full(): number {
    return this.long;
  }

  /** It stops, or something hits it. */
  shove(k: number): void {
    this.wobble = Math.min(1, Math.max(this.wobble, k));
  }

  private place(): void {
    this.column.position.y = this.height;
  }

  update(dt: number): void {
    this.t += dt;
    this.wobble = Math.max(0, this.wobble - dt * 0.9);
    const w = this.wobble ** 2 * 0.035;
    this.column.rotation.set(Math.sin(this.t * 23) * w, 0, Math.sin(this.t * 19 + 1) * w);
    this.place();
  }

  /** The middle of the deck, in the world. */
  at(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.side * TOWER.x, FLOOR + this.height, TOWER.z);
  }
}
