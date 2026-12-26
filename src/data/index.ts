/**
 * The one data layer. Everything that reads or writes stored data goes through here,
 * so it can be swapped for native storage later.
 */
import { kvSet } from './db';
import { recoverRecordings } from './recordings';

export * from './entries';
export * from './media';
export * from './recordings';
export * from './settings';
export { onDataChange, emitDataChange } from './events';
export { enqueue, dueItems, allItems, queueCount, markFailed, complete } from './queue';
export type { QueueName } from './queue';
export type { RecordingMeta } from './db';

let started: Promise<{ recovered: number; persisted: boolean }> | null = null;

/** Call once at launch. Asks for persistent storage on first launch and recovers interrupted recordings. */
export function initStorage(): Promise<{ recovered: number; persisted: boolean }> {
  if (!started) {
    started = (async () => {
      let persisted = false;
      try {
        if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
          persisted = (await navigator.storage.persisted?.()) ?? false;
          if (!persisted) {
            persisted = await navigator.storage.persist();
            await kvSet('persistRequestedAt', Date.now());
          }
        }
      } catch (err) {
        console.warn('storage.persist failed', err);
      }
      const recovered = await recoverRecordings();
      return { recovered, persisted };
    })();
  }
  return started;
}
export * from './transcripts';
export * from './chains';
export * from './daily';
export * from './backup';
export * from './offload';
export * from './restore';
