const pad = (n: number) => String(Math.abs(n)).padStart(2, '0');

/** Local time with UTC offset, e.g. 2026-12-10T22:43:05-05:00 */
export function localIso(ms: number): string {
  const d = new Date(ms);
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`
  );
}

export function currentTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Parts of a stored createdAt, in the wall-clock time where it was captured. */
function partsOf(createdAt: string): { y: number; mo: number; d: number; h: number; mi: number; dow: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(createdAt);
  if (!m) {
    const dt = new Date(createdAt);
    return { y: dt.getFullYear(), mo: dt.getMonth(), d: dt.getDate(), h: dt.getHours(), mi: dt.getMinutes(), dow: dt.getDay() };
  }
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const dow = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return { y, mo: mo - 1, d, h, mi, dow };
}

function clock(h: number, mi: number): string {
  const ap = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(mi)} ${ap}`;
}

/** "Thu, Dec 10 · 10:43 pm" from a stored createdAt (wall time where captured). */
export function formatStamp(createdAt: string): string {
  const p = partsOf(createdAt);
  return `${DAYS[p.dow]}, ${MONTHS[p.mo]} ${p.d} · ${clock(p.h, p.mi)}`;
}

/** "Thu, Dec 10 · 10:43 pm" for right now. */
export function formatNow(ms = Date.now()): string {
  return formatStamp(localIso(ms));
}

export function formatClock(createdAt: string): string {
  const p = partsOf(createdAt);
  return clock(p.h, p.mi);
}

/** "Thu, Dec 10, 2026" day heading. */
export function formatDay(createdAt: string): string {
  const p = partsOf(createdAt);
  return `${DAYS[p.dow]}, ${MONTHS[p.mo]} ${p.d}, ${p.y}`;
}

export function dayKey(createdAt: string): string {
  return createdAt.slice(0, 10);
}

export function formatShortDate(createdAt: string): string {
  const p = partsOf(createdAt);
  return `${MONTHS[p.mo]} ${p.d}`;
}

export function formatDuration(ms: number | undefined): string {
  if (!ms || ms < 0) return '0:00';
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Thursday, Dec 10" */
export function formatLongDay(ms = Date.now()): string {
  const d = new Date(ms);
  return `${LONG_DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
