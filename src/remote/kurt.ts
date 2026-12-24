// ─────────────────────────────────────────────────────────────────────────────
//  KURT: he answers what the children ask him (the host secretly picks the
//  answer), says whatever one types, and draws lots with a very honest machine.
// ─────────────────────────────────────────────────────────────────────────────
import { LOD, SVAR } from '../content/magi.ts';
import { box, esc, flash, get, People, PEOPLE, put, type Tab } from './bits.ts';
import { remember, remembered, send } from './link.ts';

const OWN = 'kurt-own-voice';

export function kurt(): Tab {
  let n = 0;
  const groups = SVAR.map(
    (g, i) => `<details data-sec="svar${i}"${i < 3 ? ' open' : ''}><summary>${g.icon} ${esc(g.group)}</summary>
      <div class="chips">${g.lines.map(([label]) => `<button data-answer="${n++}">${esc(label)}</button>`).join('')}</div></details>`,
  ).join('');
  const root = box('tab', `
    <div class="card">
      <button class="wide listen" data-listen>👂 Kurt lytter</button>
      <p class="help">Lad børnene spørge Kurt om noget højt. Vælg så hans svar her – helt hemmeligt.</p>
    </div>
    <div class="answers">${groups}</div>
    <form class="card say">
      <h2>💬 Få Kurt til at sige noget</h2>
      <textarea name="text" rows="2" maxlength="220" placeholder="Skriv det her …" enterkeyhint="send"></textarea>
      <label class="switch own"><input type="checkbox" name="own"><span></span><em>Kurts egen stemme<small>Så sendes det, du skriver, til ElevenLabs</small></em></label>
      <button class="wide yes">Sig det</button>
    </form>
    <form class="card lots">
      <h2>🎰 Kurts helt ærlige lodtrækning</h2>
      <input name="title" maxlength="60" placeholder="${esc(LOD[0])}">
      <div class="chips">${LOD.map((l) => `<button type="button" data-lod="${esc(l)}">${esc(l)}</button>`).join('')}</div>
      <p class="help">Hvem skal gribekranen fange? Det er kun dig, der ved det.</p>
      <div class="who"></div>
      <button class="wide yes">Træk lod</button>
    </form>`);
  const who = new People('Tilfældig');
  get(root, '.who').append(who.root);
  const own = get<HTMLInputElement>(root, '[name=own]');
  own.checked = remembered(OWN) === '1';
  own.addEventListener('change', () => remember(OWN, own.checked ? '1' : '0'));
  let listening = false;
  let live = false;

  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.answer) void send({ type: 'answer', n: Number(b.dataset.answer) });
    else if ('listen' in b.dataset) void send({ type: 'listen', on: !listening });
    else if (b.dataset.lod) get<HTMLInputElement>(root, '[name=title]').value = b.dataset.lod;
  });

  let saying = false;
  const say = get<HTMLFormElement>(root, 'form.say');
  const text = get<HTMLTextAreaElement>(root, 'textarea');
  say.addEventListener('submit', (e) => {
    e.preventDefault();
    const typed = text.value;
    const t = typed.replace(/\s+/g, ' ').trim();
    if (!t || saying) return;
    saying = true;
    text.blur();
    void send({ type: 'say', text: t, own: live && own.checked }).then((ok) => {
      saying = false;
      if (!ok) return; // (then the text is still there)
      if (text.value === typed) text.value = '';
      flash('Kurt siger det nu');
    });
  });
  text.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    e.preventDefault();
    say.requestSubmit();
  });

  get<HTMLFormElement>(root, 'form.lots').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = get<HTMLInputElement>(root, '[name=title]');
    title.blur();
    void send({ type: 'lots', text: title.value.trim() || LOD[0], who: [...who.chosen][0] ?? null, among: PEOPLE.map((p) => p.key) }).then((ok) => ok && flash('Gribekranen kører frem'));
  });

  return {
    root,
    update(s) {
      live = s.wand.live;
      listening = s.wand.listening;
      get(root, '.own').hidden = !live;
      const b = get(root, '.listen');
      b.classList.toggle('on', listening);
      put(b, listening ? '👂 Kurt lytter … (tryk for at stoppe)' : '👂 Kurt lytter');
      who.draw();
    },
    open(yes) {
      if (yes) void send({ type: 'faces' });
    },
  };
}
