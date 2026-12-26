import { describe, expect, it } from 'vitest';
import { makeKeyInfo, openBlob, sealBlob, unlockKey } from '../src/lib/seal';

const FAST = 1000; // iterations, kept low so tests are quick

describe('backup encryption', () => {
  it('round-trips multi-chunk files byte for byte', async () => {
    const { key } = await makeKeyInfo('correct horse', FAST);
    const data = crypto.getRandomValues(new Uint8Array(50_000));
    const sealed = await sealBlob(key, new Blob([data]), 16_384);
    expect(sealed.size).toBeGreaterThan(data.length);
    const back = new Uint8Array(await (await openBlob(key, sealed, 'video/mp4')).arrayBuffer());
    expect(back).toEqual(data);
  });

  it('handles empty files', async () => {
    const { key } = await makeKeyInfo('x', FAST);
    const back = await openBlob(key, await sealBlob(key, new Blob([])));
    expect(back.size).toBe(0);
  });

  it('accepts only the right passphrase', async () => {
    const { info } = await makeKeyInfo('correct horse', FAST);
    expect(await unlockKey('correct horse', info)).not.toBeNull();
    expect(await unlockKey('Correct horse', info)).toBeNull();
  });

  it('detects a file cut short', async () => {
    const { key } = await makeKeyInfo('k', FAST);
    const sealed = await sealBlob(key, new Blob([new Uint8Array(40_000)]), 16_384);
    const cut = sealed.slice(0, 17 + 2 * (16_384 + 16)); // drop the last chunk
    await expect(openBlob(key, cut)).rejects.toThrow();
  });
});
