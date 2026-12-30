import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import { DANS, DANS_ORD } from '../../content/spil/dans.ts';
import { fair } from '../../engine/fair.ts';
import type { Btn } from '../../engine/input.ts';
import { Kurt3D } from '../../engine/kurt3d.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { el, esc, pick } from '../../engine/util.ts';
import type { Pose } from '../../figures/figure.ts';
import type { CurveId } from '../../remote/protocol.ts';
import { canvasTex } from '../kit.ts';
import { ArcadeGame, type ArcadeSpec, type Player } from './arcade.ts';
import { DRESS, type StyleName } from './gens.ts';
import { lightBeam, type LightBeam } from './podium.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  DISKODYSTEN. Arrows roll down a road of light towards every player, in time
//  with the music. Press the same way when an arrow meets its ring, and your
//  own figure strikes the pose. Kurt is the DJ, which goes as you'd expect.
// ─────────────────────────────────────────────────────────────────────────────

/** Where the arrows must be hit, and how long the road is behind it. */
const HIT = 10.4;
const LEN = 18.4;
/** Beats you can see ahead. */
const AHEAD = 5;
/** One phrase: 8 beats, written as 16 half-beats. */
const PHRASE = 8;
/** What a perfect phrase is worth, before it's multiplied. */
const WORTH = 20;
/** An arrow that's held gives this much more while the finger is there, and this much for staying to the end. */
const HELD = 0.5;
const DONE = 0.35;

/** The four ways, in the order of the lanes: ← ↓ ↑ →, coloured like the buttons X A Y B. (By where they sit: left is left.) */
const COLORS = ['#2f9bff', '#2fd673', '#ffd12e', '#ff4660'];
const BUTTONS: Btn[] = ['X', 'A', 'Y', 'B'];
const TURN = [Math.PI / 2, Math.PI, 0, -Math.PI / 2];
const WAYS = '<v^>';

type Attack = 'fog' | 'wave' | 'roll' | 'mini';

interface Note {
  /** When, in beats of the music. */
  b: number;
  dir: number;
  /** Held for so many beats (0 = a tap). */
  len: number;
  kind: 'tap' | 'star' | 'kurt';
  /** 0 = on its way, 1 = hit, 2 = gone by, 3 = being held. */
  st: 0 | 1 | 2 | 3;
  worth: number;
  /** How big a part of its phrase it is. */
  part: number;
  /** The computer's mistake, in seconds (99 = it misses). */
  slip: number;
}

interface Track {
  p: Player;
  x: number;
  root: THREE.Group;
  road: THREE.ShaderMaterial;
  fog: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  gems: THREE.InstancedMesh;
  arrows: THREE.InstancedMesh;
  faces: THREE.InstancedMesh;
  tails: THREE.InstancedMesh;
  pads: { m: THREE.Group; ring: THREE.MeshStandardMaterial; k: number }[];
  notes: Note[];
  until: number;
  combo: number;
  /** Unbroken phrases so far: this is what multiplies the points. */
  run: number;
  points: number;
  /** How late this player presses on average (the television is slow too). */
  lag: number;
  stick: number;
  word: THREE.Sprite;
  wordT: number;
  pose: number;
  poseT: number;
  trip: number;
  stars: { hit: number; of: number; end: number };
  fx: { kind: Attack; t: number; T: number } | null;
  lastPerfect: number;
  strip: HTMLElement;
  shownMult: number;
}

// phrases: < v ^ > = a tap, = holds the one before, . = nothing
const EASY = ['<...>...<...>...', 'v...^...v...^...', '<...<...>...>...', '<.>.....<.>.....', 'v===....^===....', '<...v...^...>...', '<===....>===....'];
const MIDDLE = ['<.>.<.>.v...^...', 'v.v.^...v.v.^...', '<.<.>.>.<.>.v...', '<.v.^.>.<.v.^.>.', '^.^.v.v.<.>.^...', '<===>===v===^...', '<.>.v.^.<===>...', 'v...v...<.>.<.>.'];
const HARD = ['<.>.<>..v.^.v^..', '<..<..<.>..>..>.', '<<.>>.v.<<.>>.^.', '<v^>..v.<v^>..^.', '<.<.>>>.v.v.^^^.', '<===v^v^>===v^v^', '<.>.v^..>.<.^v..', 'v.^.<.><v.^.>.<>'];

const POSES: Pose[] = [
  { a0: [0, 2.35], a1: [-1.1, -0.75], rz: 0.2, sx: -0.24, l1: [0, 0.5], hz: 0.18, hy: 0.4 },
  { a0: [-1.35, 0.75], a1: [-1.35, 0.75], l0: [0, 0.78], l1: [0, 0.78], y: -0.2, hx: 0.12 },
  { a0: [0, 2.8], a1: [0, 2.8], l0: [0, 0.32], l1: [0, 0.32], y: 0.42, hx: -0.22 },
  { a1: [0, 2.35], a0: [-1.1, -0.75], rz: -0.2, sx: 0.24, l0: [0, 0.5], hz: -0.18, hy: -0.4 },
];

export class DanceGame extends ArcadeGame {
  protected readonly kind = 'dance';
  readonly onBeat = true;
  readonly fixedSides = true;
  readonly noTwists: CurveId[] = ['back', 'flip', 'spin', 'swap', 'ads'];
  protected readonly music = 'disko' as const;
  private tracks: Track[] = [];
  private lane = 1.3;
  /** The music's position in beats, and its speed. */
  private pos = 0;
  private bpm = 118;
  private first = 0;
  private stage = new THREE.Group();
  private kurt!: Kurt3D;
  private decks: THREE.Mesh[] = [];
  private balls: THREE.Mesh[] = [];
  private beams: { m: LightBeam; p: number }[] = [];
  private wall!: THREE.ShaderMaterial;
  private share = 0.5;
  private words = new Map<string, THREE.Texture>();
  private speedStep = 0;
  private said = new Set<string>();
  private strips!: HTMLElement;
  private glowPower = 1;
  private plain = false;
  private readonly candy = new THREE.Color();

  protected describe(): ArcadeSpec {
    const r = this.row;
    return {
      title: 'DISKODYSTEN',
      icon: '🕺',
      sub: ['To mod to i takt', 'Dans og sabotage', 'DJ Kurt skruer op'][r],
      perTeam: 2,
      howTo: [
        { icon: 'stick', text: 'Tryk samme vej som pilen' },
        { icon: '🎯', text: 'Lige når den rammer ringen' },
        { icon: '🔥', text: 'Mange i træk giver flere point' },
      ],
      rules: [DANS.rule1, DANS.rule2, r > 0 ? [DANS.row2, DANS.row3][r - 1] : DANS.rule3],
      variant: [DANS.row1, DANS.row2, DANS.row3][r],
      seconds: 50,
    };
  }

  // ═════════════════════════════ the disco ═════════════════════════════

