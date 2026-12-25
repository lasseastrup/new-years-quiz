// ─────────────────────────────────────────────────────────────────────────────
//  KAOS: a small TV to draw on, throw at and point at, curveballs for those who
//  play, which computer draws the picture, the sound board, and all that can
//  happen to the whole picture.
// ─────────────────────────────────────────────────────────────────────────────
import { GRAFIK, KURVEBOLDE } from '../content/kaos.ts';
import { EFFEKTER, FARVER, KAST, LYDE, MÆRKER, PENNE, REAKTIONER } from '../content/magi.ts';
import { box, esc, get, put, type Tab } from './bits.ts';
import { Flow, link, on, send } from './link.ts';
import { EFFECTS, LOOKS, PENS, THROWS, type CurveId, type CurveInfo, type EffectId, type LookId, type PenId, type RemoteCmd, type RemoteState, type ThrowId } from './protocol.ts';

type Tool = 'tegn' | 'kast' | 'mærke' | 'peg';
const TOOLS: [Tool, string, string][] = [
  ['tegn', '✏️', 'Tegn'],
  ['kast', '🥧', 'Kast'],
  ['mærke', '👑', 'Mærker'],
  ['peg', '🔴', 'Laser'],
];
const HINTS: Record<Tool, string> = {
  tegn: 'Tegn med fingeren – det dukker op på fjernsynet',
  kast: 'Tryk, hvor det skal ramme',
  mærke: 'Tryk, hvor det skal sidde',
  peg: 'Hold fingeren nede, og flyt den. Misser kan ikke lade være …',
};
/** What there's a curveball for as well: while they play, only that one is on offer. */
const TWINS: EffectId[] = ['mørke', 'vend', 'spejl', 'slingre', 'skælv', 'lille', 'langsom', 'turbo'];
/** Everything in the picture is counted in thousandths of its size. */
const N = 1000;

interface Line {
  id: number;
  pen: PenId;
  color: string;
  pts: number[];
  /** What has been sent. */
  sent: number;
  /** When the finger was lifted (0 = it's still there). */
  end: number;
}

