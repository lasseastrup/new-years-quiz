import * as THREE from 'three';
import { Blower, Confetti, CREAM, FONT, GOLD, NIGHT, PARTY, PINK, Puffs, Sparks, blob, canvasTexture, faceBoard, glowSprite, litter, lookAt, paints, pop, ribbon, stage, std } from './common.ts';
import type { Effect } from './types.ts';
import { rand } from '../engine/util.ts';
import { ball, Bag, cone, cyl, plate, ring, taper } from '../figures/shapes.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The giant table bomb: a cardboard tube full of paper and nonsense that stands
//  on every Danish table on New Year's Eve. The fuse burns down, it goes off,
//  and from then on everything that was in it hangs out over the edge – and now
//  and then it hiccups.
// ─────────────────────────────────────────────────────────────────────────────

export const BOMB_AT = new THREE.Vector3(-14.4, 0, -4);

const TAU = Math.PI * 2;
const R = 1.8;
const H = 4.3;

/** The wrapping: midnight blue with gold stars, and its name on a pink sash. */
function wrapping(): THREE.CanvasTexture {
  return canvasTexture(2048, 768, (g) => {
    const bg = g.createLinearGradient(0, 0, 0, 768);
    bg.addColorStop(0, '#2c3fae');
    bg.addColorStop(1, '#18206a');
    g.fillStyle = bg;
    g.fillRect(0, 0, 2048, 768);
    const star = (x: number, y: number, r: number, turn: number) => {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const an = turn + (i * Math.PI) / 5;
        const q = i % 2 ? r * 0.44 : r;
        g.lineTo(x + Math.sin(an) * q, y - Math.cos(an) * q);
      }
      g.closePath();
      g.fill();
    };
    // stars in rows, every other one moved half a step (so none of them is cut over)
    g.fillStyle = GOLD;
    for (let row = 0; row < 7; row++) {
      if (row > 1 && row < 5) continue;
      for (let i = 0; i < 16; i++) star((i + (row % 2 ? 0.75 : 0.25)) * 128, 62 + row * 107, i % 3 ? 20 : 32, i);
    }
    // the sash goes all the way round; what it says is on the front and on the back
    g.fillStyle = PINK;
    g.fillRect(0, 224, 2048, 320);
    g.fillStyle = GOLD;
    g.fillRect(0, 212, 2048, 16);
    g.fillRect(0, 540, 2048, 16);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const x of [1024, 0, 2048]) {
      g.save();
      g.translate(x, 384);
      // (a bang behind the letters)
      g.fillStyle = '#ffe27a';
      g.beginPath();
      for (let i = 0; i < 36; i++) {
        const an = (i / 36) * TAU;
        const q = i % 2 ? 0.8 : 1;
        g.lineTo(Math.cos(an) * 372 * q, Math.sin(an) * 150 * q);
      }
      g.closePath();
      g.fill();
      g.fillStyle = NIGHT;
      g.font = `700 134px ${FONT}`;
      g.fillText('BORD', 0, -52);
      g.fillText('BOMBE', 0, 66);
      g.restore();
    }
  });
}

