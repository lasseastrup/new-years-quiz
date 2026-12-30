import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { KURVE, KURVE_TEKST } from '../../content/spil/kurve.ts';
import { BTN_COLORS, type PadEvent } from '../../engine/input.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { clamp, ease, esc, lerp, pick, rand } from '../../engine/util.ts';
import { plate } from '../../figures/shapes.ts';
import type { Cube } from './homes.ts';
import { MotherCam } from './mother.ts';
import { Stage3D, V } from './stage3d.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Kurt's mother calls in the middle of the quiz, on a telephone the size of a
//  house. He would rather not answer; somebody in the living room will. She has
//  brought the family album, and she has a favourite field.
// ─────────────────────────────────────────────────────────────────────────────

const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const W = 5.0;
const H = 10.0;
/** The middle of the phone when it's up. */
const UP = V(0, 5.75, 6.4);
const PATIENCE = 14;

type Self = 'shock' | 'shy' | 'cover' | 'smile';

export class MomCall extends Stage3D {
  private mom = new MotherCam(KURVE_TEKST.momPhotos);
  private phone = new THREE.Group();
  private pictureMat = new THREE.MeshBasicMaterial({ map: this.mom.target.texture, toneMapped: false });
  private readonly ui = document.createElement('canvas');
  private readonly uiTex: THREE.CanvasTexture;
  private state: 'ring' | 'call' | 'static' | 'off' = 'ring';
  private self: Self = 'shock';
  private heart!: THREE.Mesh;
  private buzz = 0;
  private uiT = 0;
  private callT = 0;
  private answered = false;
  private ringT = 0;
  private momTalks = false;
  private bots = new URLSearchParams(location.search).has('bots');

  constructor(...a: ConstructorParameters<typeof Stage3D>) {
    super(...a);
    this.ui.width = 512;
    this.ui.height = 1024;
    this.uiTex = new THREE.CanvasTexture(this.ui);
    this.uiTex.colorSpace = THREE.SRGBColorSpace;
    this.build();
  }

