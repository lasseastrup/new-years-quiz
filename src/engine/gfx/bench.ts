import type { Stage } from '../stage.ts';
import { quality, TIERS } from './quality.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  How strong is this computer? While the guests look at a grey slide, the winter
//  landscape (which is waiting behind the slides anyway) is drawn as fast as
//  possible, unseen, at one level of graphics after the other. It takes a second
//  or two, and then the whole evening runs at the level that suits the computer.
// ─────────────────────────────────────────────────────────────────────────────

/** ms per picture that leaves enough time for the heavier games (60 pictures a second = 16.7). */
const FINE = 11.5;
/** So fast that the level above is worth a try. */
const EASY = 5.5;

/** Draw the landscape n times, and wait until the graphics card is done. Returns ms per picture. */
function draw(stage: Stage, n: number): number {
  const gl = stage.renderer.getContext();
  const t = performance.now();
  for (let i = 0; i < n; i++) stage.world.render();
  // (the card works on its own; asking for a finished pixel makes us wait for it)
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return (performance.now() - t) / n;
}

const nextFrame = () => new Promise((go) => requestAnimationFrame(go));

/** ms per picture at the present level; null = the show has moved on. */
async function time(stage: Stage, idle: () => boolean): Promise<number | null> {
  await stage.prepare(stage.world.scene, stage.world.camera);
  // the first pictures also load textures and make the shadows
  for (let i = 0; i < 3; i++) {
    if (!idle()) return null;
    draw(stage, 1);
    await nextFrame();
  }
  const tries: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (!idle()) return null;
    // (about 50 ms at a time: nobody notices on a slide that stands still)
    tries.push(draw(stage, Math.max(1, Math.min(8, Math.round(50 / Math.max(1, tries[0] ?? 25))))));
    await nextFrame();
  }
  // the best of them: something else on the computer may have been in the way
  return Math.min(...tries);
}

/** Choose the level of graphics. `idle` = the picture on the screen isn't drawn by the graphics card right now. */
export async function measure(stage: Stage, idle: () => boolean): Promise<void> {
  if (quality.isFixed || !idle()) return;
  let i = TIERS.indexOf(quality.tier);
  let ms = await time(stage, idle);
  if (!ms) return;
  while (ms <= EASY && i < TIERS.length - 1) {
    quality.set(TIERS[i + 1].name);
    const up = await time(stage, idle);
    if (!up || up > FINE) {
      quality.set(TIERS[i].name);
      break;
    }
    i++;
    ms = up;
  }
  while (ms > FINE && i > 0) {
    i--;
    quality.set(TIERS[i].name);
    const down = await time(stage, idle);
    if (!down) break;
    ms = down;
  }
  quality.measured = ms;
  console.info(`🖥️ Grafik: ${quality.report} · ${ms.toFixed(1)} ms pr. billede`);
}
