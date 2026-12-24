// Imagine push Worker. Paste this whole file into the Cloudflare dashboard. Built from worker/src.

// src/lib/schedule.ts
var DAY_START_MIN = 9 * 60;
var DAY_END_MIN = 22 * 60;
function hash32(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function seededUnit(seed, key) {
  let t = hash32(`${seed}|${key}`) + 1831565813 >>> 0;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
var DOW = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
var fmtCache = /* @__PURE__ */ new Map();
function zonedParts(ms, tz) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short"
    });
    fmtCache.set(tz, f);
  }
  const p = {};
  for (const part of f.formatToParts(new Date(ms))) p[part.type] = part.value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, dow: DOW[p.weekday] ?? 0 };
}
var pad = (n) => String(n).padStart(2, "0");
function dateKey(ms, tz) {
  const p = zonedParts(ms, tz);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`;
}
function wallToEpoch(key, minute, tz) {
  const [y, mo, d] = key.split("-").map(Number);
  const target = Date.UTC(y, mo - 1, d, Math.floor(minute / 60), minute % 60);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, tz);
    const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
    guess += target - asUtc;
  }
  return guess;
}
function weekKey(ms, tz) {
  const p = zonedParts(ms, tz);
  const monday = new Date(Date.UTC(p.y, p.mo - 1, p.d - p.dow));
  return `${monday.getUTCFullYear()}-${pad(monday.getUTCMonth() + 1)}-${pad(monday.getUTCDate())}`;
}
function addDays(key, days) {
  const [y, mo, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
function minuteIn(u) {
  return DAY_START_MIN + Math.floor(u * (DAY_END_MIN - DAY_START_MIN));
}
function dailyTime(seed, key, tz) {
  return wallToEpoch(key, minuteIn(seeded(seed, `daily:${key}`)), tz);
}
function surpriseTime(seed, week, tz) {
  const day = addDays(week, Math.floor(seeded(seed, `surprise-day:${week}`) * 7));
  const at = wallToEpoch(day, minuteIn(seeded(seed, `surprise-time:${week}`)), tz);
  const endsAt = wallToEpoch(addDays(day, 1), 0, tz);
  return { day, at, endsAt };
}
function seeded(seed, key) {
  return seededUnit(seed, key);
}

// worker/src/webpush.ts
var enc = new TextEncoder();
function b64urlEncode(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(s) {
  const pad2 = s.length % 4 === 0 ? "" : "=".repeat(4 - s.length % 4);
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad2);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
async function generateVapidKeys() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const raw = await crypto.subtle.exportKey("raw", kp.publicKey);
  const privateJwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  return { publicKey: b64urlEncode(raw), privateJwk };
}
async function vapidAuth(endpoint, keys, subject) {
  const aud = new URL(endpoint).origin;
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64urlEncode(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1e3) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey("jwk", keys.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64urlEncode(sig)}, k=${keys.publicKey}`;
}
async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
  return new Uint8Array(bits);
}
async function encryptPayload(sub, plaintext, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const uaPublic = b64urlDecode(sub.keys.p256dh);
  const authSecret = b64urlDecode(sub.keys.auth);
  const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdhParams = { name: "ECDH", public: uaKey };
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits(ecdhParams, local.privateKey, 256));
  const keyInfo = concat(enc.encode("WebPush: info\0"), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdh, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const padded = concat(plaintext, new Uint8Array([2]));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, padded));
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ciphertext);
}
async function sendPush(sub, payload, keys, opts) {
  const body = await encryptPayload(sub, enc.encode(JSON.stringify(payload)));
  const headers = {
    Authorization: await vapidAuth(sub.endpoint, keys, opts.subject),
    "Content-Encoding": "aes128gcm",
    "Content-Type": "application/octet-stream",
    TTL: String(opts.ttl),
    Urgency: "normal"
  };
  if (opts.topic) headers.Topic = opts.topic;
  return fetch(sub.endpoint, { method: "POST", headers, body });
}

