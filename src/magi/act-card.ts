import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { KORT, MAGI, MAGI_TEKST as T } from '../content/magi.ts';
import { fontsReady } from '../engine/fonts.ts';
import type { Show } from '../engine/show.ts';
import { FONT_FUN } from '../engine/textures.ts';
import { clamp, ease, lerp, pick, randInt, shuffle } from '../engine/util.ts';
import type { Front } from './front.ts';
import { GlassAct } from './glass-act.ts';
import type { HostPhoto } from './photos.ts';
import { breathe, cut, fill, kurtPicture, namesOf, sheetOf, type Pen } from './print.ts';
import { sheetTexture } from './sheet.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A PACK OF KURT CARDS. It shakes, it's torn open, and out of the light comes a
//  card with somebody from the living room on it: ultra rare, with numbers that
//  no other card has, and printed on foil that plays in every colour when the
//  card turns.
// ─────────────────────────────────────────────────────────────────────────────

const [W, H] = [900, 1260];
const WIDE = 5.9;
const TALL = (WIDE * H) / W;
/** Where the numbers are on the card (in its pixels). */
const BOX = { x: 62, y: 968, w: 776, h: 196 };

const LIGHT = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

/** Colours by whose card it is: bright, deep, and one that goes with them. */
function colours(who: string[]): [string, string, string] {
  const kids = who.some((k) => k.startsWith('kids'));
  const old = who.some((k) => k.startsWith('adults'));
  if (kids === old) return ['#c06bff', '#4a1590', '#ff6bc4'];
  return kids ? ['#ffb02e', '#c4322f', '#ffe45c'] : ['#38b6ff', '#1c3ba8', '#6ff5dc'];
}

const round = (g: Pen, x: number, y: number, w: number, h: number, r: number) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};
/** A panel with its corners cut off. */
const cutCorners = (g: Pen, x: number, y: number, w: number, h: number, c: number) => {
  g.beginPath();
  for (const [px, py] of [[x + c, y], [x + w - c, y], [x + w, y + c], [x + w, y + h - c], [x + w - c, y + h], [x + c, y + h], [x, y + h - c], [x, y + c]]) g.lineTo(px, py);
  g.closePath();
};
const gold = (g: Pen, x0: number, y0: number, x1: number, y1: number) => {
  const s = g.createLinearGradient(x0, y0, x1, y1);
  for (const [k, c] of [[0, '#fff3b8'], [0.22, '#e8a92c'], [0.45, '#fff0a0'], [0.62, '#c07a14'], [0.82, '#ffe27a'], [1, '#d08d1f']] as const) s.addColorStop(k, c);
  return s;
};

interface Stat {
  name: string;
  value: number;
}