  protected build(): void {
    const two = this.perTeam === 2;
    this.lane = two ? 1.3 : 2;
    const hall = this.makeHall({ a: '#ff2e9a', b: '#22d3ff', hx: 17, hz: 14, empty: true, floor: 5, light: 0.62, ambient: 0.42, shadows: 17 });
    const floor = this.makeFloor({ w: 38, h: 30, tile: 1.27, base: '#0b0818', gap: '#020107', idle: '#5a2bd0', idleK: 0.05, roughness: 0.18 });
    this.stage.add(floor.mesh);
    this.view.pipe.setBloom([0.7, 0.6, 1.05]);
    this.view.style.fine = 1.75;

    // from left to right: the kids' two, the parents' two
    const order = [...this.players].sort((a, b) => (a.team === b.team ? a.slot - b.slot : a.team === 'kids' ? -1 : 1));
    const xs = two ? [-10.35, -4.15, 4.15, 10.35] : [-6.6, 6.6];
    order.forEach((p, i) => this.tracks.push(this.makeTrack(p, xs[i])));

    this.buildBooth();
    this.buildLights();
    this.layer.classList.add('dance');
    this.strips = el('div', 'da-strips');
    this.layer.appendChild(this.strips);
    for (const t of this.tracks) this.strips.appendChild(t.strip);
    this.view.scene.add(this.stage);
    hall.shadows(this.stage);
    this.frame({ hx: two ? 13.5 : 12, hz: 12, pitch: 34, fov: 30, y: 0, top: 0.18 });
    this.drawNotes(0);
    this.placeStrips();
  }

