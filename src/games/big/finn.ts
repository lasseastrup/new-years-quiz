import * as THREE from 'three';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cone, cyl, pill, ring, turned } from '../../figures/shapes.ts';
import { canvasTex } from '../kit.ts';
import { Build, box, type Mats } from '../worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  FINN – Kurt's cousin, the robot vacuum cleaner. He has Kurt's head, Kurt's
//  antenna and Kurt's hat, and he takes his work seriously: whatever lies on
//  the floor is dirt. Whatever stands on it is dirt that hasn't fallen yet.
//
//  This file is how he looks and how he drives. What he does to people is
//  written in throw-stue.ts.
// ─────────────────────────────────────────────────────────────────────────────

export type FinnMood = 'glad' | 'sur' | 'sug' | 'maet' | 'av';

const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const W = 256;
const H = 168;

export class Finn {
  readonly root = new THREE.Group();
  readonly pos = new THREE.Vector3();
  /** Which way he drives (0 = towards the viewer), and how fast. */
  heading = 0;
  speed = 0;
  /** Where he would like to drive. */
  want = 0;
  /** What he looks at (null = straight ahead). */
  gaze: THREE.Vector3 | null = null;
  /** His radius. */
  readonly r = 1.95;
  private head = new THREE.Group();
  private lid = new THREE.Group();
  private hull = new THREE.Group();
  private brushes: THREE.Group[] = [];
  private canvas: HTMLCanvasElement;
  private tex: THREE.CanvasTexture;
  private drawn = '';
  private mood: FinnMood = 'glad';
  private moodT = 0;
  private blink = 2;
  private t = 0;
  /** The lid: how open it is and how open it wants to be. */
  private open = 0;
  private openT = 0;
  /** He swells, wobbles or is squashed: springs back by itself. */
  private bulge = 0;
  private bulgeV = 0;
  private spin = 0;

  constructor(mats: Mats) {
    const gloss = mats.get('gloss');
    const matte = mats.get('matte');
    const white = '#f1f4fb';
    const grey = '#97a2ba';
    const dark = '#131b33';
    this.root.add(this.hull);

    // ── the body: a thick, round biscuit with a bumper
    const b = new Build();
    b.add(gloss, turned([[0, 0.12], [1.7, 0.12], [1.86, 0.2], [1.95, 0.42], [1.95, 0.7], [1.84, 0.92], [1.6, 1.02], [1.22, 1.05], [1.2, 0.98], [0, 0.98]], 56), white);
    b.add(matte, turned([[1.93, 0.3], [2.03, 0.36], [2.05, 0.5], [2.03, 0.64], [1.93, 0.7]], 56), grey);
    b.add(gloss, ring(1.42, 0.05, 56, 8), '#ff9f1c', [0, 1.045, 0], [Math.PI / 2, 0, 0]);
    // the mouth, right down by the floor
    b.add(matte, box(2.3, 0.26, 0.5, 0.1), dark, [0, 0.2, 1.72]);
    for (let i = 0; i < 9; i++) b.add(matte, box(0.05, 0.2, 0.06, 0.02), grey, [-0.96 + i * 0.24, 0.18, 1.98]);
    // where the lid was: it's dark in there
    b.add(matte, cyl(1.18, 1.18, 0.02, 40), '#05070f', [0, 0.985, 0]);
    // a light on each side, and a plug at the back
    for (const s of [-1, 1]) b.add(mats.get('glow'), ball(0.12, 12, 9), new THREE.Color('#3df5ff').multiplyScalar(2), [s * 1.5, 0.78, 1.18], [0, 0, 0], [1, 0.8, 0.6]);
    b.into(this.hull);

    // ── two brushes that sweep everything in
    for (const s of [-1, 1]) {
      const k = new Build();
      k.add(matte, cyl(0.16, 0.2, 0.12, 14), grey, [0, 0.06, 0]);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        for (const e of [-0.12, 0, 0.12]) k.add(matte, cyl(0.035, 0.012, 0.86, 5).rotateX(Math.PI / 2), '#ffc93a', [Math.sin(a + e) * 0.5, 0.05, Math.cos(a + e) * 0.5], [0, a + e, 0]);
      }
      const g = new THREE.Group();
      k.into(g);
      g.position.set(s * 1.42, 0.06, 1.5);
      this.hull.add(g);
      this.brushes.push(g);
    }

