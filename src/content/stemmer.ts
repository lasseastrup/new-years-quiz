// ─────────────────────────────────────────────────────────────────────────────
//  STEMMERNE – hvem der siger replikkerne, og hvordan de skal siges.
//
//  Kurt siger næsten det hele, men aftenens gæster har deres egne stemmer
//  (GAESTER), og nogle replikker skal hviskes, råbes eller nyses (REGI).
//
//  Regien er små ord i kantede parenteser. ElevenLabs' model (eleven_v4)
//  forstår dem og siger dem ikke højt. De skal være på engelsk, og man må
//  skrive næsten hvad som helst: "[whispers]", "[like a tired pirate]" …
//
//  Har du rettet noget her (eller i en replik), så lav stemmerne igen:
//      npm run voice -- --elevenlabs
//  Den laver kun de replikker om, der er ændret. Hør dem på /voices.html.
//
//  (OpenAI-stemmen følger regien, men gæsterne er bare Kurt, der afspilles
//  hurtigere eller langsommere.)
// ─────────────────────────────────────────────────────────────────────────────
import { DYBDE } from './dybde.ts';
import { RET } from './holdene.ts';
import { KAARING } from './kaaring.ts';
import { LINES } from './lines.ts';
import { GRAFIK, HJOERNE, KURVEBOLDE } from './kaos.ts';
import { MAGI } from './magi.ts';
import { MIDNAT, RULLE } from './nytaar.ts';
import { ARKADE } from './spil/arkade.ts';
import { DANS } from './spil/dans.ts';
import { DUEL } from './spil/duel.ts';
import { FARVE } from './spil/farve.ts';
import { FINALE } from './spil/finale.ts';
import { HURLUM } from './spil/hurlumhej.ts';
import { KANON } from './spil/kanonslag.ts';
import { KAST } from './spil/kast.ts';
import { KEDE } from './spil/kede.ts';
import { KEGLE } from './spil/kegle.ts';
import { KURVE } from './spil/kurve.ts';
import { LOEB } from './spil/loeb.ts';
import { ORME } from './spil/orme.ts';
import { PONG } from './spil/pong.ts';
import { SKAT } from './spil/skat.ts';
import { VERDEN } from './spil/verdener.ts';
import { TRAILER } from './trailer.ts';

export interface Gaest {
  hvem: string;
  /** ElevenLabs' id for stemmen (den kan kopieres på elevenlabs.io), og hvad de kalder den. */
  stemme: string;
  navn: string;
  /** Sådan taler gæsten, når der ikke står noget andet om replikken i REGI. */
  regi: string;
  /** Afspilles så hurtigt: under 1 er langsommere og dybere (som en, der er meget stor). */
  fart: number;
  siger: string[];
}

// ═══════════════════════════ GÆSTERNE ═══════════════════════════

