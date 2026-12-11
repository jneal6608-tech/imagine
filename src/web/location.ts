import { attachLateLocation } from '../data';
import { estimateMotion, type Fix } from '../lib/motion';
import type { GeoPoint, Motion } from '../types';

/**
 * Watches GPS while the app is open. Works offline. Never blocks a save:
 * `snapshot()` returns whatever is known right now.
 */

const FRESH_MS = 2 * 60_000;
const LATE_FIX_WINDOW_MS = 60_000;

class LocationService {
  private fixes: Fix[] = [];
  private latest: GeoPoint | null = null;
  private watchId: number | null = null;
  private listeners = new Set<() => void>();
  private waiting = new Map<string, number>(); // entryId -> deadline
  denied = false;

  start(): void {
    if (this.watchId !== null || typeof navigator === 'undefined' || !navigator.geolocation) return;
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => this.onFix(pos),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) this.denied = true;
        this.notify();
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 60_000 },
    );
  }

  stop(): void {
    if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
  }

  private onFix(pos: GeolocationPosition) {
    const at = pos.timestamp || Date.now();
    const fix: Fix = { lat: pos.coords.latitude, lon: pos.coords.longitude, at, speed: pos.coords.speed };
    this.fixes.push(fix);
    const cutoff = Date.now() - 60_000;
    this.fixes = this.fixes.filter((f) => f.at >= cutoff);
    this.latest = { lat: fix.lat, lon: fix.lon, accuracy: pos.coords.accuracy, at };
    this.denied = false;

    if (this.waiting.size > 0) {
      const now = Date.now();
      const motion = this.motion();
      for (const [id, deadline] of this.waiting) {
        if (now <= deadline) void attachLateLocation(id, this.latest, motion);
      }
      this.waiting.clear();
    }
    this.notify();
  }

  private notify() {
    for (const l of this.listeners) l();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  current(): GeoPoint | undefined {
    if (!this.latest || Date.now() - this.latest.at > FRESH_MS) return undefined;
    return this.latest;
  }

  motion(): Motion | undefined {
    return estimateMotion(this.fixes);
  }

  snapshot(): { location?: GeoPoint; motion?: Motion } {
    return { location: this.current(), motion: this.motion() };
  }

  /** No fix yet when the entry was saved: attach the next one if it comes within a minute. */
  attachWhenFixArrives(entryId: string): void {
    this.waiting.set(entryId, Date.now() + LATE_FIX_WINDOW_MS);
  }
}

export const location = new LocationService();
