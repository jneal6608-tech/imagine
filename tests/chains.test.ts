import { describe, expect, it } from 'vitest';
import { addToChain, closeItem, createChain, createEntry, currentItems, getChain, getEntry, nameChain, needsName, queueCount } from '../src/data';
import { kvGet, kvSet } from '../src/data/db';
import { dailyTime, dateKey, surpriseTime, weekKey } from '../src/lib/schedule';
import type { EntryType } from '../src/types';

const TZ = 'America/New_York';
const entry = (type: EntryType) => createEntry({ type, text: type === 'photo' || type === 'video' || type === 'voice' ? undefined : type, media: type === 'photo' ? new Blob(['p'], { type: 'image/jpeg' }) : undefined });

describe('chains and threads', () => {
  it('becomes a thread at 5 entries and asks for a name; the name is kept exactly', async () => {
    const [a, b, c, d, e] = await Promise.all((['idea', 'writing', 'question', 'feeling', 'photo'] as EntryType[]).map(entry));
    const chain = await createChain([a.id, b.id], { note: { text: '  same street  ' } });
    expect(chain.notes[0].text).toBe('  same street  ');
    expect(needsName(chain)).toBe(false);
    const grown = await addToChain(chain.id, [c.id, d.id, a.id]);
    expect(grown.entryIds).toEqual([a.id, b.id, c.id, d.id]); // no duplicates
    const thread = await addToChain(chain.id, [e.id]);
    expect(needsName(thread)).toBe(true);
    const named = await nameChain(chain.id, '3am ');
    expect(named.name).toBe('3am ');
    expect(needsName(named)).toBe(false);
    expect((await getEntry(a.id))?.chainId).toBe(chain.id);
    expect(await queueCount('backupQueue')).toBeGreaterThan(0);
  });

  it('a blank name at creation leaves the chain unnamed', async () => {
    const [a, b] = await Promise.all([entry('idea'), entry('writing')]);
    const c = await createChain([a.id, b.id], { name: '   ' });
    expect((await getChain(c.id))?.name).toBeUndefined();
  });
});

describe('daily and surprise slots', () => {
  async function seed() {
    await kvSet('scheduleSeed', 'fixed-seed');
    for (const t of ['idea', 'writing', 'question', 'feeling'] as EntryType[]) await entry(t);
  }

  it('shows nothing before today\'s time, then one pair of two different types', async () => {
    await seed();
    const day = '2026-12-10';
    const at = dailyTime('fixed-seed', day, TZ);
    expect((await currentItems(at - 1000, TZ)).daily).toBeNull();
    const { daily } = await currentItems(at + 1000, TZ);
    expect(daily?.kind).toBe('pair');
    expect(daily?.entryIds?.[0]).not.toBe(daily?.entryIds?.[1]);
    // Asking again the same day returns the same item, not a new one.
    expect((await currentItems(at + 60_000, TZ)).daily).toEqual(daily);
  });

  it('once let go it is gone for the day, and the next day brings a new one', async () => {
    await seed();
    const at = dailyTime('fixed-seed', '2026-12-10', TZ);
    await currentItems(at + 1000, TZ);
    await closeItem('daily', 'let-go');
    expect((await currentItems(at + 2000, TZ)).daily).toBeNull();
    const next = dailyTime('fixed-seed', '2026-12-11', TZ);
    const { daily } = await currentItems(next + 1000, TZ);
    expect(daily?.key).toBe(dateKey(next, TZ));
  });

  it('there is never a backlog: missed days are simply skipped', async () => {
    await seed();
    const at = dailyTime('fixed-seed', '2026-12-20', TZ);
    await currentItems(at + 1000, TZ);
    expect((await kvGet<{ key: string }>('dailyItem'))?.key).toBe('2026-12-20');
  });

  it('the surprise appears at its moment and quietly expires at the end of that day', async () => {
    await seed();
    const week = weekKey(Date.parse('2026-12-10T12:00:00Z'), TZ);
    const s = surpriseTime('fixed-seed', week, TZ);
    expect((await currentItems(s.at - 1000, TZ)).surprise).toBeNull();
    expect((await currentItems(s.at + 1000, TZ)).surprise?.kind).toBe('pair');
    expect((await currentItems(s.endsAt + 1000, TZ)).surprise).toBeNull();
  });

  it('a surprise missed on its day never shows up later', async () => {
    await seed();
    const week = weekKey(Date.parse('2026-12-10T12:00:00Z'), TZ);
    const s = surpriseTime('fixed-seed', week, TZ);
    expect((await currentItems(s.endsAt + 1000, TZ)).surprise).toBeNull();
  });
});
