import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme';
import { formatDuration } from '../lib/time';
import { closeStream, openCamera, restoreRoomToneIfNeeded } from '../web/camera';
import { grabThumb } from '../web/images';
import { mic } from '../web/mic';
import { location } from '../web/location';
import { startRecording, type RecordingSession } from '../web/recorder';
import { afterSave } from '../web/afterSave';
import { SheetBar } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { useCaptureTarget } from '../ui/captureTarget';
import { mediaStyle } from './PhotoSheet';

/** Records 720p video with sound. Locking the screen or switching apps saves what was recorded. */
export function VideoSheet({ onClose }: { onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<RecordingSession | null>(null);
  const posterRef = useRef<{ blob: Blob; width: number; height: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const toast = useToast();
  const target = useCaptureTarget();
  const targetRef = useRef(target);
  targetRef.current = target;

  useEffect(() => {
    let alive = true;
    openCamera('video')
      .then(async (s) => {
        if (!alive) return closeStream(s);
        camRef.current = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          await videoRef.current.play().catch(() => undefined);
        }
        void restoreRoomToneIfNeeded();
      })
      .catch((err) => {
        console.error(err);
        setError('The camera is not available. Check Settings > Safari > Camera.');
      });
    return () => {
      alive = false;
      // Leaving mid-recording still saves it.
      if (sessionRef.current) void stop();
      closeStream(camRef.current);
      camRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setElapsed(sessionRef.current?.elapsedMs() ?? 0), 250);
    return () => clearInterval(t);
  }, [recording]);

  const stop = async () => {
    const s = sessionRef.current;
    if (!s) return;
    sessionRef.current = null;
    setRecording(false);
    setBusy(true);
    try {
      const poster = posterRef.current;
      const entry = await s.finish(poster ? { thumb: poster.blob, thumbMeta: { width: poster.width, height: poster.height } } : undefined);
      afterSave(entry);
      toast(entry ? 'Saved' : 'Nothing was recorded');
      if (entry) targetRef.current(entry);
    } catch (err) {
      console.error(err);
      toast('Could not save the video');
    } finally {
      mic.release('video');
      setBusy(false);
      setElapsed(0);
    }
  };

  const start = async () => {
    const cam = camRef.current;
    const v = videoRef.current;
    if (!cam || !v || busy) return;
    setBusy(true);
    try {
      await mic.acquire('video');
      const audio = mic.audioTrack();
      const tracks = [...cam.getVideoTracks(), ...(audio ? [audio] : [])];
      const combined = new MediaStream(tracks);
      posterRef.current = v.videoWidth ? await grabThumb(v) : null;
      sessionRef.current = await startRecording(combined, 'video', { type: 'video', ...location.snapshot() }, () => void stop());
      setRecording(true);
    } catch (err) {
      console.error(err);
      mic.release('video');
      toast('Could not start recording');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <SheetBar
        backLabel={recording ? 'Save and close' : 'Cancel'}
        onBack={async () => {
          if (sessionRef.current) await stop();
          onClose();
        }}
        title="Video"
      />
      <View style={styles.stage}>
        <video ref={videoRef} playsInline muted autoPlay style={mediaStyle} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {recording ? (
          <View style={styles.timer}>
            <View style={styles.dot} />
            <Text style={styles.timerText}>{formatDuration(elapsed)}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={recording ? 'Stop and save' : 'Start recording'}
          onPress={recording ? stop : start}
          disabled={busy || !!error}
          style={[styles.shutter, { opacity: busy ? 0.5 : 1 }]}
        >
          <View style={recording ? styles.stopInner : styles.recInner} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  stage: { flex: 1, marginHorizontal: 12, borderRadius: 16, overflow: 'hidden', backgroundColor: '#0C0B10', justifyContent: 'center' },
  error: { position: 'absolute', left: 24, right: 24, textAlign: 'center', fontFamily: fonts.body, fontSize: 15, color: colors.muted },
  timer: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(20,19,24,0.7)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  timerText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  controls: { height: 120, alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 3, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  recInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.accent },
  stopInner: { width: 28, height: 28, borderRadius: 6, backgroundColor: colors.accent },
});