export function kaos(): Tab {
  const root = box('tab', `
    <div class="pad"><canvas width="1120" height="630"></canvas><p class="hint"></p></div>
    <div class="seg tools">${TOOLS.map(([id, icon, name]) => `<button data-tool="${id}">${icon} ${name}</button>`).join('')}</div>
    <div class="opts"></div>
    <div class="reacts">${REAKTIONER.map((e) => `<button data-react="${e}">${e}</button>`).join('')}</div>
    <div class="curves"></div>
    <h3>Grafik</h3>
    <div class="grid three looks"></div>
    <h3>Lydbord</h3>
    <div class="grid three sounds">${LYDE.map((l) => `<button data-sound="${l.id}"><i>${l.icon}</i>${l.label}</button>`).join('')}</div>
    <h3>Hele billedet</h3>
    <div class="grid three effects"></div>`);
  const canvas = get<HTMLCanvasElement>(root, 'canvas');
  const g = canvas.getContext('2d')!;
  let tool: Tool = 'tegn';
  let pen: PenId = 'neon';
  let color = FARVER[3];
  let thing: ThrowId = 'sne';
  let mark = MÆRKER[0];
  let state: RemoteState | null = null;
  let picture: HTMLImageElement | null = null;

  // ── the lines: drawn here at once, and sent a bit at a time ──
  let lines: Line[] = [];
  const fingers = new Map<number, Line>();
  let ids = Math.floor(Math.random() * 1e6);
  const inkFlow = new Flow(() => {
    const l = lines.find((x) => x.sent < x.pts.length);
    if (!l) return null;
    // (a little overlap, so the pieces hang together)
    const from = Math.max(0, l.sent - 2);
    const pts = l.pts.slice(from, from + 240);
    l.sent = from + pts.length;
    if (lines.some((x) => x.sent < x.pts.length)) inkFlow.poke();
    return { type: 'ink', stroke: l.id, pen: l.pen, color: l.color, pts };
  });

  let at: [number, number] | null = null;
  let told: string | null = null;
  const pointFlow = new Flow(() => {
    const what = state?.wand.effects.includes('mørke') ? 'lygte' : 'laser';
    const now = JSON.stringify(at);
    if (now === told) return null;
    told = now;
    return { type: 'point', what, at };
  }, () => (told = null)); // (it didn't get there: say it once more, or the dot stays on the TV)

  const place = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect();
    const k = (v: number) => Math.min(1, Math.max(0, v));
    return [k((e.clientX - r.left) / r.width), k((e.clientY - r.top) / r.height)];
  };
  const extend = (l: Line, e: PointerEvent) => {
    for (const p of e.getCoalescedEvents?.() ?? [e]) {
      const [x, y] = place(p).map((v) => Math.round(v * N));
      const n = l.pts.length;
      if (n >= 2 && Math.hypot(x - l.pts[n - 2], y - l.pts[n - 1]) < 4) continue;
      l.pts.push(x, y);
    }
    inkFlow.poke();
  };

  // (quick dots and a finger that stays put look like "tap and hold" to an iPhone: up comes the magnifying glass)
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const [x, y] = place(e);
    get(root, '.hint').classList.add('off');
    if (tool === 'tegn') {
      const l: Line = { id: ids++, pen, color, pts: [], sent: 0, end: 0 };
      lines.push(l);
      fingers.set(e.pointerId, l);
      extend(l, e);
    } else if (tool === 'kast') {
      void send({ type: 'throw', what: thing, x, y });
      pops.push({ x, y, text: KAST[thing].icon, t: performance.now() });
    } else if (tool === 'mærke') {
      void send({ type: 'stamp', emoji: mark, x, y });
      pops.push({ x, y, text: mark, t: performance.now() });
    } else {
      at = [round(x), round(y)];
      pointFlow.poke();
    }
    wake();
  });
  canvas.addEventListener('pointermove', (e) => {
    const l = fingers.get(e.pointerId);
    if (l) extend(l, e);
    else if (tool === 'peg' && at) {
      const [x, y] = place(e);
      at = [round(x), round(y)];
      pointFlow.poke();
    }
  });
  const lift = (e: PointerEvent) => {
    const l = fingers.get(e.pointerId);
    if (l) {
      l.end = performance.now();
      if (l.pts.length === 2) l.pts.push(l.pts[0] + 1, l.pts[1]); // a dot
      fingers.delete(e.pointerId);
      inkFlow.poke();
    }
    if (at) {
      at = null;
      pointFlow.poke();
    }
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  // ── the little TV ──
  const pops: { x: number; y: number; text: string; t: number }[] = [];
  let awake = false;
  const wake = () => {
    if (awake) return;
    awake = true;
    requestAnimationFrame(draw);
  };
  const draw = () => {
    const [w, h] = [canvas.width, canvas.height];
    const now = performance.now();
    g.globalAlpha = 1;
    if (picture) g.drawImage(picture, 0, 0, w, h);
    else {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#231c57');
      sky.addColorStop(1, '#120f2e');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
    }
    lines = lines.filter((l) => !l.end || now - l.end < 9000 || l.sent < l.pts.length);
    g.lineCap = g.lineJoin = 'round';
    for (const l of lines) {
      g.globalAlpha = l.end ? Math.min(1, (9000 - (now - l.end)) / 2500) : 1;
      g.strokeStyle = l.pen === 'regnbue' ? `hsl(${(l.id * 67) % 360} 100% 65%)` : l.color;
      g.lineWidth = 12;
      g.beginPath();
      for (let i = 0; i < l.pts.length; i += 2) g.lineTo((l.pts[i] / N) * w, (l.pts[i + 1] / N) * h);
      g.stroke();
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    while (pops.length && now - pops[0].t > 900) pops.shift();
    for (const p of pops) {
      const k = (now - p.t) / 900;
      g.globalAlpha = 1 - k * k;
      g.font = `${90 + 60 * (1 - Math.min(1, k * 5))}px sans-serif`;
      g.fillText(p.text, p.x * w, p.y * h);
    }
    if (at) {
      g.globalAlpha = 1;
      g.fillStyle = '#ff2a2a';
      g.shadowColor = '#ff2a2a';
      g.shadowBlur = 40;
      g.beginPath();
      g.arc(at[0] * w, at[1] * h, 16, 0, 7);
      g.fill();
      g.shadowBlur = 0;
    }
    awake = false;
    if (lines.length || pops.length || at) wake();
  };
  on.tv = (jpg) => {
    const img = new Image();
    img.onload = () => {
      picture = img;
      wake();
    };
    img.src = jpg;
  };

  // ── a curveball for those who play ──
  const curves = (c: CurveInfo | null): string => {
    if (!c) return '';
    const one = (id: string, icon: string, label: string, on = false) => `<button data-curve="${id}" class="${on ? 'on' : ''}" ${c.live ? '' : 'disabled'}><i>${icon}</i>${esc(label)}</button>`;
    const note = !c.live ? 'Vent, til de spiller' : c.on ? 'Tryk på den igen, så stopper den' : '';
    return `<h3>Kurvebold${note ? ` <small>${note}</small>` : ''}</h3>
      <div class="grid three">${one('any', '🎲', 'Kurt vælger')}${c.fit.map((id) => one(id, KURVEBOLDE[id].icon, KURVEBOLDE[id].label, id === c.on)).join('')}</div>`;
  };

  // ── what the tool can do ──
  const options = () => {
    let html = '';
    if (tool === 'tegn') {
      html = `<div class="row small">${PENS.map((p) => `<button data-pen="${p}" class="${p === pen ? 'on' : ''}">${PENNE[p].icon} ${PENNE[p].label}</button>`).join('')}</div>
        <div class="colors">${FARVER.map((c) => `<button data-color="${c}" class="${c === color ? 'on' : ''}" style="--c:${c}" aria-label="Farve"></button>`).join('')}</div>`;
    } else if (tool === 'kast') {
      html = `<div class="grid three">${THROWS.map((t) => `<button data-thing="${t}" class="${t === thing ? 'on' : ''}"><i>${KAST[t].icon}</i>${KAST[t].label}</button>`).join('')}</div>`;
    } else if (tool === 'mærke') {
      html = `<div class="reacts marks">${MÆRKER.map((m) => `<button data-mark="${m}" class="${m === mark ? 'on' : ''}">${m}</button>`).join('')}</div>`;
    }
    put(get(root, '.opts'), `${html}${tool === 'peg' ? '' : '<button class="wipe" data-wipe>🧽 Tør skærmen af</button>'}`);
    for (const b of root.querySelectorAll<HTMLElement>('[data-tool]')) b.classList.toggle('on', b.dataset.tool === tool);
    const hint = get(root, '.hint');
    hint.textContent = tool === 'peg' && state?.wand.effects.includes('mørke') ? 'Lommelygten: hold fingeren nede, og flyt den' : HINTS[tool];
    hint.classList.remove('off');
    wake();
  };

  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    const d = b.dataset;
    if (d.tool) tool = d.tool as Tool;
    else if (d.pen) pen = d.pen as PenId;
    else if (d.color) color = d.color;
    else if (d.thing) thing = d.thing as ThrowId;
    else if (d.mark) mark = d.mark;
    else {
      const cmd: RemoteCmd | null = d.sound
        ? { type: 'sound', id: d.sound }
        : d.react
          ? { type: 'react', emoji: d.react }
          : d.effect
            ? { type: 'effect', id: d.effect as EffectId }
            : d.curve
              ? { type: 'curve', id: d.curve as CurveId | 'any' }
              : d.look
                ? { type: 'look', id: d.look as LookId }
                : 'wipe' in d
                  ? { type: 'wipe' }
                  : null;
      if (cmd) void send(cmd);
      if (d.effect === 'mørke' && !state?.wand.effects.includes('mørke')) {
        // the light goes out: now one needs a torch
        tool = 'peg';
        options();
      }
      if ('wipe' in d) lines = [];
      wake();
      return;
    }
    options();
  });

  // The TV stops sending pictures after a while, when it has been reloaded, or
  // when another phone has had enough of them: so it's told now and then.
  let watching = 0;
  const look = () => {
    if (watching && document.visibilityState === 'visible' && link.conn === 'online') void send({ type: 'watch', on: true });
  };
  document.addEventListener('visibilitychange', () => window.setTimeout(look, 900));

  options();
  return {
    root,
    update(s) {
      const dark = state?.wand.effects.includes('mørke');
      state = s;
      put(get(root, '.curves'), curves(s.curve));
      put(get(root, '.looks'), LOOKS.map((id) => `<button data-look="${id}" class="${id === s.wand.look ? 'on' : ''}"><i>${GRAFIK[id].icon}</i>${esc(GRAFIK[id].label)}</button>`).join(''));
      put(
        get(root, '.effects'),
        EFFECTS.filter((id) => !s.curve || !TWINS.includes(id) || s.wand.effects.includes(id)).map((id) => `<button data-effect="${id}" class="${s.wand.effects.includes(id) ? 'on' : ''}"><i>${EFFEKTER[id].icon}</i>${EFFEKTER[id].label}</button>`).join(''),
      );
      if (dark !== s.wand.effects.includes('mørke')) options();
    },
    open(yes) {
      void send({ type: 'watch', on: yes });
      window.clearInterval(watching);
      watching = yes ? window.setInterval(look, 20_000) : 0;
      if (!yes) picture = null;
      wake();
    },
  };
}

const round = (v: number) => Math.round(v * N) / N;
