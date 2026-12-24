// ─────────────────────────────────────────────────────────────────────────────
//  KURTS BUTIK – det holdene kan købe for deres point før finalen.
//  Ret frit i navne, tekster og priser. (Hvad tingene GØR, står i
//  games/final/sim.ts. Kurts replikker står i content/spil/finale.ts.)
//
//  Teksten skal kunne stå på to linjer: højst ca. 80 tegn.
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG, type TeamId } from '../config.ts';
import type { GameState } from '../engine/state.ts';

export type UpgradeId = 'turbo' | 'big' | 'plough' | 'cannon' | 'freeze' | 'magnet' | 'snowman' | 'keeper' | 'kede' | 'biggoal' | 'hat';

export interface ShopItem {
  id: UpgradeId;
  icon: string;
  name: string;
  /** Kort forklaring (vises når tingen er valgt). */
  desc: string;
  price: number;
}

/** De otte faste varer. (Dem ser man også i Kedezillas åbning, da butikken blev suget op.) */
export const SHOP: ShopItem[] = [
  { id: 'turbo', icon: '🚀', name: 'Turbo', desc: 'Raketter på begge biler. I kører hurtigere – og larmer mere.', price: 1000 },
  { id: 'big', icon: '🐘', name: 'Kæmpebiler', desc: 'Jeres biler bliver kæmpestore og tunge. Prøv bare at skubbe til dem!', price: 1000 },
  { id: 'cannon', icon: '💥', name: 'Snekanon', desc: 'Skyd en kæmpe snebold! Den sender både bolden og de andre af sted.', price: 750 },
  { id: 'freeze', icon: '❄️', name: 'Frysestråle', desc: 'Frys de andre til is et øjeblik. De bliver ikke sure. Kun kolde.', price: 750 },
  { id: 'snowman', icon: '⛄', name: 'Snemand', desc: 'Han vogter jeres mål. Han er ikke hurtig. Faktisk står han helt stille.', price: 500 },
  { id: 'keeper', icon: '🐧', name: 'Pingvin på mål', desc: 'Den redder næsten alt. Bagefter skal den lige bukke for publikum.', price: 1000 },
  { id: 'biggoal', icon: '🥅', name: 'Kæmpemål', desc: 'De ANDRES mål bliver meget større. Så er det lettere at ramme!', price: 1500 },
  { id: 'hat', icon: '🎩', name: 'Guldhatte', desc: 'Gør jeres biler 0 % hurtigere. Men 100 % flottere.', price: 100 },
];

/** Nyheder: dem havde Kurt ikke nået at sætte frem dengang. */
export const SHOP_NEWS: ShopItem[] = [
  { id: 'plough', icon: '🚜', name: 'Sneplov', desc: 'Bolden bliver liggende foran bilen, når I skubber den. Næsten snyd!', price: 500 },
  { id: 'magnet', icon: '🧲', name: 'Boldmagnet', desc: 'Bolden hænger fast på jeres bil et øjeblik. Kør den selv i mål!', price: 750 },
  // (kun hvis familien fik den i godt humør)
  { id: 'kede', icon: '🦖', name: 'Lille Kedezilla på mål', desc: 'Den fortæller bolden om 2023, og så falder bolden i søvn.', price: 1000 },
];

/** Det man bruger ved at trykke B i kampen (kortet siger det selv). */
export const USES_B: readonly UpgradeId[] = ['cannon', 'freeze', 'magnet'];

export const itemById = (id: UpgradeId): ShopItem => [...SHOP, ...SHOP_NEWS].find((s) => s.id === id)!;

export interface Purchase {
  id: UpgradeId;
  /** What the team paid (0 when it was the free fair-play upgrade). */
  paid: number;
  free?: boolean;
}

export type Purchases = Record<TeamId, Purchase[]>;

const KEY = 'finale.bought';

export function getPurchases(state: GameState): Purchases {
  const p = state.get<Partial<Purchases>>(KEY, {});
  return { kids: [...(p.kids ?? [])], adults: [...(p.adults ?? [])] };
}

export function savePurchases(state: GameState, p: Purchases): void {
  state.set(KEY, p);
}

/** The upgrades a team owns, as a set (what the match needs). */
export function upgradesOf(state: GameState, team: TeamId): Set<UpgradeId> {
  return new Set(getPurchases(state)[team].map((p) => p.id));
}

/**
 * Kurt's fair-play rule: the team that is far behind gets its first upgrade
 * for free. Decided once, the first time the shop opens (buying changes the
 * scores, so it must not be re-computed).
 */
export function freeTicketTeam(state: GameState): TeamId | null {
  const saved = state.get<TeamId | 'none' | undefined>('finale.free', undefined);
  if (saved !== undefined) return saved === 'none' ? null : saved;
  const by = CONFIG.fairness.freeUpgradeWhenBehindBy;
  const t = by > 0 ? state.trailing(by) : null;
  state.set('finale.free', t ?? 'none');
  return t;
}
