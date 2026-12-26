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

import { currentItems, getChain, listChains, type SlotItem } from '../data';
import type { Chain } from '../types';

/** The daily and surprise items showing right now. Re-checks every 30 seconds (they appear at set times). */
export function useSlots(): { daily: SlotItem | null; surprise: SlotItem | null } | null {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 30_000);
    const vis = () => document.visibilityState === 'visible' && setTick((x) => x + 1);
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);
  return useLive(() => currentItems(), null, [tick]);
}

export function useChains(): Chain[] | null {
  return useLive<Chain[] | null>(listChains, null);
}

export function useChain(id: string): Chain | null | undefined {
  return useLive<Chain | null | undefined>(async () => (await getChain(id)) ?? null, undefined, [id]);
}

export function useEntriesById(ids: string[] | undefined): Map<string, Entry> {
  const [map, setMap] = useState(new Map<string, Entry>());
  const key = (ids ?? []).join(',');
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const m = new Map<string, Entry>();
      for (const id of ids ?? []) {
        const e = await getEntry(id);
        if (e) m.set(id, e);
      }
      if (alive) setMap(m);
    };
    void load();
    const off = onDataChange(() => void load());
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return map;
}
