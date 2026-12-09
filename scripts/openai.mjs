// Small shared helper for the asset scripts: one POST to the OpenAI API with
// retries, plus a tiny worker pool. No dependencies – just Node's fetch.

/** Stops the whole run (no point trying the rest); `help` says what to do about it. */
export class StopError extends Error {
  constructor(message, help = '') {
    super(message);
    this.help = help;
  }
}

/** The OpenAI account has no credit left. */
export class QuotaError extends StopError {
  constructor(detail) {
    super(
      `OpenAI-kontoen er løbet tør for kreditter (${detail})`,
      'Sæt penge ind på https://platform.openai.com/settings/organization/billing og kør scriptet igen –\n' +
        'det fortsætter, hvor det slap.',
    );
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** True when the key is set. Prints a friendly explanation otherwise. */
export function haveKey() {
  if (process.env.OPENAI_API_KEY) return true;
  console.error(
    [
      '',
      '  Der mangler en OpenAI-nøgle.',
      '  1. Lav en på https://platform.openai.com/api-keys (og sæt et par dollars ind under Billing).',
      '  2. Læg nøglen i en fil, der hedder .env, i projektmappen (git ignorerer den):',
      '       OPENAI_API_KEY=sk-...',
      '     eller giv den med i terminalen, fx:',
      '       OPENAI_API_KEY=sk-... npm run voice',
      '     (Windows PowerShell:  $env:OPENAI_API_KEY="sk-..."; npm run voice)',
      '',
    ].join('\n'),
  );
  return false;
}

/**
 * POST to https://api.openai.com/v1/<path>. Returns parsed JSON, or a Buffer when
 * `binary` is set. Rate limits and server errors are retried with backoff;
 * an empty account throws QuotaError so the script can stop cleanly.
 */
export async function openai(path, body, { binary = false } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://api.openai.com/v1/${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return binary ? Buffer.from(await res.arrayBuffer()) : res.json();
    const raw = await res.text();
    let err = {};
    try {
      err = JSON.parse(raw).error ?? {};
    } catch {
      /* not JSON */
    }
    const what = `${err.code ?? ''} ${err.type ?? ''} ${err.message ?? ''}`;
    if (res.status === 429 && /quota|credit|billing/i.test(what)) {
      throw new QuotaError(err.message || 'Kontoen har ingen kreditter tilbage.');
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      await sleep(1000 * 2 ** attempt + Math.random() * 500);
      continue;
    }
    throw new Error(`OpenAI svarede ${res.status}: ${err.message || raw.slice(0, 300)}`);
  }
}

/** Run `fn` over `items` with at most `n` at a time. Stops early on a StopError. */
export async function runPool(items, n, fn) {
  let next = 0;
  let stop = null;
  const failures = [];
  const worker = async () => {
    while (next < items.length && !stop) {
      const item = items[next++];
      try {
        await fn(item);
      } catch (e) {
        if (e instanceof StopError) stop ??= e;
        else failures.push([item, e]);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return { stop, failures };
}

export function reportStop(stop, failures, label) {
  for (const [item, e] of failures) console.error(`  ✗ ${label(item)}: ${e.message}`);
  if (stop) {
    const indent = (text) => text.replace(/^/gm, '  ');
    console.error(`\n${indent(stop.message)}\n${stop.help ? `${indent(stop.help)}\n` : ''}`);
  }
  if (stop || failures.length) process.exitCode = 1;
}