    // ── the lid, with the head on top; it opens backwards
    this.lid.position.set(0, 1.04, -1.12);
    this.hull.add(this.lid);
    const l = new Build();
    l.add(gloss, turned([[0, 0], [1.14, 0], [1.2, 0.05], [1.12, 0.13], [0, 0.17]], 44), white, [0, 0, 1.12]);
    l.add(matte, cyl(0.2, 0.27, 0.26, 18), grey, [0, 0.26, 1.12]);
    l.into(this.lid);
    this.head.position.set(0, 0.98, 1.12);
    this.lid.add(this.head);
    const h = new Build();
    h.add(gloss, box(1.72, 1.24, 1.16, 0.38, 6), white);
    h.add(gloss, box(1.42, 0.94, 0.16, 0.07, 3), dark, [0, 0, 0.53]);
    for (const s of [-1, 1]) {
      h.add(matte, cyl(0.2, 0.2, 0.2, 20).rotateZ(Math.PI / 2), grey, [s * 0.92, 0, 0]);
      h.add(mats.get('glow'), ring(0.13, 0.032, 20, 7).rotateY(Math.PI / 2), new THREE.Color('#3df5ff').multiplyScalar(2.2), [s * 1.03, 0, 0]);
    }
    h.add(matte, cyl(0.032, 0.04, 0.62, 8), grey, [-0.52, 0.86, 0], [0, 0, 0.36]);
    h.add(mats.get('glow'), ball(0.13, 14, 10), new THREE.Color('#ff9f1c').multiplyScalar(1.8), [-0.64, 1.17, 0]);
    // the family's party hat
    const stripe = new THREE.Color('#ffd23f');
    h.add(matte, cone(0.36, 0.84, 26), (_x, y, _z, o) => void o.set('#ff3b6b').lerp(stripe, Math.sin(y * 21) > 0.2 ? 1 : 0), [0.3, 0.96, 0], [0, 0, -0.24]);
    h.add(matte, ball(0.12, 12, 9), '#ffd23f', [0.41, 1.4, 0]);
    // …and a moustache of dust, because of the work
    for (const s of [-1, 1]) h.add(matte, pill(0.06, 0.22).rotateZ(Math.PI / 2 - s * 0.35), '#6d6478', [s * 0.17, -0.5, 0.62]);
    h.into(this.head);

