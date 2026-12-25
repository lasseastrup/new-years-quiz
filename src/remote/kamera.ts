// ─────────────────────────────────────────────────────────────────────────────
//  KAMERA: the phone's own camera. The pictures go to the computer over the wifi
//  and nowhere else.
//
//  A page that isn't https may not use the camera itself, but it may ask the
//  phone to take a picture and hand it over: that's what the file buttons do.
// ─────────────────────────────────────────────────────────────────────────────
import { BILLEDER, STATUER } from '../content/magi.ts';
import { box, esc, flash, get, People, put, TEAMS, type Tab } from './bits.ts';
import { MOST, send, TOO_BIG, upload } from './link.ts';
import { PHOTO_USES, type PhotoUse, type RemoteState } from './protocol.ts';
import { CONFIG, type TeamId } from '../config.ts';

/** The longest side of a picture that's sent (a 4K TV can't show more in a frame). */
const BIG = 1800;
const file = (attrs: string, label: string, cls = '') => `<label class="file ${cls}"><input type="file" ${attrs}>${label}</label>`;

export function kamera(): Tab {
  const root = box('tab', `
    <div class="card">
      <h2>📸 Et billede til showet</h2>
      <div class="face"></div>
      <div class="row">${file('accept="image/*" capture="environment" data-photo', '📷 Tag et', 'yes')}${file('accept="image/*" capture="user" data-photo', '🤳 Selfie')}${file('accept="image/*" data-photo', '🖼️ Vælg')}</div>
      <div class="shot" hidden>
        <div class="see"><img alt=""><i></i></div>
        <p class="help">Tryk på det vigtigste i billedet (ansigtet).</p>
        <p class="lead">Hvem er det? <small>(behøves ikke)</small></p>
        <div class="who"></div>
        <input name="text" maxlength="70" placeholder="Din egen overskrift (behøves ikke)">
        <p class="lead">Hvad skal der ske med det?</p>
        <div class="grid two uses"></div>
      </div>
      <p class="help">Billederne bliver på jeres eget wifi. De bliver gemt i aftenens album på computeren.</p>
    </div>
    <div class="card">
      <h2>🎬 Replay</h2>
      <p class="help">Film noget sjovt med telefonens <b>kamera-app</b>, og vælg klippet her: så ser I det igen på fjernsynet – i slowmotion.</p>
      <div class="row">${file('accept="video/*" data-clip', '🎞️ Vælg et klip', 'yes')}${file('accept="video/*" capture="environment" data-clip', '🎥 Film herfra')}</div>
      <p class="help">”Film herfra” er hurtigere, men en iPhone laver så kun et lille og sløret klip.</p>
      <div class="bar" hidden><i></i><span></span></div>
    </div>
    <div class="card contest"></div>`);
  const who = new People();
  get(root, '.who').append(who.root);
  const shot = get(root, '.shot');
  const img = get<HTMLImageElement>(root, '.see img');
  const cross = get(root, '.see i');
  let picture: Blob | null = null;
  /** The id on the computer, once it has been sent. */
  let sent: Promise<string> | null = null;
  let focus: [number, number] = [0.5, 0.42];

  const aim = () => {
    cross.style.left = `${focus[0] * 100}%`;
    cross.style.top = `${focus[1] * 100}%`;
  };
  img.addEventListener('click', (e) => {
    const r = img.getBoundingClientRect();
    focus = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    aim();
  });

  root.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.name === 'theme') get<HTMLInputElement>(root, '[name=own]').hidden = input.value !== '*';
    const f = input.files?.[0];
    if (!f) return;
    if ('photo' in input.dataset) void take(f);
    else if ('clip' in input.dataset) void clip(f);
    else if (input.dataset.team) void statue(input.dataset.team as TeamId, f);
    input.value = ''; // so the same one can be chosen again
  });

  async function take(f: File): Promise<void> {
    try {
      picture = await smaller(f);
    } catch {
      return flash('Det billede kan jeg ikke læse');
    }
    if (img.src) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(picture);
    focus = [0.5, 0.42];
    aim();
    who.clear();
    get<HTMLInputElement>(root, '[name=text]').value = '';
    shot.hidden = false;
    // it's on its way while the host makes up their mind
    sent = upload(picture, picture.type, () => {});
    sent.catch(() => {});
  }

  async function use(as: PhotoUse, b: HTMLElement): Promise<void> {
    if (!picture) return;
    b.classList.add('busy');
    try {
      sent ??= upload(picture, picture.type, () => {});
      const media = await sent;
      const ok = await send({ type: 'photo', media, as, who: [...who.chosen], text: get<HTMLInputElement>(root, '[name=text]').value.trim(), focus });
      if (ok) flash(as === 'album' ? 'Gemt i albummet' : `${BILLEDER[as].icon} På vej til fjernsynet`);
    } catch (err) {
      sent = null;
      flash((err as Error).message, 4000);
    }
    b.classList.remove('busy');
  }

  let filming = false;
  async function clip(f: File): Promise<void> {
    if (filming) return;
    if (f.size > MOST) return flash(TOO_BIG, 5000);
    filming = true;
    const bar = get(root, '.bar');
    bar.hidden = false;
    const show = (k: number, text: string) => {
      get(bar, 'i').style.width = `${k * 100}%`;
      get(bar, 'span').textContent = text;
    };
    show(0, 'Sender klippet …');
    try {
      const media = await upload(f, f.type || 'video/mp4', (k) => show(k, `Sender klippet … ${Math.round(k * 100)} %`));
      if (await send({ type: 'clip', media })) flash('🎬 Klippet er på vej til fjernsynet');
    } catch (err) {
      flash((err as Error).message, 4000);
    }
    bar.hidden = true;
    filming = false;
  }

  async function statue(team: TeamId, f: File): Promise<void> {
    try {
      const p = await smaller(f);
      flash('Sender billedet …');
      await send({ type: 'contest', cmd: 'photo', team, media: await upload(p, p.type, () => {}) });
    } catch (err) {
      flash((err as Error).message || 'Det billede kan jeg ikke læse', 4000);
    }
  }

  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.use) void use(b.dataset.use as PhotoUse, b);
    else if ('unface' in b.dataset) void send({ type: 'photo', media: '', as: 'kurt', who: [], text: '', focus });
    else if ('contest' in b.dataset) {
      const theme = get<HTMLSelectElement>(root, '[name=theme]').value;
      void send({ type: 'contest', cmd: 'start', theme: theme === '*' ? get<HTMLInputElement>(root, '[name=own]').value.trim() : theme });
    }
    else if (b.dataset.win) void send({ type: 'contest', cmd: 'win', team: b.dataset.win as TeamId | 'both' });
  });

  const contest = (s: RemoteState): string => {
    const c = s.wand.contest;
    const head = '<h2>🏛️ Statueleg</h2>';
    if (!c) {
      return `${head}<p class="help">Begge hold laver den samme statue med deres kroppe. Du tager et billede af hvert hold, og Kurt udstiller dem på sit museum.</p>
        <select name="theme"><option value="">🤖 Kurt vælger selv</option>${STATUER.map((t) => `<option>${esc(t)}</option>`).join('')}<option value="*">✍️ Skriv selv …</option></select>
        <input name="own" maxlength="32" placeholder="Fx: En traktor" hidden>
        <button class="wide" data-contest>Start statuelegen</button>`;
    }
    if (c.judging) {
      return `${head}<p class="lead">Hvem har lavet det bedste kunstværk?</p>
        <div class="row">${TEAMS.map((t) => `<button data-win="${t}" style="--team:${CONFIG.teams[t].color}" class="team-btn">${CONFIG.teams[t].emoji} ${esc(CONFIG.teams[t].name)}</button>`).join('')}</div>
        <button class="wide" data-win="both">🤝 Begge to!</button>`;
    }
    return `${head}<p class="lead">${esc(c.theme)}</p><p class="help">Tag et billede af hvert hold, når de er klar.</p>
      <div class="row">${TEAMS.map((t) => file(`accept="image/*" capture="environment" data-team="${t}"`, `📷 ${esc(CONFIG.teams[t].name)}`, 'team-btn').replace('<label', `<label style="--team:${CONFIG.teams[t].color}"`)).join('')}</div>`;
  };

  return {
    root,
    update(s) {
      put(
        get(root, '.uses'),
        PHOTO_USES.filter((u) => u !== 'fan' || s.fans).map((u) => {
          const note = u === 'himmel' && !s.wand.sky ? 'Gemmes til fyrværkeriet' : BILLEDER[u].note;
          return `<button data-use="${u}"${u === 'fan' ? ' class="yes"' : ''}><i>${BILLEDER[u].icon}</i>${BILLEDER[u].label}<small>${note}</small></button>`;
        }).join(''),
      );
      put(get(root, '.face'), s.wand.face ? '<button class="wide" data-unface>🤖 Giv Kurt sit eget ansigt tilbage</button>' : '');
      put(get(root, '.contest'), contest(s));
      // (not in the html: the button must not be replaced while the camera is open for the other team, or that picture is lost)
      for (const i of root.querySelectorAll<HTMLElement>('input[data-team]')) i.parentElement!.classList.toggle('done', !!s.wand.contest?.[i.dataset.team as TeamId]);
      who.draw();
    },
    open(yes) {
      if (yes) void send({ type: 'faces' });
    },
  };
}

/** A picture from the camera is several megabytes: this is as much of it as the TV can use. (And the right way up.) */
async function smaller(f: Blob): Promise<Blob> {
  const url = URL.createObjectURL(f);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, BIG / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.88));
    c.width = c.height = 0;
    if (!out) throw new Error('');
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
