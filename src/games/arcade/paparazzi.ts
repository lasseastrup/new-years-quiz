import * as THREE from 'three';
import type { Snap, Why } from '../../engine/album.ts';
import type { Show } from '../../engine/show.ts';
import { memberKey, type Member, type Stat } from '../../engine/state.ts';
import type { Figure } from '../../figures/figure.ts';
import type { ArcadeView } from './view.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The photographer nobody knows about. Whenever somebody does something that
//  counts – hits, falls, scores, gets squashed – there's a picture of it, taken
//  close up with a camera of its own. Nobody is told until the prize-giving,
//  where the pictures turn up on the big screen (see engine/album.ts).
//
//  A picture costs one extra frame, and it's taken in the little standstill
//  that follows a hit, so nobody notices.
// ─────────────────────────────────────────────────────────────────────────────

/** How a picture is taken. */
export interface Shoot {
  /** What it looks at. */
  readonly look: THREE.Vector3;
  /** From which side (radians round the subject: 0 = from +z, where the viewers are) … */
  az: number;
  /** … how high above the horizon, and from how far away. */
  up: number;
  dist: number;
  fov: number;
  /** How much what's near and far away is out of focus (0–1). */
  blur: number;
  /** The one it's about turns round and looks into the camera (0 = not at all, 1 = straight at it). */
  turn: number;
  /** How big he or she is (1 = as they were made, 2.3 units tall). */
  size: number;
  /** Something special: worth this many times as much as usual. */
  worth: number;
  /** What's left out of the picture, because he has to stand in the middle of it. */
  hide: THREE.Object3D[];
}

/** Somebody who can be photographed. */
export interface Subject {
  index: number;
  member: Member;
  fig: Figure;
}

export interface PressCard {
  kind: string;
  title: string;
  icon: string;
  /** How many pictures are kept from this game. */
  keep: number;
}

/** What makes a good picture. (What isn't here isn't photographed.) */
const WORTH: Partial<Record<Stat, number>> = {
  strikes: 1.7,
  flat: 1.6,
  goals: 1.5,
  catches: 1.5,
  saves: 1.4,
  falls: 1.3,
  crashes: 1.3,
  treasure: 1.2,
  taken: 1.1,
  boss: 0.9,
  bombs: 0.9,
  bumps: 0.8,
  hits: 0.8,
  micro: 0.6,
  perfects: 0.5,
  sweets: 0.5,
  boosts: 0.5,
};
/** Whoever something happened TO is the one to look at. */
const LEAD: Stat[] = ['flat', 'taken', 'falls', 'crashes', 'strikes', 'goals', 'catches', 'saves', 'treasure', 'boss', 'bombs', 'bumps', 'hits', 'micro', 'perfects', 'sweets', 'boosts'];

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const q = new THREE.Quaternion();
const p1 = new THREE.Quaternion();
/** Where he considers standing: radians away from where the viewers see it from. */
const SIDES = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2];

export class Paparazzi {
  private readonly visit: number;
  private readonly cam = new THREE.PerspectiveCamera(34, 4 / 3, 0.1, 3000);
  private readonly shoot: Shoot = { look: new THREE.Vector3(), az: 0, up: 0.2, dist: 8, fov: 34, blur: 0.85, turn: 0, size: 1, worth: 1, hide: [] };
  private readonly mine: Snap[] = [];
  private story: { events: { p: Subject; why: Stat }[]; worth: number; t: number } | null = null;
  private rest = 1;
  /** How good a place he found for the last picture (1 = straight on, below 0 = behind somebody). */
  private seenWell = 1;
  /** How long after it has happened (seconds of the game's own time): the bang has to unfold first. */
  readonly later: Partial<Record<Stat, number>> = { falls: 0.3, flat: 0.55, strikes: 0.35, goals: 0.2, treasure: 0.3 };
  /** The height of the ground, if there is one that matters. */
  floor: ((x: number, z: number) => number) | null = null;
  /** The game knows better where to stand (false = no picture now). */
  place: ((p: Subject, why: Why, s: Shoot) => boolean) | null = null;