/** What was in it: everything sticks up out of the tube, painted and put together. */
function nonsense(bag: Bag): void {
  // a party hat, on its way out
  const stripes = (cols: string[], w: number) => {
    const c = cols.map((x) => new THREE.Color(x));
    return (x: number, y: number, z: number, out: THREE.Color) => out.copy(c[Math.abs(Math.floor((y + x * 0.5 + z * 0.2) / w)) % c.length]);
  };
  bag.add(cone(0.72, 1.9, 28), stripes([PINK, CREAM], 0.3), [-0.95, H + 1.0, 0.35], [0.12, 0, 0.42], 1, 'skin');
  bag.add(ball(0.24, 14, 10), GOLD, [-1.37, H + 1.95, 0.48]);
  // a paper crown
  for (let i = 0; i < 9; i++) {
    const an = (i / 9) * TAU;
    bag.add(cone(0.24, 0.62, 4), GOLD, [1.02 + Math.cos(an) * 0.62, H + 0.72, 0.45 + Math.sin(an) * 0.62], [0, -an, 0], [1, 1, 0.35], 'metal');
    if (i % 3 === 0) bag.add(ball(0.09, 10, 8), PARTY[i % PARTY.length], [1.02 + Math.cos(an) * 0.62, H + 1.06, 0.45 + Math.sin(an) * 0.62], [0, 0, 0], 1, 'skin');
  }
  bag.add(cyl(0.64, 0.64, 0.42, 28, true), GOLD, [1.02, H + 0.32, 0.45], [0, 0, 0], 1, 'metal');
  // a rubber duck
  bag.add(ball(0.52, 22, 16), '#ffd83a', [0.12, H + 0.55, 0.9], [0, 0, 0], [1, 0.82, 1.05], 'skin');
  bag.add(ball(0.34, 20, 14), '#ffd83a', [0.12, H + 1.12, 1.14], [0, 0, 0], 1, 'skin');
  bag.add(cone(0.13, 0.3, 12), '#ff8a1f', [0.12, H + 1.08, 1.52], [Math.PI / 2, 0, 0], [1.2, 1, 0.6], 'skin');
  for (const s of [-1, 1]) bag.add(ball(0.06, 10, 8), '#14141c', [0.12 + s * 0.14, H + 1.22, 1.44], [0, 0, 0], 1, 'skin');
  // joke glasses: a big nose and a moustache
  const at: [number, number, number] = [0.35, H + 1.95, -0.35];
  bag.add(taper([[at[0], H, at[2]], [at[0] + 0.02, H + 0.8, at[2]], at], [0.05, 0.05]), '#8a5a2c');
  for (const s of [-1, 1]) {
    bag.add(ring(0.36, 0.075, 26, 8), '#1c1c28', [at[0] + s * 0.42, at[1] + 0.35, at[2] + 0.1], [0, 0, 0], 1, 'skin');
    bag.add(cyl(0.33, 0.33, 0.02, 24), '#bfe9ff', [at[0] + s * 0.42, at[1] + 0.35, at[2] + 0.08], [Math.PI / 2, 0, 0], 1, 'skin');
    bag.add(taper([[at[0], at[1] - 0.28, at[2] + 0.2], [at[0] + s * 0.3, at[1] - 0.24, at[2] + 0.2], [at[0] + s * 0.62, at[1] - 0.38, at[2] + 0.1]], [0.13, 0.16, 0.03]), '#3a2416');
  }
  bag.add(ball(0.22, 16, 12), '#ff9d86', [at[0], at[1] + 0.02, at[2] + 0.26], [0, 0, 0], [0.9, 1.1, 1.2], 'skin');
  // cotton balls (they come out of every table bomb, and nobody knows what they are for)
  for (const [x, y, z] of [[-0.35, 0.15, 1.25], [-1.2, 0.12, -0.5], [0.75, 0.1, 1.3], [-0.2, 0.25, 0.3], [0.5, 0.2, -1.1]]) bag.add(ball(0.33, 14, 10), CREAM, [x, H + y, z]);
}

