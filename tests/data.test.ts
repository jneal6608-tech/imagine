import { describe, expect, it } from 'vitest';
import {
  allItems,
  appendChunk,
  beginRecording,
  createEntry,
  getEntry,
  getMediaBlob,
  listEntries,
  queueCount,
  recoverRecordings,
  removeRoomTone,
  updateEntryMeta,
} from '../src/data';
import { closeDBForTests, getDB } from '../src/data/db';
import { backoffDelay, complete, dueItems, markFailed } from '../src/data/queue';

/** Simulate the app being closed and reopened: drop the DB connection, keep the data. */
async function restart() {
  await closeDBForTests();
}

describe('entries', () => {
  it('stores text exactly as typed', async () => {
    const text = '  two spaces, a tab\t, trailing newline\n';
    const e = await createEntry({ type: 'writing', text });
    await restart();
    expect((await getEntry(e.id))?.text).toBe(text);
  });

  it('stores media unchanged and queues transcription for voice', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);
    const e = await createEntry({ type: 'voice', media: new Blob([bytes], { type: 'audio/mp4' }), mediaMeta: { durationMs: 1200 } });
    expect(e.transcriptStatus).toBe('pending');
    expect(e.media?.backend).toBe('idb'); // no OPFS in node, so the fallback is used
    const blob = await getMediaBlob(e.media!);
    expect(new Uint8Array(await blob!.arrayBuffer())).toEqual(bytes);
    expect(await queueCount('transcriptionQueue')).toBe(1);
    expect(await queueCount('backupQueue')).toBe(1);
  });

  it('queues transcription for spoken ideas but not typed ones', async () => {
    const spoken = await createEntry({ type: 'idea', media: new Blob(['a'], { type: 'audio/mp4' }) });
    const typed = await createEntry({ type: 'idea', text: 'typed' });
    expect(spoken.transcriptStatus).toBe('pending');
    expect(typed.transcriptStatus).toBeUndefined();
    expect((await allItems('transcriptionQueue')).map((i) => i.entryId)).toEqual([spoken.id]);
  });

  it('records local time with offset and timezone', async () => {
    const e = await createEntry({ type: 'feeling', text: 'calm', createdAtMs: Date.UTC(2026, 11, 10, 12, 0, 0) });
    expect(e.createdAt).toMatch(/^2026-12-1\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/);
    expect(e.timezone.length).toBeGreaterThan(0);
  });

  it('lists newest first', async () => {
    const a = await createEntry({ type: 'writing', text: 'a', createdAtMs: 1000 });
    const b = await createEntry({ type: 'writing', text: 'b', createdAtMs: 3000 });
    const c = await createEntry({ type: 'writing', text: 'c', createdAtMs: 2000 });
    expect((await listEntries()).map((e) => e.id)).toEqual([b.id, c.id, a.id]);
  });

  it('metadata updates never touch the captured words and mark the entry for backup again', async () => {
    const e = await createEntry({ type: 'writing', text: 'original' });
    await complete('backupQueue', e.id);
    await updateEntryMeta(e.id, { place: 'Elm St', text: 'changed', media: undefined, type: 'idea' } as never);
    const after = await getEntry(e.id);
    expect(after?.place).toBe('Elm St');
    expect(after?.backupStatus).toBe('pending');
    expect(await queueCount('backupQueue')).toBe(1);
    // Even when forced past the type checker, captured words and type stay as they were.
    expect(after?.text).toBe('original');
    expect(after?.type).toBe('writing');
  });

  it('removes room tone on request and keeps the rest', async () => {
    const e = await createEntry({ type: 'writing', text: 'x', roomTone: new Blob(['wav'], { type: 'audio/wav' }) });
    expect(e.roomTone).toBeDefined();
    await removeRoomTone(e.id);
    const after = await getEntry(e.id);
    expect(after?.roomTone).toBeUndefined();
    expect(after?.text).toBe('x');
    expect(await (await getDB()).get('blobs', e.roomTone!.id)).toBeUndefined();
  });
});

describe('interrupted recordings', () => {
  const meta = (id: string) => ({
    id,
    type: 'voice' as const,
    mime: 'audio/mp4',
    startedAtMs: 5000,
    createdAt: '2026-12-10T22:43:05-05:00',
    timezone: 'America/New_York',
  });

  it('turns chunks left behind by a killed app into an entry on next launch', async () => {
    await beginRecording(meta('rec1'));
    await appendChunk('rec1', 0, new Blob(['aa']));
    await appendChunk('rec1', 2, new Blob(['cc']));
    await appendChunk('rec1', 1, new Blob(['bb']));
    await restart();

    expect(await recoverRecordings()).toBe(1);
    const e = await getEntry('rec1');
    expect(e?.recovered).toBe(true);
    expect(e?.createdAt).toBe('2026-12-10T22:43:05-05:00');
    expect(await (await getMediaBlob(e!.media!))!.text()).toBe('aabbcc');
    expect(await queueCount('transcriptionQueue')).toBe(1);

    // Running recovery again never duplicates.
    await restart();
    expect(await recoverRecordings()).toBe(0);
    expect(await listEntries()).toHaveLength(1);
    expect(await (await getDB()).count('recordingChunks')).toBe(0);
  });

  it('only cleans up when the entry was already saved', async () => {
    await beginRecording(meta('rec2'));
    await appendChunk('rec2', 0, new Blob(['x']));
    await createEntry({ id: 'rec2', type: 'voice', media: new Blob(['x'], { type: 'audio/mp4' }) });
    await restart();
    expect(await recoverRecordings()).toBe(0);
    expect(await listEntries()).toHaveLength(1);
    expect(await (await getDB()).count('recordings')).toBe(0);
  });

  it('drops a recording with no audio at all', async () => {
    await beginRecording(meta('rec3'));
    expect(await recoverRecordings()).toBe(0);
    expect(await (await getDB()).count('recordings')).toBe(0);
  });
});

describe('queues', () => {
  it('survive a restart and only release items when completed', async () => {
    const e = await createEntry({ type: 'voice', media: new Blob(['a'], { type: 'audio/mp4' }) });
    await restart();
    expect((await dueItems('transcriptionQueue')).map((i) => i.entryId)).toEqual([e.id]);
    await markFailed('transcriptionQueue', e.id, new Error('model not ready'), 0);
    await restart();
    const [item] = await allItems('transcriptionQueue');
    expect(item.attempts).toBe(1);
    expect(item.nextAttemptAt).toBe(backoffDelay(1));
    expect(await dueItems('transcriptionQueue', 1)).toHaveLength(0);
    expect(await dueItems('transcriptionQueue', backoffDelay(1))).toHaveLength(1);
    await complete('transcriptionQueue', e.id);
    expect(await queueCount('transcriptionQueue')).toBe(0);
  });

  it('backs off exponentially up to an hour', () => {
    expect(backoffDelay(1)).toBe(15_000);
    expect(backoffDelay(2)).toBe(30_000);
    expect(backoffDelay(20)).toBe(60 * 60_000);
  });
});