  private build(): void {
    const black = new THREE.MeshStandardMaterial({ color: '#15131c', roughness: 0.22, metalness: 0.3, envMapIntensity: 2 });
    const cover = new THREE.MeshStandardMaterial({ color: '#7a35ff', roughness: 0.4, emissive: '#3a10a0', emissiveIntensity: 0.35 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(W + 0.5, H + 0.62, 0.5, 6, 0.24), black);
    const back = new THREE.Mesh(new RoundedBoxGeometry(W + 0.86, H + 0.98, 0.5, 6, 0.25), cover);
    back.position.z = -0.24;
    // the screen, with round corners
    const s = new THREE.Shape();
    const x = W / 2;
    const y = H / 2;
    const r = 0.55;
    s.moveTo(-x + r, -y);
    s.lineTo(x - r, -y);
    s.quadraticCurveTo(x, -y, x, -y + r);
    s.lineTo(x, y - r);
    s.quadraticCurveTo(x, y, x - r, y);
    s.lineTo(-x + r, y);
    s.quadraticCurveTo(-x, y, -x, y - r);
    s.lineTo(-x, -y + r);
    s.quadraticCurveTo(-x, -y, -x + r, -y);
    const geo = new THREE.ShapeGeometry(s, 10);
    const p = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / W + 0.5, p.getY(i) / H + 0.5);
    const picture = new THREE.Mesh(geo, this.pictureMat);
    picture.position.z = 0.262;
    const over = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.uiTex, color: '#cfcfcf', transparent: true, toneMapped: false, depthWrite: false }));
    over.position.z = 0.27;
    over.renderOrder = 3;
    const ear = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.2, 0.05, 4, 0.024), black);
    ear.position.set(0, H / 2 - 0.36, 0.29);
    this.phone.add(back, body, picture, over, ear);
    this.phone.position.copy(UP).setY(-H * 0.75);
    this.heart = new THREE.Mesh(
      plate((q) => {
        q.moveTo(0, -0.95);
        q.bezierCurveTo(-1.7, 0.2, -0.95, 1.35, 0, 0.55);
        q.bezierCurveTo(0.95, 1.35, 1.7, 0.2, 0, -0.95);
      }, 0.3, 0.16),
      new THREE.MeshStandardMaterial({ color: '#ff2f78', roughness: 0.2, emissive: '#ff1a60', emissiveIntensity: 0.6, envMapIntensity: 2 }),
    );
    this.heart.visible = false;
    this.set.add(this.phone, this.heart);
    this.drawUi();
  }

  protected async script(): Promise<void> {
    const { show, mom, phone } = this;
    const kurt = show.kurt3d;
    const a = show.audio;
    const home = kurt.root.position.clone();
    void show.stage.prepare(mom.scene, mom.cam);
    this.ready();
    this.home.meter(false);
    a.setIntensity(0.08, 0.8);

    // ── it rings ──
    this.ringT = 0.01;
    // (it comes up right where they stand)
    const { crew } = this.home.fair;
    crew.watch(5.6, 6.4, [0, 6, 7]);
    kurt.setMood('wow', 3);
    kurt.eyeLook.set(-0.6, -0.2);
    void this.cam(V(0.6, 6.4, 23.4), V(0.6, 5.9, 6), 1.5);
    await this.wait(0.5);
    // through the ice
    this.thump(V(0, 0.3, 6.6), 1.6);
    this.sound('crunch', { pitch: 0.6 });
    for (const x of [-2, 2]) this.bits.emit(V(x, 0.3, 7), { count: 34, jitter: 0.8, spread: 4, vel: V(0, 7, 1), colors: ['#bfe6ff', '#ffffff', '#7fc4f5'], size: [0.16, 0.42], life: [0.8, 1.5], gravity: -16, drag: 0.4 });
    void this.wait(0.3).then(() => crew.react('shock', 1.8, 'wow'));
    await this.tl.tween(1.0, (k) => {
      phone.position.y = lerp(-H * 0.75, UP.y, k);
      phone.rotation.set(-0.1 + (1 - k) * 0.5, (1 - k) * 1.6, 0);
    }, ease.outBack);
    // Kurt hides behind his own telephone
    kurt.setMood('sad', 9);
    void this.fly(home, V(4.05, 1.2, 4.4), 0.7, -0.15);
    await this.wait(0.35);
    const no = this.say(KURVE.mom1, { bubble: false });
    no.catch(() => {});
    await this.wait(1.5);

    // ── they aren't supposed to ──
    const btn = (t: (typeof TEAM_IDS)[number]) => `<em class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(show.input.label(t, 'A'))}</em>`;
    const ask = this.html('fw-ask mom-ask', `${btn('kids')}<b>${esc(KURVE_TEKST.momAnswer)}</b>${show.input.label('adults', 'A') === show.input.label('kids', 'A') ? '' : btn('adults')}`);
    ask.style.setProperty('--team', '#2fd15a');
    this.answered = false;
    if (this.bots) void this.wait(1.6).then(() => (this.answered = true));
    await this.until(() => this.answered, PATIENCE);
    ask.classList.add('gone');
    this.ringT = 0;
    this.sound('beep', { pitch: 1.3 });
    this.sound('beep', { pitch: 1.7, delay: 0.12 });
    show.kurt.skip();

    // ── contact ──
    this.state = 'static';
    kurt.setMood('wow', 3);
    await this.wait(0.55);
    this.state = 'call';
    this.callT = 0;
    this.sound('plop');
    mom.near = 1;
    mom.shake = 1;
    mom.face = 'wow';
    crew.react('wave', 3, 'happy');
    void this.cam(V(0, 6.0, 18.6), V(0, 5.75, 6.4), 1.1);
    await this.mother(KURVE.mor1);
    mom.face = 'open';
    void this.tl.tween(1.1, (k) => (mom.near = 1 - k), ease.inOutCubic);
    this.self = 'smile';
    await this.fly(kurt.root.position.clone(), V(4.6, 0.3, 8.3), 0.8, -0.55);
    kurt.setMood('happy', 3);
    void kurt.wave(2);
    await this.say(KURVE.mom2, { bubble: false });

    // she tries to turn it round, and does
    mom.face = 'happy';
    mom.waving = true;
    const eat = this.mother(KURVE.mor2);
    eat.catch(() => {});
    await this.wait(1.0);
    mom.waving = false;
    mom.face = 'open';
    this.sound('whoosh', { pitch: 0.8, vol: 0.6 });
    mom.shake = 2;
    await this.tl.tween(0.8, (k) => (mom.roll = Math.PI * k), ease.inOutCubic);
    await eat;
    kurt.puppet({ armL: [0.5, 0.2, 1], armR: [0.5, 0.2, 1], lean: 0, roll: 0.5, turn: 0, nod: 0 });
    await this.say(KURVE.mom3, { bubble: false });
    kurt.puppet(null);
    // back again, with a finger in the way
    await this.tl.tween(0.35, (k) => (mom.thumb = k));
    this.sound('squeak', { pitch: 1.3 });
    await this.tl.tween(0.9, (k) => (mom.roll = Math.PI * (1 + k)), ease.inOutCubic);
    mom.roll = 0;
    await this.wait(0.3);
    void this.tl.tween(0.45, (k) => (mom.thumb = 1 - k)).then(() => (mom.shake = 1));
    this.self = 'shy';
    kurt.setMood('brave', 3);
    await this.say(KURVE.mom4, { bubble: false });

    // ── the family album ──
    mom.face = 'happy';
    const album = this.mother(KURVE.mor3);
    album.catch(() => {});
    await this.wait(1.9);
    this.self = 'shock';
    kurt.setMood('wow', 2);
    void this.cam(V(0, 5.8, 17.3), V(0, 5.75, 6.4), 1);
    for (let i = 0; i < KURVE_TEKST.momPhotos.length; i++) {
      mom.show(i);
      this.sound('paper', { pitch: 1 + i * 0.1 });
      await this.tl.tween(0.35, (k) => (mom.photo = k), ease.outBack);
      this.sound('shutter', { vol: 0.5 });
      // they've never seen him like that
      crew.react('laugh', 1.6, 'happy');
      if (i === 1) {
        // enough!
        this.say(KURVE.mom5, { bubble: false }).catch(() => {});
        this.self = 'cover';
        void this.cover();
      }
      await this.wait(i === 1 ? 1.7 : 1.5);
      await this.tl.tween(0.2, (k) => (mom.photo = 1 - k), ease.inCubic);
    }
    await this.until(() => !show.kurt.speaking, 4);

    // ── her favourite ──
    // (not one that's behind the telephone)
    const free = this.home.cubes().filter((c) => !c.used && c.col !== 2);
    const all = this.home.cubes().filter((c) => !c.used);
    const c = pick(free.length ? free : all);
    if (c) {
      mom.face = 'open';
      const line = this.mother(KURVE.mor4);
      line.catch(() => {});
      void this.cam(V(0, 9.6, 24.5), V(0, 7.4, 3), 1.5);
      await this.wait(1.7);
      mom.face = 'kiss';
      await this.wait(0.35);
      await this.kiss(c);
      this.home.favourite(c);
      mom.face = 'happy';
      await line;
    }

    // ── good night ──
    // she has found the filters
    this.sound('sparkle');
    mom.cat = true;
    this.sound('meow', { pitch: 1.2, vol: 0.7 });
    mom.face = 'open';
    mom.waving = true;
    kurt.setMood('hang', 3);
    crew.react('wave', 3.5, 'happy');
    void this.cam(V(0, 6.6, 20), V(0, 5.75, 6.4), 1.4);
    await this.mother(KURVE.mor5);
    mom.face = 'kiss';
    await this.wait(0.5);
    // where does one switch it off?
    void this.tl.tween(0.5, (k) => (mom.near = k * 0.9), ease.inCubic);
    await this.tl.tween(0.5, (k) => (mom.thumb = k), ease.inCubic);
    this.state = 'static';
    this.sound('beep', { pitch: 0.7 });
    this.sound('beep', { pitch: 0.7, delay: 0.28 });
    await this.wait(0.5);
    this.state = 'off';
    await this.wait(0.35);
    // it falls flat on its face, right in front of us
    this.sound('squeak', { pitch: 0.5 });
    const half = H / 2 + 0.3;
    const foot = V(0, UP.y - half * Math.cos(0.1), UP.z + half * Math.sin(0.1));
    void this.cam(V(0, 8.6, 24), V(0, 5.4, 6.4), 0.9, ease.inOutSine);
    crew.react('shock', 2, 'wow');
    await this.tl.tween(0.9, (k) => {
      const lean = -0.1 + 1.6 * k;
      phone.rotation.x = lean;
      phone.position.set(0, foot.y + half * Math.cos(lean), foot.z + half * Math.sin(lean));
    }, ease.inCubic);
    this.thump(V(0, 0.3, 12), 2.2);
    for (const x of [-3, 3]) this.thump(V(x, 0.2, 14), 0.9);
    const flat = phone.position.y;
    void this.tl.tween(0.9, (k) => (phone.position.y = flat - 2.4 * k), ease.inCubic, 0.45);

    // ── never again ──
    a.setIntensity(0.1, 0.5);
    void this.fly(kurt.root.position.clone(), home, 1.1, -0.5);
    kurt.setMood('sad', 4);
    await this.camHome(1.5);
    await this.say(KURVE.mom6, { bubble: false });
    await this.wait(0.3);
  }

  press(e: PadEvent): void {
    if (this.state === 'ring' && e.team && e.btn === 'A') this.answered = true;
  }

  /** Her voice comes out of a telephone, and it isn't Kurt who's speaking. */
  private async mother(line: string): Promise<void> {
    this.show.audio.setPhone(true);
    this.momTalks = true;
    try {
      await this.say(line, { bubble: false, guest: 1.12 });
    } finally {
      this.momTalks = false;
      this.show.audio.setPhone(false);
    }
  }

  private async fly(from: THREE.Vector3, to: THREE.Vector3, secs: number, turn: number): Promise<void> {
    const k3 = this.show.kurt3d;
    const r0 = k3.root.rotation.y;
    await this.tl.tween(secs, (k) => {
      k3.root.position.lerpVectors(from, to, k);
      k3.root.position.y += Math.sin(clamp(k) * Math.PI) * 0.7;
      k3.root.rotation.y = lerp(r0, turn, k);
    }, ease.inOutCubic);
  }

  /** He flies back and forth in front of it and is much too small. */
  private async cover(): Promise<void> {
    const kurt = this.show.kurt3d;
    const from = kurt.root.position.clone();
    kurt.setMood('wow', 6);
    kurt.puppet({ armL: [1.75, 0.3, 1.5], armR: [1.75, 0.3, 1.5], lean: 0, roll: 0, turn: 0, nod: 0 });
    await this.tl.tween(3.6, (k) => {
      const t = k * Math.PI * 5;
      const inn = Math.min(1, k * 6) * Math.min(1, (1 - k) * 6);
      kurt.root.position.set(lerp(from.x, Math.sin(t) * 3.3, inn), lerp(from.y, 3.1 + Math.sin(t * 1.7) * 1.9, inn), lerp(from.z, 7.7, inn));
      kurt.root.rotation.y = lerp(-0.55, Math.cos(t) * 0.35, inn);
    }, ease.linear);
    kurt.puppet(null);
  }

  /** A kiss leaves the screen and lands on a box. */
  private async kiss(c: Cube): Promise<void> {
    const h = this.heart;
    const cube = c.mesh;
    const to = c.home.clone().add(V(Math.sin(c.yaw) * 1.7, 0.2, Math.cos(c.yaw) * 1.7));
    const path = new THREE.CatmullRomCurve3([this.phone.position.clone().add(V(0, 0.4, 0.4)), V(to.x * 0.15, 6.4, 12.5), V(to.x * 0.7, 12.4, 8.5), V(to.x, to.y + 3.4, 4), to]);
    h.visible = true;
    this.sound('svup', { pitch: 1.3 });
    this.sound('whoosh', { pitch: 1.3, delay: 0.1 });
    const at = V();
    await this.tl.tween(1.55, (k) => {
      path.getPoint(clamp(k), at);
      h.position.copy(at);
      h.scale.setScalar(lerp(0.15, 1, clamp(k * 4)) * (1 + Math.sin(k * 40) * 0.08) * lerp(1, 0.55, clamp((k - 0.7) / 0.3)));
      h.rotation.y = k * Math.PI * 4;
      this.glow.emit(at, { count: 3, jitter: 0.35, spread: 0.6, colors: ['#ff6fa8', '#ffd0e4', '#ff2f78'], size: [0.2, 0.5], life: [0.4, 0.9], gravity: -1, drag: 1 });
    }, ease.inOutSine);
    h.visible = false;
    this.sound('heart');
    this.sound('sparkle');
    this.glow.emit(to, { count: 60, jitter: 0.4, spread: 6, colors: ['#ff6fa8', '#ffffff', '#ff2f78'], size: [0.25, 0.6], life: [0.4, 1], gravity: -3, drag: 1.6 });
    this.home.hold(c, true);
    void this.tl.tween(0.7, (k) => cube.scale.setScalar(1 + 0.24 * Math.exp(-k * 5) * Math.cos(k * 24)), ease.linear).then(() => this.home.hold(c, false));
  }

  // ── every frame ──

  protected update(dt: number): void {
    const { show, mom, phone } = this;
    if (this.state === 'call') {
      this.callT += dt;
      const talk = this.momTalks && show.kurt.speaking;
      // (without a recording of her voice she still moves her lips)
      const m = show.kurt.mouth || 0.35 + 0.35 * Math.sin(this.time * 17) * Math.sin(this.time * 5.3);
      mom.mouth += ((talk ? m : 0) - mom.mouth) * (1 - Math.exp(-dt * 24));
      mom.update(dt, show.stage.renderer);
    }
    // it rings, and the whole town shakes
    if (this.ringT > 0) {
      this.ringT -= dt;
      if (this.ringT <= 0) {
        this.ringT = 1.7;
        this.buzz = 0.85;
        this.sound('phone');
        this.rumble(0.3, 0.5, 700);
      }
    }
    this.buzz = Math.max(0, this.buzz - dt);
    phone.rotation.z = this.buzz > 0 ? Math.sin(this.time * 62) * 0.028 : 0;
    phone.position.x = this.buzz > 0 ? Math.sin(this.time * 55) * 0.05 : 0;
    this.uiT -= dt;
    if (this.uiT < 0) {
      this.uiT = this.state === 'call' ? 0.25 : 0.05;
      this.drawUi();
    }
    this.pictureMat.color.setScalar(this.state === 'call' ? 0.66 : 0);
  }

  /** What the phone itself shows: who's calling, noise, the buttons, and Kurt in the corner. */
  private drawUi(): void {
    const g = this.ui.getContext('2d')!;
    const w = 512;
    const h = 1024;
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const button = (x: number, y: number, r: number, color: string, down: boolean) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
      g.save();
      g.translate(x, y);
      g.rotate(down ? 0 : -2.35);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.roundRect(-r * 0.55, -r * 0.18, r * 1.1, r * 0.26, r * 0.13);
      g.roundRect(-r * 0.6, -r * 0.12, r * 0.36, r * 0.4, r * 0.08);
      g.roundRect(r * 0.24, -r * 0.12, r * 0.36, r * 0.4, r * 0.08);
      g.fill();
      g.restore();
    };
    if (this.state === 'off') {
      g.fillStyle = '#07060b';
      g.fillRect(0, 0, w, h);
    } else if (this.state === 'static') {
      for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) {
        const v = Math.floor(rand(20, 235));
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(x, y, 16, 16);
      }
    } else if (this.state === 'ring') {
      const bg = g.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#ff5fa2');
      bg.addColorStop(1, '#5a1fc0');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      const k = 0.5 + 0.5 * Math.sin(this.time * 6);
      for (let i = 0; i < 3; i++) {
        g.strokeStyle = `rgba(255,255,255,${0.35 - i * 0.1})`;
        g.lineWidth = 8;
        g.beginPath();
        g.arc(256, 350, 138 + i * 34 + k * 16, 0, 7);
        g.stroke();
      }
      g.fillStyle = '#ffe9c9';
      g.beginPath();
      g.arc(256, 350, 128, 0, 7);
      g.fill();
      g.font = `150px ${EMOJI}`;
      g.fillText('👵', 256, 358);
      g.fillStyle = '#ffffff';
      g.font = `700 116px ${FONT_FUN}`;
      g.fillText(KURVE_TEKST.momCall, 256, 610);
      g.font = `500 42px ${FONT_FUN}`;
      g.fillText(`${KURVE_TEKST.momSub}${'.'.repeat(1 + (Math.floor(this.time * 3) % 3))}`, 256, 690);
      button(130, 870, 64, '#ff3b4a', true);
      button(382, 870 - k * 16, 64 + k * 9, '#2fd15a', false);
    } else {
      g.fillStyle = 'rgba(0,0,0,.35)';
      g.beginPath();
      g.roundRect(156, 66, 200, 54, 27);
      g.fill();
      g.fillStyle = '#ffffff';
      g.font = `600 34px ${FONT_FUN}`;
      g.fillText(`${KURVE_TEKST.momCall}  0:${String(Math.floor(this.callT)).padStart(2, '0')}`, 256, 95);
      button(256, 922, 48, '#ff3b4a', true);
      this.drawSelf(g, 350, 690);
    }
    this.uiTex.needsUpdate = true;
  }

  /** The little picture in the corner: what his mother sees of Kurt. */
  private drawSelf(g: CanvasRenderingContext2D, x: number, y: number): void {
    g.save();
    g.beginPath();
    g.roundRect(x, y, 132, 188, 22);
    g.clip();
    g.fillStyle = '#26307a';
    g.fillRect(x, y, 132, 188);
    g.translate(x + 66, y + 104);
    g.fillStyle = '#e9eeff';
    g.beginPath();
    g.roundRect(-50, -44, 100, 82, 20);
    g.roundRect(-30, 46, 60, 60, 16);
    g.fill();
    g.fillStyle = '#ff9c3a';
    g.beginPath();
    g.moveTo(-18, -44);
    g.lineTo(0, -88);
    g.lineTo(18, -44);
    g.fill();
    g.fillStyle = '#16112e';
    g.beginPath();
    g.roundRect(-40, -34, 80, 60, 13);
    g.fill();
    g.strokeStyle = g.fillStyle = '#3df5ff';
    g.lineWidth = 5;
    g.lineCap = 'round';
    for (const s of [-1, 1]) {
      g.beginPath();
      if (this.self === 'smile') g.ellipse(s * 17, -10, 5, 8, 0, 0, 7);
      else if (this.self === 'shy') g.arc(s * 17, -4, 7, Math.PI, 0);
      else g.arc(s * 17, -8, 9, 0, 7);
      if (this.self === 'smile') g.fill();
      else g.stroke();
    }
    g.beginPath();
    if (this.self === 'smile') g.arc(0, 2, 12, 0.3, Math.PI - 0.3);
    else if (this.self === 'shy') for (let i = 0; i <= 6; i++) g.lineTo(-12 + i * 4, 12 + (i % 2) * 4);
    else g.arc(0, 13, 6, 0, 7);
    g.stroke();
    if (this.self === 'shy' || this.self === 'cover') {
      g.fillStyle = 'rgba(255,80,130,.75)';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.ellipse(s * 29, 6, 9, 5, 0, 0, 7);
        g.fill();
      }
    }
    if (this.self === 'cover') {
      g.fillStyle = '#c9d2f2';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(s * 20, -8 + Math.sin(this.time * 9 + s) * 5, 15, 0, 7);
        g.fill();
      }
    }
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,.8)';
    g.lineWidth = 5;
    g.beginPath();
    g.roundRect(x, y, 132, 188, 22);
    g.stroke();
  }

  protected tidy(): void {
    this.show.audio.setPhone(false);
    if (this.show.kurt3d.pose) this.show.kurt3d.puppet(null);
    super.tidy();
    this.mom.dispose();
  }
}
