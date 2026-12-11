import { useEffect, useState } from 'react';
import { getEntry, getMediaUrl, getRoomToneOn, listEntries, onDataChange, queueCount } from '../data';
import type { Entry, MediaRef } from '../types';

/** Re-run a loader whenever stored data changes. */
function useLive<T>(load: () => Promise<T>, initial: T, deps: unknown[] = []): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    let alive = true;
    const run = () => {
      load()
        .then((v) => alive && setValue(v))
        .catch((err) => console.error(err));
    };
    run();
    const off = onDataChange(run);
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

export function useEntries(): Entry[] | null {
  return useLive<Entry[] | null>(listEntries, null);
}

export function useEntry(id: string): Entry | null | undefined {
  return useLive<Entry | null | undefined>(async () => (await getEntry(id)) ?? null, undefined, [id]);
}

export function useBackupWaiting(): number | null {
  return useLive<number | null>(() => queueCount('backupQueue'), null);
}

export function useRoomToneOn(): boolean | null {
  return useLive<boolean | null>(getRoomToneOn, null);
}

export function useMediaUrl(ref: MediaRef | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (ref) getMediaUrl(ref).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [ref?.id]);
  return url;
}

/** Subscribe to a service with a subscribe(fn) method and re-render on change. */
export function useService(service: { subscribe(fn: () => void): () => void }): number {
  const [tick, setTick] = useState(0);
  useEffect(() => service.subscribe(() => setTick((t) => t + 1)), [service]);
  return tick;
}

export function useNow(intervalMs = 15_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
