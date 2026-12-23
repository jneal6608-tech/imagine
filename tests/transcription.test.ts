import { describe, expect, it } from 'vitest';
import { createEntry, getEntry, processTranscriptionQueue, queueCount, requestRetranscribe } from '../src/data';
import { closeDBForTests } from '../src/data/db';
import { allItems } from '../src/data/queue';
import { toMono16k } from '../src/lib/resample';

const voice = (bytes = 'audio') => createEntry({ type: 'voice', media: new Blob([bytes], { type: 'audio/mp4' }) });

describe('transcription queue', () => {
  it('every voice and video entry is queued the moment it is saved', async () => {
    await voice();
    await createEntry({ type: 'video', media: new Blob(['v'], { type: 'video/mp4' }) });
    await createEntry({ type: 'photo', media: new Blob(['p'], { type: 'image/jpeg' }) });
    await createEntry({ type: 'writing', text: 'w' });
    expect(await queueCount('transcriptionQueue')).toBe(2);
  });

  it('stores the transcript exactly as the model outputs it, next to the untouched audio', async () => {
    const e = await voice('original-bytes');
    const raw = ' um, so  the hum of the lights...';
    await processTranscriptionQueue(async () => raw);
    const after = await getEntry(e.id);
    expect(after?.transcript).toBe(raw);
    expect(after?.transcriptStatus).toBe('done');
    expect(after?.media).toEqual(e.media);
    expect(await queueCount('transcriptionQueue')).toBe(0);
  });

  it('survives the app closing mid-job and resumes on next launch', async () => {
    const e = await voice();
    // The app is killed while the model is working: the job never returns.
    const never = processTranscriptionQueue(() => new Promise<string>(() => undefined));
    void never;
    await new Promise((r) => setTimeout(r, 20));
    await closeDBForTests(); // restart
    expect((await allItems('transcriptionQueue')).map((i) => i.entryId)).toEqual([e.id]);
    await processTranscriptionQueue(async () => 'hello');
    expect((await getEntry(e.id))?.transcript).toBe('hello');
    expect(await queueCount('transcriptionQueue')).toBe(0);
  });

  it('keeps failed items and retries them with backoff', async () => {
    const e = await voice();
    let t = Date.now() + 1000;
    const now = () => t;
    await processTranscriptionQueue(async () => {
      throw new Error('model download failed');
    }, { now });
    expect(await queueCount('transcriptionQueue')).toBe(1);
    expect((await getEntry(e.id))?.transcriptStatus).toBe('pending');
    expect((await allItems('transcriptionQueue'))[0].attempts).toBe(1);

    // Not due yet: nothing runs.
    let calls = 0;
    await processTranscriptionQueue(async () => (calls++, 'x'), { now });
    expect(calls).toBe(0);

    await closeDBForTests();
    t += 60 * 60_000;
    await processTranscriptionQueue(async () => 'second try', { now });
    expect((await getEntry(e.id))?.transcript).toBe('second try');
  });

  it('re-transcribe queues the entry again and replaces the transcript only when the new one is saved', async () => {
    const e = await voice();
    await processTranscriptionQueue(async () => 'first');
    await requestRetranscribe(e.id);
    const mid = await getEntry(e.id);
    expect(mid?.transcriptStatus).toBe('pending');
    expect(mid?.transcript).toBe('first');
    await processTranscriptionQueue(async () => 'second');
    expect((await getEntry(e.id))?.transcript).toBe('second');
  });
});

describe('resampling', () => {
  it('mixes to mono and resamples 48k to 16k', () => {
    const l = new Float32Array(48000).fill(0.5);
    const r = new Float32Array(48000).fill(-0.5);
    const out = toMono16k([l, r], 48000);
    expect(out.length).toBe(16000);
    expect(out[100]).toBeCloseTo(0);
  });
});
