import { describe, expect, it } from 'vitest';
import { CHAIN_DAY_CHANCE, chooseDailyKind, pickChain, pickPair, type Pickable } from '../src/lib/pairing';
import { randomInt } from '../src/lib/random';
import type { Chain, EntryType } from '../src/types';

const make = (types: EntryType[]): Pickable[] => types.map((type, i) => ({ id: `e${i}`, type }));

/** Chi-square critical value at p=0.001 for df degrees of freedom (Wilson-Hilferty approximation). */
function chiCritical(df: number): number {
  const z = 3.09;
  return df * (1 - 2 / (9 * df) + z * Math.sqrt(2 / (9 * df))) ** 3;
}

describe('pickPair', () => {
  it('always returns two different entries of different types', () => {
    const entries = make(['voice', 'voice', 'voice', 'writing', 'photo', 'photo', 'idea', 'question', 'feeling', 'video']);
    for (let i = 0; i < 5000; i++) {
      const [a, b] = pickPair(entries)!;
      expect(a.id).not.toBe(b.id);
      expect(a.type).not.toBe(b.type);
    }
  });

  it('returns nothing when no valid pair exists', () => {
    expect(pickPair([])).toBeNull();
    expect(pickPair(make(['voice']))).toBeNull();
    expect(pickPair(make(['voice', 'voice', 'voice']))).toBeNull();
  });

  it('is uniform over every valid pair, however lopsided the types are', () => {
    // 6 voice notes and one of each of 3 other types: rare types must not be favoured or penalised.
    const entries = make(['voice', 'voice', 'voice', 'voice', 'voice', 'voice', 'photo', 'idea', 'feeling']);
    const valid: string[] = [];
    for (let i = 0; i < entries.length; i++)
      for (let j = i + 1; j < entries.length; j++) if (entries[i].type !== entries[j].type) valid.push(`${entries[i].id}|${entries[j].id}`);
    const counts = new Map(valid.map((k) => [k, 0]));
    const N = 200_000;
    for (let i = 0; i < N; i++) {
      const [a, b] = pickPair(entries)!;
      const k = [a.id, b.id].sort((x, y) => Number(x.slice(1)) - Number(y.slice(1))).join('|');
      counts.set(k, (counts.get(k) ?? NaN) + 1);
    }
    expect(counts.size).toBe(valid.length); // no invalid pair ever appeared
    const expected = N / valid.length;
    let chi = 0;
    for (const c of counts.values()) chi += (c - expected) ** 2 / expected;
    expect(chi).toBeLessThan(chiCritical(valid.length - 1));
  });

  it('gives every entry the chance its pairs give it, nothing more', () => {
    // With a deterministic source we can check the exact distribution.
    const entries = make(['voice', 'voice', 'photo']);
    // valid pairs: {e0,e2}, {e1,e2} -> each 1/2
    const seen = new Map<string, number>();
    let total = 0;
    // weights: e0=1, e1=1, e2=2 (W=4); enumerate every random outcome
    for (let r1 = 0; r1 < 4; r1++) {
      const partnersCount = r1 < 2 ? 1 : 2;
      for (let r2 = 0; r2 < partnersCount; r2++) {
        const seq = [r1, r2];
        const [a, b] = pickPair(entries, () => seq.shift()!)!;
        const k = [a.id, b.id].sort().join('|');
        const p = (1 / 4) * (1 / partnersCount);
        seen.set(k, (seen.get(k) ?? 0) + p);
        total += p;
      }
    }
    expect(total).toBeCloseTo(1);
    expect(seen.get('e0|e2')).toBeCloseTo(0.5);
    expect(seen.get('e1|e2')).toBeCloseTo(0.5);
  });
});

describe('daily chain chance and chain pick', () => {
  it('never picks a chain when none exist', () => {
    for (let i = 0; i < 1000; i++) expect(chooseDailyKind(false)).toBe('pair');
  });
  it('picks a chain about CHAIN_DAY_CHANCE of the time', () => {
    let chains = 0;
    const N = 50_000;
    for (let i = 0; i < N; i++) if (chooseDailyKind(true) === 'chain') chains++;
    expect(Math.abs(chains / N - CHAIN_DAY_CHANCE)).toBeLessThan(0.01);
  });
  it('picks chains uniformly', () => {
    const chains = [0, 1, 2, 3].map((i) => ({ id: `c${i}` }) as Chain);
    const counts = [0, 0, 0, 0];
    const N = 40_000;
    for (let i = 0; i < N; i++) counts[Number(pickChain(chains)!.id.slice(1))]++;
    let chi = 0;
    for (const c of counts) chi += (c - N / 4) ** 2 / (N / 4);
    expect(chi).toBeLessThan(chiCritical(3));
  });
});

describe('randomInt', () => {
  it('stays in range and covers it evenly', () => {
    const counts = new Array(7).fill(0);
    for (let i = 0; i < 70_000; i++) counts[randomInt(7)]++;
    let chi = 0;
    for (const c of counts) chi += (c - 10_000) ** 2 / 10_000;
    expect(chi).toBeLessThan(chiCritical(6));
  });
});