export const GAESTER: Gaest[] = [
  {
    hvem: 'Kurts mor',
    stemme: 'XrExE9yKIg1WjnnlVkGX',
    navn: 'Matilda',
    regi: '[loving elderly mother, hard of hearing, a little too loud into the phone]',
    fart: 1,
    siger: [KURVE.mor1, KURVE.mor2, KURVE.mor3, KURVE.mor4, KURVE.mor5],
  },
  {
    hvem: 'Tv-reklamen',
    stemme: 'cjVigY5qzO86Huf0OWal',
    navn: 'Eric',
    regi: '[over-the-top TV infomercial announcer, wildly enthusiastic]',
    fart: 1.04,
    siger: [KURVE.ad1, KURVE.ad2, KURVE.ad3, KURVE.ad4],
  },
  {
    hvem: 'Det med småt i reklamen',
    stemme: 'cjVigY5qzO86Huf0OWal',
    navn: 'Eric',
    regi: '[speaking extremely fast, like the legal disclaimer in a radio advert]',
    fart: 1.22,
    siger: [KURVE.ad5],
  },
  {
    hvem: 'Det gamle spørgsmål',
    stemme: 'onwK4e9ZLuTAKqWW03F9',
    navn: 'Daniel',
    regi: '[bored, flat, monotone]',
    fart: 0.94,
    siger: [KURVE.oldQ],
  },
  {
    hvem: 'Den dybe stemme i filmtraileren',
    stemme: 'nPczCjzI2devNBz1zQrb',
    navn: 'Brian',
    regi: '[deep, epic movie trailer voice, slow]',
    fart: 0.94,
    siger: [
      TRAILER.world, TRAILER.seven, TRAILER.flock, TRAILER.dig, TRAILER.drive, TRAILER.toss, TRAILER.paint,
      TRAILER.duel, TRAILER.pins, TRAILER.from, TRAILER.title, TRAILER.tonight, TRAILER.now,
    ],
  },
  {
    hvem: 'Kedezilla',
    stemme: 'N2lVS1w4EtoT3dr4eOWO',
    navn: 'Callum',
    regi: '[extremely bored, monotone, slow]',
    fart: 0.78,
    siger: [
      KEDE.m_hello, KEDE.m_name, KEDE.m_bullets, KEDE.m_letters, KEDE.m_bars, KEDE.m_pie, KEDE.m_stomp, KEDE.m_beam,
      KEDE.m_pause, KEDE.m_over, KEDE.m_yawn, KEDE.m_next, KEDE.m_what, KEDE.m_fun, KEDE.m_join,
    ],
  },
  {
    hvem: 'Kedezillas mor',
    stemme: 'pFZP5JQG7iQjIQuC4Bku',
    navn: 'Lily',
    regi: '[enormous, gentle monster mother, slow and loving]',
    fart: 0.8,
    siger: [RULLE.mum1, RULLE.mum2, RULLE.mum3],
  },
];

// ═══════════════════════════ REGIEN ═══════════════════════════

