import { describe, expect, it } from 'vitest';
import { estimateMotion } from '../src/lib/motion';
import { shortPlaceName } from '../src/lib/place';
import { encodeWav, RingBuffer } from '../src/lib/wav';
import { formatStamp, localIso } from '../src/lib/time';

describe('motion', () => {
  const now = 100_000;
  it('uses reported GPS speed', () => {
    expect(estimateMotion([{ lat: 0, lon: 0, at: now - 1000, speed: 0.2 }], now)).toBe('still');
    expect(estimateMotion([{ lat: 0, lon: 0, at: now - 1000, speed: 1.4 }], now)).toBe('walking');
    expect(estimateMotion([{ lat: 0, lon: 0, at: now - 1000, speed: 12 }], now)).toBe('moving');
  });
  it('falls back to distance over time', () => {
    // ~1.1 m/s north over 10 s
    const fixes = [
      { lat: 0, lon: 0, at: now - 10_000 },
      { lat: 0.0001, lon: 0, at: now },
    ];
    expect(estimateMotion(fixes, now)).toBe('walking');
  });
  it('ignores fixes older than 20 seconds', () => {
    expect(estimateMotion([{ lat: 0, lon: 0, at: now - 30_000, speed: 10 }], now)).toBeUndefined();
  });
});

describe('place names', () => {
  it('prefers a named place', () => {
    expect(shortPlaceName({ name: 'Kroger', category: 'shop', type: 'supermarket', address: { road: 'Elm Street' } })).toBe('Kroger');
  });
  it('names parking lots', () => {
    expect(shortPlaceName({ name: 'Kroger', category: 'amenity', type: 'parking' })).toBe('Kroger lot');
  });
  it('falls back to a short street name', () => {
    expect(shortPlaceName({ name: 'Elm Street', category: 'highway', address: { road: 'Elm Street' } })).toBe('Elm St');
  });
  it('then the neighbourhood', () => {
    expect(shortPlaceName({ address: { neighbourhood: 'Old Town' } })).toBe('Old Town');
  });
});

describe('room tone buffer', () => {
  it('keeps only the most recent samples, oldest first', () => {
    const r = new RingBuffer(4);
    r.push(new Float32Array([1, 2, 3]));
    r.push(new Float32Array([4, 5, 6]));
    expect(Array.from(r.snapshot())).toEqual([3, 4, 5, 6]);
  });
  it('encodes a valid WAV header', async () => {
    const wav = encodeWav(new Float32Array(48000), 48000);
    const v = new DataView(await wav.arrayBuffer());
    expect(wav.type).toBe('audio/wav');
    expect(wav.size).toBe(44 + 96000);
    expect(v.getUint32(24, true)).toBe(48000);
  });
});

describe('time', () => {
  it('formats the stored wall-clock time where it was captured', () => {
    expect(formatStamp('2026-12-10T22:43:05-05:00')).toBe('Thu, Dec 10 · 10:43 pm');
    expect(formatStamp('2026-12-11T00:05:00+09:00')).toBe('Fri, Dec 11 · 12:05 am');
  });
  it('writes local ISO with offset', () => {
    expect(localIso(Date.now())).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/);
  });
});
