import { processGeocodeQueue } from './places';
import { transcriber } from './transcriber';

/** Work that runs whenever the app is open: place names, transcripts and backups. */
const tasks: (() => unknown)[] = [() => processGeocodeQueue(), () => transcriber.run()];

export function addBackgroundTask(fn: () => unknown): void {
  tasks.push(fn);
}

export function runBackgroundNow(): void {
  for (const t of tasks) {
    try {
      void Promise.resolve(t()).catch((err) => console.warn(err));
    } catch (err) {
      console.warn(err);
    }
  }
}

let started = false;
export function startBackgroundWork(): void {
  if (started) return;
  started = true;
  runBackgroundNow();
  window.addEventListener('online', runBackgroundNow);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && runBackgroundNow());
  setInterval(() => document.visibilityState === 'visible' && runBackgroundNow(), 60_000);
}
