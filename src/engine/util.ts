export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) => clamp((v - a) / (b - a));
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a: number, b: number) => Math.floor(rand(a, b + 1));
export const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
export const shuffle = <T>(arr: T[]): T[] => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

export const ease = {
  linear: (t: number) => t,
  inQuad: (t: number) => t * t,
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inCubic: (t: number) => t * t * t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t: number) => {
    if (t === 0 || t === 1) return t;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  },
  outBounce: (t: number) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};
export type Ease = (t: number) => number;

/** Create an element with optional class and inner HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  html?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

/** Escape text for safe use inside innerHTML. */
export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Small, stable string hash (FNV-1a, hex). Used to match voice files to text. */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The text that is actually spoken: markup and emoji stripped. Shared with scripts/generate-voice.mjs. */
export function voiceText(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/\p{Extended_Pictographic}|\u{FE0F}|\u{200D}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * How loud recorded speech is, in dBFS: the mean power of its 50 ms blocks, pauses left
 * out (blocks more than 30 dB below the loudest, or below -60 dBFS). null for silence.
 */
export function speechLevel(channels: readonly Float32Array[], sampleRate: number): number | null {
  if (!channels.length) return null;
  const step = Math.max(1, Math.round(sampleRate * 0.05));
  const length = Math.min(...channels.map((c) => c.length));
  const blocks = new Float64Array(Math.floor(length / step));
  for (const c of channels) {
    for (let k = 0; k < blocks.length; k++) {
      let sum = 0;
      for (let j = k * step, end = j + step; j < end; j++) sum += c[j] * c[j];
      blocks[k] += sum / (step * channels.length);
    }
  }
  const loudest = blocks.reduce((a, b) => Math.max(a, b), 0);
  const speech = blocks.filter((p) => p > 1e-6 && p > loudest / 1000);
  if (!speech.length) return null;
  return 10 * Math.log10(speech.reduce((a, b) => a + b, 0) / speech.length);
}

/** The speech level Kurt's voice files are evened out to: where the OpenAI ones sit. (How loud he is next to everything else: "the balance" in audio.ts.) */
export const VOICE_LEVEL = -14.5;

/**
 * The gain for one of Kurt's voice files (speechLevel → linear gain), so every line
 * sits at about the same loudness. The AI voices say some lines softly and shout
 * others, and ElevenLabs' files are quieter overall than OpenAI's. It goes most of
 * the way to VOICE_LEVEL, so a little of the soft and loud stays, and at most 6 dB
 * down or 10 dB up.
 */
export function voiceGain(level: number | null): number {
  if (level === null) return 1;
  return 10 ** (clamp((VOICE_LEVEL - level) * 0.8, -6, 10) / 20);
}

/** The highest a voice sample may go after levelVoice: -1 dBFS. */
export const VOICE_CEILING = 10 ** (-1 / 20);

/**
 * Evens out one of Kurt's voice files in place (its decoded samples, one array per
 * channel): turns it up or down by voiceGain, and keeps every sample under
 * VOICE_CEILING with a look-ahead limiter. Turned up, the spiky consonants would
 * otherwise crackle; the limiter turns down just those few milliseconds instead,
 * gliding down over about 2 ms before a spike and back up over about 80 ms after it.
 */
export function levelVoice(channels: Float32Array[], sampleRate: number): void {
  if (!channels.length) return;
  const gain = voiceGain(speechLevel(channels, sampleRate));
  const n = Math.min(...channels.map((c) => c.length));
  // each sample's loudest channel
  const env = new Float64Array(n);
  let peak = 0;
  for (const c of channels) {
    for (let i = 0; i < n; i++) {
      const a = Math.abs(c[i]);
      if (a > env[i]) env[i] = a;
      if (a > peak) peak = a;
    }
  }
  if (peak * gain > VOICE_CEILING) {
    // the most each sample may be multiplied by: backwards it glides down ahead of a
    // spike, forwards back up after it. Every step only lowers it, so no sample ends
    // up over the ceiling.
    const attack = Math.exp(-1 / (sampleRate * 0.002));
    const release = Math.exp(-1 / (sampleRate * 0.08));
    let next = gain;
    for (let i = n - 1; i >= 0; i--) {
      let e = env[i] * gain > VOICE_CEILING ? VOICE_CEILING / env[i] : gain;
      const glide = gain - (gain - next) * attack;
      if (glide < e) e = glide;
      env[i] = next = e;
    }
    let prev = gain;
    for (let i = 0; i < n; i++) {
      const glide = gain - (gain - prev) * release;
      if (glide < env[i]) env[i] = glide;
      prev = env[i];
    }
    for (const c of channels) for (let i = 0; i < n; i++) c[i] *= env[i];
  } else if (gain !== 1) {
    for (const c of channels) for (let i = 0; i < n; i++) c[i] *= gain;
  }
}

export function formatPoints(n: number): string {
  return Math.round(n).toLocaleString('da-DK');
}
