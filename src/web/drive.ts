import { kvGet, kvSet } from '../data/db';
import { NeedsAuthError, type BackupFile, type BackupTarget, type RestoreSource } from '../data';
import type { KeyInfo } from '../lib/seal';
import { dropDriveToken, getDriveToken } from './googleAuth';

/** Google Drive v3, just what Imagine needs. Everything lives in one folder, "Imagine Backup". */

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
export const FOLDER_NAME = 'Imagine Backup';
const SIMPLE_LIMIT = 5 * 1024 * 1024;
const CHUNK = 8 * 1024 * 1024; // a multiple of 256 KiB, as Drive requires
const FOLDER_MIME = 'application/vnd.google-apps.folder';

interface DriveFile {
  id: string;
  name: string;
  appProperties?: Record<string, string>;
}

interface UploadSession {
  url: string;
  size: number;
  startedAt: number;
}

async function token(): Promise<string> {
  const t = await getDriveToken();
  if (!t) throw new NeedsAuthError();
  return t;
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${await token()}` } });
  if (res.status === 401) {
    await dropDriveToken();
    throw new NeedsAuthError();
  }
  return res;
}

async function ok(res: Response): Promise<Response> {
  if (res.ok) return res;
  let detail = '';
  try {
    detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? '';
  } catch {
    // not JSON
  }
  if (res.status === 403 && /storage quota/i.test(detail)) throw new Error('Your Google Drive is full');
  throw new Error(`Google Drive answered ${res.status}${detail ? `: ${detail}` : ''}`);
}

function q(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function listFiles(query: string): Promise<DriveFile[]> {
  const out: DriveFile[] = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({ q: query, fields: 'nextPageToken,files(id,name,appProperties)', pageSize: '1000', spaces: 'drive' });
    if (pageToken) params.set('pageToken', pageToken);
    const res = (await (await ok(await call(`${API}/files?${params}`))).json()) as { files: DriveFile[]; nextPageToken?: string };
    out.push(...res.files);
    pageToken = res.nextPageToken ?? '';
  } while (pageToken);
  return out;
}

let folderPromise: Promise<string> | null = null;

export function folderId(): Promise<string> {
  folderPromise ??= findOrMakeFolder().catch((err) => {
    folderPromise = null;
    throw err;
  });
  return folderPromise;
}

async function findOrMakeFolder(): Promise<string> {
  const saved = await kvGet<string>('driveFolderId');
  if (saved) {
    const res = await call(`${API}/files/${saved}?fields=id,trashed`);
    if (res.ok && !((await res.json()) as { trashed?: boolean }).trashed) return saved;
  }
  const found = await listFiles(`name = '${q(FOLDER_NAME)}' and mimeType = '${FOLDER_MIME}' and trashed = false`);
  if (found[0]) {
    await kvSet('driveFolderId', found[0].id);
    return found[0].id;
  }
  const res = await ok(
    await call(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME, appProperties: { imagine: 'root' } }),
    }),
  );
  const id = ((await res.json()) as { id: string }).id;
  await kvSet('driveFolderId', id);
  return id;
}

async function metadata(f: BackupFile): Promise<Record<string, unknown>> {
  const m: Record<string, unknown> = { name: f.name, mimeType: f.mime, appProperties: f.props };
  if (!f.existingId) m.parents = [await folderId()];
  return m;
}

async function simpleUpload(f: BackupFile): Promise<string> {
  const boundary = `imagine${Math.random().toString(36).slice(2)}`;
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify(await metadata(f)),
    `\r\n--${boundary}\r\nContent-Type: ${f.mime}\r\n\r\n`,
    f.blob,
    `\r\n--${boundary}--`,
  ]);
  const url = f.existingId ? `${UPLOAD}/files/${f.existingId}?uploadType=multipart&fields=id` : `${UPLOAD}/files?uploadType=multipart&fields=id`;
  const res = await ok(await call(url, { method: f.existingId ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body }));
  return ((await res.json()) as { id: string }).id;
}

async function sessions(): Promise<Record<string, UploadSession>> {
  return (await kvGet<Record<string, UploadSession>>('driveUploads')) ?? {};
}

async function saveSession(key: string, s: UploadSession | null): Promise<void> {
  const all = await sessions();
  if (s) all[key] = s;
  else delete all[key];
  await kvSet('driveUploads', all);
}

/** How much of a resumable upload Drive already has; -1 if the session is gone, or the file id if done. */
async function probe(s: UploadSession): Promise<number | string> {
  const res = await call(s.url, { method: 'PUT', headers: { 'Content-Range': `bytes */${s.size}` } });
  if (res.status === 200 || res.status === 201) return ((await res.json()) as { id: string }).id;
  if (res.status === 308) {
    const range = res.headers.get('Range');
    return range ? Number(range.split('-')[1]) + 1 : 0;
  }
  return -1;
}

/** Large files: Drive's resumable upload. If the app closes midway, it picks up where it stopped. */
async function resumableUpload(f: BackupFile): Promise<string> {
  const key = f.resumeKey ?? `${f.name}:${f.blob.size}`;
  let s: UploadSession | undefined = (await sessions())[key];
  let offset = 0;
  if (s && (s.size !== f.blob.size || Date.now() - s.startedAt > 6 * 24 * 3600_000)) s = undefined;
  if (s) {
    const p = await probe(s);
    if (typeof p === 'string') {
      await saveSession(key, null);
      return p;
    }
    if (p >= 0) offset = p;
    else s = undefined;
  }

  if (!s) {
    const url = f.existingId ? `${UPLOAD}/files/${f.existingId}?uploadType=resumable&fields=id` : `${UPLOAD}/files?uploadType=resumable&fields=id`;
    const res = await ok(
      await call(url, {
        method: f.existingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': f.mime, 'X-Upload-Content-Length': String(f.blob.size) },
        body: JSON.stringify(await metadata(f)),
      }),
    );
    const location = res.headers.get('Location');
    if (!location) throw new Error('Google Drive did not start the upload');
    s = { url: location, size: f.blob.size, startedAt: Date.now() };
    await saveSession(key, s);
    offset = 0;
  }

  while (offset < f.blob.size) {
    const end = Math.min(offset + CHUNK, f.blob.size);
    const res = await call(s.url, { method: 'PUT', headers: { 'Content-Range': `bytes ${offset}-${end - 1}/${f.blob.size}` }, body: f.blob.slice(offset, end) });
    if (res.status === 200 || res.status === 201) {
      await saveSession(key, null);
      return ((await res.json()) as { id: string }).id;
    }
    if (res.status === 308) {
      const range = res.headers.get('Range');
      offset = range ? Number(range.split('-')[1]) + 1 : 0;
      continue;
    }
    if (res.status === 404 || res.status === 410) await saveSession(key, null);
    await ok(res);
  }
  throw new Error('Upload ended early');
}

export async function downloadFile(fileId: string): Promise<Blob> {
  return (await ok(await call(`${API}/files/${fileId}?alt=media`))).blob();
}

export const drive: BackupTarget = {
  put: (f) => (f.blob.size <= SIMPLE_LIMIT ? simpleUpload(f) : resumableUpload(f)),
};

function inFolder(id: string, extra: string): string {
  return `'${id}' in parents and trashed = false and ${extra}`;
}

export const driveSource: RestoreSource = {
  async listEntries() {
    const files = await listFiles(inFolder(await folderId(), "appProperties has { key='role' and value='entry' }"));
    return files.map((f) => ({ fileId: f.id, entryId: f.appProperties!.entryId, encrypted: f.appProperties?.encrypted === '1' }));
  },
  async findChains() {
    const [f] = await listFiles(inFolder(await folderId(), "appProperties has { key='role' and value='chains' }"));
    return f ? { fileId: f.id, encrypted: f.appProperties?.encrypted === '1' } : null;
  },
  download: downloadFile,
};

/** The encryption key description (salt and check, never the passphrase or key). */
export async function readKeyInfo(): Promise<KeyInfo | null> {
  const [f] = await listFiles(inFolder(await folderId(), "appProperties has { key='role' and value='key' }"));
  return f ? (JSON.parse(await (await downloadFile(f.id)).text()) as KeyInfo) : null;
}

export async function writeKeyInfo(info: KeyInfo): Promise<void> {
  const [f] = await listFiles(inFolder(await folderId(), "appProperties has { key='role' and value='key' }"));
  await drive.put({
    name: 'imagine-key.json',
    mime: 'application/json',
    blob: new Blob([JSON.stringify(info, null, 2)], { type: 'application/json' }),
    props: { imagine: '1', role: 'key' },
    existingId: f?.id,
  });
}

export async function driveHasBackup(): Promise<boolean> {
  return (await driveSource.listEntries()).length > 0;
}