/** The front of the card – and where on it the foil is (white = foil). */
async function drawFace(photo: HostPhoto, own: string, tint: [string, string, string]): Promise<[HTMLCanvasElement, HTMLCanvasElement]> {
  const [c, g] = sheetOf(W, H);
  const [foil, f] = sheetOf(W, H);
  const [bright, deep, extra] = tint;
  const both = (paint: string | CanvasGradient, shine: string, draw: (g: Pen) => void) => {
    g.fillStyle = g.strokeStyle = paint;
    f.fillStyle = f.strokeStyle = shine;
    draw(g);
    draw(f);
  };
  // rays from the middle of the picture
  g.fillStyle = deep;
  g.fillRect(0, 0, W, H);
  f.fillStyle = '#404040';
  f.fillRect(0, 0, W, H);
  const n = 34;
  for (let i = 0; i < n; i += 2) {
    both(bright, '#c8c8c8', (p) => {
      p.beginPath();
      p.moveTo(W / 2, 520);
      for (const k of [i, i + 1]) p.lineTo(W / 2 + Math.cos((k / n) * 6.2832) * 1400, 520 + Math.sin((k / n) * 6.2832) * 1400);
      p.fill();
    });
  }
  const shade = g.createRadialGradient(W / 2, 520, 200, W / 2, 560, 900);
  shade.addColorStop(0, 'rgba(255,255,255,.35)');
  shade.addColorStop(0.45, 'rgba(255,255,255,0)');
  shade.addColorStop(1, 'rgba(10,4,40,.62)');
  g.fillStyle = shade;
  g.fillRect(0, 0, W, H);
  // a border of gold
  for (const [inset, width, shine] of [[13, 26, '#ffffff'], [40, 5, '#ffffff']] as const) {
    g.lineWidth = f.lineWidth = width;
    both(gold(g, 0, 0, W, H), shine, (p) => {
      round(p, inset, inset, W - inset * 2, H - inset * 2, 52 - inset * 0.7);
      p.stroke();
    });
  }
  await breathe();

  // the name
  const plate = (x: number, y: number, w: number, h: number, corner: number) => {
    both('rgba(16,8,44,.9)', '#1a1a1a', (p) => {
      cutCorners(p, x, y, w, h, corner);
      p.fill();
    });
    g.lineWidth = f.lineWidth = 6;
    both(gold(g, x, y, x + w, y + h), '#ffffff', (p) => {
      cutCorners(p, x, y, w, h, corner);
      p.stroke();
    });
  };
  plate(62, 62, W - 124, 128, 30);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const name = namesOf(photo.who) || KORT.nobody;
  const nf = fill(g, name, (s) => `700 ${s}px ${FONT_FUN}`, W - 200, 78, { lines: 1, most: 78 });
  g.font = `700 ${nf.px}px ${FONT_FUN}`;
  g.fillStyle = '#ffffff';
  g.fillText(name, W / 2, 128 + nf.px * 0.06);
  g.font = `600 31px ${FONT_FUN}`;
  g.fillStyle = extra;
  g.letterSpacing = '5px';
  g.fillText(pick(KORT.titles).toLocaleUpperCase('da-DK'), W / 2 + 2, 172);
  g.letterSpacing = '0px';

  // the photograph, as it is
  const [px, py, pw, ph] = [62, 214, W - 124, 586];
  const p = cut(photo, pw, ph);
  g.save();
  round(g, px, py, pw, ph, 30);
  g.clip();
  g.drawImage(p, px, py);
  g.restore();
  p.width = 0;
  f.fillStyle = '#000';
  round(f, px, py, pw, ph, 30);
  f.fill();
  g.lineWidth = f.lineWidth = 12;
  both(gold(g, px, py, px + pw, py + ph), '#ffffff', (q) => {
    round(q, px, py, pw, ph, 30);
    q.stroke();
  });
  // how rare it is, across its lower edge
  g.font = `700 44px ${FONT_FUN}`;
  const rare = `★ ${T.cardRare} ★`;
  const rw = g.measureText(rare).width + 90;
  g.save();
  g.shadowColor = 'rgba(10,0,40,.6)';
  g.shadowBlur = 22;
  g.shadowOffsetY = 8;
  g.fillStyle = '#fff';
  cutCorners(g, (W - rw) / 2, 762, rw, 76, 26);
  g.fill();
  g.restore();
  both(gold(g, (W - rw) / 2, 762, (W + rw) / 2, 838), '#ffffff', (q) => {
    cutCorners(q, (W - rw) / 2, 762, rw, 76, 26);
    q.fill();
  });
  g.fillStyle = '#3a1060';
  g.fillText(rare, W / 2, 816);
  f.font = g.font;
  f.textAlign = 'center';
  f.fillStyle = '#000';
  f.fillText(rare, W / 2, 816);

  // what they can do that nobody else can
  plate(62, 856, W - 124, 96, 22);
  g.fillStyle = extra;
  g.font = `700 20px ${FONT_FUN}`;
  g.letterSpacing = '4px';
  g.fillText(KORT.power, W / 2 + 2, 884);
  g.letterSpacing = '0px';
  const power = own || pick(KORT.powers);
  const pf = fill(g, power, (s) => `600 ${s}px ${FONT_FUN}`, W - 180, 50, { lines: 2, lead: 1.05, most: 35 });
  g.font = `600 ${pf.px}px ${FONT_FUN}`;
  g.fillStyle = '#ffffff';
  pf.lines.forEach((l, i) => g.fillText(l, W / 2, 917 + (i - (pf.lines.length - 1) / 2) * pf.px * pf.lead + pf.px * 0.35));
  // (the numbers are put in later)
  plate(BOX.x, BOX.y, BOX.w, BOX.h, 26);
  g.fillStyle = '#ffffff';
  g.font = `600 23px ${FONT_FUN}`;
  const date = new Date().toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' });
  g.textAlign = 'left';
  g.fillText(`${T.cardPack} · nr. ${CONFIG.nextYear}`, 72, 1206);
  g.textAlign = 'right';
  g.fillText(date, W - 72, 1206);
  await breathe();
  return [c, foil];
}