/** [hvordan, hvilke replikker]. Alt, der ikke står her, siger Kurt, som han selv synes. */
export const REGI: [regi: string, replikker: string[]][] = [
  // ── hvisken og hemmeligheder ──
  ['[whispers]', [
    KURVE.dark1, KURVE.dark2, SKAT.hint, HURLUM.dont1, HURLUM.dont2, FINALE.snore2, TRAILER.hush, ARKADE.crack,
    'Ssssh! Helt stille. Nu sker der noget.',
  ]],
  ['[whispers urgently]', [SKAT.cat1, KURVE.mom1]],
  ['[whispers with a mouth full of crisps]', [TRAILER.chips]],
  ['[nervous, almost whispering]', [KURVE.oldGrowl, KURVE.big1]],
  ['[lowers voice, mysterious]', [DYBDE.vindue1, DYBDE.vindue2, KAARING.secret1, KAARING.secret2, FINALE.leg2]],
  ['[hushed, holding breath]', [KAARING.dark, MAGI.lots[1], MAGI.contestWait[0]]],

  // ── råb og jubel ──
  ['[football commentator, shouting with joy]', [
    PONG.goal1, PONG.goldGoal, FINALE.goal1, FINALE.goal2, FINALE.goal3, FINALE.goal4, FINALE.goal5, FINALE.goal6,
    FINALE.goalFire1, FINALE.goalFire2, FINALE.goalEven1, FINALE.goalEven2, FINALE.goalLead, FINALE.goalDouble,
  ]],
  ['[football commentator, amazed]', [
    FINALE.save1, FINALE.save2, FINALE.save3, FINALE.save4, FINALE.post1, FINALE.post2, FINALE.goalOwn1, FINALE.goalOwn2,
    FINALE.fire1, FINALE.fire2, FINALE.fire3,
  ]],
  ['[football commentator, ecstatic, voice breaking]', [FINALE.winKids, FINALE.winAdults, FINALE.winBoth, FINALE.goldenWalk]],
  ['[shouting with overwhelming joy]', [KAARING.winKids, KAARING.winAdults, KAARING.winBoth, LINES.midnightGo, KURVE.mid2, KEDE.points]],
  ['[game show host, thrilled]', [
    KURVE.wheel1, KURVE.wheelJackpot, HJOERNE, KEGLE.strike1, KEGLE.strike2, KEGLE.strike3,
    KEGLE.spare1, KEGLE.spare2, 'Må jeg bede om et kæmpe bifald!',
  ]],
  ['[excited, building up to something enormous]', [GRAFIK.ultra.say, LINES.update3a, KAST.giants, SKAT.gold1, SKAT.gold2, FINALE.legLast, FINALE.golden]],
  ['[shouting a warning]', [
    KANON.giant, KANON.kurt1, KAST.roll, VERDEN.maane_op, VERDEN.stue_op, SKAT.zorp1, SKAT.troll1, FARVE.wave1, FARVE.pin1,
    KEDE.jump, KEDE.light, KEDE.pie, KEDE.suck,
  ]],
  ['[shouting, cheering them on]', [KEDE.change1, KEDE.change2, KEDE.final, KEDE.more, KEDE.smash, KURVE.oldAll, FINALE.lastPush, MAGI.late[0], LINES.midnightLast]],
  ['[calling through a megaphone]', MAGI.call],

  // ── når Kurt spiller en rolle ──
  ['[solemn head of state, New Year address on television]', [HURLUM.speech]],
  ['[urgent breaking news anchor]', MAGI.news],
  ['[stern police announcement]', MAGI.wanted],
  ['[grand award show host]', [KAARING.welcome, KAARING.all]],
  ['[stadium announcer, booming]', [FINALE.open1, FINALE.open2]],
  ['[stadium announcer, very pleased with himself]', [FINALE.dear]],
  ['[solemn judge]', [RET.sat, RET.hævet]],
  ['[pretentious art critic]', [FARVE.art1, FARVE.art2, FARVE.art3, KAARING.photo1, KAARING.photo3]],
  ['[dramatic, like the showdown in a western]', [DUEL.stue, DUEL.hav, DUEL.maane]],
  ['[rehearsing a speech, deeply moved by himself]', [KAARING.practise]],
  ['[suspenseful]', [KAARING.to1, KAARING.to2, KAARING.to3, KAARING.to5, KAARING.to6, RULLE.photo1]],
  ['[breathless with nerves]', [KAARING.to4, KAARING.close, KEDE.trash1]],

  // ── lyde og tilstande ──
  ['[giggles]', [DYBDE.pump1]],
  ['[laughing, begging for mercy]', [DYBDE.pump3]],
  ['[sneezes]', MAGI.sneeze],
  ['[yawns, sleepy]', MAGI.pauseEnd],
  ['[sleepy, content]', MAGI.pause],
  ['[mumbling in deep sleep]', MAGI.mumble],
  ['[meows like a cat]', [TRAILER.meow]],
  ['[sings happily]', ['Lalala, bip, lalala. Tak. Den har jeg selv skrevet.']],
  ['[imitates a loud car horn]', [FINALE.horn]],
  ['[a robot running out of power, slower and slower]', [KEDE.hang]],
  ['[in slow motion, very slow and drawn out]', [KURVEBOLDE.slow.say, MAGI.replay[0]]],
  ['[seasick, queasy]', [KURVEBOLDE.spin.say]],
  ['[yelps in pain]', [KURVE.oldBite, PONG.kurtHit1, DANS.kurtHit1, KEDE.miss1, MIDNAT.fell]],

  // ── følelser ──
  ['[embarrassed]', [KURVE.mom2, KURVE.mom3, KURVE.mom4, KURVE.mid4, KAARING.caught, KAARING.kurt2, RET.regel1kurt, DYBDE.ups, KURVE.wheelPants]],
  ['[mortified, shouting]', [KURVE.mom5]],
  ['[humiliated, flat]', [KURVE.mom6]],
  ['[panicking]', [KURVE.oldNo, KEDE.inside1, KANON.hiccup]],
  ['[sudden panic, then thrilled]', [KURVE.mid1]],
  ['[gloomy, drained of all joy]', [KEDE.grey]],
  ['[horrified]', [KEDE.never]],
  ['[quiet, determined, heroic]', [KEDE.only, KEDE.enough]],
  ['[heroic battle cry]', [KEDE.grow1, KEDE.grow2, KEDE.grow3]],
  ['[triumphant]', [KEDE.hit1, KEDE.hit2, KEDE.hit3, KEDE.perfect, ORME.popBig, DUEL.save1, DUEL.save2]],
  ['[relieved, happy]', [KURVE.darkOn, KEDE.restart, KEDE.out]],
  ['[warm, gentle]', [KEDE.yes, KEDE.hat, MIDNAT.hug, MIDNAT.night, RULLE.bye, KAARING.thanks, LINES.outro2, LOEB.hjemme]],
  ['[soft, full of wonder]', [DYBDE.vindue3, MIDNAT.lanterns, MIDNAT.face]],
  ['[cosy, quiet, outdoors at night]', [RULLE.walk, RULLE.zorp]],

  // ── gæsterne, når de ikke er helt sig selv ──
  ['[weary infomercial narrator, full of sympathy]', [KURVE.ad1]],
  ['[elderly grandmother, hard of hearing, calling loudly into the phone]', [KURVE.mor1]],
  ['[loving elderly mother, proudly showing baby photos]', [KURVE.mor3]],
  ['[extremely bored, yawning]', [KEDE.m_yawn]],
  ['[monotone, confused, almost tender]', [KEDE.m_what, KEDE.m_fun]],
  ['[small, lonely, sad]', [KEDE.m_join]],
];