  private makeTrack(p: Player, x: number): Track {
    const w = this.lane * 4;
    const root = new THREE.Group();
    root.position.set(x, 0.55, 0);
    this.stage.add(root);
    const team = new THREE.Color(p.color);
    const road = new THREE.ShaderMaterial({
      transparent: true,
      vertexShader: ROAD_VERT,
      fragmentShader: ROAD_FRAG,
      uniforms: {
        uPos: { value: 0 },
        uUnit: { value: LEN / AHEAD },
        uLane: { value: this.lane },
        uTeam: { value: team },
        uFire: { value: 0 },
        uBeat: { value: 0 },
        uT: { value: 0 },
        uWave: { value: 0 },
        uPower: { value: 1 },
        uFlat: { value: 0 },
        uFlatCol: { value: new THREE.Color() },
        uInk: { value: 0 },
        uFlash: { value: [0, 0, 0, 0] },
        uCol: { value: COLORS.map((c) => new THREE.Color(c)) },
      },
    });
    const plane = new THREE.PlaneGeometry(w + 0.7, LEN + 1.7, 1, 70).rotateX(-Math.PI / 2).translate(0, 0, HIT + 1.7 - (LEN + 1.7) / 2);
    const mesh = new THREE.Mesh(plane, road);
    mesh.userData.noShadow = true;
    mesh.renderOrder = 1;
    root.add(mesh);
    const fog = new THREE.Mesh(
      new THREE.PlaneGeometry(w + 1.4, LEN * 0.62, 1, 1).rotateX(-Math.PI / 2 + 0.12).translate(0, 1.15, HIT - LEN * 0.5),
      new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uK: { value: 0 }, uT: { value: 0 }, uSeed: { value: p.index * 7.3 } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: FOG_FRAG }),
    );
    fog.userData.noShadow = true;
    fog.renderOrder = 7;
    fog.visible = false;
    root.add(fog);

    const r = this.lane * 0.41;
    const candy = new THREE.LatheGeometry([[0, -0.05], [0.7, -0.05], [0.98, 0], [1, 0.14], [0.92, 0.28], [0.72, 0.34], [0, 0.34]].map(([a, b]) => new THREE.Vector2(a * r, b * r * 1.5)), 36);
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => {
      const im = new THREE.InstancedMesh(g, m, n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.count = 0;
      im.userData.noShadow = true;
      root.add(im);
      return im;
    };
    const gems = inst(candy, new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.2, clearcoat: 0.8, emissive: '#ffffff', emissiveIntensity: 0 }), 48);
    glowWithColour(gems.material as THREE.MeshPhysicalMaterial);
    const arrows = inst(arrowGeo(r * 0.66).translate(0, r * 0.53, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(1.15) }), 48);
    const faces = inst(new THREE.CylinderGeometry(r * 1.12, r * 1.12, r * 0.7, 32), [new THREE.MeshStandardMaterial({ color: '#b9c4d8', metalness: 0.6, roughness: 0.3 }), new THREE.MeshBasicMaterial({ map: this.kurtFace() }), new THREE.MeshStandardMaterial({ color: '#8b98b0' })] as unknown as THREE.Material, 12);
    const tails = inst(new THREE.BoxGeometry(r * 0.95, 0.08, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 }), 16);
    const c = new THREE.Color();
    for (let i = 0; i < 48; i++) gems.setColorAt(i, c);
    for (let i = 0; i < 16; i++) tails.setColorAt(i, c);

    // the four rings they must meet
    const pads: Track['pads'] = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      g.position.set((i - 1.5) * this.lane, 0.05, HIT);
      const ring = new THREE.MeshStandardMaterial({ color: COLORS[i], emissive: COLORS[i], emissiveIntensity: 0.5, roughness: 0.3 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r * 1.14, 0.12, 36), new THREE.MeshStandardMaterial({ color: '#171230', roughness: 0.3, metalness: 0.5 }));
      const torus = new THREE.Mesh(new THREE.TorusGeometry(r * 1.08, r * 0.12, 12, 40).rotateX(Math.PI / 2), ring);
      torus.position.y = 0.08;
      const mark = new THREE.Mesh(arrowGeo(r * 0.6), ring);
      mark.rotation.y = TURN[i];
      mark.position.y = 0.05;
      g.add(base, torus, mark);
      g.traverse((o) => (o.userData.noShadow = true));
      root.add(g);
      pads.push({ m: g, ring, k: 0 });
    }

    const word = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, map: this.wordTex('ok') }));
    word.position.set(0, 2.1, HIT - 1.6);
    word.renderOrder = 9;
    word.visible = false;
    root.add(word);

    // the dancer on a cube of light, at the far end
    const cube = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.95, 0.9, 6), [new THREE.MeshStandardMaterial({ color: '#1b1440', roughness: 0.25, metalness: 0.5 }), new THREE.MeshStandardMaterial({ color: p.color, emissive: p.color, emissiveIntensity: 0.5, roughness: 0.3 }), new THREE.MeshStandardMaterial({ color: '#111' })]);
    cube.position.set(x, 0.45, HIT - LEN - 2.3);
    cube.rotation.y = Math.PI / 6;
    this.stage.add(cube);
    const f = p.fig;
    f.root.position.set(x, 0.9, HIT - LEN - 2.3);
    f.root.scale.setScalar(1.95);
    f.root.rotation.set(0, 0, 0);
    f.ring.visible = false;
    f.play(null);
    this.stage.add(f.root);

    const strip = el('div', 'da-strip', `<b>${esc(p.name)}</b><span class="da-keys">${this.keys(p)}</span><i class="da-mult"></i><em class="da-combo"></em>`);
    strip.style.setProperty('--team', p.color);
    return { p, x, root, road, fog, gems, arrows, faces, tails, pads, notes: [], until: 0, combo: 0, run: 0, points: 0, lag: 0, stick: -1, word, wordT: 0, pose: -1, poseT: 0, trip: 0, stars: { hit: 0, of: 0, end: 0 }, fx: null, lastPerfect: -99, strip, shownMult: 1 };
  }

  /** The names of the four buttons on this player's half of the controller (nothing for the half without them). */
  private keys(p: Player): string {
    const inp = this.show.input;
    if (p.bot || (this.perTeam === 2 && p.slot === 0 && inp.shared(p.team))) return '';
    return BUTTONS.map((b, i) => `<u style="--c:${COLORS[i]}">${esc(inp.label(p.team, b, p.slot, true))}</u>`).join('');
  }

  private kurtFace(): THREE.Texture {
    return canvasTex(256, 256, (g, w) => {
      g.fillStyle = '#e8eefb';
      g.fillRect(0, 0, w, w);
      g.translate(w / 2, w / 2);
      g.rotate(Math.PI);
      g.fillStyle = '#141c33';
      g.beginPath();
      g.roundRect(-88, -62, 176, 124, 34);
      g.fill();
      g.fillStyle = '#ff5a5a';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.roundRect(s * 38 - 13, -34, 26, 34, 10);
        g.fill();
      }
      g.strokeStyle = '#ff5a5a';
      g.lineWidth = 11;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(0, 48, 26, Math.PI * 1.2, Math.PI * 1.8);
      g.stroke();
    });
  }

  private wordTex(key: keyof typeof DANS_ORD): THREE.Texture {
    let t = this.words.get(key);
    if (t) return t;
    const [c1, c2] = ({ perfekt: ['#fff7a8', '#ff9d1f'], godt: ['#c8ffd8', '#1fd06a'], ok: ['#ffffff', '#9fb6e8'], forbi: ['#c9c4dc', '#77708f'], av: ['#ffc4c4', '#ff3d3d'], sync: ['#ffd6ff', '#b14dff'] } as Record<string, string[]>)[key] ?? ['#ffffff', '#ff7ad0'];
    t = canvasTex(640, 192, (g, w, h) => {
      let px = 128;
      do g.font = `700 ${px}px Fredoka, sans-serif`;
      while (g.measureText(DANS_ORD[key]).width > w - 50 && (px -= 6) > 40);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 30;
      g.strokeStyle = '#1b0f3d';
      g.strokeText(DANS_ORD[key], w / 2, h / 2 + 4);
      const gr = g.createLinearGradient(0, h * 0.2, 0, h * 0.8);
      gr.addColorStop(0, c1);
      gr.addColorStop(1, c2);
      g.fillStyle = gr;
      g.fillText(DANS_ORD[key], w / 2, h / 2 + 4);
    });
    this.words.set(key, t);
    return t;
  }

  /** Kurt behind two record players, and a wall of light behind him. */
  private buildBooth(): void {
    const z = HIT - LEN - 4.6;
    const g = new THREE.Group();
    g.position.set(0, 0, z);
    const dark = new THREE.MeshStandardMaterial({ color: '#1a1338', roughness: 0.3, metalness: 0.4 });
    const desk = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.6, 1.7), dark);
    desk.position.set(0, 1.3, 1.5);
    const top = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.18, 2), new THREE.MeshStandardMaterial({ color: '#d9deee', roughness: 0.2, metalness: 0.7 }));
    top.position.set(0, 2.68, 1.5);
    const sign = canvasTex(1024, 384, (c, w, h) => {
      c.fillStyle = '#0b0620';
      c.fillRect(0, 0, w, h);
      c.font = '700 230px Fredoka, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const gr = c.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, '#ff2e9a');
      gr.addColorStop(0.5, '#ffe14d');
      gr.addColorStop(1, '#22d3ff');
      c.fillStyle = gr;
      c.fillText('DJ KURT', w / 2, h / 2 + 10);
    });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.2), new THREE.MeshBasicMaterial({ map: sign, color: new THREE.Color('#ffffff').multiplyScalar(1.5) }));
    board.position.set(0, 1.3, 2.37);
    g.add(desk, top, board);
    const vinyl = canvasTex(256, 256, (c, w) => {
      c.fillStyle = '#0c0a14';
      c.fillRect(0, 0, w, w);
      c.strokeStyle = 'rgba(255,255,255,.13)';
      for (let r = 48; r < 126; r += 5) {
        c.beginPath();
        c.arc(w / 2, w / 2, r, 0, 7);
        c.stroke();
      }
      c.fillStyle = '#ff2e9a';
      c.beginPath();
      c.arc(w / 2, w / 2, 40, 0, 7);
      c.fill();
      c.fillStyle = '#ffe14d';
      c.fillRect(w / 2 - 4, w / 2 - 38, 8, 26);
    });
    for (const s of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.08, 40), [dark, new THREE.MeshStandardMaterial({ map: vinyl, roughness: 0.25 }), dark]);
      d.position.set(s * 2.1, 2.84, 1.5);
      g.add(d);
      this.decks.push(d);
    }
    this.kurt = new Kurt3D();
    this.kurt.root.visible = true;
    this.kurt.root.scale.setScalar(1.25);
    this.kurt.root.position.set(0, 1.6, 0);
    g.add(this.kurt.root);
    this.stage.add(g);

    this.wall = new THREE.ShaderMaterial({
      uniforms: { uPos: { value: 0 }, uShare: { value: 0.5 }, uPower: { value: 1 }, uA: { value: new THREE.Color('#ff9d2e') }, uB: { value: new THREE.Color('#3f86ff') } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: WALL_FRAG,
    });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(46, 13), this.wall);
    wall.position.set(0, 6.2, z - 2.4);
    wall.userData.noShadow = true;
    this.stage.add(wall);
  }

  private buildLights(): void {
    // mirror balls: flat little mirrors that catch the coloured lamps
    const mirror = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.08, flatShading: true, envMapIntensity: 3.2 });
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(1.35, 26, 18), mirror);
      b.position.set(s * 7.3, 8.6, HIT - LEN - 4);
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 8), new THREE.MeshBasicMaterial({ color: '#777' }));
      wire.position.set(s * 7.3, 13.6, HIT - LEN - 4);
      this.stage.add(b, wire);
      this.balls.push(b);
    }
    const cols = ['#ff2e9a', '#ffd12e', '#22d3ff', '#8a5cff', '#2fd673', '#ff7a2f', '#ff2e9a', '#22d3ff'];
    cols.forEach((c, i) => {
      const m = lightBeam(c, 1.7, 20);
      m.position.set((i - 3.5) * 5, 14, HIT - LEN - 5);
      this.stage.add(m);
      this.beams.push({ m, p: i * 0.8 });
    });
  }

  protected onDress(style: StyleName): void {
    const flat = DRESS[style].plain;
    this.plain = !!flat;
    this.glowPower = this.plain ? 0.25 : 1;
    // four shades of green can't tell deep blue from black: a flat road, and candies in black and white
    const light = !!flat && new THREE.Color(flat).getHSL({ h: 0, s: 0, l: 0 }).l > 0.35;
    this.candy.set(light ? '#0a0612' : '#ffffff');
    for (const t of this.tracks) {
      (t.arrows.material as THREE.MeshBasicMaterial).color.set(this.plain && !light ? '#05030a' : '#ffffff').multiplyScalar(1.15);
      t.pads.forEach((p, i) => p.ring.color.set(this.plain ? '#ffffff' : COLORS[i]));
      const u = t.road.uniforms;
      u.uFlat.value = this.plain ? 1 : 0;
      u.uFlatCol.value.set(flat ?? '#000000');
      u.uInk.value = light ? 0 : 0.8;
    }
    this.wall.uniforms.uPower.value = this.glowPower;
    for (const t of this.tracks) t.road.uniforms.uPower.value = this.glowPower;
    for (const b of this.beams) b.m.visible = !DRESS[style].plain;
  }

  private placeStrips(): void {
    this.view.cam.updateMatrixWorld(true);
    for (const t of this.tracks) {
      const s = this.view.project(V.set(t.x, 0.55, HIT + 1.35));
      t.strip.style.transform = `translate(-50%, 0) translate(${s.x.toFixed(0)}px, ${Math.min(1006, s.y).toFixed(0)}px) scale(${this.view.style.window.size.toFixed(2)})`;
    }
  }

  // ═════════════════════════════ the music ═════════════════════════════

  protected begin(): void {
    this.bpm = [114, 120, 112][this.row];
    this.show.audio.setTempo(this.bpm);
    this.follow(0);
    // the first arrow on the first beat of a bar
    this.first = Math.ceil((this.pos + AHEAD + 1) / 4) * 4;
    for (const t of this.tracks) t.until = this.first;
    this.placeStrips();
  }

  /** Keeps `pos` on the music, without the little jumps of the sound card's clock. */
  private follow(dt: number): void {
    const b = this.show.audio.beats();
    this.pos += (dt * this.bpm) / 60;
    if (b === null) return;
    const off = b - this.pos;
    if (Math.abs(off) > 0.4) this.pos = b;
    else this.pos += off * Math.min(1, dt * 5);
  }

  /** Writes the next phrases: new ones for everybody, now and then the same for two partners. */
  private write(): void {
    const total = ((this.spec.seconds || 50) * this.bpm) / 60;
    while (this.tracks[0].until < this.pos + AHEAD + 3) {
      const at = this.tracks[0].until;
      const n = Math.round((at - this.first) / PHRASE);
      const far = Math.min(1, (at - this.first) / total);
      // gold when it can be used for something
      const star = n % 4 === 2;
      for (const team of TEAM_IDS) {
        const same = this.perTeam === 2 && (n % 3 === 1 || Math.random() < 0.25);
        let shared = '';
        for (const t of this.tracks.filter((q) => q.p.team === team)) {
          const s: string = same && shared ? shared : this.phrase(team, far, n);
          shared ||= s;
          this.put(t, at, s, star);
        }
      }
    }
  }

  private phrase(team: TeamId, far: number, n: number): string {
    // the kids' are easier (as long as they need it), and it gets harder the further we get
    const lv = 0.49 + 0.7 * (1 - fair.help(team)) + this.row * 0.34 + far * 0.95 - (n === 0 ? 0.7 : 0);
    const r = lv + (Math.random() - 0.5) * 0.7;
    let s = pick(r < 0.7 ? EASY : r < 1.75 ? MIDDLE : HARD);
    const swap = (a: string, b: string) => (s = s.replace(/./g, (c) => (c === a ? b : c === b ? a : c)));
    if (Math.random() < 0.5) swap('<', '>');
    if (Math.random() < 0.5) swap('v', '^');
    if (Math.random() < 0.35) {
      // the other axis
      swap('<', 'v');
      swap('>', '^');
    }
    return s;
  }

  private put(t: Track, at: number, s: string, star: boolean): void {
    const made: Note[] = [];
    for (let i = 0; i < s.length; i++) {
      const dir = WAYS.indexOf(s[i]);
      if (dir < 0) continue;
      let len = 0;
      while (s[i + 1 + len] === '=') len++;
      const wild = Math.random();
      made.push({ b: at + i / 2, dir, len: len ? len / 2 : 0, kind: star ? 'star' : 'tap', st: 0, worth: 0, part: 0, slip: wild < 0.11 ? 99 : (Math.random() + Math.random() - 1) * 0.135 });
    }
    // danced perfectly, every phrase gives the same, easy or hard (one that's held gives more, so it counts for more)
    const all = made.reduce((q, n) => q + (n.len ? 1 + HELD + DONE : 1), 0);
    for (const n of made) {
      n.worth = (WORTH / all) * (star ? 2 : 1);
      n.part = 1 / made.length;
    }
    if (this.row === 2 && !star && Math.random() < 0.75) {
      // Kurt's own face, somewhere there's room for it
      const free = Array.from({ length: 7 }, (_, i) => at + 1.5 + i).filter((b) => made.every((n) => Math.abs(n.b - b) >= 0.5 && !(n.len && b > n.b && b < n.b + n.len + 0.5)));
      if (free.length) made.push({ b: pick(free), dir: Math.floor(Math.random() * 4), len: 0, kind: 'kurt', st: 0, worth: 0, part: 0, slip: Math.random() < 0.07 ? 0 : 99 });
    }
    made.sort((a, b) => a.b - b.b);
    t.notes.push(...made);
    t.until = at + PHRASE;
    if (star) t.stars = { hit: 0, of: made.length, end: at + PHRASE + 0.6 };
  }

  // ═════════════════════════════ playing ═════════════════════════════

  protected press(p: Player, _btn: Btn, spot: Btn): void {
    const dir = BUTTONS.indexOf(spot);
    if (dir < 0) return;
    // the half with the stick has no such buttons: its shoulder button means nothing here
    if (this.perTeam === 2 && p.slot === 0 && this.show.input.shared(p.team)) return;
    const t = this.tracks.find((q) => q.p === p);
    if (t && this.phase === 'play') this.go(t, dir);
  }

  protected tick(dt: number): void {
    this.follow(dt);
    this.write();
    if (this.row === 2) this.turnUp();
    for (const t of this.tracks) {
      this.readStick(t);
      this.roll(t, dt);
      if (t.stars.of && this.pos > t.stars.end) {
        if (t.stars.hit / t.stars.of >= 0.7 && this.row >= 1) this.sabotage(t);
        t.stars.of = 0;
      }
    }
    const { kids, adults } = this.score;
    const to = kids + adults > 20 ? THREE.MathUtils.clamp(0.5 + ((kids - adults) / (kids + adults)) * 1.6, 0.12, 0.88) : 0.5;
    this.share += (to - this.share) * Math.min(1, dt * 2);
  }

  /** A stick or a cross pushed firmly in one direction counts as one press. */
  private readStick(t: Track): void {
    if (t.p.bot) return;
    const { x, y } = t.p.move;
    const [ax, ay] = [Math.abs(x), Math.abs(y)];
    let dir = -1;
    if (Math.max(ax, ay) > 0.55 && Math.max(ax, ay) > 1.35 * Math.min(ax, ay)) dir = ax > ay ? (x < 0 ? 0 : 3) : y > 0 ? 1 : 2;
    else if (Math.max(ax, ay) > 0.35) dir = t.stick;
    if (dir !== t.stick) {
      t.stick = dir;
      if (dir >= 0) this.go(t, dir);
    }
  }
  private holding(t: Track, dir: number): boolean {
    if (t.p.bot) return true;
    if (t.stick === dir) return true;
    return this.show.input.held(t.p.team, BUTTONS[dir], t.p.slot, true);
  }

  private windows(t: Track): [number, number, number] {
    const h = fair.help(t.p.team);
    return [0.057 + 0.008 * h, 0.108 + 0.014 * h, Math.min(0.23, 0.168 + 0.025 * h)];
  }

  /** Somebody pressed: which arrow did they mean? */
  private go(t: Track, dir: number): void {
    t.pads[dir].k = 1;
    t.pose = dir;
    t.poseT = 0.34;
    const sec = 60 / this.bpm;
    const w = this.windows(t);
    let best: Note | null = null;
    let off = 9;
    let other = false;
    for (const n of t.notes) {
      if (n.st !== 0) continue;
      const e = (this.pos - n.b) * sec - t.lag;
      if (e < -w[2]) break;
      if (Math.abs(e) > w[2]) continue;
      if (n.dir === dir) {
        if (n.kind === 'kurt' ? !best && Math.abs(e) < w[1] : Math.abs(e) < Math.abs(off)) {
          best = n;
          off = e;
        }
      } else if (n.kind !== 'kurt' && Math.abs(e) < w[1]) other = true;
    }
    if (!best) {
      // near an arrow that points another way: that costs the streak
      if (other) this.fail(t, false, 0.17);
      return;
    }
    if (best.kind === 'kurt') {
      this.hitKurt(t, best);
      return;
    }
    // the lag drifts slowly towards how this player really presses
    if (!t.p.bot) t.lag = THREE.MathUtils.clamp(t.lag + off * 0.1, -0.09, 0.17);
    const a = Math.abs(off);
    const grade = a < w[0] ? 0 : a < w[1] ? 1 : 2;
    this.hit(t, best, grade);
  }

  private mult(t: Track): number {
    return t.run >= 5 ? 4 : t.run >= 3 ? 3 : t.run >= 1.4 ? 2 : 1;
  }

  private hit(t: Track, n: Note, grade: number): void {
    n.st = n.len ? 3 : 1;
    t.combo++;
    t.run += [1, 0.8, 0.5][grade] * n.part;
    const before = t.shownMult;
    const m = this.mult(t);
    this.give(t, n.worth * [1, 0.72, 0.42][grade] * m);
    this.word(t, (['perfekt', 'godt', 'ok'] as const)[grade]);
    if (n.kind === 'star') t.stars.hit++;
    const at = this.spot(t, n.dir);
    const c = n.kind === 'star' ? '#ffd23f' : COLORS[n.dir];
    this.glow.emit(at, { count: [11, 7, 4][grade], jitter: 0.25, spread: 4, vel: V2.set(0, 4.5, 0), gravity: 7, colors: [c], size: [0.14, 0.38], life: [0.25, 0.6], drag: 1.5 });
    // (faint: with four who dance there are ten of them every second)
    if (grade === 0) this.floor?.ring(t.x + (n.dir - 1.5) * this.lane, HIT, c, 0.3);
    t.p.fig.mood(grade === 0 ? 'happy' : 'wow', 0.8);
    this.sound(grade === 0 ? 'sparkle' : 'pop', { vol: grade === 0 ? 0.14 : 0.16, pitch: 1 + n.dir * 0.12 });
    if (!t.p.bot) this.show.input.rumble(t.p.team, 0.12, grade === 0 ? 0.35 : 0.2, 50, t.p.slot);
    if (grade === 0) {
      this.show.state.count(t.p.member, 'perfects');
      t.lastPerfect = n.b;
      const mate = this.tracks.find((q) => q !== t && q.p.team === t.p.team);
      if (mate && mate.lastPerfect === n.b) this.inSync(t, mate);
    }
    if (m > before) this.levelUp(t, m);
    t.shownMult = m;
    if (t.combo === 40) this.once('combo', DANS.combo);
    this.strip(t);
  }

  private spot(t: Track, dir: number): THREE.Vector3 {
    return t.root.localToWorld(V.set((dir - 1.5) * this.lane, 0.4, HIT));
  }

  private inSync(a: Track, b: Track): void {
    this.give(a, 2.5);
    this.give(b, 2.5);
    this.word(a, 'sync');
    this.word(b, 'sync');
    for (const t of [a, b]) this.glow.emit(V.set(t.x, 3.2, HIT - LEN - 2.3), { count: 14, jitter: 1, spread: 4, vel: V2.set(0, 4, 0), gravity: 5, colors: ['#ffd6ff', '#b14dff', '#ffffff'], size: [0.2, 0.5], life: [0.4, 0.9] });
    if (this.played > 12) this.once('sync', DANS.sync);
  }

  private levelUp(t: Track, m: number): void {
    this.popAt(new THREE.Vector3(t.x, 5.6, HIT - LEN - 2.3), `×${m}`, 'good');
    this.sound('swoosh-up', { vol: 0.4, pitch: 0.8 + m * 0.15 });
    if (m === 4) {
      this.sound('launch', { vol: 0.4 });
      this.once('fire', DANS.fire);
      t.p.fig.mood('effort', 1.5);
    }
  }

  private once(key: string, line: string): void {
    if (this.said.has(key)) return;
    this.said.add(key);
    this.comment(line);
  }

  private give(t: Track, n: number): void {
    t.points = Math.max(0, t.points + n);
    let sum = 0;
    for (const q of this.tracks) if (q.p.team === t.p.team) sum += q.points;
    const v = Math.round(sum);
    if (v !== this.score[t.p.team]) this.setPoints(t.p.team, v);
    this.settleTie();
  }

  /** (`part`: how big a part of the phrase that was. Then a mistake among many arrows doesn't cost more than one among few.) */
  private fail(t: Track, late: boolean, part: number): void {
    const had = t.combo;
    t.combo = 0;
    // one mistake costs a step, not everything: who hits four out of five can hold on to what they've got
    t.run = Math.max(0, Math.min(t.run, 5) - (3.2 - 0.6 * fair.help(t.p.team)) * part);
    t.shownMult = this.mult(t);
    this.word(t, 'forbi');
    t.trip = 0.4;
    if (had > 12) {
      this.sound('wrong', { vol: 0.22, pitch: 1.2 });
      t.p.fig.mood('dizzy', 0.9);
      if (late && had > 24) this.once('miss', DANS.miss);
    }
    this.strip(t);
  }

  private hitKurt(t: Track, n: Note): void {
    n.st = 1;
    this.give(t, -10);
    this.fail(t, false, 0.5);
    this.word(t, 'av');
    this.shake(0.3);
    this.sound('kick', { vol: 0.7 });
    this.sound('error', { vol: 0.4 });
    this.bits.emit(this.spot(t, n.dir), { count: 16, jitter: 0.3, spread: 6, vel: V2.set(0, 6, 0), gravity: 14, colors: ['#e8eefb', '#ff5a5a', '#8b98b0'], size: [0.15, 0.35], life: [0.5, 1] });
    if (!t.p.bot) this.show.input.rumble(t.p.team, 0.9, 0.4, 260, t.p.slot);
    this.comment([DANS.kurtHit1, DANS.kurtHit2]);
  }

  private word(t: Track, key: keyof typeof DANS_ORD): void {
    // "synkron" stays for a moment, whatever comes after
    if (t.wordT > 0.35 && t.word.userData.key === 'sync' && key !== 'av') return;
    t.word.material.map = this.wordTex(key);
    t.word.userData.key = key;
    // (in a quick passage it's there already, and only gives a little jump)
    t.wordT = t.wordT > 0.12 ? 0.55 : 0.62;
    t.word.visible = true;
    t.word.material.opacity = 1;
  }

  private strip(t: Track): void {
    const m = t.shownMult;
    t.strip.classList.toggle('hot', m >= 4);
    const mult = t.strip.querySelector<HTMLElement>('.da-mult')!;
    mult.textContent = m > 1 ? `×${m}` : '';
    const combo = t.strip.querySelector<HTMLElement>('.da-combo')!;
    // (short as soon as there's a multiplier as well: or two partners' signs run into each other)
    combo.textContent = t.combo < 4 ? '' : m > 1 ? `🔥 ${t.combo}` : `${t.combo} i træk`;
  }

  private roll(t: Track, dt: number): void {
    const sec = 60 / this.bpm;
    const late = this.windows(t)[2] + Math.max(0, t.lag);
    while (t.notes.length && (t.notes[0].st === 1 || t.notes[0].st === 2) && t.notes[0].b < this.pos - 2) t.notes.shift();
    for (const n of t.notes) {
      if (n.b > this.pos + 1) break;
      if (n.st === 0 && (this.pos - n.b) * sec > late) {
        n.st = 2;
        if (n.kind !== 'kurt') this.fail(t, true, n.part);
      } else if (n.st === 3) {
        // held: points and sparks as long as the finger stays there
        const done = this.pos >= n.b + n.len;
        if (done || !this.holding(t, n.dir)) {
          n.st = 1;
          if (done) {
            this.sound('sparkle', { vol: 0.2, pitch: 1.4 });
            this.give(t, n.worth * DONE * t.shownMult);
          }
          continue;
        }
        t.pads[n.dir].k = 1;
        t.pose = n.dir;
        t.poseT = 0.2;
        this.give(t, (dt / sec / n.len) * n.worth * HELD * t.shownMult);
        this.glow.emit(this.spot(t, n.dir), { count: 2, jitter: 0.2, spread: 3, vel: V2.set(0, 6, 0), gravity: 9, colors: [COLORS[n.dir], '#ffffff'], size: [0.12, 0.3], life: [0.2, 0.5] });
      }
    }
  }

  protected think(p: Player): void {
    const t = this.tracks.find((q) => q.p === p);
    if (!t) return;
    const sec = 60 / this.bpm;
    for (const n of t.notes) {
      if (n.b > this.pos + 1) break;
      if (n.st === 0 && n.slip < 50 && (this.pos - n.b) * sec >= n.slip) this.go(t, n.dir);
    }
  }

  // ─────────────────────────── sabotage, and DJ Kurt ───────────────────────────

  private sabotage(from: Track): void {
    const foes = this.tracks.filter((q) => q.p.team !== from.p.team && !q.fx);
    const to = foes.length ? pick(foes) : null;
    if (!to) return;
    const kind = pick(['fog', 'wave', 'roll', 'mini'] as const);
    const a = new THREE.Vector3(from.x, 4, HIT - LEN - 2.3);
    const b = new THREE.Vector3(to.x, 1, HIT - LEN * 0.55);
    this.sound('launch', { vol: 0.6 });
    from.p.fig.mood('happy', 1.5);
    void this.tl.tween(0.75, (k) => {
      V.lerpVectors(a, b, k);
      V.y += Math.sin(k * Math.PI) * 5;
      this.glow.emit(V, { count: 6, jitter: 0.3, spread: 1.5, colors: ['#ffd23f', '#ff5fa8', '#ffffff'], size: [0.3, 0.8], life: [0.3, 0.6], drag: 2 });
    }).then(() => {
      if (!this.alive || this.phase !== 'play') return;
      this.strike(to, kind);
      this.comment(DANS[kind]);
    });
  }

  private strike(to: Track, kind: Attack): void {
    to.fx = { kind, t: 0, T: kind === 'roll' ? 4.2 : 6 };
    this.popAt(new THREE.Vector3(to.x, 2.5, HIT - LEN * 0.5), DANS_ORD[kind], 'bad');
    this.sound('boom', { vol: 0.35, pitch: 1.5 });
    this.floor?.ring(to.x, HIT - LEN * 0.5, '#ff5fa8', 0.8);
    if (!to.p.bot) this.show.input.rumble(to.p.team, 0.6, 0.6, 220, to.p.slot);
  }

  private turnUp(): void {
    const at = [0.24, 0.48, 0.72][this.speedStep];
    if (at === undefined || this.played < (this.spec.seconds || 50) * at) return;
    // on the first beat of a bar
    if (Math.floor(this.pos) % 4 !== 0) return;
    this.speedStep++;
    this.bpm = [112, 124, 136, 147][this.speedStep];
    this.show.audio.setTempo(this.bpm);
    this.message(`${this.bpm} BPM! 🎧`, 'warn', 1.6);
    this.comment([DANS.speed1, DANS.speed2, DANS.speed3][this.speedStep - 1], true);
    this.shake(0.35);
    this.sound('drumroll', { vol: 0.4 });
    this.floor?.flash('#ff2e9a', 0.8);
    // and he presses a button he knows nothing about
    const kind = pick(['fog', 'wave', 'roll', 'mini'] as const);
    void this.tl.wait(5).then(() => {
      if (this.alive && this.phase === 'play') for (const t of this.tracks) if (!t.fx) this.strike(t, kind);
    });
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  /** In the dark you need to see the arrows, not yourself. */
  protected lightAt(p: Player, out: THREE.Vector3): number {
    const t = this.tracks.find((q) => q.p === p);
    out.set(t?.x ?? 0, 0.6, HIT - 3.4);
    return this.perTeam === 2 ? 0.2 : 0.27;
  }

  protected idle(dt: number): void {
    if (this.phase !== 'play') this.follow(dt);
    const t = this.time;
    const f = ((this.pos % 1) + 1) % 1;
    const beat = Math.pow(1 - f, 3);
    const g = this.glowPower;
    // THE LIGHT IS CALM. It drifts and swells with the tune, but nothing blinks on the beat: it's Kurt,
    // the dancers and the arrows who keep time. (Everything here goes by `pos`, the beats of the music.)
    this.wall.uniforms.uPos.value = this.pos;
    this.wall.uniforms.uShare.value = this.share;
    for (const b of this.balls) b.rotation.y += dt * 0.7;
    this.decks.forEach((d, i) => (d.rotation.y -= dt * (3.5 + (this.speedStep * i))));
    this.kurt.update(dt, this.show.kurt.mouth, this.show.kurt.speaking);
    this.kurt.root.position.y = 1.6 + beat * 0.16;
    this.kurt.root.rotation.z = Math.sin(this.pos * Math.PI) * 0.09;
    this.beams.forEach((b, i) => {
      b.m.rotation.z = Math.sin(this.pos * 0.15 + b.p) * 0.45;
      b.m.rotation.x = 0.28 + Math.sin(this.pos * 0.11 + b.p) * 0.2;
      b.m.material.uniforms.uK.value = (this.phase === 'play' || this.phase === 'ready' ? 0.3 : 0.14) + Math.sin(this.pos * 0.24 + i * 1.9) * 0.08;
    });
    // spots from the mirror balls wander across the floor
    for (let i = 0; i < 10; i++) {
      const a = this.pos * 0.08 + (i / 10) * Math.PI * 2;
      this.floor?.lamp(i, Math.cos(a * 1.3 + i) * 15, Math.sin(a) * 11 - 2, SPOTS[i % SPOTS.length], 2.4, 0.42 * g);
    }
    if (this.phase === 'won' || this.phase === 'outro') return;
    this.drawNotes(dt);
    for (const tr of this.tracks) this.dancer(tr, dt, f);
    this.placeStrips();
    for (const tr of this.tracks) if (tr.shownMult >= 4 && this.phase === 'play') this.burn(tr, t);
  }

  private burn(t: Track, time: number): void {
    const w = this.lane * 2 + 0.2;
    for (const s of [-1, 1]) {
      const z = HIT + 1 - ((time * 9 + (s + 1) * 4) % (LEN * 0.9));
      if (Math.random() < 0.6) this.glow.emit(V.set(t.x + s * w, 0.8, z), { count: 1, jitter: 0.25, spread: 0.7, vel: V2.set(0, 2.6, 0), colors: ['#ff5a1f', '#ffa02e'], size: [0.25, 0.6], life: [0.4, 0.8], drag: 1 });
    }
  }

  private dancer(t: Track, dt: number, f: number): void {
    const fig = t.p.fig;
    t.poseT -= dt;
    t.trip -= dt;
    const s = Math.sin(this.pos * Math.PI);
    const up = Math.abs(s);
    if (t.trip > 0 && t.poseT <= 0) fig.pose({ rx: 0.42, a0: [-1.2, 0.9], a1: [-0.7, 1.2], hx: 0.3, y: -0.06, rz: Math.sin(this.time * 20) * 0.08 }, 1 - Math.exp(-dt * 18));
    else if (t.poseT > 0 && t.pose >= 0) fig.pose(POSES[t.pose], 1 - Math.exp(-dt * 26));
    else {
      // in between, everybody just grooves
      const hot = t.shownMult / 4;
      fig.pose({ a0: [-0.5 - 0.55 * s, 0.35 + hot * 0.5], a1: [-0.5 + 0.55 * s, 0.35 + hot * 0.5], sx: s * 0.13, rz: -s * 0.07, ry: s * 0.2, y: up * (0.05 + hot * 0.12), l0: [s * 0.18, 0.1], l1: [-s * 0.18, 0.1], hz: s * 0.09 }, 1 - Math.exp(-dt * 11));
    }
    fig.root.position.y = 0.9 + Math.pow(1 - f, 4) * 0.03;
  }

  private drawNotes(dt: number): void {
    const U = LEN / AHEAD;
    const col = new THREE.Color();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const at = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const t = this.time;
    const f = ((this.pos % 1) + 1) % 1;
    for (const tr of this.tracks) {
      let wave = 0;
      let mini = 0;
      let fog = 0;
      let roll = 0;
      if (tr.fx) {
        const x = tr.fx;
        x.t += dt;
        const k = Math.min(1, x.t * 2.5, (x.T - x.t) * 2.5);
        if (x.kind === 'wave') wave = k;
        else if (x.kind === 'mini') mini = k;
        else if (x.kind === 'fog') fog = k;
        else {
          const r = Math.min(1, x.t / x.T);
          roll = (r * r * (3 - 2 * r)) * Math.PI * 4;
        }
        if (x.t >= x.T) tr.fx = null;
      }
      tr.root.rotation.z = roll;
      tr.root.position.y = 0.55 + Math.abs(Math.sin(roll)) * this.lane * 1.7;
      tr.fog.visible = fog > 0.01;
      tr.fog.material.uniforms.uK.value = fog;
      tr.fog.material.uniforms.uT.value = t;
      const u = tr.road.uniforms;
      u.uPos.value = this.pos;
      u.uT.value = t;
      u.uWave.value = wave;
      u.uBeat.value = Math.pow(1 - f, 3);
      u.uFire.value += ((tr.shownMult - 1) / 3 - u.uFire.value) * Math.min(1, dt * 4);
      const flash = u.uFlash.value as number[];
      tr.pads.forEach((p, i) => {
        p.k = Math.max(0, p.k - dt * 4);
        flash[i] = p.k;
        p.m.scale.setScalar(1 - p.k * 0.12 + Math.pow(1 - f, 5) * 0.05);
        p.ring.emissiveIntensity = (0.45 + p.k * 1.2 + Math.pow(1 - f, 4) * 0.12) * (0.35 + 0.65 * this.glowPower);
      });
      const bend = (z: number) => Math.sin((HIT - z) * 0.42 + t * 3.1) * 1.25 * wave * Math.min(1, (HIT - z) / 7);
      let a = 0;
      let k = 0;
      let l = 0;
      for (const n of tr.notes) {
        if (n.b > this.pos + AHEAD) break;
        const held = n.st === 3;
        if (n.st === 1 || (n.st === 2 && this.pos - n.b > 0.7)) continue;
        const z = held ? HIT : HIT - (n.b - this.pos) * U;
        const x = (n.dir - 1.5) * this.lane + bend(z);
        const grow = Math.min(1, (this.pos + AHEAD - n.b) * 1.6);
        const lost = n.st === 2 ? Math.max(0, 1 - (this.pos - n.b) * 1.5) : 1;
        const size = grow * lost * (1 - mini * 0.52) * (1 + Math.pow(1 - f, 4) * 0.06) * (this.plain ? 1.16 : 1);
        if (n.len && l < 16) {
          const end = Math.min(HIT + 99, HIT - (n.b + n.len - this.pos) * U);
          const far = Math.max(end, HIT - LEN);
          const long = z - far;
          if (long > 0.05) {
            m.compose(at.set((n.dir - 1.5) * this.lane + bend((z + far) / 2), 0.09, (z + far) / 2), q.identity(), sc.set(1 - mini * 0.4, 1, long));
            tr.tails.setMatrixAt(l, m);
            tr.tails.setColorAt(l, col.set(n.st === 2 ? '#4b4663' : COLORS[n.dir]).multiplyScalar(held ? 2.4 : 1.1));
            l++;
          }
        }
        if (n.kind === 'kurt') {
          if (k < 12) {
            m.compose(at.set(x, 0.3, z), q.setFromEuler(e.set(0.42, Math.sin(t * 9 + n.b) * 0.25, 0)), sc.setScalar(size));
            tr.faces.setMatrixAt(k++, m);
          }
          continue;
        }
        if (a >= 48) continue;
        q.setFromEuler(e.set(0.3, 0, 0));
        m.compose(at.set(x, 0.16, z), q, sc.setScalar(size));
        tr.gems.setMatrixAt(a, m);
        const star = n.kind === 'star';
        tr.gems.setColorAt(a, n.st === 2 ? col.set('#4b4663') : this.plain ? this.candy : star ? col.set('#e89400').lerp(WHITE, 0.22 + 0.22 * Math.sin(t * 10 + n.b * 3)) : col.set(DEEP[n.dir]));
        q.setFromEuler(e.set(0.3, 0, 0)).multiply(Q.setFromAxisAngle(UPV, TURN[n.dir]));
        m.compose(at, q, sc);
        tr.arrows.setMatrixAt(a, m);
        a++;
      }
      tr.gems.count = tr.arrows.count = a;
      tr.faces.count = k;
      tr.tails.count = l;
      for (const im of [tr.gems, tr.arrows, tr.faces, tr.tails]) {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
      if (tr.wordT > 0) {
        tr.wordT -= dt;
        const p = 1 - tr.wordT / 0.62;
        const pop = p < 0.18 ? 0.7 + (p / 0.18) * 0.45 : 1.15 - Math.min(0.15, (p - 0.18) * 0.8);
        const wide = this.lane * 2.7;
        tr.word.scale.set(wide * pop, wide * 0.3 * pop, 1);
        tr.word.position.y = 2 + p * 0.5;
        tr.word.material.opacity = Math.min(1, (1 - p) * 3.5);
        if (tr.wordT <= 0) tr.word.visible = false;
      }
    }
  }

  protected onWon(): void {
    for (const t of this.tracks) t.root.visible = false;
    this.strips.remove();
  }
  protected partyAt(): THREE.Vector3 {
    return new THREE.Vector3(0, 0, 2);
  }

  exit(): void {
    for (const t of this.words.values()) t.dispose();
    super.exit();
  }
}

const V = new THREE.Vector3();
const V2 = new THREE.Vector3();
const Q = new THREE.Quaternion();
const UPV = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color('#ffffff');
/** The arrows' own colours: deep enough for the white to stand out. */
const DEEP = ['#0a6df0', '#0aa84a', '#eda600', '#ec1a3c'];
const SPOTS = ['#ff2e9a', '#22d3ff', '#ffd12e', '#8a5cff', '#2fd673'];

/** A flat arrow that points away from the viewer. */
function arrowGeo(r: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (const [i, [x, y]] of [[0, 1], [0.92, 0.08], [0.4, 0.08], [0.4, -0.85], [-0.4, -0.85], [-0.4, 0.08], [-0.92, 0.08]].entries()) {
    if (i) s.lineTo(x * r, y * r);
    else s.moveTo(x * r, y * r);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: r * 0.12, bevelEnabled: true, bevelSize: r * 0.09, bevelThickness: r * 0.08, bevelSegments: 3 }).rotateX(-Math.PI / 2);
}