async function drawBack(kurt: HTMLImageElement): Promise<[HTMLCanvasElement, HTMLCanvasElement]> {
  const [c, g] = sheetOf(W / 1.5, H / 1.5);
  const [foil, f] = sheetOf(W / 1.5, H / 1.5);
  g.scale(1 / 1.5, 1 / 1.5);
  f.scale(1 / 1.5, 1 / 1.5);
  const s = g.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 860);
  s.addColorStop(0, '#5b35e0');
  s.addColorStop(0.55, '#2b1580');
  s.addColorStop(1, '#12083f');
  g.fillStyle = s;
  g.fillRect(0, 0, W, H);
  f.fillStyle = '#505050';
  f.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) {
    for (const p of [g, f]) {
      p.strokeStyle = p === g ? 'rgba(130,110,255,.35)' : '#ffffff';
      p.lineWidth = 7;
      p.beginPath();
      p.ellipse(W / 2, H / 2, 300, 560, (i / 26) * Math.PI, 0, 7);
      p.stroke();
    }
  }
  for (const [inset, width] of [[13, 26], [40, 5]]) {
    for (const p of [g, f]) {
      p.lineWidth = width;
      p.strokeStyle = p === g ? gold(g, 0, 0, W, H) : '#ffffff';
      round(p, inset, inset, W - inset * 2, H - inset * 2, 52 - inset * 0.7);
      p.stroke();
    }
  }
  for (const p of [g, f]) {
    p.fillStyle = p === g ? '#170a4a' : '#101010';
    p.beginPath();
    p.arc(W / 2, H / 2, 268, 0, 7);
    p.fill();
    p.lineWidth = 18;
    p.strokeStyle = p === g ? gold(g, 200, 300, 700, 900) : '#ffffff';
    p.stroke();
  }
  g.drawImage(kurt, W / 2 - 176, H / 2 - 226, 352, 416);
  g.textAlign = 'center';
  g.lineJoin = 'round';
  for (const [y, turn] of [[214, 0], [H - 214, Math.PI]]) {
    g.save();
    g.translate(W / 2, y);
    g.rotate(turn);
    g.font = `700 112px ${FONT_FUN}`;
    g.lineWidth = 26;
    g.strokeStyle = '#170a4a';
    g.strokeText(T.cardPack, 0, 38);
    g.fillStyle = gold(g, -300, -40, 300, 60);
    g.fillText(T.cardPack, 0, 38);
    g.restore();
  }
  return [c, foil];
}

