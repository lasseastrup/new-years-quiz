import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/press-start-2p/400.css';
import './styles/base.css';
import { Show } from './engine/show.ts';
import { begun } from './engine/state.ts';
import { gameScene } from './games/registry.ts';
import { RUNNING_ORDER } from './running-order.ts';

/**
 * Only one show at a time: a forgotten tab would play its music on top of the
 * new one's, and do whatever the phone says as well. So whoever comes last has
 * the show, and the others go to sleep. False = this one is asleep.
 */
function onlyOne(): boolean {
  if (new URLSearchParams(location.search).has('optaget')) {
    const url = new URL(location.href);
    url.searchParams.delete('optaget');
    document.body.innerHTML = '<div class="sorry"><h1>Showet kører i et andet vindue 👋</h1><p>Der kan kun være ét ad gangen, så du kan bare lukke det her.<br>Vil du hellere have det her? Tryk på <b>mellemrum</b>.</p></div>';
    window.addEventListener('keydown', (e) => e.code === 'Space' && location.replace(url));
    return false;
  }
  if (!('BroadcastChannel' in window)) return true;
  const line = new BroadcastChannel('nytaarsquiz');
  const born = Date.now() + Math.random();
  line.onmessage = (e: MessageEvent<number>) => {
    if (e.data < born) return;
    const url = new URL(location.href);
    url.searchParams.set('optaget', '');
    location.replace(url);
  };
  line.postMessage(born);
  return true;
}

/**
 * Vite prints the computer's address on the network as well. The show would run
 * there, but a browser allows less at such an address: the screen may go to
 * sleep, and the points are kept for each address by itself. So on this very
 * computer it moves over to localhost – unless an evening has begun here.
 * False = it's on its way.
 */
async function rightAddress(): Promise<boolean> {
  if (window.isSecureContext || begun()) return true;
  // (the server only answers this to the computer it runs on)
  const here = await fetch('./remote-api/info').then((r) => r.ok && !!r.headers.get('content-type')?.includes('json'), () => false);
  if (!here) return true;
  const url = new URL(location.href);
  url.hostname = 'localhost';
  location.replace(url);
  return false;
}

/**
 * Vite reloads the page when a file is saved, and when its own window has been
 * closed and opened again. That's nice on the start screen, but not in the
 * middle of a match. It waits for this first – and once the show is on, that's
 * all it gets to do.
 */
function noReload(show: Show): void {
  const hold = (why: string) => () => {
    if (document.body.dataset.boot) return;
    if (why) show.hud.toast(why, 6000, 'filer');
    return new Promise<void>(() => {});
  };
  import.meta.hot?.on('vite:beforeFullReload', hold('📝 Der er ændret i filerne. Tryk <b>F5</b>, når det passer jer'));
  import.meta.hot?.on('vite:ws:disconnect', hold(''));
}

/** Nothing the browser itself does with the mouse belongs on the TV: a menu in the middle of a game, or everything zoomed in because somebody touched the laptop. */
function noMouse(): void {
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('wheel', (e) => e.ctrlKey && e.preventDefault(), { passive: false });
}

async function main() {
  if (!(await rightAddress()) || !onlyOne()) return;
  noMouse();
  // Make sure the web fonts are ready before anything draws text into canvases.
  await Promise.allSettled([
    document.fonts.load('700 64px Fredoka'),
    document.fonts.load('500 64px Fredoka'),
    document.fonts.load('400 32px "Press Start 2P"'),
  ]);
  let show: Show;
  try {
    show = new Show(RUNNING_ORDER, gameScene);
  } catch (err) {
    console.error(err);
    document.body.innerHTML = '<div class="sorry"><h1>Kurt kan ikke tegne noget 😢</h1><p>Browseren giver ikke showet lov til at bruge grafikkortet. Brug <b>Chrome</b>, slå <b>grafikacceleration</b> til i indstillingerne (under <b>System</b>), og genstart browseren.</p></div>';
    return;
  }
  (window as unknown as { show: Show }).show = show; // handy in the console
  noReload(show);
  show.boot();
}

void main();
