import { kvGet, kvSet } from '../data/db';
import { processBackupQueue, queueCount, runOffload } from '../data';
import { onDataChange } from '../data/events';
import { getSealer } from './encryption';
import { drive } from './drive';
import { getDriveToken, isDriveConnected } from './googleAuth';
import { isRecording } from './recorder';
import { shrinkVideo } from './shrink';

export type BackupState = 'off' | 'idle' | 'running' | 'needs-auth' | 'offline' | 'error';

/** Runs the backup queue (and, when storage is tight, video offload) whenever the app is open. */
class BackupService {
  state: BackupState = 'off';
  lastError = '';
  private running = false;
  private listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(state: BackupState, err = '') {
    this.state = state;
    this.lastError = err;
    for (const l of this.listeners) l();
  }

  async refresh(): Promise<void> {
    if (this.running) return;
    if (!(await isDriveConnected())) return this.set('off');
    if (!navigator.onLine) return this.set('offline');
    if (!(await getDriveToken()) && (await queueCount('backupQueue')) > 0) return this.set('needs-auth');
    if (this.state !== 'error') this.set('idle');
  }

  async run(): Promise<void> {
    if (this.running) return;
    if (!(await isDriveConnected())) return this.set('off');
    if (!navigator.onLine) return this.set('offline');
    if (!(await getDriveToken())) {
      return this.set((await queueCount('backupQueue')) > 0 ? 'needs-auth' : 'idle');
    }
    const hidden = () => document.visibilityState !== 'visible';
    this.running = true;
    this.set('running');
    try {
      const res = await processBackupQueue(drive, { sealer: await getSealer(), shouldStop: hidden });
      if (res.needsAuth) {
        this.running = false;
        return this.set('needs-auth');
      }
      await kvSet('lastBackupAt', Date.now());
      await runOffload({
        estimate: () => navigator.storage?.estimate?.() ?? Promise.resolve({}),
        shrink: (b) => shrinkVideo(b, () => hidden() || isRecording()),
        shouldStop: () => hidden() || isRecording(),
      });
      this.running = false;
      this.set('idle');
    } catch (err) {
      this.running = false;
      this.set('error', err instanceof Error ? err.message : String(err));
    }
  }
}

export const backupService = new BackupService();

let pending: ReturnType<typeof setTimeout> | null = null;
/** New things to back up: start soon (debounced), so a fresh capture goes up within seconds. */
onDataChange(() => {
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => {
    pending = null;
    void (async () => {
      if ((await queueCount('backupQueue')) > 0) void backupService.run();
      else void backupService.refresh();
    })();
  }, 3000);
});

export async function lastBackupAt(): Promise<number | undefined> {
  return kvGet<number>('lastBackupAt');
}
