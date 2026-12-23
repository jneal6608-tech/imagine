import type { Chain, EntryType } from '../types';
import { randomInt, randomUnit } from './random';

/**
 * Pure randomness. Every pick is uniform: no weighting by age, type, favourites or anything else.
 */

/** Chance that the daily slot shows a random chain instead of a pair (only when chains exist). */
export const CHAIN_DAY_CHANCE = 0.2;

export interface Pickable {
  id: string;
  type: EntryType;
}

/**
 * Pick two different entries of different types, uniformly among all such pairs.
 *
 * How: choose the first entry with weight equal to its number of valid partners, then a partner
 * uniformly among entries of another type. Each unordered pair {a, b} then has probability
 * (w_a/W)(1/w_a) + (w_b/W)(1/w_b) = 2/W, the same for every valid pair.
 */
export function pickPair<T extends Pickable>(entries: readonly T[], rand: (n: number) => number = randomInt): [T, T] | null {
  const n = entries.length;
  if (n < 2) return null;
  const countByType = new Map<EntryType, number>();
  for (const e of entries) countByType.set(e.type, (countByType.get(e.type) ?? 0) + 1);
  if (countByType.size < 2) return null;

  const weights = entries.map((e) => n - countByType.get(e.type)!);
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand(total);
  let first = 0;
  while (r >= weights[first]) r -= weights[first++];
  const a = entries[first];

  const partners = entries.filter((e) => e.type !== a.type);
  const b = partners[rand(partners.length)];
  return [a, b];
}

export function pickChain(chains: readonly Chain[], rand: (n: number) => number = randomInt): Chain | null {
  if (chains.length === 0) return null;
  return chains[rand(chains.length)];
}

/** Decide what today's slot holds: a chain (CHAIN_DAY_CHANCE, when chains exist) or a pair. */
export function chooseDailyKind(hasChains: boolean, unit: () => number = randomUnit): 'chain' | 'pair' {
  return hasChains && unit() < CHAIN_DAY_CHANCE ? 'chain' : 'pair';
}