function drawPack(kurt: HTMLImageElement): HTMLCanvasElement {
  const [w, h] = [760, 1100];
  const [c, g] = sheetOf(w, h);
  const s = g.createLinearGradient(0, 0, w, h);
  for (const [k, col] of [[0, '#2ff0e0'], [0.3, '#3b7bff'], [0.62, '#a03bff'], [1, '#ff3fa0']] as const) s.addColorStop(k, col);
  g.fillStyle = s;
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, h * 0.52);
  for (let i = 0; i < 28; i += 2) {
    g.fillStyle = 'rgba(255,255,255,.16)';
    g.beginPath();
    g.moveTo(0, 0);
    for (const k of [i, i + 1]) g.lineTo(Math.cos((k / 28) * 6.2832) * 900, Math.sin((k / 28) * 6.2832) * 900);
    g.fill();
  }
  g.restore();
  g.fillStyle = '#ffe14a';
  g.beginPath();
  for (let i = 0; i < 40; i++) {
    const r = i % 2 ? 262 : 304;
    g.lineTo(w / 2 + Math.cos((i / 40) * 6.2832) * r, h * 0.55 + Math.sin((i / 40) * 6.2832) * r);
  }
  g.fill();
  g.drawImage(kurt, w / 2 - 200, h * 0.55 - 262, 400, 473);
  g.textAlign = 'center';
  g.lineJoin = 'round';
  const word = (text: string, y: number, px: number, color: string, turn = 0) => {
    g.save();
    g.translate(w / 2, y);
    g.rotate(turn);
    g.font = `700 ${px}px ${FONT_FUN}`;
    g.lineWidth = px * 0.24;
    g.strokeStyle = '#26105e';
    g.strokeText(text, 0, 0);
    g.fillStyle = color;
    g.fillText(text, 0, 0);
    g.restore();
  };
  word(T.cardPack, 268, 122, '#ffffff', -0.045);
  word(T.cardInside, h - 128, 46, '#ffe14a');
  g.save();
  g.translate(w - 118, 392);
  g.rotate(0.26);
  g.fillStyle = '#ff2f55';
  g.beginPath();
  for (let i = 0; i < 24; i++) {
    const r = i % 2 ? 76 : 96;
    g.lineTo(Math.cos((i / 24) * 6.2832) * r, Math.sin((i / 24) * 6.2832) * r);
  }
  g.fill();
  g.fillStyle = '#fff';
  g.font = `700 50px ${FONT_FUN}`;
  g.fillText(T.cardNew, 0, 17);
  g.restore();
  // the welded ends
  for (const y of [0, h - 66]) {
    for (let x = 0; x < w; x += 13) {
      g.fillStyle = x % 26 ? 'rgba(255,255,255,.34)' : 'rgba(20,6,60,.3)';
      g.fillRect(x, y, 13, 66);
    }
  }
  return c;
}