  constructor(
    private readonly show: Show,
    private readonly view: ArcadeView,
    private readonly press: PressCard,
    private readonly people: () => readonly Subject[],
  ) {
    this.visit = show.album.newVisit();
  }

  /** Somebody did something that counts. */
  seen(m: { team: Member['team']; index: number }, why: Stat): void {
    if (!(why in WORTH)) return;
    const p = this.people().find((x) => x.member.team === m.team && x.member.index === m.index);
    if (!p) return;
    if (this.story) {
      // (it happened at the same time: whoever threw it, and whoever it hit)
      this.story.events.push({ p, why });
      return;
    }
    const worth = this.value(p, why);
    if (this.rest > (worth > 1.7 ? 3 : 0) || !this.wants(worth)) return;
    this.story = { events: [{ p, why }], worth, t: this.later[why] ?? 0.11 };
  }

  /** Those who haven't been in many pictures yet are worth more. */
  private value(p: Subject, why: Stat): number {
    const key = memberKey(p.member.team, p.member.index);
    const have = this.show.album.snaps.filter((s) => s.who[0] === key).length;
    return (WORTH[why] ?? 0) * (1 + 0.6 * Math.exp(-have / 2)) * (0.9 + Math.random() * 0.2);
  }

  private wants(worth: number): boolean {
    return this.mine.length < this.press.keep || worth > this.poorest().worth * 1.2;
  }
  private poorest(): Snap {
    return this.mine.reduce((a, b) => (b.worth < a.worth ? b : a));
  }

  /** `dt` in the game's own time, which stands still when something hits. */
  update(dt: number): void {
    this.rest -= dt;
    const s = this.story;
    if (!s || (s.t -= dt) > 0) return;
    this.story = null;
    s.events.sort((a, b) => LEAD.indexOf(a.why) - LEAD.indexOf(b.why));
    const main = s.events[0];
    const others = s.events.map((e) => e.p).filter((p, i, all) => p !== main.p && all.indexOf(p) === i);
    this.take([main.p, ...others], main.why, s.worth);
  }

  /** Take a picture now of whoever comes first in the list. */
  take(who: Subject[], why: Why, worth = 1.5): void {
    const main = who[0];
    const s = this.shoot;
    Object.assign(s, { fov: 34, blur: 0.85, turn: 0, worth: 1, hide: [] });
    if (!main || !this.aim(main, s)) return;
    // (somebody flat as a pancake is best seen from above)
    if (why === 'flat') s.up += 0.4;
    if (this.place?.(main, why, s) === false) return;
    this.rest = 4;
    const value = worth * s.worth * (0.75 + 0.25 * THREE.MathUtils.clamp(s.turn > 0.5 ? 1 : this.seenWell, -1, 1));
    const { cam } = this;
    const c = Math.cos(s.up);
    cam.position.set(s.look.x + Math.sin(s.az) * c * s.dist, s.look.y + Math.sin(s.up) * s.dist, s.look.z + Math.cos(s.az) * c * s.dist);
    const ground = this.floor?.(cam.position.x, cam.position.z) ?? 0;
    if (this.floor) cam.position.y = Math.max(cam.position.y, ground + 0.5);
    cam.fov = s.fov;
    // whatever stands between him and them isn't in the picture. (But the ground is: it ends below the picture.)
    const half = THREE.MathUtils.degToRad(s.fov / 2);
    const down = Math.max(0.05, s.up + half);
    const soil = (Math.max(0.3, cam.position.y - ground) / Math.sin(down)) * Math.cos(half);
    cam.near = Math.max(0.1, Math.min(s.dist - 2.2 * s.size, soil * 0.9));
    cam.up.set(Math.sin(s.az + Math.PI / 2) * 0.09 * (main.index % 2 ? 1 : -1), 1, 0);
    cam.lookAt(s.look);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    // (nobody is cut in two because they stood too close to him)
    cam.getWorldDirection(v);
    const away = this.people().filter((p) => p !== main && w.setFromMatrixPosition(p.fig.root.matrixWorld).sub(cam.position).dot(v) < cam.near + 1.3 * s.size);
    const { kind, title, icon } = this.press;
    this.view.photo = {
      cam,
      index: main.index,
      focus: s.dist,
      blur: s.blur,
      shown: who.filter((p) => !away.includes(p)).map((p) => p.fig.body),
      gone: [...away.map((p) => p.fig.root), ...s.hide],
      pose: s.turn > 0 ? () => this.turnTo(main.fig.root, s.az, s.turn) : undefined,
      face: { head: main.fig.head, r: 0.55 * main.fig.root.getWorldScale(w).y },
      done: (picture, clear) => {
        const snap = this.show.album.add({ kind, title, icon, who: who.map((p) => memberKey(p.member.team, p.member.index)), why, worth: value, visit: this.visit }, picture);
        this.mine.push(snap);
        void clear.then((ok) => {
          // (there was something in front of it: a tree, a sofa, somebody's backside)
          if (!ok) this.rest = Math.min(this.rest, 0.5);
          else if (this.mine.length <= this.press.keep) return;
          const out = ok ? this.poorest() : snap;
          const i = this.mine.indexOf(out);
          if (i >= 0) this.mine.splice(i, 1);
          this.show.album.drop(out);
        });
      },
    };
  }

