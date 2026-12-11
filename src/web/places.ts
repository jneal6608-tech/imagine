import { complete, dueItems, getEntry, markFailed, updateEntryMeta } from '../data';
import { kvGet, kvSet } from '../data/db';
import { distanceM } from '../lib/motion';
import { shortPlaceName, type NominatimResult } from '../lib/place';

/**
 * Reverse geocoding, only when online. Sends coordinates only (never entry content) to
 * OpenStreetMap's Nominatim, at most one request per second.
 */

const ENDPOINT = 'https://nominatim.openstreetmap.org/reverse';
const MIN_GAP_MS = 1100;
let lastRequestAt = 0;
let chain: Promise<unknown> = Promise.resolve();

function cacheKey(lat: number, lon: number) {
  return `${lat.toFixed(4)},${lon.toFixed(4)}`;
}

const memCache = new Map<string, string | null>();

async function lookup(lat: number, lon: number): Promise<string | null> {
  const key = cacheKey(lat, lon);
  if (memCache.has(key)) return memCache.get(key)!;
  const cache = (await kvGet<Record<string, string | null>>('placeCache')) ?? {};
  if (key in cache) {
    memCache.set(key, cache[key]);
    return cache[key];
  }
  const run = async () => {
    const wait = lastRequestAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();
    const url = `${ENDPOINT}?format=jsonv2&zoom=18&addressdetails=1&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`geocode ${res.status}`);
    return (await res.json()) as NominatimResult & { error?: string };
  };
  const p = chain.then(run, run);
  chain = p.catch(() => undefined);
  const data = await p;
  const name = data.error ? null : (shortPlaceName(data) ?? null);
  memCache.set(key, name);
  const fresh = (await kvGet<Record<string, string | null>>('placeCache')) ?? {};
  fresh[key] = name;
  const keys = Object.keys(fresh);
  if (keys.length > 2000) for (const k of keys.slice(0, keys.length - 2000)) delete fresh[k];
  await kvSet('placeCache', fresh);
  return name;
}

let processing = false;

/** Fill in place names for saved entries. Safe to call often. */
export async function processGeocodeQueue(): Promise<void> {
  if (processing || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  processing = true;
  try {
    for (const item of await dueItems('geocodeQueue')) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
      const entry = await getEntry(item.entryId);
      if (!entry?.location) {
        await complete('geocodeQueue', item.entryId);
        continue;
      }
      try {
        const name = await lookup(entry.location.lat, entry.location.lon);
        if (name) await updateEntryMeta(entry.id, { place: name });
        await complete('geocodeQueue', item.entryId);
      } catch (err) {
        await markFailed('geocodeQueue', item.entryId, err);
      }
    }
  } finally {
    processing = false;
  }
}

/** Place name for the Capture header. Only looks up again after moving ~40 m. */
let headerLast: { lat: number; lon: number; name: string | null } | null = null;
export async function placeForHeader(lat: number, lon: number): Promise<string | null> {
  if (headerLast && distanceM(headerLast, { lat, lon }) < 40) return headerLast.name;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return headerLast?.name ?? null;
  try {
    const name = await lookup(lat, lon);
    headerLast = { lat, lon, name };
    return name;
  } catch {
    return headerLast?.name ?? null;
  }
}
