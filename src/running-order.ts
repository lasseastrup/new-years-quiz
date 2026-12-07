// ─────────────────────────────────────────────────────────────────────────────
//  KØREPLAN – showets rækkefølge. Flyt, fjern eller tilføj dele her.
// ─────────────────────────────────────────────────────────────────────────────
import type { SceneDef } from './engine/scene.ts';
import { Slides2023, Takeover, Installer } from './scenes/act0.ts';
import { TeamsScene, FairnessScene, Round1, Round2 } from './scenes/act1.ts';
import { Enter3D, Round3 } from './scenes/act3.ts';
import { MashGame, StackGame } from './scenes/act4.ts';
import { CreditsScene, FinaleScene, MidnightScene } from './scenes/act5.ts';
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
  { id: 'round1', title: 'Runde 1: Sandt eller AI-sludder?', create: (s) => new Round1(s) },
  {
    id: 'update2',
    title: 'Opdatering 2: Bevægelse og musik',
    create: (s) =>
      new Installer(s, {
        n: 2,
        title: 'BEVÆGELSES- OG MUSIKPAKKEN 🎵',
        sub: 'Pixels der står stille, er kedelige pixels.',
        look: 1,
        level: 1,
        mode: 'backdrop',
        doneText: 'FÆRDIG! Skru op for lyden! 🔊',
        steps: [
          'Lærer pixels at danse …',
          'Smører animationerne med smør …',
          'Komponerer musik (af en AI – undskyld på forhånd) …',
          'Tester bassen … BUM BUM BUM',
          'Installerer gammel-hjerne-forsinkelse til forældrene …',
          'Pudser emojis …',
        ],
      }),
  },

  // ── AKT 2: Bevægelse og lyd ──
  { id: 'round2', title: 'Runde 2: Emoji-gåden', create: (s) => new Round2(s) },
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
  { id: 'round3', title: 'Runde 3: Kube-quizzen', create: (s) => new Round3(s) },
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

  // ── AKT 4: Spil ──
  { id: 'stack', title: 'Spil: Kransekage-kampen', create: (s) => new StackGame(s) },
  { id: 'mash', title: 'Spil: Champagne-proppen', create: (s) => new MashGame(s) },

  // ── AKT 5: Finalen ──
  { id: 'finale', title: 'Finalen: Hvem vinder?', create: (s) => new FinaleScene(s) },
  { id: 'credits', title: 'Rulletekster', create: (s) => new CreditsScene(s) },
  { id: 'midnight', title: 'Nedtælling til midnat', create: (s) => new MidnightScene(s) },
];
