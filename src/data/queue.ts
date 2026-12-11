import { getDB, type QueueItem } from './db';

export type QueueName = 'geocodeQueue' | 'transcriptionQueue' | 'backupQueue';

const BASE_DELAY_MS = 15_000;
const MAX_DELAY_MS = 60 * 60_000;

export function backoffDelay(attempts: number): number {
  return Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1));
}

export function newQueueItem(entryId: string, now = Date.now()): QueueItem {
  return { entryId, enqueuedAt: now, attempts: 0, nextAttemptAt: now };
}

export async function enqueue(queue: QueueName, entryId: string, now = Date.now()): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(queue, 'readwrite');
  const existing = await tx.store.get(entryId);
  // Re-enqueueing something already waiting makes it due now; it never creates a duplicate.
  await tx.store.put(existing ? { ...existing, nextAttemptAt: now } : newQueueItem(entryId, now));
  await tx.done;
}

/** Items that are due, oldest first. */
export async function dueItems(queue: QueueName, now = Date.now()): Promise<QueueItem[]> {
  const all = await (await getDB()).getAll(queue);
  return all.filter((i) => i.nextAttemptAt <= now).sort((a, b) => a.enqueuedAt - b.enqueuedAt);
}

export async function allItems(queue: QueueName): Promise<QueueItem[]> {
  return (await getDB()).getAll(queue);
}

export async function queueCount(queue: QueueName): Promise<number> {
  return (await getDB()).count(queue);
}

export async function markFailed(queue: QueueName, entryId: string, error: unknown, now = Date.now()): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(queue, 'readwrite');
  const item = await tx.store.get(entryId);
  if (item) {
    const attempts = item.attempts + 1;
    await tx.store.put({
      ...item,
      attempts,
      nextAttemptAt: now + backoffDelay(attempts),
      lastError: String(error instanceof Error ? error.message : error).slice(0, 300),
    });
  }
  await tx.done;
}

/** Remove an item. Only call this once its work is saved. */
export async function complete(queue: QueueName, entryId: string): Promise<void> {
  await (await getDB()).delete(queue, entryId);
}
