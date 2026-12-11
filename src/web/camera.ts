import { mic } from './mic';

export async function openCamera(kind: 'photo' | 'video'): Promise<MediaStream> {
  const video: MediaTrackConstraints =
    kind === 'video'
      ? { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
      : { facingMode: 'environment', width: { ideal: 4032 }, height: { ideal: 3024 } };
  return navigator.mediaDevices.getUserMedia({ video, audio: false });
}

export function closeStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}

/** If opening the camera knocked out the room-tone microphone, bring it back. */
export async function restoreRoomToneIfNeeded(): Promise<void> {
  if (mic.wantRoomTone && !mic.audioTrack()) {
    try {
      mic.stopRoomTone();
      await mic.startRoomTone();
    } catch (err) {
      console.warn(err);
    }
  }
}
