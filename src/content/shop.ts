// ─────────────────────────────────────────────────────────────────────────────
//  KURTS OPGRADERINGS-BUTIK – det holdene kan købe for deres point før finalen.
//  Ret frit i navne, tekster og priser. (Hvad tingene GØR, står i scenes/arena.ts.)
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG, type TeamId } from '../config.ts';
import type { GameState } from '../engine/state.ts';

export type UpgradeId = 'turbo' | 'big' | 'cannon' | 'freeze' | 'snowman' | 'keeper' | 'biggoal' | 'hat';

export interface ShopItem {
  id: UpgradeId;
  icon: string;
  name: string;
  /** Kort forklaring (vises når feltet er valgt). */
  desc: string;
  price: number;
}

export const SHOP: ShopItem[] = [
  { id: 'turbo', icon: '🚀', name: 'Turbo', desc: 'Jeres bil kører meget hurtigere – og kan bumpe oftere.', price: 1000 },
  { id: 'big', icon: '🐘', name: 'Kæmpe-bil', desc: 'Jeres bil bliver kæmpestor og tung. Prøv bare at skubbe til jer!', price: 1000 },
  { id: 'cannon', icon: '💥', name: 'Kanonskud', desc: 'Når I bumper bolden, flyver den dobbelt så hårdt.', price: 750 },
  { id: 'freeze', icon: '❄️', name: 'Frysestråle', desc: 'Tryk X: de andres bil fryser til is i 3 sekunder. Én gang pr. runde.', price: 750 },
  { id: 'snowman', icon: '⛄', name: 'Snemand', desc: 'En snemand vogter jeres mål. Han er ikke ret hurtig. Faktisk står han helt stille.', price: 500 },
  { id: 'keeper', icon: '🤖', name: 'Mini-Kurt på mål', desc: 'En lille robot står på mål for jer. Han er ret god. For en robot.', price: 1500 },
  { id: 'biggoal', icon: '🥅', name: 'Kæmpe-mål', desc: 'De andres mål bliver meget større. Så er det lettere at score!', price: 1500 },
  { id: 'hat', icon: '🎩', name: 'Guldhat', desc: 'Gør jeres bil 0 % hurtigere. Men 100 % flottere.', price: 100 },
];

export const itemById = (id: UpgradeId): ShopItem => SHOP.find((s) => s.id === id)!;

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

/** The upgrades a team owns, as a set (what the arena needs). */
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
