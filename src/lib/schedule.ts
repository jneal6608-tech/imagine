/**
 * When the daily pair and the weekly surprise appear.
 *
 * Both the phone and the push Worker compute these times from the same random seed (made on the
 * phone, sent to the Worker once), so a notification and the pair in the app always line up,
 * even when the phone is offline. No entry content is involved.
 *
 * This file must stay free of browser- or app-only imports: the Worker bundles it too.
 */

export const DAY_START_MIN = 9 * 60; // 9:00
export const DAY_END_MIN = 22 * 60; // 22:00

/** FNV-1a, 32-bit. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic uniform float in [0, 1) for (seed, key). */
export function seededUnit(seed: string, key: string): number {
  let t = (hash32(`${seed}|${key}`) + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export interface ZonedParts {
  y: number;
  mo: number; // 1-12
  d: number;
  h: number;
  mi: number;
  /** 0 = Monday ... 6 = Sunday */
  dow: number;
}

const DOW: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
const fmtCache = new Map<string, Intl.DateTimeFormat>();

export function zonedParts(ms: number, tz: string): ZonedParts {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
    });
    fmtCache.set(tz, f);
  }
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(new Date(ms))) p[part.type] = part.value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, dow: DOW[p.weekday] ?? 0 };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function dateKey(ms: number, tz: string): string {
  const p = zonedParts(ms, tz);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`;
}

/** Epoch ms of a wall-clock time (dateKey + minutes after midnight) in a timezone. */
export function wallToEpoch(key: string, minute: number, tz: string): number {
  const [y, mo, d] = key.split('-').map(Number);
  const target = Date.UTC(y, mo - 1, d, Math.floor(minute / 60), minute % 60);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, tz);
    const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
    guess += target - asUtc;
  }
  return guess;
}

/** Monday of the week containing this date, as a dateKey. Used as the week's key. */
export function weekKey(ms: number, tz: string): string {
  const p = zonedParts(ms, tz);
  const monday = new Date(Date.UTC(p.y, p.mo - 1, p.d - p.dow));
  return `${monday.getUTCFullYear()}-${pad(monday.getUTCMonth() + 1)}-${pad(monday.getUTCDate())}`;
}

function addDays(key: string, days: number): string {
  const [y, mo, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

function minuteIn(u: number): number {
  return DAY_START_MIN + Math.floor(u * (DAY_END_MIN - DAY_START_MIN));
}

/** Today's daily pair time: uniform between 9:00 and 22:00 local. */
export function dailyTime(seed: string, key: string, tz: string): number {
  return wallToEpoch(key, minuteIn(seeded(seed, `daily:${key}`)), tz);
}

/** This week's surprise: a uniform random day (Mon-Sun) and a uniform time between 9:00 and 22:00. */
export function surpriseTime(seed: string, week: string, tz: string): { day: string; at: number; endsAt: number } {
  const day = addDays(week, Math.floor(seeded(seed, `surprise-day:${week}`) * 7));
  const at = wallToEpoch(day, minuteIn(seeded(seed, `surprise-time:${week}`)), tz);
  const endsAt = wallToEpoch(addDays(day, 1), 0, tz);
  return { day, at, endsAt };
}

function seeded(seed: string, key: string) {
  return seededUnit(seed, key);
}
