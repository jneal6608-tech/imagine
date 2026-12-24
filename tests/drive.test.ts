import { afterEach, describe, expect, it, vi } from 'vitest';
import { kvSet } from '../src/data/db';
import { drive } from '../src/web/drive';

/** Simulates Drive's resumable upload protocol; can "lose the connection" after N chunks. */
function fakeDrive(opts: { dieAfterChunks?: number } = {}) {
  const sessions = new Map<string, { size: number; got: Uint8Array[] }>();
  const done = new Map<string, Uint8Array>();
  let chunks = 0;
  let n = 0;
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const h = init.headers as Record<string, string>;
    if (u.pathname.endsWith('/files') && u.searchParams.get('uploadType') === 'resumable' && !u.searchParams.get('upload_id')) {
      const id = `s${++n}`;
      sessions.set(id, { size: Number(h['X-Upload-Content-Length']), got: [] });
      return new Response('{}', { status: 200, headers: { Location: `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=${id}` } });
    }
    if (u.searchParams.get('upload_id')) {
      const s = sessions.get(u.searchParams.get('upload_id')!)!;
      const have = s.got.reduce((a, c) => a + c.length, 0);
      const range = h['Content-Range'];
      if (range.startsWith('bytes */')) {
        return have >= s.size ? new Response(JSON.stringify({ id: 'file1' })) : new Response(null, { status: 308, headers: have ? { Range: `bytes=0-${have - 1}` } : {} });
      }
      if (opts.dieAfterChunks !== undefined && chunks >= opts.dieAfterChunks) throw new TypeError('network lost');
      chunks++;
      const start = Number(range.split(' ')[1].split('-')[0]);
      expect(start).toBe(have); // never re-sends or skips bytes
      s.got.push(new Uint8Array(await (init.body as Blob).arrayBuffer()));
      const now = have + s.got[s.got.length - 1].length;
      if (now >= s.size) {
        done.set('file1', new Uint8Array(await new Blob(s.got as BlobPart[]).arrayBuffer()));
        return new Response(JSON.stringify({ id: 'file1' }), { status: 200 });
      }
      return new Response(null, { status: 308, headers: { Range: `bytes=0-${now - 1}` } });
    }
    if (u.pathname.endsWith('/files') && init.method === undefined) return new Response(JSON.stringify({ files: [{ id: 'folder1', name: 'Imagine Backup' }] }));
    throw new Error(`unexpected ${init.method} ${url}`);
  });
  return { fetchMock, done, sessions, revive: () => (opts.dieAfterChunks = undefined) };
}

afterEach(() => vi.unstubAllGlobals());

describe('large uploads to Drive', () => {
  const data = new Uint8Array(20 * 1024 * 1024).map((_, i) => i % 251);
  const file = () => ({ name: 'v.mp4', mime: 'video/mp4', blob: new Blob([data]), props: { role: 'media' }, resumeKey: 'e1:media:m1:0' });

  it('resume where they stopped after the app closes mid-upload', { timeout: 60_000 }, async () => {
    await kvSet('driveToken', { token: 't', expiresAt: Date.now() + 3600_000 });
    await kvSet('driveFolderId', null);
    const fake = fakeDrive({ dieAfterChunks: 1 });
    vi.stubGlobal('fetch', fake.fetchMock);
    await expect(drive.put(file())).rejects.toThrow('network lost');
    fake.revive();
    const id = await drive.put(file());
    expect(id).toBe('file1');
    expect(fake.sessions.size).toBe(1); // the same upload session was resumed
    expect(Buffer.compare(Buffer.from(fake.done.get('file1')!), Buffer.from(data))).toBe(0);
  });
});
