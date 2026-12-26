import type { Motion } from '../types';

export interface Fix {
  lat: number;
  lon: number;
  at: number;
  /** m/s from the GPS, when it reports one */
  speed?: number | null;
}

export const MOTION_WINDOW_MS = 20_000;
const STILL_BELOW = 0.6; // m/s
const WALKING_BELOW = 2.8; // m/s, about 6 mph

export function distanceM(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Rough motion guess from the fixes of the last ~20 seconds. Undefined when there isn't enough to go on. */
export function estimateMotion(fixes: Fix[], now = Date.now()): Motion | undefined {
  const recent = fixes.filter((f) => now - f.at <= MOTION_WINDOW_MS).sort((a, b) => a.at - b.at);
  if (recent.length === 0) return undefined;

  const reported = recent.map((f) => f.speed).filter((s): s is number => typeof s === 'number' && s >= 0 && Number.isFinite(s));
  let speed: number | undefined;
  if (reported.length > 0) {
    speed = reported.reduce((a, b) => a + b, 0) / reported.length;
  } else if (recent.length >= 2) {
    const first = recent[0];
    const last = recent[recent.length - 1];
    const dt = (last.at - first.at) / 1000;
    if (dt >= 3) speed = distanceM(first, last) / dt;
  }
  if (speed === undefined) return recent.length >= 2 ? 'still' : undefined;
  if (speed < STILL_BELOW) return 'still';
  if (speed < WALKING_BELOW) return 'walking';
  return 'moving';
}

export const MOTION_LABEL: Record<Motion, string> = { walking: 'Walking', still: 'Still', moving: 'Moving' };
