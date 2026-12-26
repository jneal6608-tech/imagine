import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme';
import { formatDuration } from '../lib/time';
import { mic } from '../web/mic';
import { Icon } from './Icon';
import { AudioPlayer } from './AudioButton';

export interface SpokenNote {
  blob: Blob;
  durationMs: number;
  url: string;
}

const TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];

/** Hold to say a short note (for Connect). Kept in memory until the connection is saved. */
export function NoteRecorder({ note, onChange }: { note: SpokenNote | null; onChange: (n: SpokenNote | null) => void }) {
  const rec = useRef<{ mr: MediaRecorder; chunks: Blob[]; start: number } | null>(null);
  const [recording, setRecording] = useState(false);

  const start = async () => {
    try {
      const stream = await mic.acquire('voice');
      const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const r = { mr, chunks: [] as Blob[], start: Date.now() };
      mr.ondataavailable = (e) => e.data.size && r.chunks.push(e.data);
      mr.onstop = () => {
        mic.release('voice');
        const blob = new Blob(r.chunks, { type: (mr.mimeType || mimeType || 'audio/mp4').split(';')[0] });
        if (blob.size > 0) onChange({ blob, durationMs: Date.now() - r.start, url: URL.createObjectURL(blob) });
      };
      mr.start(1000);
      rec.current = r;
      setRecording(true);
    } catch (err) {
      console.error(err);
      mic.release('voice');
    }
  };
  const stop = () => {
    rec.current?.mr.state !== 'inactive' && rec.current?.mr.stop();
    rec.current = null;
    setRecording(false);
  };

  if (note) {
    return (
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <AudioPlayer media={{ id: note.url, mime: note.blob.type, size: note.blob.size, backend: 'idb', durationMs: note.durationMs }} url={note.url} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Remove spoken note" onPress={() => onChange(null)} style={styles.small}>
          <Icon name="close" size={18} color={colors.muted} />
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Hold to say it"
      onPressIn={start}
      onPressOut={stop}
      style={[styles.mic, recording && { backgroundColor: colors.accent }]}
    >
      <Icon name="mic" size={18} color={recording ? colors.onAccent : colors.text} />
      <Text style={[styles.micText, recording && { color: colors.onAccent }]}>{recording ? 'Release to keep it' : 'Hold to say it'}</Text>
    </Pressable>
  );
}

export function noteDuration(n: SpokenNote | null) {
  return n ? formatDuration(n.durationMs) : '';
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  small: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  mic: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
  micText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
});
