// ─────────────────────────────────────────────────────────────────────────────
//  KØREPLAN – showets rækkefølge. Flyt, fjern eller tilføj dele her.
//
//  `secs` er, hvor mange sekunder delen plejer at vare (i en runde: begyndelsen
//  og slutningen), og `fieldSecs` er tiden fra ét felt til det næste. Ud fra dem
//  regner tidsplanen ud, hvornår I er færdige. Den lærer selv jeres tempo.
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from './config.ts';
import type { SceneDef } from './engine/scene.ts';
import { Slides2023 } from './scenes/opening/slides.ts';
import { Takeover } from './scenes/opening/takeover.ts';
import { FairPlay } from './scenes/opening/fairplay.ts';
import { TeamsScene } from './scenes/opening/teams.ts';
import { BoardHall } from './scenes/hall/board.ts';
import { Board3D } from './scenes/act3.ts';
import { Trailer } from './scenes/trailer/trailer.ts';
import { BreakScene } from './scenes/pause/pause.ts';
import { Midnight } from './scenes/midnight.ts';
import { Credits } from './scenes/credits.ts';
import { FinaleGame } from './games/final/final.ts';
import { ShopScene } from './games/final/shop.ts';
import { BossGame } from './games/boss/boss.ts';
import { Ceremony } from './scenes/gala/ceremony.ts';

export const RUNNING_ORDER: SceneDef[] = [
  // ── AKT 0: "Det kedelige diasshow" (ligner 2023 til forveksling) ──
  { id: 'slides2023', title: 'Det kedelige diasshow', secs: 45, create: (s) => new Slides2023(s) },
  { id: 'takeover', title: 'Kurt bryder ud i 3D', secs: 150, create: (s) => new Takeover(s) },

  // ── AKT 1: Farver ──
  { id: 'teams', title: 'Mød holdene + controllere', secs: 190, create: (s) => new TeamsScene(s) },
  { id: 'fairplay', title: 'Kurts fair-play-regler', secs: 62, create: (s) => new FairPlay(s) },
  // ── AKT 2: RUNDE 1 (fem spillemaskiner i Kurts spillehal, 200–400 point) ──
  // Kurt hiver lagnerne af maskinerne, én efter én. Så vælger holdene på skift et
  // felt, og de, der vinder det, får deres ansigter på det.
  { id: 'board1', title: 'Runde 1: Spillepladen', secs: 85, fieldSecs: 150, create: (s) => new BoardHall(s) },
  // ── FØR DESSERTEN: Kurt viser en film om det, der kommer bagefter ──
  // (teksterne står i src/content/trailer.ts)
  { id: 'trailer', title: 'Filmtraileren', secs: 187, create: (s) => new Trailer(s) },
  // ── PAUSE: dessert – et akvarium med en fornærmet torsk, til værten siger stop ──
  // (teksterne står i src/content/pause.ts, og hvor længe I plejer at spise, i config.ts)
  { id: 'pause', title: 'Pause: dessert', secs: CONFIG.schedule.breakMinutes * 60, create: (s) => new BreakScene(s) },

  // ── AKT 4: RUNDE 2 – kube-pladen i 3D med spil (600–1000 point) ──
  // Spillene (Skattejagt, Racerløbet, Kastekampen, Farvekampen, Lynduellen og
  // Keglekampen) startes fra felterne på pladen og vender tilbage hertil bagefter.
  { id: 'board2', title: 'Runde 2: Kube-pladen med spil', secs: 90, fieldSecs: 215, create: (s) => new Board3D(s) },

  // ── KURVEBOLD: det ligner butikken … men det er det ikke ──
  // Alle spiller sammen mod aftenens monster (tekster: content/spil/kede.ts).
  { id: 'boss', title: 'Butikken åbner (eller gør den?)', secs: 505, create: (s) => new BossGame(s) },

  // ── AKT 5: FINALERUNDEN – alle på holdene spiller ──
  // Først bruger holdene deres point i Kurts butik (opgraderinger til finalen),
  // så spiller de Bumperbold mod hinanden. Controlleren går videre efter hver runde.
  { id: 'shop', title: 'Finalerunden: Kurts butik', secs: 90, create: (s) => new ShopScene(s) },
  { id: 'bumper', title: 'Finalerunden: Bumperbold', secs: 520, create: (s) => new FinaleGame(s) },

  // ── AKT 6: KURT-PRISEN ──
  // Alle får en pris, de hemmelige billeder bliver afsløret, og så tælles
  // aftenens point op (tekster: content/kaaring.ts).
  { id: 'finale', title: 'Kurt-Prisen: Hvem vinder?', secs: 500, create: (s) => new Ceremony(s) },
  // Plakaten hænger, så længe I vil kigge på den. Et tryk mere, så går det over i
  // aftenens sidste nummer uden et klip (tekster: content/farvel.ts). Bagefter er
  // der fri raketskydning, lige så længe I har lyst.
  { id: 'farewell', title: 'Fyrværkeri og godnat', secs: 130, create: (s) => new Ceremony(s, true) },
  { id: 'credits', title: 'Rulletekster', secs: 260, create: (s) => new Credits(s) },
  // Følger det rigtige ur, uanset hvad. S = prøv det hele med midnat om 15 sekunder.
  // (Er I midt i noget andet, når klokken nærmer sig, siger alarmen til: ui/alarm.ts)
  { id: 'midnight', title: 'Nedtælling til midnat', create: (s) => new Midnight(s) },
];