/** An instanced material that also glows a little in each piece's own colour. */
function glowWithColour(m: THREE.MeshPhysicalMaterial): void {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * diffuseColor.rgb * 0.55;');
  };
}

const ROAD_VERT = /* glsl */ `
  uniform float uWave, uT;
  varying vec2 vP;
  void main() {
    vec3 p = position;
    float d = ${HIT.toFixed(1)} - p.z;
    vP = vec2(p.x, d);
    p.x += sin(d * 0.42 + uT * 3.1) * 1.25 * uWave * clamp(d / 7.0, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;

const ROAD_FRAG = /* glsl */ `
  uniform float uPos, uUnit, uLane, uFire, uBeat, uT, uPower, uFlat, uInk;
  uniform vec3 uFlatCol;
  uniform vec3 uTeam; uniform float uFlash[4]; uniform vec3 uCol[4];
  varying vec2 vP;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    float d = vP.y;
    float lx = vP.x / uLane + 2.0;
    float inside = step(0.0, lx) * step(lx, 4.0);
    vec3 c = vec3(0.022, 0.016, 0.05);
    int i = int(clamp(floor(lx), 0.0, 3.0));
    // every other lane a shade lighter
    c += inside * mod(float(i), 2.0) * vec3(0.012, 0.01, 0.03);
    float sep = (1.0 - smoothstep(0.0, 0.035, abs(fract(lx + 0.5) - 0.5))) * inside;
    c += uTeam * sep * 0.22 * (0.6 + 0.4 * uPower);
    // a line for every beat, rolling with the arrows
    float b = d / uUnit + uPos;
    float q = abs(fract(b + 0.5) - 0.5) * uUnit;
    float bar = step(mod(floor(b + 0.5) + 0.01, 4.0), 0.5);
    c += (uTeam + 0.25) * (1.0 - smoothstep(0.0, 0.075, q)) * inside * mix(0.16, 0.6, bar);
    // the lane lights up when you press
    c += uCol[i] * uFlash[i] * inside * exp(-max(d, 0.0) * 0.3) * (0.35 + 0.65 * uPower) * 0.45;
    // rails, hotter and hotter
    float rail = (1.0 - smoothstep(0.02, 0.17, abs(abs(vP.x) - 2.0 * uLane - 0.16)));
    vec3 hot = mix(uTeam, vec3(1.0, 0.42, 0.06), uFire);
    c += hot * rail * (0.95 + uBeat * 0.08 + uFire * 1.3) * (0.45 + 0.55 * uPower);
    // flames licking in from the sides
    float lick = clamp(abs(vP.x) / (2.0 * uLane), 0.0, 1.0);
    vec2 fp = vec2(vP.x * 1.7, d * 0.75 + uT * 1.9);
    float n = noise(fp) * 0.55 + noise(fp * 2.3 + 5.0) * 0.3 + noise(fp * 4.9 + 9.0) * 0.15;
    float fl = smoothstep(0.48, 1.0, n * 0.75 + pow(lick, 2.6) * 0.62) * uFire * inside;
    c += mix(hot * 0.9, vec3(1.6, 1.1, 0.35), fl * fl) * fl * 0.95 * uPower;
    if (uFlat > 0.5) {
      // old computers: a flat road with drawn lines
      c = mix(uFlatCol, vec3(uInk), clamp(sep * 0.5 + rail + (1.0 - smoothstep(0.0, 0.09, q)) * inside * mix(0.25, 0.7, bar), 0.0, 1.0));
      c = mix(c, vec3(1.0 - uInk), uFlash[i] * inside * exp(-max(d, 0.0) * 0.35) * 0.5);
    }
    float far = 1.0 - smoothstep(${(LEN - 4.5).toFixed(1)}, ${LEN.toFixed(1)}, d);
    float near = smoothstep(-1.7, -0.9, d);
    gl_FragColor = vec4(c, far * near * mix(0.86, 1.0, rail));
  }`;

const FOG_FRAG = /* glsl */ `
  uniform float uK, uT, uSeed; varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1 + 3.0) * 0.28 + noise(p * 4.3 + 7.0) * 0.15 + noise(p * 8.7) * 0.07; }
  void main() {
    // it rolls towards the players, and curls on the way
    vec2 p = vUv * vec2(2.7, 4.2) + vec2(uSeed, uT * 0.34);
    vec2 curl = vec2(fbm(p * 0.8 + vec2(0.0, uT * 0.2)), fbm(p * 0.8 + vec2(5.2, 1.3 - uT * 0.16)));
    vec2 q = p + curl * 1.9;
    float n = fbm(q);
    // brighter where a billow turns towards the lamps at the back
    float lit = clamp(0.5 + (n - fbm(q + vec2(0.1, 0.24))) * 3.4, 0.0, 1.0);
    // ragged edges
    vec2 rim = min(vUv, 1.0 - vUv) + (n - 0.5) * vec2(0.34, 0.26);
    float a = smoothstep(0.02, 0.2, rim.x) * smoothstep(0.02, 0.16, rim.y) * mix(0.93, 1.0, n) * uK;
    vec3 c = mix(vec3(0.05, 0.032, 0.1), vec3(0.4, 0.34, 0.56), lit * lit * (0.35 + 0.75 * n));
    // and the disco lights shine up through it
    float glow = 0.62;
    c += vec3(0.9, 0.08, 0.42) * pow(noise(p * 0.62 + vec2(uT * 0.21, 3.0)), 3.0) * 0.5 * glow;
    c += vec3(0.03, 0.4, 0.8) * pow(noise(p * 0.7 + vec2(9.0, -uT * 0.18)), 3.0) * 0.5 * glow;
    gl_FragColor = vec4(c, a);
  }`;

const WALL_FRAG = /* glsl */ `
  uniform float uPos, uShare, uPower; uniform vec3 uA, uB; varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  // slow hills of light that roll along the wall
  float level(float col, float t) {
    float x = col / 46.0;
    float s = 0.52 + 0.2 * sin(x * 8.0 + t * 0.21) + 0.15 * sin(x * 19.0 - t * 0.3 + 1.7) + 0.1 * sin(x * 37.0 + t * 0.4);
    return 0.12 + 0.66 * s * (1.0 - abs(x - 0.5) * 0.9);
  }
  void main() {
    vec2 g = vUv * vec2(46.0, 20.0);
    vec2 id = floor(g), f = fract(g) - 0.5;
    float cell = (1.0 - smoothstep(0.36, 0.44, max(abs(f.x), abs(f.y))));
    float h = level(id.x, uPos) * 20.0;
    // (every lamp fades up and down as the hill passes)
    float on = clamp(h - id.y, 0.0, 1.0);
    float top = max(0.0, 1.0 - abs(h - 0.5 - id.y) * 0.8);
    // the wall belongs to whoever leads
    float side = smoothstep(uShare - 0.015, uShare + 0.015, vUv.x);
    vec3 c = mix(uA, uB, side);
    c = mix(c, vec3(1.0, 0.25, 0.65), smoothstep(6.0, 17.0, id.y) * 0.7);
    vec3 col = vec3(0.008, 0.005, 0.02) + c * cell * (on * 0.36 + top * 0.55) * (0.4 + 0.6 * uPower);
    // a slow pattern in the lamps that are off
    col += cell * (1.0 - on) * vec3(0.05, 0.02, 0.1) * pow(max(0.0, 0.5 + 0.5 * sin(uPos * 0.22 + hash(id) * 6.283)), 6.0);
    gl_FragColor = vec4(col * (1.0 - smoothstep(0.72, 1.02, vUv.y)), 1.0);
  }`;
