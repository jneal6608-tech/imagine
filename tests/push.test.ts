import { createECDH, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
// @ts-expect-error no types for http_ece
import * as eceModule from 'http_ece';
const ece = (eceModule as { default?: unknown }).default ?? eceModule;
import { b64urlDecode, b64urlEncode, encryptPayload, generateVapidKeys } from '../worker/src/webpush';
import worker, { whatIsDue } from '../worker/src/index';
import { dailyTime, surpriseTime, weekKey } from '../src/lib/schedule';

describe('web push encryption', () => {
  it('produces a payload a standard decryptor reads back', async () => {
    const ua = createECDH('prime256v1');
    ua.generateKeys();
    const auth = randomBytes(16);
    const sub = { endpoint: 'https://push.example/x', keys: { p256dh: b64urlEncode(ua.getPublicKey()), auth: b64urlEncode(auth) } };
    const message = JSON.stringify({ title: 'Imagine', body: "Today's pair is waiting." });
    const body = await encryptPayload(sub, new TextEncoder().encode(message));
    const plain = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ua, authSecret: auth });
    expect(plain.toString('utf8')).toBe(message);
  });

  it('generates VAPID keys in the raw format browsers expect', async () => {
    const k = await generateVapidKeys();
    const raw = b64urlDecode(k.publicKey);
    expect(raw.length).toBe(65);
    expect(raw[0]).toBe(4);
  });
});

describe('when the Worker sends', () => {
  const s = { seed: 'seed-1', tz: 'America/New_York' };
  const day = '2026-12-10';
  const at = dailyTime(s.seed, day, s.tz);

  it('sends the daily notification once, at its moment', () => {
    expect(whatIsDue(s, {}, at - 60_000).daily).toBeUndefined();
    expect(whatIsDue(s, {}, at + 60_000).daily).toBe(day);
    expect(whatIsDue(s, { lastDaily: day }, at + 120_000).daily).toBeUndefined();
  });

  it('does not send a stale daily notification hours late', () => {
    expect(whatIsDue(s, {}, at + 4 * 3600_000).daily).toBeUndefined();
  });

  it('sends the weekly surprise once, during its day', () => {
    const week = weekKey(at, s.tz);
    const sp = surpriseTime(s.seed, week, s.tz);
    expect(whatIsDue(s, {}, sp.at - 1000).surprise).toBeUndefined();
    expect(whatIsDue(s, {}, sp.at + 1000).surprise).toBe(week);
    expect(whatIsDue(s, { lastSurprise: week }, sp.at + 2000).surprise).toBeUndefined();
    expect(whatIsDue(s, {}, sp.endsAt + 1000).surprise).toBeUndefined();
  });
});

describe('worker endpoints', () => {
  const store = new Map<string, string>();
  const env = {
    IMAGINE: {
      get: async (k: string, t?: string) => (store.has(k) ? (t === 'json' ? JSON.parse(store.get(k)!) : store.get(k)) : null),
      put: async (k: string, v: string) => void store.set(k, v),
      delete: async (k: string) => void store.delete(k),
    },
  } as never;
  const origin = 'https://jneal6608-tech.github.io';
  const post = (path: string, body: object, o = origin) =>
    worker.fetch(new Request('https://w.example' + path, { method: 'POST', headers: { Origin: o, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) as never, env);
  const sub = { endpoint: 'https://push.example/1', keys: { p256dh: 'x', auth: 'y' } };

  it('makes its own VAPID key once and keeps it', async () => {
    const a = await (await worker.fetch(new Request('https://w.example/vapid') as never, env)).json();
    const b = await (await worker.fetch(new Request('https://w.example/vapid') as never, env)).json();
    expect(a.publicKey).toBe(b.publicKey);
  });

  it('accepts a subscription only from the app and only for its own install', async () => {
    expect((await post('/subscribe', { subscription: sub, seed: 's', tz: 'UTC', token: 't1' }, 'https://evil.example')).status).toBe(403);
    expect((await post('/subscribe', { subscription: sub, seed: 's', tz: 'UTC', token: 't1' })).status).toBe(200);
    expect((await post('/subscribe', { subscription: sub, seed: 's', tz: 'UTC', token: 'other' })).status).toBe(403);
    expect(JSON.parse(store.get('sub')!).seed).toBe('s');
    expect((await post('/unsubscribe', { token: 't1' })).status).toBe(200);
    expect(store.has('sub')).toBe(false);
  });
});
