import type { Entry } from '../types';
import { chooseDailyKind, pickChain, pickPair } from '../lib/pairing';
import { dailyTime, dateKey, surpriseTime, weekKey } from '../lib/schedule';
import { currentTimezone } from '../lib/time';
import { listChains } from './chains';
import { kvGet, kvSet } from './db';
import { listEntries } from './entries';
import { emitDataChange } from './events';
import { newId } from './ids';

/**
 * The daily slot and the weekly surprise. Only one daily item exists at a time; once it's
 * answered, connected or let go, it's gone. There is no backlog and no unread count.
 */

export type SlotKind = 'daily' | 'surprise';
export type ItemStatus = 'open' | 'answered' | 'connected' | 'let-go';

export interface SlotItem {
  slot: SlotKind;
  /** The day (daily) or week (surprise) it belongs to. */
  key: string;
  kind: 'pair' | 'chain';
  entryIds?: [string, string];
  chainId?: string;
  availableAt: number;
  /** Surprise only: quietly expires at the end of its day. */
  expiresAt?: number;
  status: ItemStatus;
}

export async function getScheduleSeed(): Promise<string> {
  let seed = await kvGet<string>('scheduleSeed');
  if (!seed) {
    seed = newId();
    await kvSet('scheduleSeed', seed);
  }
  return seed;
}

async function generate(slot: SlotKind, key: string, availableAt: number, expiresAt?: number): Promise<SlotItem | null> {
  const entries: Entry[] = await listEntries();
  const chains = (await listChains()).filter((c) => c.entryIds.length > 0);
  const kind = slot === 'daily' ? chooseDailyKind(chains.length > 0) : 'pair';
  if (kind === 'chain') {
    const c = pickChain(chains);
    if (c) return { slot, key, kind: 'chain', chainId: c.id, availableAt, status: 'open' };
  }
  const pair = pickPair(entries);
  if (!pair) return null;
  return { slot, key, kind: 'pair', entryIds: [pair[0].id, pair[1].id], availableAt, expiresAt, status: 'open' };
}

let refreshing: Promise<{ daily: SlotItem | null; surprise: SlotItem | null }> | null = null;

/**
 * The items that are showing right now (open ones only). Creates today's pair once its time
 * has come, and this week's surprise during its day.
 */
export function currentItems(now = Date.now(), tz = currentTimezone()): Promise<{ daily: SlotItem | null; surprise: SlotItem | null }> {
  if (!refreshing) {
    refreshing = (async () => {
      const seed = await getScheduleSeed();

      // Daily: today's item appears at today's time and replaces yesterday's.
      let daily = (await kvGet<SlotItem>('dailyItem')) ?? null;
      const today = dateKey(now, tz);
      const todayAt = dailyTime(seed, today, tz);
      if (now >= todayAt && daily?.key !== today) {
        const fresh = await generate('daily', today, todayAt);
        if (fresh) {
          daily = fresh;
          await kvSet('dailyItem', fresh);
          emitDataChange();
        }
      }

      // Surprise: once a week, from its moment until the end of that day.
      let surprise = (await kvGet<SlotItem>('surpriseItem')) ?? null;
      const week = weekKey(now, tz);
      const s = surpriseTime(seed, week, tz);
      if (now >= s.at && now < s.endsAt && surprise?.key !== week) {
        const fresh = await generate('surprise', week, s.at, s.endsAt);
        if (fresh) {
          surprise = fresh;
          await kvSet('surpriseItem', fresh);
          emitDataChange();
        }
      }
      if (surprise && surprise.expiresAt !== undefined && now >= surprise.expiresAt) surprise = null;

      return {
        daily: daily && daily.status === 'open' ? daily : null,
        surprise: surprise && surprise.status === 'open' ? surprise : null,
      };
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

export async function closeItem(slot: SlotKind, status: Exclude<ItemStatus, 'open'>): Promise<void> {
  const k = slot === 'daily' ? 'dailyItem' : 'surpriseItem';
  const item = await kvGet<SlotItem>(k);
  if (item) await kvSet(k, { ...item, status });
  emitDataChange();
}

/** For notifications: when the next daily and surprise moments are. */
export async function nextMoments(now = Date.now(), tz = currentTimezone()) {
  const seed = await getScheduleSeed();
  const today = dateKey(now, tz);
  return { daily: dailyTime(seed, today, tz), surprise: surpriseTime(seed, weekKey(now, tz), tz) };
}
