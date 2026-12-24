import * as THREE from 'three';
import type { Shoot as Frame } from '../arcade/paparazzi.ts';
import type { HuntField } from './hunt-field.ts';
import { SIZE, type Folk } from './hunt-folk.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: where the evening's secret photographer stands (he lives in
//  arcade/paparazzi.ts). He goes by the players' own cameras, and in this game
//  those are behind everybody's back. So here he walks round them until he sees
//  their faces, with no tree in between, the light behind him, and everything
//  that belongs to the story inside the frame.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, degToRad } = THREE.MathUtils;

/** What there is to see. The figures move on until the picture is taken, so everything here is alive. */
export interface Scoop {
  /** Everybody who belongs in the picture. */
  who: readonly Folk[];
  /** A chest, a heap of gold: where it stands, how far above that its middle is, and how big it is. */
  and?: readonly { at: THREE.Vector3; up: number; r: number }[];
  /** They look into the lens. */
  smile?: boolean;
  /** Seen from one of these sides it tells the story best (angles in the world). */
  from?: readonly number[];
  fov?: number;
  /** How far above the horizon he'd like to stand (radians). */
  up?: number;
  blur?: number;
  /** How good such a picture is (1 = like any other). */
  worth?: number;
}

interface Spot {
  at: THREE.Vector3;
  r: number;
  /** 2 = without this it's no picture at all, 1 = it would be a pity. */
  need: number;
  /** A person: whoever is far in front of the others would be cut away. */
  human: boolean;
}

/** So many places round them are tried, at these heights. */
const ROUND = 18;
const HEIGHTS = [0.05, 0.18, 0.34];
/** Whoever is further away than this has nothing to do with it any more. */
const FAR = 8.5;
/** Pictures are 4:3. */
const WIDE = 4 / 3;

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const p = new THREE.Vector3();
const q = new THREE.Quaternion();
const dir = new THREE.Vector3();
const right = new THREE.Vector3();
const over = new THREE.Vector3();
const eye = new THREE.Vector3();
const mid = new THREE.Vector3();

export class Lens {
  private readonly news = new Map<Folk, { s: Scoop; t: number }>();
  /** Which way the light comes from (an angle in the world). */
  private sun: number | null = null;
  /** How high his camera is just now: bridges above that aren't his floor. */
  private high = 1e6;
  private others: Folk[] = [];
  private az = 0;
  private readonly was: { o: THREE.Object3D; y: number }[] = [];

  constructor(
    private readonly field: HuntField,
    private readonly scene: THREE.Scene,
    private readonly folks: readonly Folk[],
    /** Something as big as a house that flies about up there. */
    private readonly ship?: () => THREE.Vector3,
  ) {}

  /** What he stands on. */
  readonly floor = (x: number, z: number): number => this.field.floor(x, z, this.high + 0.4);

  /** Something has happened (`t` = the game's clock). */
  tell(s: Scoop, t: number): void {
    for (const f of s.who) this.news.set(f, { s, t });
  }

  /** Find the best place for a picture of this one. False = there isn't any. */
  place(f: Folk, s: Frame, t: number): boolean {
    const n = this.news.get(f);
    // (old news is no news: then it's simply a portrait)
    const scoop: Scoop = n && t - n.t < 3 ? n.s : { who: [f], smile: true };
    // (on the podium they aren't where the game thinks they are)
    const main = f.p.fig.root.getWorldPosition(new THREE.Vector3());
    const who = [f, ...scoop.who.filter((x) => x !== f && x.p.fig.root.visible && x.p.fig.root.getWorldPosition(v).distanceTo(main) < FAR)];
    const spots: Spot[] = [];
    for (const x of who) this.body(x, x === f, spots);
    for (const o of scoop.and ?? []) {
      const at = o.at.clone();
      at.y += o.up;
      if (at.distanceTo(main) < FAR + o.r) spots.push({ at, r: o.r, need: 1, human: false });
    }
    const looks = who.map((x) => {
      const able = scoop.smile && (x.mode === 'run' || x.mode === 'snow' || x.mode === 'lifted') && x.hold !== 'pair';
      return able ? null : new THREE.Vector3(0, 0, 1).applyQuaternion(x.p.fig.head.getWorldQuaternion(q));
    });
    const fov = scoop.fov ?? 36;
    const tan = Math.tan(degToRad(fov / 2));
    this.sun ??= this.light();

    let best = -Infinity;
    let seen = false;
    const start = Math.random();
    for (let i = 0; i < ROUND; i++) {
      const az = ((i + start) / ROUND) * Math.PI * 2;
      for (const up of HEIGHTS) {
        dir.set(Math.sin(az) * Math.cos(up), Math.sin(up), Math.cos(az) * Math.cos(up));
        const { dist, front, people } = this.fit(spots, tan);
        eye.copy(mid).addScaledVector(dir, dist);
        eye.y = Math.max(eye.y, this.field.floor(eye.x, eye.z, eye.y + 0.4) + 0.5);
        // he cuts away what's between him and them (paparazzi.ts: up to 2.2 × `size` in front of them), but never into the ground
        const near = Math.min(dist - Math.max(0.8 * 2.2, front + 0.9, ((people + 0.2) * 2.2) / 0.9), this.soil(dist, tan));
        const size = (dist - near) / 2.2;
        let k = Math.random() * 0.15 - Math.abs(up - (scoop.up ?? 0.14)) * 0.9;
        looks.forEach((l, j) => (k += (l ? l.dot(dir) : 0.95) * (j ? 0.45 : 1)));
        k += 0.3 * Math.cos(az - this.sun);
        if (scoop.from) k += 1.3 * Math.max(...scoop.from.map((a) => Math.cos(az - a)));
        let clear = true;
        for (const o of spots) {
          if (this.free(o.at, near)) continue;
          k -= o.need * 1.2;
          if (o.need > 1) clear = false;
        }
        // nothing stands in front of the face it's about: no chest, and nobody either
        let hidden = 0;
        for (const o of spots) if (o.r >= 1 && o !== spots[0]) hidden = Math.max(hidden, this.hides(o.at, o.r, spots[0].at, dist - near));
        for (const o of this.folks) {
          if (who.includes(o)) continue;
          o.p.fig.root.getWorldPosition(v).y += 1.7;
          hidden = Math.max(hidden, this.hides(v, 1.3, spots[0].at, dist - near));
        }
        k -= 2.4 * hidden;
        if (hidden > 0.75) clear = false;
        if (k <= best) continue;
        best = k;
        seen = clear;
        this.az = az;
        this.high = eye.y;
        s.look.copy(mid);
        Object.assign(s, { az, up, dist, size });
      }
    }
    if (!seen) return false;
    s.fov = fov;
    s.blur = scoop.blur ?? 0.7;
    s.turn = looks[0] ? 0 : 1;
    // (he thinks he's behind them, and that the picture is worth less)
    s.worth = 1.35 * (scoop.worth ?? 1);
    this.others = who.filter((_, i) => i && !looks[i]);
    return true;
  }

  /** Right before a picture is drawn. For the photographer (`press`) everybody turns round for a moment. */
  pose(press: boolean): void {
    for (const { o, y } of this.was.splice(0)) {
      o.rotation.y = y;
      o.updateMatrixWorld(true);
    }
    if (!press) return;
    for (const { p: { fig } } of this.others) {
      this.was.push({ o: fig.root, y: fig.root.rotation.y });
      fig.root.rotation.y = this.az;
      fig.root.updateMatrixWorld(true);
    }
    this.others = [];
  }

  /** Feet, head and hat, wherever they are while somebody turns over in the air. */
  private body(f: Folk, main: boolean, out: Spot[]): void {
    const { root, head } = f.p.fig;
    const k = root.getWorldScale(w).y / SIZE;
    const need = main ? 2 : 1;
    const top = head.getWorldPosition(new THREE.Vector3());
    v.set(0, 1, 0).applyQuaternion(root.getWorldQuaternion(q));
    out.push({ at: top.clone().addScaledVector(v, 0.5 * k), r: 1.0 * k, need, human: true });
    out.push({ at: top.addScaledVector(v, 1.75 * k), r: 0.25 * k, need: 0, human: false });
    out.push({ at: root.getWorldPosition(new THREE.Vector3()).addScaledVector(v, 0.5 * k), r: 0.65 * k, need: 0.5, human: false });
  }

  /** How far away he has to stand to get all of it into the frame when he looks along −`dir`, and what's in the middle of it (→ mid). */
  private fit(spots: readonly Spot[], tan: number): { dist: number; front: number; people: number } {
    right.set(dir.z, 0, -dir.x).normalize();
    over.crossVectors(dir, right);
    let [x0, x1, y0, y1, z] = [1e9, -1e9, 1e9, -1e9, 0];
    for (const { at, r } of spots) {
      const [x, y] = [at.dot(right), at.dot(over)];
      x0 = Math.min(x0, x - r);
      x1 = Math.max(x1, x + r);
      y0 = Math.min(y0, y - r);
      y1 = Math.max(y1, y + r);
      z += at.dot(dir) / spots.length;
    }
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    mid.set(0, 0, 0).addScaledVector(right, cx).addScaledVector(over, cy).addScaledVector(dir, z);
    let dist = 4.6;
    let front = 0;
    let people = 0;
    for (const { at, r, human } of spots) {
      const toward = at.dot(dir) - z;
      dist = Math.max(dist, toward + ((Math.abs(at.dot(right) - cx) + r) / (tan * WIDE)) * 1.08, toward + ((Math.abs(at.dot(over) - cy) + r) / tan) * 1.08);
      front = Math.max(front, toward + r);
      if (human) people = Math.max(people, toward);
    }
    return { dist: Math.min(dist, 30), front, people };
  }

  /** How much something this big (`r`) in front of a face hides of it (0–1), as long as it isn't cut away (nearer than `reach`). */
  private hides(at: THREE.Vector3, r: number, face: THREE.Vector3, reach: number): number {
    w.subVectors(at, face);
    const toward = w.dot(dir);
    if (toward < 0.3 || toward > reach + 1) return 0;
    return clamp((r + 0.9 - w.addScaledVector(dir, -toward).length()) / 0.9, 0, 1);
  }

  /** How far in front of him the ground comes into the frame, at the bottom left, in the middle and on the right. */
  private soil(dist: number, tan: number): number {
    for (let t = 0.4; t < dist; t += 0.4) {
      for (const side of [-1, 0, 1]) {
        p.copy(eye).addScaledVector(dir, -t).addScaledVector(over, -t * tan).addScaledVector(right, side * t * tan * WIDE);
        if (p.y < this.field.ground(p.x, p.z) + 0.05) return Math.max(0.1, t * 0.86);
      }
    }
    return dist;
  }

  /** Does he see this point from where he stands (`eye`)? */
  private free(at: THREE.Vector3, near: number): boolean {
    const d = at.distanceTo(eye);
    const n = Math.ceil(d / 0.8);
    const ship = this.ship?.();
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (d * (1 - t) < near) break;
      const was = i > 1 ? p.y : at.y;
      p.lerpVectors(at, eye, t);
      if (p.y < this.field.ground(p.x, p.z) + 0.1 || this.field.blind(p.x, p.y, p.z, false) || this.field.sheet(p.x, p.z, was, p.y)) return false;
      if (ship && Math.hypot(p.x - ship.x, p.z - ship.z) < 7 && Math.abs(p.y - ship.y) < 2.8) return false;
    }
    return true;
  }

  /** The brightest lamp in the world: with that behind him their faces are lit. */
  private light(): number {
    let best = 0;
    let az = 0;
    this.scene.traverse((o) => {
      const l = o as THREE.DirectionalLight;
      if (!l.isDirectionalLight || l.intensity <= best) return;
      best = l.intensity;
      v.subVectors(l.position, l.target.position);
      az = Math.atan2(v.x, v.z);
    });
    return clamp(az, -Math.PI, Math.PI);
  }
}