/** Midt i en replik: [replikken, lige før de her ord, hvordan resten skal siges]. */
export const REGI_MIDT_I: [replik: string, foran: string, regi: string][] = [
  [SKAT.stue, 'Og sch!', '[whispers]'],
  [MIDNAT.full, 'Nu må ingen nyse.', '[whispers]'],
  [HURLUM.thanks, 'Næsten.', '[whispers]'],
  [LINES.fair2, 'Næsten aldrig.', '[whispers]'],
  [KURVE.nib2, 'Det var bare', '[nervous laugh]'],
  [KURVE.mid3, 'Nå.', '[deflated]'],
  [KAARING.kurt1, 'Åh!', '[gasps, pretending to be surprised, in tears]'],
  [RULLE.quake, 'Det var ikke', '[nervous]'],
  [FINALE.horn, 'Undskyld', '[cheerful]'],
];

/** Ord, som stemmen udtaler forkert, og hvordan de så skal staves til den. */
export const UDTALE: Record<string, string> = {
  Kedezilla: 'Kedesilla',
};

// ═══════════════════════════ OPSLAG ═══════════════════════════

/** Den, der siger replikken, hvis det ikke er Kurt selv. */
export const gaestFor = (replik: string): Gaest | undefined => GAESTER.find((g) => g.siger.includes(replik));

/** Hvordan replikken skal siges ('' = som man har lyst). */
export const regiFor = (replik: string): string =>
  REGI.find(([, replikker]) => replikker.includes(replik))?.[0] ?? gaestFor(replik)?.regi ?? '';

/** Replikken, som den bliver sendt til stemmen: med regi, og stavet, så den bliver udtalt rigtigt. */
export function manuskript(replik: string): string {
  let ud = replik;
  for (const [hvilken, foran, regi] of REGI_MIDT_I) if (hvilken === replik) ud = ud.replace(foran, `${regi} ${foran}`);
  for (const [ord, stavet] of Object.entries(UDTALE)) ud = ud.replaceAll(ord, stavet);
  return `${regiFor(replik)} ${ud}`.trim();
}

/** Alle de replikker, der er nævnt herinde (så man kan se, om en af dem ikke findes mere). */
export const naevnte = (): string[] => [
  ...GAESTER.flatMap((g) => g.siger),
  ...REGI.flatMap(([, replikker]) => replikker),
  ...REGI_MIDT_I.map(([replik]) => replik),
];
