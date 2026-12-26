import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { playableMedia, TYPE_LABEL, type Entry } from '../types';
import { downloadFile } from '../web/drive';
import { getDriveToken, startGoogleSignIn } from '../web/googleAuth';
import { getOpener } from '../web/encryption';
import { colors, fonts } from '../theme';
import { formatDuration, formatStamp } from '../lib/time';
import { MOTION_LABEL } from '../lib/motion';
import { removeRoomTone, requestRetranscribe } from '../data';
import { transcriber } from '../web/transcriber';
import { ModelStatus } from '../ui/ModelStatus';
import { Icon } from '../ui/Icon';
import { PillButton, SheetBar } from '../ui/kit';
import { useEntry, useMediaUrl } from '../ui/hooks';
import { useToast } from '../ui/Toast';

/** One entry, exactly as captured. */
export function EntryScreen({ id, backLabel, onBack }: { id: string; backLabel: string; onBack: () => void }) {
  const entry = useEntry(id);
  return (
    <View style={styles.root}>
      <SheetBar backLabel={backLabel} onBack={onBack} />
      {entry === undefined ? null : entry === null ? (
        <Text style={[styles.meta, { padding: 24 }]}>This entry could not be found.</Text>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <EntryBody entry={entry} />
        </ScrollView>
      )}
    </View>
  );
}

export function EntryMeta({ entry }: { entry: Entry }) {
  const where = [entry.motion ? MOTION_LABEL[entry.motion] : null, entry.place ?? (entry.location ? 'Place not looked up yet' : null)]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.type}>{TYPE_LABEL[entry.type]}</Text>
      <Text style={styles.stamp}>{formatStamp(entry.createdAt)}</Text>
      {where ? (
        <View style={styles.whereRow}>
          <Icon name="pin" size={12} color={colors.muted} strokeWidth={2} />
          <Text style={styles.meta}>{where}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function EntryBody({ entry }: { entry: Entry }) {
  const mediaUrl = useMediaUrl(playableMedia(entry));
  const posterUrl = useMediaUrl(entry.type === 'video' ? entry.thumb : undefined);
  const isAudio = !!entry.media && entry.media.mime.startsWith('audio/');
  const [fullUrl, setFullUrl] = useState<string | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);
  const toast = useToast();
  useEffect(() => () => void (fullUrl && URL.revokeObjectURL(fullUrl)), [fullUrl]);

  const getFull = async () => {
    const ref = entry.driveIds?.media;
    if (!ref) return;
    if (!(await getDriveToken())) return void startGoogleSignIn();
    setLoadingFull(true);
    try {
      let blob = await downloadFile(ref.fileId);
      if (ref.encrypted) {
        const open = await getOpener();
        if (!open) throw new Error('Unlock your backup in Settings first');
        blob = await open(blob, entry.media?.mime ?? 'video/mp4');
      }
      // Kept in memory only while this screen is open, so it doesn't fill the phone again.
      setFullUrl(URL.createObjectURL(new Blob([blob], { type: entry.media?.mime ?? 'video/mp4' })));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not get the original');
    } finally {
      setLoadingFull(false);
    }
  };

  return (
    <View style={{ gap: 20 }}>
      <EntryMeta entry={entry} />

      {entry.text !== undefined ? (
        <Text selectable style={styles.text}>
          {entry.text}
        </Text>
      ) : null}

      {entry.type === 'photo' && mediaUrl ? (
        <img
          src={mediaUrl}
          alt="Photo"
          style={{ width: '100%', borderRadius: 16, display: 'block', aspectRatio: entry.media?.width && entry.media.height ? `${entry.media.width} / ${entry.media.height}` : undefined }}
        />
      ) : null}

      {entry.type === 'video' && (fullUrl ?? mediaUrl) ? (
        <video src={fullUrl ?? mediaUrl ?? undefined} poster={posterUrl ?? undefined} controls playsInline preload="metadata" style={{ width: '100%', borderRadius: 16, background: '#0C0B10', display: 'block' }} />
      ) : null}

      {entry.offloaded && !fullUrl ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.meta}>Playing a small copy. The full-quality original is safe in your Google Drive.</Text>
          <PillButton label={loadingFull ? 'Getting it from Drive…' : 'Full quality'} variant="outline" height={44} disabled={loadingFull} onPress={getFull} />
        </View>
      ) : null}

      {isAudio && mediaUrl ? (
        <View style={{ gap: 6 }}>
          <audio src={mediaUrl} controls preload="metadata" style={{ width: '100%' }} />
          <Text style={styles.meta}>{formatDuration(entry.media?.durationMs)}</Text>
        </View>
      ) : null}

      {entry.transcriptStatus ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Transcript</Text>
          {entry.transcript !== undefined ? (
            <Text selectable style={styles.transcript}>
              {entry.transcript}
            </Text>
          ) : null}
          {entry.transcriptStatus === 'pending' ? (
            <>
              <Text style={styles.meta}>Transcript pending</Text>
              <ModelStatus />
            </>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                await requestRetranscribe(entry.id);
                void transcriber.run();
              }}
              style={styles.removeBtn}
            >
              <Text style={styles.removeText}>Re-transcribe</Text>
            </Pressable>
          )}
        </View>
      ) : null}

      {entry.roomTone ? <RoomTone entry={entry} /> : null}
      {entry.recovered ? <Text style={styles.meta}>Saved after the recording was interrupted.</Text> : null}
    </View>
  );
}

function RoomTone({ entry }: { entry: Entry }) {
  const url = useMediaUrl(entry.roomTone);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(
    () => () => {
      audio.current?.pause();
    },
    [],
  );

  const toggle = () => {
    if (!url) return;
    if (!audio.current) {
      audio.current = new Audio(url);
      audio.current.onended = () => setPlaying(false);
      audio.current.onpause = () => setPlaying(false);
    }
    if (playing) {
      audio.current.pause();
      audio.current.currentTime = 0;
    } else {
      void audio.current.play().then(() => setPlaying(true));
    }
  };

  const remove = async () => {
    if (!window.confirm('Remove the room tone from this entry? The rest of the entry stays.')) return;
    audio.current?.pause();
    await removeRoomTone(entry.id);
  };

  return (
    <View style={{ gap: 8, alignItems: 'flex-start' }}>
      <PillButton label={playing ? 'Stop' : 'Hear the moment'} icon="wave" onPress={toggle} />
      <Pressable accessibilityRole="button" onPress={remove} style={styles.removeBtn}>
        <Text style={styles.removeText}>Remove room tone</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingHorizontal: 24, paddingBottom: 48, paddingTop: 8 },
  type: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent },
  stamp: { fontFamily: fonts.heading, fontSize: 22, color: colors.text },
  whereRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  text: { fontFamily: fonts.body, fontSize: 18, lineHeight: 27, color: colors.text },
  card: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 },
  cardLabel: { fontFamily: fonts.semibold, fontSize: 12, color: colors.muted, letterSpacing: 0.7, textTransform: 'uppercase' },
  transcript: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: colors.text },
  removeBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  removeText: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted, textDecorationLine: 'underline' },
});