/** Foil that shines in every colour. */
function foilMaterial(map: HTMLCanvasElement, foil: HTMLCanvasElement, stats: HTMLCanvasElement | null): THREE.ShaderMaterial {
  const none = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  none.needsUpdate = true;
  return new THREE.ShaderMaterial({
    name: 'CardFoil',
    uniforms: {
      map: { value: sheetTexture(map) },
      foil: { value: new THREE.CanvasTexture(foil) },
      stats: { value: stats ? sheetTexture(stats, 4) : none },
      box: { value: stats ? new THREE.Vector4(BOX.x / W, 1 - (BOX.y + BOX.h) / H, (BOX.x + BOX.w) / W, 1 - BOX.y / H) : new THREE.Vector4(2, 2, 3, 3) },
      glint: { value: 0 },
      light: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vP, vN, vT, vB;
      void main() {
        vUv = uv;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vP = p.xyz;
        vN = normalMatrix * vec3(0.0, 0.0, 1.0);
        vT = normalMatrix * vec3(1.0, 0.0, 0.0);
        vB = normalMatrix * vec3(0.0, 1.0, 0.0);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vP, vN, vT, vB;
      uniform sampler2D map, foil, stats;
      uniform vec4 box;
      uniform float glint, light;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      vec3 rainbow(float h) { return 0.55 + 0.45 * cos(6.2832 * (h + vec3(0.0, 0.33, 0.67))); }
      void main() {
        vec3 base = texture2D(map, vUv).rgb;
        vec2 q = (vUv - box.xy) / (box.zw - box.xy);
        if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
          vec4 s = texture2D(stats, q);
          base = mix(base, s.rgb, s.a);
        }
        float f = texture2D(foil, vUv).r;
        vec3 V = normalize(-vP);
        // how the card is turned towards whoever is looking
        float a = dot(V, normalize(vT));
        float b = dot(V, normalize(vB));
        float c = abs(dot(V, normalize(vN)));
        vec3 rain = rainbow((vUv.x * 0.9 + vUv.y * 1.3) * 1.5 + a * 2.6 + b * 1.7);
        vec3 col = base * (0.62 + 0.42 * c);
        col = mix(col, col * (0.45 + 1.05 * rain) + rain * 0.14, f * 0.75);
        // small diamonds, each of them with an angle of its own
        vec2 g = mat2(0.7071, 0.7071, -0.7071, 0.7071) * (vUv * vec2(20.0, 28.0));
        vec2 p = abs(fract(g) - 0.5);
        float dia = 1.0 - smoothstep(0.34, 0.47, max(p.x, p.y));
        float tw = pow(max(0.0, 0.5 + 0.5 * cos(6.2832 * (hash(floor(g)) + a * 2.4 + b * 1.9))), 14.0);
        col += (rain * 0.7 + 0.25) * dia * tw * f * 0.75;
        // and a broad band of lamp light that slides over everything
        float d = (vUv.x + vUv.y * 0.55 - 0.78 - a * 2.8 - b * 0.8) * 4.0;
        col += (0.4 + 0.6 * rain) * exp(-d * d) * (0.07 + 0.42 * f);
        d = (vUv.x + vUv.y * 0.55 - glint * 2.6 + 0.4) * 9.0;
        col += exp(-d * d) * step(0.001, glint) * (0.55 + 0.3 * f);
        gl_FragColor = vec4(col * light, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

export class Card extends GlassAct {
  readonly title = T.cardPack;
  private readonly card = new THREE.Group();
  private readonly pack = new THREE.Group();
  private lid!: THREE.Group;
  private rays!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private numbers!: HTMLCanvasElement;
  private front_!: THREE.ShaderMaterial;
  private back!: THREE.ShaderMaterial;
  private stats: Stat[] = [];
  private readonly tint: [string, string, string];
  /** How much it turns by itself. */
  private idle = 0;

  constructor(
    show: Show,
    front: Front,
    private readonly photo: HostPhoto,
    private readonly text: string,
  ) {
    super(show, 'kort', front);
    this.tint = colours(photo.who);
  }

  protected async make(): Promise<void> {
    await fontsReady(`700 ${FONT_FUN}`, `600 ${FONT_FUN}`);
    const kurt = await kurtPicture();
    const [face, foil] = await drawFace(this.photo, this.text, this.tint);
    const [behind, foil2] = await drawBack(kurt);
    // four things they're good at. Nobody has less than 90, and one of them is off the scale.
    const best = randInt(0, 3);
    this.stats = shuffle([...KORT.stats]).slice(0, 4).map((name, i) => ({ name, value: i === best ? randInt(104, 127) : randInt(90, 99) }));
    this.numbers = sheetOf(BOX.w, BOX.h)[0];
    this.count(0);

    // the card
    const shape = new THREE.Shape();
    const [w, h, r] = [WIDE / 2, TALL / 2, 0.33];
    shape.moveTo(-w + r, -h).lineTo(w - r, -h).absarc(w - r, -h + r, r, -Math.PI / 2, 0, false);
    shape.lineTo(w, h - r).absarc(w - r, h - r, r, 0, Math.PI / 2, false);
    shape.lineTo(-w + r, h).absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false);
    shape.lineTo(-w, -h + r).absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
    const flat = new THREE.ShapeGeometry(shape, 8);
    const [p, uv] = [flat.attributes.position, flat.attributes.uv];
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / WIDE + 0.5, p.getY(i) / TALL + 0.5);
    this.front_ = foilMaterial(face, foil, this.numbers);
    this.back = foilMaterial(behind, foil2, null);
    const a = new THREE.Mesh(flat, this.front_);
    a.position.z = 0.041;
    const b = new THREE.Mesh(flat, this.back);
    b.position.z = -0.041;
    b.rotation.y = Math.PI;
    const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.04), new THREE.MeshStandardMaterial({ color: '#ffe9ae', metalness: 0.6, roughness: 0.3 }));
    edge.castShadow = true;
    this.card.add(a, b, edge);
    this.card.visible = false;

    this.wrap(drawPack(kurt));
    this.rays = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34),
      new THREE.ShaderMaterial({
        name: 'CardRays', ...LIGHT,
        uniforms: { uT: { value: 0 }, uK: { value: 0 }, uC: { value: new THREE.Color(this.tint[0]) } },
        vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy / 17.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vQ;
          uniform float uT, uK;
          uniform vec3 uC;
          void main() {
            float r = length(vQ);
            float a = atan(vQ.y, vQ.x + 1e-5);
            float n = sin(a * 11.0 + uT * 0.7) * 0.5 + sin(a * 17.0 - uT * 0.9) * 0.3 + sin(a * 29.0 + uT * 1.3) * 0.2;
            float ray = smoothstep(-0.1, 0.9, n) * pow(max(0.0, 1.0 - r), 1.6);
            float core = pow(max(0.0, 1.0 - r * 1.7), 3.0);
            vec3 c = mix(uC * uC, vec3(1.0, 0.9, 0.6), min(1.0, 0.12 + core));
            gl_FragColor = vec4(c * (ray * 0.8 + core * 0.95) * uK, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.rays.renderOrder = -2;
    this.rays.position.z = 0.1;
    this.root.add(this.rays, this.pack, this.card);
  }

  /** The pack: two sheets of foil that bulge, and a strip along the top that can be torn off. */
  private wrap(art: HTMLCanvasElement): void {
    const [w, h] = [6.3, 9.12];
    const map = sheetTexture(art);
    const foil = (side: THREE.Side) => new THREE.MeshStandardMaterial({ map, metalness: 0.3, roughness: 0.22, envMapIntensity: 1.9, side });
    const cols = 40;
    const tear = 0.915;
    const sheet = (from: number, to: number, face: 1 | -1) => {
      const g = new THREE.PlaneGeometry(1, 1, cols, Math.max(2, Math.round((to - from) * 56)));
      const pos = g.attributes.position;
      const uv = g.attributes.uv;
      const rows = pos.count / (cols + 1);
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) + 0.5;
        const line = Math.floor(i / (cols + 1));
        let v = lerp(to, from, line / (rows - 1));
        // teeth along the tear
        if (Math.abs(v - tear) < 1e-4) v += (i % 2 ? 1 : -1) * 0.006;
        const x = (u - 0.5) * 2;
        const y = (v - 0.5) * 2;
        const full = Math.max(0, 1 - Math.abs(x) ** 3.5) ** 0.6 * Math.max(0, 1 - Math.abs(y / 0.9) ** 7) ** 0.7;
        const creases = Math.sin(u * 23 + v * 9) * Math.sin(v * 31 - u * 7) * 0.035 * (Math.abs(x) ** 3 + Math.abs(y) ** 4) + (Math.abs(y) > 0.88 ? (i % 2 ? 0.02 : -0.02) : 0);
        pos.setXYZ(i, x * (w / 2) * (1 - full * 0.02), y * (h / 2), face * (0.02 + full * 0.42 + creases * full ** 0.3));
        uv.setXY(i, face > 0 ? u : 1 - u, v);
      }
      g.computeVertexNormals();
      return g;
    };
    const mats = [foil(THREE.DoubleSide), foil(THREE.DoubleSide)];
    const add = (into: THREE.Object3D, from: number, to: number) => {
      ([1, -1] as const).forEach((face, i) => {
        const m = new THREE.Mesh(sheet(from, to, face), mats[i]);
        m.castShadow = true;
        into.add(m);
      });
    };
    add(this.pack, 0, tear);
    // the strip hinges at its right end
    this.lid = new THREE.Group();
    const strip = new THREE.Group();
    add(strip, tear, 1);
    const [hx, hy] = [w / 2, (tear - 0.5) * h];
    strip.position.set(-hx, -hy, 0);
    this.lid.position.set(hx, hy, 0);
    this.lid.add(strip);
    this.pack.add(this.lid);
    this.pack.position.set(0, 12, 1.6);
  }

  /** Write the numbers: `done` of them are there (2.4 = the third one is still counting). */
  private count(done: number): void {
    const g = this.numbers.getContext('2d')!;
    const { w, h } = BOX;
    g.clearRect(0, 0, w, h);
    g.textBaseline = 'middle';
    this.stats.forEach((s, i) => {
      const k = clamp(done - i);
      const x = 28 + (i % 2) * (w / 2 - 8);
      const y = 56 + Math.floor(i / 2) * 84;
      const wide = w / 2 - 48;
      g.globalAlpha = k > 0 ? 1 : 0.35;
      g.font = `700 29px ${FONT_FUN}`;
      g.textAlign = 'left';
      g.fillStyle = '#ffffff';
      g.fillText(s.name, x, y - 16);
      const top = s.value > 100;
      g.textAlign = 'right';
      g.font = `700 ${top && k >= 1 ? 46 : 38}px ${FONT_FUN}`;
      g.fillStyle = top && k >= 1 ? '#ffe14a' : '#ffffff';
      g.fillText(k > 0 ? String(Math.round(s.value * k)) : '?', x + wide, y - 17);
      round(g, x, y + 9, wide, 17, 8);
      g.fillStyle = 'rgba(255,255,255,.18)';
      g.fill();
      if (k > 0) {
        const s_ = g.createLinearGradient(x, 0, x + wide, 0);
        s_.addColorStop(0, this.tint[0]);
        s_.addColorStop(1, top ? '#ffe14a' : this.tint[2]);
        g.fillStyle = s_;
        round(g, x, y + 9, Math.max(17, wide * Math.min(1, s.value / 100) * k), 17, 8);
        g.fill();
      }
      g.globalAlpha = 1;
    });
    const t = this.front_?.uniforms.stats.value as THREE.Texture | undefined;
    if (t) t.needsUpdate = true;
  }

  protected async script(): Promise<void> {
    const { s, pack, card, rays, lid } = this;
    const glow = rays.material.uniforms.uK;
    this.dim(0.7);
    this.sound('whoosh', { pitch: 1.3 });
    s.aside(() => this.say(MAGI.card[0]));
    await s.glide(0.75, (k) => {
      pack.position.y = lerp(12, -0.2, k);
      pack.rotation.set((1 - k) * -0.7, (1 - k) * 2.6, (1 - k) * 0.5);
    }, ease.outBack);
    this.sound('plop', { pitch: 0.8 });
    // it can hardly wait
    this.sound('drumroll', { vol: 0.7 });
    for (const [i, force] of [0.35, 0.6, 1].entries()) {
      if (this.hurry) break;
      await s.glide(0.42, (k) => {
        pack.rotation.y = Math.sin(k * Math.PI) * (i % 2 ? -0.32 : 0.32);
        pack.rotation.x = Math.sin(k * Math.PI) * 0.12;
      }, ease.inOutSine);
      this.sound('rattle', { pitch: 1 + i * 0.2, vol: 0.5 + force * 0.4 });
      await s.glide(0.42, (k) => {
        const w = Math.sin(k * 40) * (1 - k) * force;
        pack.position.x = w * 0.2;
        pack.rotation.z = w * 0.1;
        pack.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.07 * force);
        glow.value = lerp(i * 0.14, (i + 1) * 0.14, k);
      }, ease.linear);
    }
    // RRRITSCH
    this.sound('paper', { pitch: 1.5 });
    this.sound('zap', { vol: 0.5, pitch: 1.4 });
    rays.position.set(0, 3.2, 0.1);
    await s.glide(0.34, (k) => {
      lid.rotation.z = -k * 0.85;
      lid.rotation.y = -k * 0.7;
      glow.value = lerp(0.4, 1.25, k);
    }, ease.inQuad);
    s.aside(() => s.glide(0.7, (k) => {
      lid.position.x = 3.15 + k * 9;
      lid.position.y = 3.8 + Math.sin(k * 2.6) * 3.4 - k * k * 7;
      lid.rotation.z = -0.85 - k * 7;
    }, ease.linear));
    // up it comes – with its back to us
    this.sound('swoosh-up');
    this.sound('sparkle', { delay: 0.2 });
    card.visible = true;
    card.position.set(0, -0.5, pack.position.z);
    card.rotation.y = Math.PI;
    card.scale.setScalar(0.96);
    await s.glide(0.95, (k) => {
      card.position.y = lerp(-0.5, 5.6, k);
      pack.position.y = -0.2 - k * 2.4;
    }, ease.inOutCubic);
    s.aside(() => s.glide(0.55, (k) => {
      pack.position.y = -2.6 - 11 * k;
      pack.rotation.z = -0.5 * k;
      pack.rotation.x = -0.9 * k;
    }, ease.inQuad));
    // round and round, and THERE
    this.sound('riser', { vol: 0.5, pitch: 1.4 });
    this.show.audio.setMusic('gala', 0.3, true);
    let heard = 0;
    const turns = 3.5;
    await s.glide(1.5, (k) => {
      card.position.set(0, lerp(5.6, 0, k), lerp(1.6, 2.2, Math.sin(k * Math.PI * 0.5)));
      card.rotation.y = Math.PI + k * Math.PI * 2 * turns;
      card.rotation.z = Math.sin(k * Math.PI) * 0.16;
      card.scale.setScalar(lerp(0.96, 1, k));
      rays.position.y = lerp(3.2, 0, k);
      glow.value = lerp(1.25, 0.75, k);
      if (Math.floor(k * turns * 2) > heard) this.sound('whoosh', { vol: 0.25, pitch: 1.7 - ++heard * 0.1 });
    }, (t) => 1 - (1 - t) ** 2.4);
    card.rotation.y = 0;
    pack.visible = false;
    this.sound('tada');
    this.sound('cymbal', { vol: 0.5 });
    this.front.throws.jolt(0.35);
    this.front.confetti.fire();
    s.aside(() => s.glide(0.8, (k) => {
      this.front_.uniforms.light.value = 1 + (1 - k) * 1.6;
      card.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.06);
    }));
    s.aside(() => s.glide(1.6, (k) => (this.idle = k)));
    await this.rest(0.7);
    // what they can do
    for (let i = 0; i < 4 && !this.hurry; i++) {
      const top = this.stats[i].value > 100;
      let ticks = 0;
      await s.glide(top ? 0.95 : 0.42, (k) => {
        this.count(i + k);
        if (Math.floor(k * (top ? 16 : 8)) > ticks) this.sound('tick', { pitch: 1 + ++ticks * 0.07 + i * 0.1, vol: 0.5 });
      }, ease.outQuad);
      this.sound(top ? 'stamp' : 'coin', { vol: 0.7, pitch: 1 + i * 0.08 });
      if (top) {
        this.sound('perfect');
        this.shine();
        this.front.throws.jolt(0.3);
      }
      await s.pause(0.12);
    }
    this.count(4);
    if (!this.hurry) s.aside(() => this.say(MAGI.card[1]));
    this.shine();
    s.aside(async () => {
      for (;;) {
        await s.pause(3.2);
        this.shine();
      }
    });
    await this.rest(9.5);
    // into the pocket
    this.dim(0, 0.7);
    this.show.audio.setMusic(null, 0.9, true);
    this.sound('swoosh-up', { pitch: 1.2 });
    const z = card.position.z;
    await s.glide(0.8, (k) => {
      card.position.set(k * k * 11, Math.sin(k * 2.4) * 2 - k * k * 9, z + k * 2);
      card.rotation.y = k * Math.PI * 5;
      card.scale.setScalar(Math.max(0.02, 1 - k * 0.75));
      glow.value = 0.75 * (1 - k);
    }, ease.inQuad);
    card.visible = false;
  }

  /** A glint runs across the card. */
  private shine(): void {
    const u = this.front_.uniforms.glint;
    void this.s.glide(0.9, (k) => (u.value = k >= 1 ? 0 : Math.max(0.002, k)), ease.inOutSine);
  }

  protected override update(): void {
    this.rays && (this.rays.material.uniforms.uT.value = this.time);
    if (!this.idle) return;
    // held between two fingers, and turned so that one sees the foil play
    const { card, idle, time: t } = this;
    card.rotation.y = Math.sin(t * 1.15) * 0.34 * idle;
    card.rotation.x = Math.sin(t * 0.83 + 1) * 0.15 * idle;
    card.position.y = Math.sin(t * 1.5) * 0.12 * idle;
  }

  protected override tidy(): void {
    for (const m of [this.front_, this.back]) for (const k of ['map', 'foil', 'stats']) (m?.uniforms[k].value as THREE.Texture | undefined)?.dispose();
    super.tidy();
  }
}