// worker/src/index.ts
var DEFAULT_ORIGINS = "https://jneal6608-tech.github.io,http://localhost:8080,http://localhost:8081";
var SUBJECT = "https://jneal6608-tech.github.io/imagine/";
var DAILY_TEXT = "Today's pair is waiting.";
var SURPRISE_TEXT = "Two thoughts found their way back to you.";
var LATE_LIMIT_MS = 3 * 36e5;
function whatIsDue(s, sent, now) {
  const due = {};
  const today = dateKey(now, s.tz);
  const at = dailyTime(s.seed, today, s.tz);
  if (now >= at && now - at < LATE_LIMIT_MS && sent.lastDaily !== today) due.daily = today;
  const week = weekKey(now, s.tz);
  const sp = surpriseTime(s.seed, week, s.tz);
  if (now >= sp.at && now < sp.endsAt && sent.lastSurprise !== week) due.surprise = week;
  return due;
}
async function vapid(env) {
  const existing = await env.IMAGINE.get("vapid", "json");
  if (existing) return existing;
  const keys = await generateVapidKeys();
  await env.IMAGINE.put("vapid", JSON.stringify(keys));
  return keys;
}
function cors(env, req) {
  const origin = req.headers.get("Origin") ?? "";
  const allowed = (env.ALLOWED_ORIGINS ?? DEFAULT_ORIGINS).split(",").map((s) => s.trim());
  return allowed.includes(origin) ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" } : {};
}
function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}
async function deliver(env, s, text, tag, ttl) {
  const res = await sendPush(s.subscription, { title: "Imagine", body: text, tag }, await vapid(env), { subject: SUBJECT, ttl, topic: tag });
  if (res.status === 404 || res.status === 410) {
    await env.IMAGINE.delete("sub");
    return false;
  }
  if (!res.ok) console.log("push failed", res.status, await res.text());
  return res.ok;
}
var index_default = {
  async fetch(req, env) {
    const h = cors(env, req);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    const url = new URL(req.url);
    if (url.pathname === "/vapid" && req.method === "GET") {
      return json({ publicKey: (await vapid(env)).publicKey }, 200, h);
    }
    if (req.method === "POST" && ["/subscribe", "/unsubscribe", "/test"].includes(url.pathname)) {
      if (!h["Access-Control-Allow-Origin"]) return json({ error: "origin not allowed" }, 403, h);
      const body = await req.json().catch(() => ({}));
      const current = await env.IMAGINE.get("sub", "json");
      if (current && body.token !== current.token) return json({ error: "this Worker belongs to another install" }, 403, h);
      if (url.pathname === "/subscribe") {
        if (!body.subscription?.endpoint || !body.subscription.keys?.p256dh || !body.subscription.keys?.auth || !body.seed || !body.tz || !body.token)
          return json({ error: "missing fields" }, 400, h);
        const stored = { subscription: body.subscription, seed: body.seed, tz: body.tz, token: body.token };
        await env.IMAGINE.put("sub", JSON.stringify(stored));
        return json({ ok: true }, 200, h);
      }
      if (url.pathname === "/unsubscribe") {
        await env.IMAGINE.delete("sub");
        await env.IMAGINE.delete("sent");
        return json({ ok: true }, 200, h);
      }
      if (!current) return json({ error: "not subscribed" }, 404, h);
      const ok = await deliver(env, current, DAILY_TEXT, "test", 300);
      return json({ ok }, ok ? 200 : 502, h);
    }
    return json({ ok: true, service: "imagine-push" }, 200, h);
  },
  async scheduled(_event, env) {
    const s = await env.IMAGINE.get("sub", "json");
    if (!s) return;
    const sent = await env.IMAGINE.get("sent", "json") ?? {};
    const now = Date.now();
    const due = whatIsDue(s, sent, now);
    if (due.daily) {
      await deliver(env, s, DAILY_TEXT, "daily", 12 * 3600);
      sent.lastDaily = due.daily;
    }
    if (due.surprise) {
      const endsAt = surpriseTime(s.seed, due.surprise, s.tz).endsAt;
      await deliver(env, s, SURPRISE_TEXT, "surprise", Math.max(60, Math.floor((endsAt - now) / 1e3)));
      sent.lastSurprise = due.surprise;
    }
    if (due.daily || due.surprise) await env.IMAGINE.put("sent", JSON.stringify(sent));
  }
};

// worker/src/main.ts
var main_default = index_default;
export {
  main_default as default
};
