// ─────────────────────────────────────────────────────────────────────────────
//  KØREPLAN – showets rækkefølge. Flyt, fjern eller tilføj dele her.
// ─────────────────────────────────────────────────────────────────────────────
import type { SceneDef } from './engine/scene.ts';
import { Slides2023, Takeover, Installer } from './scenes/act0.ts';
import { FairnessScene } from './scenes/act1.ts';
import { TeamsScene } from './scenes/teams.ts';
import { Board2D } from './scenes/board2d.ts';
import { Board3D } from './scenes/act3.ts';
import { Enter3D } from './scenes/enter3d.ts';
import { Midnight } from './scenes/midnight.ts';
import { Credits } from './scenes/credits.ts';
import { FinaleGame } from './games/final/final.ts';
import { ShopScene } from './games/final/shop.ts';
import { BossGame } from './games/boss/boss.ts';
import { Ceremony } from './scenes/gala/ceremony.ts';
import { LINES } from './content/lines.ts';

export const RUNNING_ORDER: SceneDef[] = [
  // ── AKT 0: "Det kedelige diasshow" (ligner 2023 til forveksling) ──
  { id: 'slides2023', title: 'Det kedelige diasshow', create: (s) => new Slides2023(s) },
  { id: 'takeover', title: 'Kurt overtager showet', create: (s) => new Takeover(s) },
  {
    id: 'update1',
    title: 'Opdatering 1: Farver',
    create: (s) =>
      new Installer(s, {
        n: 1,
        title: 'FARVE-PAKKEN',
        sub: 'Fordi grå ikke er en farve. Det er en tilstand.',
        look: 0,
        level: 0,
        mode: 'off',
        doneText: 'OPDATERING FÆRDIG – genstarter i farver!',
        steps: [
          'Downloader farver fra regnbuen …',
          'Fjerner grå baggrund (den får lov at gå på pension) …',
          'Installerer en rund og glad skrifttype …',
          'Fylder konfetti-kanonerne …',
          'Leder efter kedelighed … fandt 2.023 stk. Sletter …',
          'Skruer op for sjov … 11 ud af 10',
        ],
      }),
  },

  // ── AKT 1: Farver ──
  { id: 'teams', title: 'Mød holdene + controllere', create: (s) => new TeamsScene(s) },
  { id: 'fairplay', title: 'Kurts fair-play-regler', create: (s) => new FairnessScene(s) },
  // ── AKT 2: RUNDE 1 (spilleplade i 2D, 100–500 point) ──
  // Pladen starter som et gråt 2023-dias. "Opdatering 2" installerer sig selv
  // undervejs: én opgradering for hvert felt, der bliver spillet.
  { id: 'board1', title: 'Runde 1: Spillepladen', create: (s) => new Board2D(s) },
  {
    id: 'update3',
    title: 'Opdatering 3: Den tredje dimension',
    create: (s) =>
      new Installer(s, {
        n: 3,
        title: 'DEN TREDJE DIMENSION 🧊',
        sub: 'Bredde ✔ Højde ✔ Dybde … installeres nu.',
        look: 1,
        level: 2,
        mode: 'backdrop',
        cls: 'tilt3d',
        intro: LINES.update3a,
        doneText: 'KLAR! Hold fast i sofaen …',
        steps: [
          'Finder en ekstra dimension i skuffen …',
          'Puster pixels op til voxels …',
          'Bygger en by, en måne og 2.500 stjerner …',
          'Lærer sneen at falde (nedad, for en sikkerheds skyld) …',
          'Printer en ny krop til Kurt … med hat!',
          'Varmer fyrværkeriet op …',
        ],
      }),
  },

  // ── AKT 3: 3D ──
  { id: 'enter3d', title: 'Velkommen til 3D', create: (s) => new Enter3D(s) },
  {
    id: 'update4',
    title: 'Opdatering 4: Spil',
    create: (s) =>
      new Installer(s, {
        n: 4,
        title: 'SPILLEPAKKEN 🎮',
        sub: 'Nu skal I selv styre. Med knapper. Og råben.',
        look: 1,
        level: 3,
        mode: 'world',
        cls: 'arcade',
        intro: LINES.update4,
        doneText: 'SPIL KLAR! Find controllerne frem! 🎮',
        steps: [
          'Sætter batterier i controllerne …',
          'Bager 92 kransekageringe …',
          'Ryster champagneflasker (forsigtigt) …',
          'Kalibrerer tommelfingre …',
          'Gemmer de svære baner til forældrene …',
          'Installerer højt humør og råben …',
        ],
      }),
  },

  // ── AKT 4: RUNDE 2 – kube-pladen i 3D med spil (200–1000 point) ──
  // Spillene (Skattejagt, Racerløbet, Kransekage-kampen, Champagne-proppen)
  // startes fra felterne på pladen og vender tilbage hertil bagefter.
  { id: 'board2', title: 'Runde 2: Kube-pladen med spil', create: (s) => new Board3D(s) },

  // ── KURVEBOLD: det ligner butikken … men det er det ikke ──
  // Alle spiller sammen mod aftenens monster (tekster: content/spil/kede.ts).
  { id: 'boss', title: 'Butikken åbner (eller gør den?)', create: (s) => new BossGame(s) },

  // ── AKT 5: FINALERUNDEN – alle på holdene spiller ──
  // Først bruger holdene deres point i Kurts butik (opgraderinger til finalen),
  // så spiller de Bumperbold mod hinanden. Controlleren går videre efter hver runde.
  { id: 'shop', title: 'Finalerunden: Kurts butik', create: (s) => new ShopScene(s) },
  { id: 'bumper', title: 'Finalerunden: Bumperbold', create: (s) => new FinaleGame(s) },

  // ── AKT 6: KURT-PRISEN ──
  // Alle får en pris, de hemmelige billeder bliver afsløret, og så tælles
  // aftenens point op (tekster: content/kaaring.ts).
  { id: 'finale', title: 'Kurt-Prisen: Hvem vinder?', create: (s) => new Ceremony(s) },
  { id: 'credits', title: 'Rulletekster', create: (s) => new Credits(s) },
  // Følger det rigtige ur, uanset hvad. S = prøv det hele med midnat om 15 sekunder.
  // (Er I midt i noget andet, når klokken nærmer sig, siger alarmen til: ui/alarm.ts)
  { id: 'midnight', title: 'Nedtælling til midnat', create: (s) => new Midnight(s) },
];
