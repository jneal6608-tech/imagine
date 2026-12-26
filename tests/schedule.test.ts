import { describe, expect, it } from 'vitest';
import { dailyTime, dateKey, surpriseTime, wallToEpoch, weekKey, zonedParts } from '../src/lib/schedule';

const TZ = 'America/New_York';

describe('schedule', () => {
  it('puts the daily pair between 9am and 10pm local, the same on phone and Worker', () => {
    for (let d = 1; d <= 60; d++) {
      const key = `2026-${d <= 31 ? '01' : '02'}-${String(((d - 1) % 31) + 1).padStart(2, '0')}`;
      if (key === '2026-02-29' || key === '2026-02-30' || key === '2026-02-31') continue;
      const at = dailyTime('seed-a', key, TZ);
      const p = zonedParts(at, TZ);
      expect(dateKey(at, TZ)).toBe(key);
      expect(p.h * 60 + p.mi).toBeGreaterThanOrEqual(9 * 60);
      expect(p.h * 60 + p.mi).toBeLessThan(22 * 60);
      expect(dailyTime('seed-a', key, TZ)).toBe(at);
    }
  });

  it('different seeds give different times', () => {
    expect(dailyTime('seed-a', '2026-12-10', TZ)).not.toBe(dailyTime('seed-b', '2026-12-10', TZ));
  });

  it('handles daylight saving changes', () => {
    const at = wallToEpoch('2026-03-08', 14 * 60, TZ); // DST starts that morning in New York
    const p = zonedParts(at, TZ);
    expect([p.h, p.mi]).toEqual([14, 0]);
  });

  it('puts the surprise on one day of its week and ends it at midnight', () => {
    const week = weekKey(Date.parse('2026-12-10T12:00:00Z'), TZ);
    expect(week).toBe('2026-12-07'); // Monday
    const s = surpriseTime('seed-a', week, TZ);
    expect(s.day >= '2026-12-07' && s.day <= '2026-12-13').toBe(true);
    expect(dateKey(s.at, TZ)).toBe(s.day);
    expect(s.endsAt - s.at).toBeGreaterThan(0);
    expect(zonedParts(s.endsAt, TZ).h).toBe(0);
  });
});
