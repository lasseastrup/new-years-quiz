import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/press-start-2p/400.css';
import './styles/base.css';
import { Show } from './engine/show.ts';
import { RUNNING_ORDER } from './running-order.ts';

async function main() {
  // Make sure the web fonts are ready before anything draws text into canvases.
  await Promise.allSettled([
    document.fonts.load('700 64px Fredoka'),
    document.fonts.load('500 64px Fredoka'),
    document.fonts.load('400 32px "Press Start 2P"'),
  ]);
  const show = new Show(RUNNING_ORDER);
  (window as unknown as { show: Show }).show = show; // handy in the console
  show.boot();
}

void main();
