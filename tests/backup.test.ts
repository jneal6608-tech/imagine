import { describe, expect, it } from 'vitest';
import {
  NeedsAuthError,
  createChain,
  createEntry,
  getEntry,
  getMediaBlob,
  listChains,
  processBackupQueue,
  queueCount,
  restoreFromBackup,
  runOffload,
  updateEntryMeta,
  type BackupFile,
  type BackupTarget,
  type RestoreSource,
} from '../src/data';
import { closeDBForTests } from '../src/data/db';
import { allItems } from '../src/data/queue';
import { makeKeyInfo, openBlob, sealBlob } from '../src/lib/seal';
import { IDBFactory } from 'fake-indexeddb';

/** An in-memory stand-in for Google Drive. */
class FakeDrive implements BackupTarget {
  files = new Map<string, BackupFile>();
  puts: BackupFile[] = [];
  n = 0;
  failNext = 0;
  hang = false;
  async put(f: BackupFile): Promise<string> {
    if (this.hang) return new Promise(() => undefined);
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error('network');
    }
    this.puts.push(f);
    const id = f.existingId ?? `f${++this.n}`;
    this.files.set(id, f);
    return id;
  }
  source(): RestoreSource {
    return {
      listEntries: async () =>
        [...this.files.entries()].filter(([, f]) => f.props.role === 'entry').map(([fileId, f]) => ({ fileId, entryId: f.props.entryId, encrypted: f.props.encrypted === '1' })),
      findChains: async () => {
        const hit = [...this.files.entries()].find(([, f]) => f.props.role === 'chains');
        return hit ? { fileId: hit[0], encrypted: hit[1].props.encrypted === '1' } : null;
      },
      download: async (id) => this.files.get(id)!.blob,
    };
  }
}

const video = (bytes = 'v'.repeat(1000)) =>
  createEntry({ type: 'video', media: new Blob([bytes], { type: 'video/mp4' }), thumb: new Blob(['t'], { type: 'image/jpeg' }) });

describe('backup queue', () => {
  it('uploads the original file untouched, then the entry, and marks it backed up', async () => {
    const drive = new FakeDrive();
    const e = await createEntry({ type: 'voice', media: new Blob(['exact-audio-bytes'], { type: 'audio/mp4' }), roomTone: new Blob(['rt'], { type: 'audio/wav' }) });
    const run = await processBackupQueue(drive);
    expect(run.uploaded).toBe(1);
    const media = drive.puts.find((p) => p.props.role === 'media')!;
    expect(await media.blob.text()).toBe('exact-audio-bytes');
    expect(media.mime).toBe('audio/mp4');
    expect(drive.puts.map((p) => p.props.role)).toEqual(['media', 'roomTone', 'entry']);
    const after = await getEntry(e.id);
    expect(after?.backupStatus).toBe('uploaded');
    expect(await queueCount('backupQueue')).toBe(0);
  });

  it('survives the app closing mid-upload and resumes without re-uploading finished files', async () => {
    const drive = new FakeDrive();
    const e = await video();
    // Media and thumb go up, then the app is killed during the entry document.
    let calls = 0;
    const flaky: BackupTarget = {
      put: (f) => (++calls <= 2 ? drive.put(f) : new Promise(() => undefined)),
    };
    void processBackupQueue(flaky);
    await new Promise((r) => setTimeout(r, 30));
    await closeDBForTests(); // restart
    expect((await allItems('backupQueue')).map((i) => i.entryId)).toEqual([e.id]);
    expect((await getEntry(e.id))?.backupStatus).toBe('pending');

    drive.puts = [];
    await processBackupQueue(drive);
    expect(drive.puts.map((p) => p.props.role)).toEqual(['entry']);
    expect((await getEntry(e.id))?.backupStatus).toBe('uploaded');
    expect(await queueCount('backupQueue')).toBe(0);
  });

  it('keeps failed uploads queued with a backoff', async () => {
    const drive = new FakeDrive();
    drive.failNext = 1;
    const e = await createEntry({ type: 'writing', text: 'hi' });
    await processBackupQueue(drive);
    const [item] = await allItems('backupQueue');
    expect(item.entryId).toBe(e.id);
    expect(item.attempts).toBe(1);
    expect(item.nextAttemptAt).toBeGreaterThan(Date.now());
    await processBackupQueue(drive, { now: () => Date.now() + 60_000 });
    expect(await queueCount('backupQueue')).toBe(0);
  });

  it('stops without counting a failure when Drive needs reconnecting', async () => {
    await createEntry({ type: 'writing', text: 'hi' });
    const run = await processBackupQueue({ put: async () => Promise.reject(new NeedsAuthError()) });
    expect(run.needsAuth).toBe(true);
    expect((await allItems('backupQueue'))[0].attempts).toBe(0);
  });

  it('a change made during the upload is not lost: the entry goes again', async () => {
    const e = await createEntry({ type: 'writing', text: 'hi' });
    const target: BackupTarget = {
      put: async () => {
        await updateEntryMeta(e.id, { place: 'Somewhere' });
        return 'id';
      },
    };
    await processBackupQueue(target);
    expect((await getEntry(e.id))?.backupStatus).toBe('pending');
    const drive = new FakeDrive();
    await processBackupQueue(drive);
    const doc = JSON.parse(await drive.puts.find((p) => p.props.role === 'entry')!.blob.text());
    expect(doc.place).toBe('Somewhere');
    expect(doc.text).toBe('hi');
  });

  it('encrypts every file when a sealer is given', async () => {
    const { key } = await makeKeyInfo('pass', 1000);
    const drive = new FakeDrive();
    await createEntry({ type: 'voice', media: new Blob(['secret audio'], { type: 'audio/mp4' }) });
    await processBackupQueue(drive, { sealer: { seal: (b) => sealBlob(key, b) } });
    for (const p of drive.puts) {
      expect(p.mime).toBe('application/octet-stream');
      expect(await p.blob.text()).not.toContain('secret');
    }
    const media = drive.puts.find((p) => p.props.role === 'media')!;
    expect(await (await openBlob(key, media.blob)).text()).toBe('secret audio');
  });
});

