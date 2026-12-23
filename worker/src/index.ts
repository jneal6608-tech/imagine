/**
 * Imagine push Worker. Stores only the push subscription and the schedule (a random seed and a
 * timezone). Sends one generic daily notification and one weekly surprise. No entry content ever
 * reaches this Worker: the pair itself is picked on the phone.
 */
import { dailyTime, dateKey, surpriseTime, weekKey } from '../../src/lib/schedule';
import { generateVapidKeys, sendPush, type PushSubscriptionJSON, type VapidKeys } from './webpush';

export interface Env {
  IMAGINE: KVNamespace;
  /** Comma-separated origins allowed to call this Worker. */
  ALLOWED_ORIGINS?: string;
}

interface Stored {
  subscription: PushSubscriptionJSON;
  seed: string;
  tz: string;
  token: string;
}

interface SentState {
  lastDaily?: string;
  lastSurprise?: string;
}

const DEFAULT_ORIGINS = 'https://jneal6608-tech.github.io,http://localhost:8080,http://localhost:8081';
const SUBJECT = 'https://jneal6608-tech.github.io/imagine/';
export const DAILY_TEXT = "Today's pair is waiting.";
export const SURPRISE_TEXT = 'Two thoughts found their way back to you.';
/** Don't send a daily notification more than this long after its moment (e.g. if the Worker was paused). */
const LATE_LIMIT_MS = 3 * 3600_000;

export interface Due {
  daily?: string;
  surprise?: string;
}

/** What should be sent right now. Pure, for tests. */
export function whatIsDue(s: Pick<Stored, 'seed' | 'tz'>, sent: SentState, now: number): Due {
  const due: Due = {};
  const today = dateKey(now, s.tz);
  const at = dailyTime(s.seed, today, s.tz);
  if (now >= at && now - at < LATE_LIMIT_MS && sent.lastDaily !== today) due.daily = today;
  const week = weekKey(now, s.tz);
  const sp = surpriseTime(s.seed, week, s.tz);
  if (now >= sp.at && now < sp.endsAt && sent.lastSurprise !== week) due.surprise = week;
  return due;
}

async function vapid(env: Env): Promise<VapidKeys> {
  const existing = await env.IMAGINE.get<VapidKeys>('vapid', 'json');
  if (existing) return existing;
  const keys = await generateVapidKeys();
  await env.IMAGINE.put('vapid', JSON.stringify(keys));
  return keys;
}

function cors(env: Env, req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = (env.ALLOWED_ORIGINS ?? DEFAULT_ORIGINS).split(',').map((s) => s.trim());
  return allowed.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' }
    : {};
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

async function deliver(env: Env, s: Stored, text: string, tag: string, ttl: number): Promise<boolean> {
  const res = await sendPush(s.subscription, { title: 'Imagine', body: text, tag }, await vapid(env), { subject: SUBJECT, ttl, topic: tag });
  if (res.status === 404 || res.status === 410) {
    // The phone dropped this subscription; forget it.
    await env.IMAGINE.delete('sub');
    return false;
  }
  if (!res.ok) console.log('push failed', res.status, await res.text());
  return res.ok;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const h = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const url = new URL(req.url);

    if (url.pathname === '/vapid' && req.method === 'GET') {
      return json({ publicKey: (await vapid(env)).publicKey }, 200, h);
    }

    if (req.method === 'POST' && ['/subscribe', '/unsubscribe', '/test'].includes(url.pathname)) {
      if (!h['Access-Control-Allow-Origin']) return json({ error: 'origin not allowed' }, 403, h);
      const body = (await req.json().catch(() => ({}))) as Partial<Stored>;
      const current = await env.IMAGINE.get<Stored>('sub', 'json');
      if (current && body.token !== current.token) return json({ error: 'this Worker belongs to another install' }, 403, h);

      if (url.pathname === '/subscribe') {
        if (!body.subscription?.endpoint || !body.subscription.keys?.p256dh || !body.subscription.keys?.auth || !body.seed || !body.tz || !body.token)
          return json({ error: 'missing fields' }, 400, h);
        const stored: Stored = { subscription: body.subscription, seed: body.seed, tz: body.tz, token: body.token };
        await env.IMAGINE.put('sub', JSON.stringify(stored));
        return json({ ok: true }, 200, h);
      }
      if (url.pathname === '/unsubscribe') {
        await env.IMAGINE.delete('sub');
        await env.IMAGINE.delete('sent');
        return json({ ok: true }, 200, h);
      }
      if (!current) return json({ error: 'not subscribed' }, 404, h);
      const ok = await deliver(env, current, DAILY_TEXT, 'test', 300);
      return json({ ok }, ok ? 200 : 502, h);
    }

    return json({ ok: true, service: 'imagine-push' }, 200, h);
  },

  async scheduled(_event: ScheduledEvent, env: Env): Promise<void> {
    const s = await env.IMAGINE.get<Stored>('sub', 'json');
    if (!s) return;
    const sent = (await env.IMAGINE.get<SentState>('sent', 'json')) ?? {};
    const now = Date.now();
    const due = whatIsDue(s, sent, now);
    if (due.daily) {
      await deliver(env, s, DAILY_TEXT, 'daily', 12 * 3600);
      sent.lastDaily = due.daily;
    }
    if (due.surprise) {
      const endsAt = surpriseTime(s.seed, due.surprise, s.tz).endsAt;
      await deliver(env, s, SURPRISE_TEXT, 'surprise', Math.max(60, Math.floor((endsAt - now) / 1000)));
      sent.lastSurprise = due.surprise;
    }
    if (due.daily || due.surprise) await env.IMAGINE.put('sent', JSON.stringify(sent));
  },
};