export function tableBomb(): Effect {
  const g = new THREE.Group();
  g.position.copy(BOMB_AT);
  faceBoard(g, BOMB_AT);
  const tube = new THREE.Group();
  const lid = new THREE.Group();
  const stuff = new THREE.Group();
  const balloons = new THREE.Group();
  const shadow = blob(3, 0.55);
  const paper = new Confetti(190, 0.24);
  const sparks = new Sparks(40, { reach: 1.2, life: 0.55, size: 0.17, color: '#ff9a2e' });
  const smoke = new Puffs(14, '#dfe4ff', 0.6);
  const flash = glowSprite('#ffd98a', 9, 0);
  const blower = new Blower(2.9, 0.5);
  let mess: THREE.Mesh | null = null;
  let streamers: THREE.Mesh | null = null;
  let fuse: THREE.Mesh<THREE.BufferGeometry, THREE.Material> | null = null;
  const FUSE: [number, number, number][] = [[0, 0.1, 0], [0.05, 0.7, 0], [0.35, 1.15, 0.05], [0.75, 1.25, 0.1], [1.0, 1.65, 0.1]];
  const fuseLine = new THREE.CatmullRomCurve3(FUSE.map((p) => new THREE.Vector3(...p)));
  const RINGS = 24;
  const SIDES = 7;
  const at = new THREE.Vector3();
  const v = new THREE.Vector3();
  /** Seconds since it went off (−1: it hasn't). */
  let since = -1;
  let before = 0;
  let hiccup = 9;
  /** Seconds since the last hiccup. */
  let hic = 9;
  const lidV = new THREE.Vector3();
  /** The lid comes to rest leaning against the tube (the chairs need the floor in front). */
  const restLid = () => {
    lid.position.set(-2.62, 1.5, -0.55);
    lid.rotation.set(0, 0.32, 1.13);
  };
  return {
    id: 'bomb',
    look: lookAt(new THREE.Vector3(BOMB_AT.x + 0.3, 4.4, BOMB_AT.z), [BOMB_AT.x - 2.8, 4.7, BOMB_AT.z + 8.9]),
    build(c) {
      const of = paints(c.env());
      const tex = wrapping();
      tube.add(new THREE.Mesh(
        new THREE.CylinderGeometry(R, R, H, 48, 1, true, Math.PI, TAU).translate(0, H / 2, 0),
        std('#ffffff', { map: tex, roughness: 0.42, envMap: c.env(), envMapIntensity: 0.5, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.24 }),
      ));
      // the edges: crepe paper in two layers, and the dark inside of the tube
      const rims = new Bag();
      const frill = (y: number, up: number, out: string, inner: string, to: Bag, r = R) => {
        for (let i = 0; i < 44; i++) {
          const an = (i / 44) * TAU;
          const long = 0.42 + (i % 3) * 0.07;
          to.add(new THREE.BoxGeometry(0.24, long, 0.03), i % 2 ? out : inner, [Math.sin(an) * (r + 0.1), y + up * long * 0.42, Math.cos(an) * (r + 0.1)], [up * 0.42, an, 0]);
        }
      };
      frill(H - 0.05, 1, PINK, GOLD, rims);
      frill(0.12, -1, PINK, GOLD, rims);
      rims.add(ring(R + 0.03, 0.09, 48, 8), GOLD, [0, H, 0], [Math.PI / 2, 0, 0], 1, 'metal');
      rims.add(ring(R + 0.03, 0.09, 48, 8), GOLD, [0, 0.12, 0], [Math.PI / 2, 0, 0], 1, 'metal');
      rims.add(cyl(R - 0.04, R - 0.04, 0.05, 32), '#0d1030', [0, H - 0.5, 0]);
      tube.add(...rims.build(of));

      // the lid with its fuse
      const top = new Bag();
      top.add(cyl(R - 0.05, R - 0.02, 0.2, 40), CREAM, [0, 0, 0]);
      top.add(ring(R - 0.05, 0.1, 40, 8), GOLD, [0, 0.08, 0], [Math.PI / 2, 0, 0], 1, 'metal');
      top.add(plate((s) => { for (let i = 0; i <= 16; i++) { const an = (i / 16) * TAU; const q = i % 2 ? 0.62 : 1.05; if (i) s.lineTo(Math.cos(an) * q, Math.sin(an) * q); else s.moveTo(Math.cos(an) * q, Math.sin(an) * q); } }, 0.04), PINK, [0, 0.13, 0], [-Math.PI / 2, 0, 0]);
      lid.add(...top.build(of));
      const line = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(taper(FUSE, [0.075, 0.06], SIDES, RINGS), std('#d8c39a', { roughness: 0.9, emissive: '#3a2c14', emissiveIntensity: 0.6 }));
      lid.add(line);
      fuse = line;
      lid.add(sparks.points);

      const bag = new Bag();
      nonsense(bag);
      stuff.add(...bag.build(of));
      // the blower on the left edge has a life of its own
      blower.mesh.position.set(-1.35, H + 0.3, 0.75);
      blower.mesh.rotation.set(-0.5, -0.75, 0);
      stuff.add(blower.mesh);
      // two balloons that would have liked to get further
      for (const [x, y, color, r] of [[-0.35, 3.5, '#3ddcff', 0.62], [0.75, 3.1, GOLD, 0.52]] as const) {
        const b = new THREE.Group();
        const bb = new Bag();
        bb.add(ball(r, 26, 20), color, [0, y, 0], [0, 0, 0], [1, 1.16, 1], 'skin');
        bb.add(cone(0.11, 0.16, 10), color, [0, y - r * 1.16 - 0.05, 0], [0, 0, 0], 1, 'skin');
        bb.add(taper([[0, 0, 0], [0.08, y * 0.4, 0], [0, y - r * 1.16, 0]], [0.018, 0.018], 5, 10), CREAM);
        b.add(...bb.build(of));
        b.position.set(x, H, -0.5);
        balloons.add(b);
      }
      stuff.add(balloons);

      // streamers over the edge
      const paperBag = new Bag();
      for (let i = 0; i < 9; i++) {
        // (not across the front, where it says what it is)
        const an = (i % 2 ? 1 : -1) * (0.8 + Math.floor(i / 2) * 0.32) + rand(-0.08, 0.08);
        const long = rand(2.2, 3.6);
        const dir = v.set(Math.sin(an), 0, Math.cos(an)).clone();
        const p = [0.4, 0.95, 1.12, 1.2, 1.26, 1.34, 1.5].map((q, k) => dir.clone().multiplyScalar(R * q).add(at.set(rand(-0.12, 0.12), H + [0.2, 0.75, 0.2, -long * 0.3, -long * 0.6, -long * 0.85, -long][k], 0)));
        paperBag.add(ribbon(p, 0.2, rand(1, 2.4), 46), PARTY[i % PARTY.length]);
      }
      streamers = paperBag.build(() => std('#ffffff', { vertexColors: true, roughness: 0.55, side: THREE.DoubleSide, emissive: '#2a2438', emissiveIntensity: 0.6 }))[0];
      stuff.add(streamers);

      mess = litter(110, 2, 5.4, 0.22);
      flash.position.y = H + 0.6;
      g.add(shadow, tube, lid, stuff, paper.mesh, smoke.group, mess, flash);
      return g;
    },
    update(dt, a, c) {
      const t = c.time;
      if (a <= 0) {
        since = -1;
        paper.clear();
        smoke.clear();
      } else if (since < 0 && a >= 1 && before <= 0) {
        // back from a game: it went off long ago
        since = 99;
        restLid();
      } else if (since < 0 && a > 0.52) {
        since = 0;
        lidV.set(-2.6, 13, 1.9);
        paper.burst(at.set(0, H + 0.4, 0), 170, 15, 9, 3.6);
        for (let i = 0; i < 12; i++) smoke.emit(at.set(rand(-1, 1), H + 0.3, rand(-1, 1)), v.set(rand(-3, 3), rand(1, 4), rand(-2, 3)), 1.3, 1.6, 0.9);
      }
      before = a;

      // up out of the snow …
      const up = pop(stage(a, 0, 0.24));
      shadow.material.opacity = 0.55 * stage(a, 0, 0.2);
      let [wide, tall] = [0.7 + 0.3 * up, Math.max(0.001, up)];
      if (since < 0) {
        // … and it draws its breath while the fuse burns
        const burnt = stage(a, 0.2, 0.32);
        const breath = burnt * burnt;
        wide *= 1 + 0.09 * breath;
        tall *= 1 + 0.05 * breath + 0.02 * breath * Math.sin(t * 22);
        lid.position.set(0, H * tall + 0.05, 0);
        lid.rotation.set(0, 0, 0);
        lid.scale.setScalar(wide);
        const left = 1 - burnt;
        fuse!.geometry.setDrawRange(0, Math.floor(left * RINGS) * SIDES * 6);
        fuseLine.getPointAt(left, sparks.points.position);
        sparks.burn(a > 0.12 ? 1 : 0, c);
        flash.material.opacity = 0;
      } else {
        // BANG: a stretch, a squash, and a few more of them
        since += dt;
        const k = Math.exp(-since * 4.2) * Math.sin(since * 21 + 1.2);
        wide *= 1 - 0.2 * k;
        tall *= 1 + 0.26 * k;
        sparks.burn(0, c);
        fuse!.geometry.setDrawRange(0, 0);
        flash.material.opacity = Math.max(0, 1 - since * 2.6) * 0.75;
        if (lid.position.y > 1.5 || lidV.y > 0) {
          lidV.y -= 21 * dt;
          lid.position.addScaledVector(lidV, dt);
          lid.rotation.x += dt * 7;
          lid.rotation.z += dt * 3;
          if (lid.position.y <= 1.5) {
            lidV.set(0, 0, 0);
            restLid();
          }
        }
        // now and then something is still stuck in its throat
        hiccup -= dt;
        hic += dt;
        if (hiccup <= 0 && since > 5) {
          hiccup = rand(9, 14);
          hic = 0;
          paper.burst(at.set(0, H + 0.8, 0), 16, 9, 3.4, 2.8);
        }
        const h = Math.exp(-hic * 5) * Math.sin(hic * 19 + 1.2);
        wide *= 1 - 0.07 * h;
        tall *= 1 + 0.1 * h;
      }
      tube.scale.set(wide, tall, wide);
      const out = since < 0 ? 0 : pop(Math.min(1, since / 0.55));
      stuff.visible = out > 0;
      stuff.scale.set(out * wide, Math.max(0.001, out * tall), out * wide);
      stuff.position.y = (1 - Math.min(1, out)) * H * 0.6;
      const unroll = since < 0 ? 0 : Math.max(0, Math.sin((since - 0.7) * 0.9)) ** 0.5;
      blower.set(since > 0.7 ? (unroll > 0.999 ? 1 : unroll) : 0);
      balloons.children.forEach((b, i) => b.rotation.set(Math.sin(t * 0.7 + i * 2) * 0.08, 0, Math.sin(t * 0.9 + i * 1.4) * 0.12 + (i ? -0.14 : 0.12)));
      if (mess) mess.scale.setScalar(since < 0 ? 0.001 : Math.min(1, since / 2.2) ** 0.4);
      paper.update(dt);
      smoke.update(dt);
    },
  };
}
