import { Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import { baseName, chainsDocument, entryDocument, extFor, getMediaBlob, listChains, listEntries } from '../data';
import type { MediaRef } from '../types';

/**
 * Everything in one zip: each entry's original file, room tone, transcript and details, plus your
 * chains and notes. Media is stored as-is (not recompressed).
 */
export async function buildExport(onProgress?: (done: number, total: number) => void): Promise<File> {
  const parts: Uint8Array[] = [];
  let failure: Error | null = null;
  const zip = new Zip((err, data) => {
    if (err) failure = err;
    else parts.push(data);
  });

  const addBytes = (name: string, bytes: Uint8Array, compress: boolean) => {
    const f = compress ? new ZipDeflate(name, { level: 6 }) : new ZipPassThrough(name);
    zip.add(f);
    f.push(bytes, true);
  };
  const addText = (name: string, text: string) => addBytes(name, new TextEncoder().encode(text), true);
  const addBlob = async (name: string, blob: Blob) => {
    const f = new ZipPassThrough(name);
    zip.add(f);
    const step = 4 * 1024 * 1024;
    if (blob.size === 0) f.push(new Uint8Array(0), true);
    for (let o = 0; o < blob.size; o += step) {
      f.push(new Uint8Array(await blob.slice(o, o + step).arrayBuffer()), o + step >= blob.size);
    }
  };
  const addMedia = async (name: string, ref: MediaRef | undefined) => {
    if (!ref) return false;
    const blob = await getMediaBlob(ref);
    if (!blob) return false;
    await addBlob(`${name}.${extFor(ref.mime)}`, blob);
    return true;
  };

  const entries = (await listEntries()).reverse(); // oldest first
  addText(
    'README.txt',
    [
      'Imagine export',
      `Made ${new Date().toString()}`,
      '',
      'Each folder in entries/ is one capture: the original file, exactly as recorded,',
      'its transcript (if any) as heard by the speech-to-text model, room tone, and entry.json',
      'with the time, place and everything else saved with it.',
      'chains.json lists your chains and threads, in order, with your notes.',
    ].join('\n'),
  );
  let done = 0;
  for (const e of entries) {
    const dir = `entries/${baseName(e)}/`;
    addText(`${dir}entry.json`, JSON.stringify(entryDocument(e, {}), null, 2));
    if (e.text !== undefined) addText(`${dir}text.txt`, e.text);
    if (e.transcript !== undefined) addText(`${dir}transcript.txt`, e.transcript);
    if (e.offloaded) {
      await addMedia(`${dir}${e.type} (small copy)`, e.mediaSmall);
      addText(`${dir}ORIGINAL-ON-DRIVE.txt`, 'The full-quality original of this video is in your Google Drive, in the "Imagine Backup" folder.');
    } else {
      await addMedia(`${dir}${e.type}`, e.media);
    }
    await addMedia(`${dir}room tone`, e.roomTone);
    if (e.type === 'photo' || e.type === 'video') await addMedia(`${dir}preview`, e.thumb);
    onProgress?.(++done, entries.length);
  }
  const chains = await listChains();
  addText('chains.json', JSON.stringify(chainsDocument(chains, {}), null, 2));
  for (const c of chains) for (const n of c.notes) await addMedia(`notes/${n.createdAt.slice(0, 10)} ${n.id.slice(0, 8)}`, n.media);
  zip.end();
  if (failure) throw failure;
  const day = new Date().toISOString().slice(0, 10);
  return new File(parts as BlobPart[], `Imagine export ${day}.zip`, { type: 'application/zip' });
}

/** Hand the zip to the share sheet (Save to Files, AirDrop...), or download it. */
export async function shareOrDownload(file: File): Promise<void> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