  /** Turns somebody round to the camera, for as long as the picture takes. */
  private turnTo(r: THREE.Object3D, az: number, k: number): () => void {
    // (the angles themselves: games turn people by setting one of the three, and there's more than one way to write a turn)
    const was = r.rotation.clone();
    r.getWorldQuaternion(q);
    v.set(0, 0, 1).applyQuaternion(q);
    let d = az - Math.atan2(v.x, v.z);
    d = Math.atan2(Math.sin(d), Math.cos(d)) * k;
    // (round the world's own up, whatever they stand on)
    q.setFromAxisAngle(v.set(0, 1, 0), d);
    if (r.parent) {
      r.parent.getWorldQuaternion(p1);
      q.premultiply(p1.clone().invert()).multiply(p1);
    }
    r.quaternion.premultiply(q);
    r.updateMatrixWorld(true);
    return () => {
      r.rotation.copy(was);
      r.updateMatrixWorld(true);
    };
  }

  /** From the viewers' side, where the face can be seen and nobody else is in the way. */
  private aim(p: Subject, s: Shoot): boolean {
    const r = p.fig.root;
    for (let o: THREE.Object3D | null = r; o !== this.view.scene; o = o.parent) if (!o?.visible) return false;
    r.getWorldPosition(s.look);
    const size = (s.size = r.getWorldScale(w).y);
    if (size < 0.02) return false;
    r.getWorldQuaternion(q);
    v.set(0, 0, 1).applyQuaternion(q);
    const face = Math.atan2(v.x, v.z);
    const eye = this.view.cams[Math.min(p.index, this.view.count - 1)].position;
    const from = Math.atan2(eye.x - s.look.x, eye.z - s.look.z);
    s.dist = size * (5.4 + Math.random() * 1.4);
    s.up = 0.12 + Math.random() * 0.16;
    let best = -Infinity;
    for (const turn of SIDES) {
      const az = from + turn;
      v.set(Math.sin(az), 0, Math.cos(az));
      let k = Math.cos(az - face) - Math.abs(turn) * 0.22 + Math.random() * 0.12;
      for (const o of this.people()) {
        if (o === p || !o.fig.root.visible) continue;
        o.fig.root.getWorldPosition(w).sub(s.look).setY(0);
        const ahead = w.dot(v);
        if (ahead < 0.2 * size || ahead > s.dist + size) continue;
        // (how far from the line between the camera and the face)
        if (w.addScaledVector(v, -ahead).length() < 1.25 * size) k -= 1.3;
      }
      if (k > best) [best, s.az] = [k, az];
    }
    this.seenWell = best;
    s.look.y += 1.3 * size;
    return true;
  }
}
