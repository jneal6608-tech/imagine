export const ENTRY_TYPES = ['voice', 'writing', 'photo', 'video', 'idea', 'question', 'feeling'] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

export type Motion = 'walking' | 'still' | 'moving';

export interface MediaRef {
  id: string;
  mime: string;
  size: number;
  backend: 'opfs' | 'idb';
  durationMs?: number;
  width?: number;
  height?: number;
}

export type DriveRole = 'entry' | 'media' | 'thumb' | 'roomTone';

export interface DriveFileRef {
  fileId: string;
  /** The local media id (or 'json') that was uploaded. */
  localId: string;
  encrypted?: boolean;
}

/** The file to play or show on this phone (the small copy if the original was moved to Drive). */
export function playableMedia(e: { media?: MediaRef; offloaded?: boolean; mediaSmall?: MediaRef }): MediaRef | undefined {
  return e.offloaded ? e.mediaSmall : e.media;
}

export interface GeoPoint {
  lat: number;
  lon: number;
  accuracy: number;
  /** epoch ms of the GPS fix */
  at: number;
}

export interface Entry {
  id: string;
  type: EntryType;
  /** Local time with UTC offset, e.g. 2026-12-10T22:43:05-05:00 */
  createdAt: string;
  /** IANA timezone, e.g. America/New_York */
  timezone: string;
  /** epoch ms, for sorting */
  createdAtMs: number;

  /** Exactly as typed. Never trimmed or edited. */
  text?: string;
  /** The original captured file (audio, photo or video). */
  media?: MediaRef;
  /** Derived preview for the gallery: photo thumbnail or video poster frame. */
  thumb?: MediaRef;

  location?: GeoPoint;
  /** Short reverse-geocoded place name, filled in later when online. */
  place?: string;
  motion?: Motion;

  roomTone?: MediaRef;

  transcript?: string;
  transcriptStatus?: 'pending' | 'done';

  chainId?: string;
  backupStatus: 'pending' | 'uploaded';
  /** Which Google Drive file holds each part, and which local file it was uploaded from. */
  driveIds?: Partial<Record<DriveRole, DriveFileRef>>;
  /**
   * Set when an uploaded video's local file was swapped for a small 360p copy to free space.
   * `media` still describes the untouched original, which lives on Drive; `mediaSmall` is the copy.
   */
  offloaded?: boolean;
  mediaSmall?: MediaRef;

  /** Set when the entry was rebuilt from a recording the app was closed in the middle of. */
  recovered?: boolean;
}

export const TYPE_LABEL: Record<EntryType, string> = {
  voice: 'Voice',
  writing: 'Writing',
  photo: 'Photo',
  video: 'Video',
  idea: 'Idea',
  question: 'Question',
  feeling: 'Feeling',
};

export const TYPE_PLURAL: Record<EntryType, string> = {
  voice: 'Voice',
  writing: 'Writing',
  photo: 'Photos',
  video: 'Videos',
  idea: 'Ideas',
  question: 'Questions',
  feeling: 'Feelings',
};

/** Entries whose audio should be transcribed (voice, video, and voice-captured idea/question/feeling). */
export function needsTranscript(e: Pick<Entry, 'type' | 'media'>): boolean {
  if (!e.media) return false;
  if (e.type === 'voice' || e.type === 'video') return true;
  if (e.type === 'idea' || e.type === 'question' || e.type === 'feeling') return e.media.mime.startsWith('audio/');
  return false;
}

export interface ChainNote {
  id: string;
  /** Exactly as typed. */
  text?: string;
  /** A spoken note. */
  media?: MediaRef;
  createdAt: string;
  createdAtMs: number;
  /** The entries this note was written about. */
  entryIds: string[];
}

/** An unnamed group of connected entries. At THREAD_SIZE entries it becomes a thread and asks for a name. */
export interface Chain {
  id: string;
  /** In the order they were added. */
  entryIds: string[];
  /** Always the user's own words. Never suggested. */
  name?: string;
  notes: ChainNote[];
  createdAt: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export const THREAD_SIZE = 5;

export function isThread(c: Chain): boolean {
  return c.entryIds.length >= THREAD_SIZE;
}