describe('video offload', () => {
  const full = async () => ({ usage: 80, quota: 100 });
  const shrink = async () => new Blob(['small'], { type: 'video/mp4' });

  it('never offloads a video that is not uploaded yet', async () => {
    const e = await video();
    expect(await runOffload({ estimate: full, shrink })).toBe(0);
    const after = await getEntry(e.id);
    expect(after?.offloaded).toBeUndefined();
    expect((await getMediaBlob(after!.media!))?.size).toBe(1000);
  });

  it('never offloads while its upload is still half done', async () => {
    const e = await video();
    let calls = 0;
    void processBackupQueue({ put: (f) => (++calls <= 1 ? Promise.resolve('m1') : new Promise(() => undefined)) });
    await new Promise((r) => setTimeout(r, 30));
    expect(await runOffload({ estimate: full, shrink })).toBe(0);
    expect((await getEntry(e.id))?.offloaded).toBeUndefined();
  });

  it('swaps an uploaded video for a small copy only when storage is tight', async () => {
    const drive = new FakeDrive();
    const e = await video();
    await processBackupQueue(drive);
    // Still waiting for its transcript, which is made from the original: not yet.
    expect(await runOffload({ estimate: full, shrink })).toBe(0);
    await updateEntryMeta(e.id, { transcript: 'words', transcriptStatus: 'done' });
    await processBackupQueue(drive);
    expect(await runOffload({ estimate: async () => ({ usage: 50, quota: 100 }), shrink })).toBe(0);
    expect(await runOffload({ estimate: full, shrink })).toBe(1);
    const after = (await getEntry(e.id))!;
    expect(after.offloaded).toBe(true);
    expect(await (await getMediaBlob(after.mediaSmall!))!.text()).toBe('small');
    expect(await getMediaBlob(after.media!)).toBeNull();
    // The original, untouched, is on Drive.
    expect((await drive.files.get(after.driveIds!.media!.fileId)!.blob.text()).length).toBe(1000);
  });
});

describe('restore', () => {
  it('brings everything back on a new phone, byte for byte, with chains', async () => {
    const drive = new FakeDrive();
    const a = await createEntry({ type: 'voice', media: new Blob(['voice-bytes'], { type: 'audio/mp4' }) });
    const b = await createEntry({ type: 'writing', text: '  spaces kept  ' });
    await updateEntryMeta(a.id, { transcript: ' hello there', transcriptStatus: 'done' });
    await createChain([a.id, b.id], { name: 'night', note: { text: 'why', audio: new Blob(['note'], { type: 'audio/mp4' }) } });
    await processBackupQueue(drive);
    expect(await queueCount('backupQueue')).toBe(0);

    // A new phone.
    await closeDBForTests();
    globalThis.indexedDB = new IDBFactory();
    const res = await restoreFromBackup(drive.source());
    expect(res.restored).toBe(2);
    const ra = (await getEntry(a.id))!;
    expect(await (await getMediaBlob(ra.media!))!.text()).toBe('voice-bytes');
    expect(ra.transcript).toBe(' hello there');
    expect(ra.createdAt).toBe(a.createdAt);
    expect(ra.backupStatus).toBe('uploaded');
    expect((await getEntry(b.id))!.text).toBe('  spaces kept  ');
    const [chain] = await listChains();
    expect(chain.name).toBe('night');
    expect(chain.entryIds).toEqual([a.id, b.id]);
    expect(await (await getMediaBlob(chain.notes[0].media!))!.text()).toBe('note');
    expect(await queueCount('backupQueue')).toBe(0);

    // Running it again changes nothing.
    expect((await restoreFromBackup(drive.source())).restored).toBe(0);
  });
});