    this.tex = canvasTex(W, H, () => {});
    this.canvas = this.tex.image as HTMLCanvasElement;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.866), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false }));
    face.position.z = 0.616;
    face.userData.noShadow = true;
    this.head.add(face);

    // his name, on the back
    const plate = canvasTex(256, 64, (g) => {
      g.font = `700 50px ${FONT_FUN}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ff4d8d';
      g.fillText('FINN 3000', 128, 34);
    });
    const name = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.31), new THREE.MeshStandardMaterial({ map: plate, transparent: true, roughness: 0.4 }));
    name.position.set(0, 0.02, -0.586);
    name.rotation.y = Math.PI;
    name.userData.noCast = true;
    this.head.add(name);
    this.draw('glad');
  }

  /** Make a face for a while. */
  feel(m: FinnMood, secs = 1.2): void {
    this.mood = m;
    this.moodT = secs;
  }

  /** Something went down (> 0), or he was hit. */
  gulp(k = 1): void {
    this.bulgeV += 9 * k;
  }
  /** Something heavy landed on him. */
  squash(): void {
    this.bulge = -0.75;
    this.bulgeV = 0;
    this.feel('av', 2.4);
  }
  /** Round and round, dizzy (seconds). */
  whirl(secs: number): void {
    this.spin = secs;
    this.feel('av', secs + 0.6);
  }
  get dizzy(): boolean {
    return this.spin > 0;
  }
  /** Open the lid and shut it again. */
  flip(): void {
    this.openT = 0.45;
  }

  /** The mouth, down by the floor. */
  mouth(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.pos.x + Math.sin(this.heading) * this.r, this.pos.y + 0.3, this.pos.z + Math.cos(this.heading) * this.r);
  }

  /** Drive on. Returns nothing: whoever owns him looks after what he runs into. */
  update(dt: number, top: number, floor: (x: number, z: number) => number): void {
    this.t += dt;
    if (this.spin > 0) {
      this.spin -= dt;
      this.heading += dt * 13;
      this.want = this.heading;
      this.speed += (0 - this.speed) * damp(8, dt);
    } else {
      const d = wrap(this.want - this.heading);
      const turn = Math.min(Math.abs(d), 3.4 * dt);
      this.heading += Math.sign(d) * turn;
      const goal = Math.abs(d) > 0.6 ? 0.5 : top;
      this.speed += (goal - this.speed) * damp(this.speed < 0 ? 7 : 4, dt);
    }
    const [s, c] = [Math.sin(this.heading), Math.cos(this.heading)];
    this.pos.x += s * this.speed * dt;
    this.pos.z += c * this.speed * dt;
    // he leans when he climbs onto the quilt
    const front = floor(this.pos.x + s * 1.6, this.pos.z + c * 1.6);
    const back = floor(this.pos.x - s * 1.6, this.pos.z - c * 1.6);
    this.pos.y += ((front + back) / 2 - this.pos.y) * damp(14, dt);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.heading;
    this.hull.rotation.x += (Math.atan2(back - front, 3.2) - this.speed * 0.006 - this.hull.rotation.x) * damp(10, dt);
    this.hull.position.y = Math.sin(this.t * 47) * 0.012;
    // full of something: a belly like rubber
    this.bulgeV += (-this.bulge * 190 - this.bulgeV * 9) * dt;
    this.bulge = THREE.MathUtils.clamp(this.bulge + this.bulgeV * dt, -0.8, 0.8);
    const q = this.bulge;
    this.hull.scale.set(1 - q * 0.12, Math.max(0.2, 1 + q * 0.75), 1 - q * 0.12);
    this.brushes.forEach((b, i) => (b.rotation.y += dt * (i ? -15 : 15)));
    // the head looks at whoever is most interesting
    const to = this.gaze && this.spin <= 0 ? wrap(Math.atan2(this.gaze.x - this.pos.x, this.gaze.z - this.pos.z) - this.heading) : 0;
    this.head.rotation.y += wrap(to - this.head.rotation.y) * damp(9, dt);
    this.head.rotation.z = Math.sin(this.t * 5.2) * 0.05 + (this.mood === 'av' ? Math.sin(this.t * 24) * 0.1 : 0);
    this.head.position.y = 0.98 + Math.sin(this.t * 7) * 0.025;
    this.openT = Math.max(0, this.openT - dt);
    this.open += ((this.openT > 0 ? 1 : 0) - this.open) * damp(this.openT > 0 ? 30 : 8, dt);
    this.lid.rotation.x = -this.open * 1.45;

    this.moodT -= dt;
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.4 + Math.random() * 3;
    this.draw(this.moodT > 0 ? this.mood : 'glad');
  }

  private draw(m: FinnMood): void {
    const shut = this.blink < 0 && (m === 'glad' || m === 'sur');
    const key = `${m}${shut ? 1 : 0}${m === 'sug' ? Math.floor(this.t * 12) % 2 : ''}`;
    if (key === this.drawn) return;
    this.drawn = key;
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, W, H);
    const c = m === 'sur' ? '#ff5a4a' : m === 'av' ? '#ffd23f' : '#3df5ff';
    g.strokeStyle = g.fillStyle = c;
    g.shadowColor = c;
    g.shadowBlur = 14;
    g.lineWidth = 11;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const X = 60;
    for (const s of [-1, 1]) {
      const [x, y] = [W / 2 + s * X, 62];
      g.beginPath();
      if (shut) {
        g.moveTo(x - 20, y);
        g.lineTo(x + 20, y);
        g.stroke();
      } else if (m === 'av') {
        g.moveTo(x - 17, y - 17);
        g.lineTo(x + 17, y + 17);
        g.moveTo(x + 17, y - 17);
        g.lineTo(x - 17, y + 17);
        g.stroke();
      } else if (m === 'maet') {
        g.arc(x, y + 8, 21, Math.PI * 1.08, Math.PI * 1.92);
        g.stroke();
      } else {
        g.ellipse(x, y, 19, m === 'sug' ? 27 : 24, 0, 0, Math.PI * 2);
        g.fill();
        if (m === 'sur') {
          g.save();
          g.shadowBlur = 0;
          g.globalCompositeOperation = 'destination-out';
          g.beginPath();
          g.moveTo(x - 34, y - 44);
          g.lineTo(x + 34, y - 44);
          g.lineTo(x + 34, y - (s > 0 ? 28 : 2));
          g.lineTo(x - 34, y - (s > 0 ? 2 : 28));
          g.fill();
          g.restore();
        }
      }
    }
    g.beginPath();
    if (m === 'sug') {
      g.ellipse(W / 2, 128, 15, this.drawn.endsWith('1') ? 22 : 17, 0, 0, Math.PI * 2);
      g.stroke();
    } else if (m === 'sur') {
      g.moveTo(W / 2 - 30, 134);
      g.quadraticCurveTo(W / 2, 110, W / 2 + 30, 134);
      g.stroke();
    } else if (m === 'av') {
      g.moveTo(W / 2 - 40, 126);
      for (let i = 1; i <= 6; i++) g.lineTo(W / 2 - 40 + i * 13.3, i % 2 ? 114 : 134);
      g.stroke();
    } else {
      g.moveTo(W / 2 - 34, 112);
      g.quadraticCurveTo(W / 2, m === 'maet' ? 160 : 146, W / 2 + 34, 112);
      g.stroke();
    }
    this.tex.needsUpdate = true;
  }
}
