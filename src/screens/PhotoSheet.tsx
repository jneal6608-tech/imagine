import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme';
import { createEntry, getRoomToneOn } from '../data';
import { closeStream, openCamera, restoreRoomToneIfNeeded } from '../web/camera';
import { grabFrame, thumbFromImage } from '../web/images';
import { mic } from '../web/mic';
import { location } from '../web/location';
import { afterSave } from '../web/afterSave';
import { PillButton, SheetBar } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { useCaptureTarget } from '../ui/captureTarget';

export function PhotoSheet({ onClose }: { onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shot, setShot] = useState<{ blob: Blob; url: string; width: number; height: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const target = useCaptureTarget();

  useEffect(() => {
    let alive = true;
    openCamera('photo')
      .then(async (s) => {
        if (!alive) return closeStream(s);
        streamRef.current = s;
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
      closeStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  useEffect(() => () => {
    if (shot) URL.revokeObjectURL(shot.url);
  }, [shot]);

  const take = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const frame = await grabFrame(v);
    setShot({ ...frame, url: URL.createObjectURL(frame.blob) });
  };

  const save = async () => {
    if (!shot || saving) return;
    setSaving(true);
    try {
      const roomTone = (await getRoomToneOn()) ? mic.snapshotRoomTone() : null;
      const thumb = await thumbFromImage(shot.blob);
      const entry = await createEntry({
        type: 'photo',
        media: shot.blob,
        mediaMeta: { width: shot.width, height: shot.height },
        thumb: thumb.blob,
        thumbMeta: { width: thumb.width, height: thumb.height },
        roomTone: roomTone ?? undefined,
        roomToneMs: roomTone ? Math.round(mic.roomToneSeconds * 1000) : undefined,
        ...location.snapshot(),
      });
      afterSave(entry);
      toast('Saved');
      onClose();
      target(entry);
    } catch (err) {
      console.error(err);
      toast('Could not save the photo');
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <SheetBar backLabel="Cancel" onBack={onClose} title="Photo" />
      <View style={styles.stage}>
        <video ref={videoRef} playsInline muted autoPlay style={{ ...mediaStyle, display: shot ? 'none' : 'block' }} />
        {shot ? <img src={shot.url} alt="The photo you just took" style={mediaStyle} /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <View style={styles.controls}>
        {shot ? (
          <>
            <PillButton label="Retake" variant="card" onPress={() => setShot(null)} />
            <PillButton label="Save" variant="accent" onPress={save} disabled={saving} />
          </>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Take photo" onPress={take} style={styles.shutter}>
            <View style={styles.shutterInner} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

export const mediaStyle: React.CSSProperties = {
  width: '100%',
  height: '100%',
  objectFit: 'contain',
  background: '#0C0B10',
  borderRadius: 16,
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  stage: { flex: 1, marginHorizontal: 12, borderRadius: 16, overflow: 'hidden', backgroundColor: '#0C0B10', justifyContent: 'center' },
  error: { position: 'absolute', left: 24, right: 24, textAlign: 'center', fontFamily: fonts.body, fontSize: 15, color: colors.muted },
  controls: { height: 120, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 3, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.accent },
});
