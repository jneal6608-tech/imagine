import { Pressable, StyleSheet, Text, View } from 'react-native';
import { playableMedia, TYPE_LABEL, type Entry } from '../types';
import { colors, fonts } from '../theme';
import { formatClock, formatShortDate } from '../lib/time';
import { MOTION_LABEL } from '../lib/motion';
import { useMediaUrl } from './hooks';
import { AudioPlayer, RoomToneButton } from './AudioButton';

export function cardMeta(e: Entry): string {
  return [formatShortDate(e.createdAt), formatClock(e.createdAt), e.motion ? MOTION_LABEL[e.motion] : null, e.place ?? null].filter(Boolean).join(' · ');
}

/** Short one-line version of an entry for "Answering" and Connect cards. */
export function entryLine(e: Entry, max = 60): string {
  const words = e.text ?? (e.transcriptStatus === 'done' ? e.transcript?.trim() : undefined);
  if (words) return `"${words.length > max ? words.slice(0, max).trimEnd() + '…' : words}"`;
  if (e.type === 'photo') return 'Photo';
  if (e.type === 'video') return 'Video';
  return e.transcriptStatus === 'pending' ? 'Voice note (transcript pending)' : 'Voice note';
}

/** An entry shown in full, as on the Pair screen. */
export function EntryCard({ entry, onPress }: { entry: Entry; onPress?: () => void }) {
  const mediaUrl = useMediaUrl(entry.type === 'photo' || entry.type === 'video' ? playableMedia(entry) : undefined);
  const posterUrl = useMediaUrl(entry.type === 'video' ? entry.thumb : undefined);
  const isAudio = !!entry.media && entry.media.mime.startsWith('audio/');
  const words = entry.text ?? (entry.transcriptStatus === 'done' ? entry.transcript : undefined);

  const body = (
    <>
      <View style={styles.head}>
        <Text style={styles.headText}>{TYPE_LABEL[entry.type]}</Text>
        <Text style={[styles.headText, { flexShrink: 1, textAlign: 'right' }]} numberOfLines={1}>
          {cardMeta(entry)}
        </Text>
      </View>
      {isAudio && entry.media ? <AudioPlayer media={entry.media} /> : null}
      {entry.type === 'photo' ? (
        <View style={styles.photo}>
          {mediaUrl ? <img src={mediaUrl} alt="Photo" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : null}
          {entry.roomTone ? <RoomToneButton media={entry.roomTone} overlay /> : null}
        </View>
      ) : null}
      {entry.type === 'video' && mediaUrl ? (
        <video src={mediaUrl} poster={posterUrl ?? undefined} controls playsInline preload="metadata" style={{ width: '100%', maxHeight: 260, borderRadius: 12, background: '#0C0B10', display: 'block' }} />
      ) : null}
      {words !== undefined ? <Text style={styles.words}>"{words}"</Text> : null}
      {entry.transcriptStatus === 'pending' ? <Text style={styles.pending}>Transcript pending</Text> : null}
      {entry.roomTone && entry.type !== 'photo' ? <RoomToneButton media={entry.roomTone} /> : null}
    </>
  );

  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.card}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.card}>{body}</View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 16, gap: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  headText: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  photo: { height: 170, borderRadius: 12, overflow: 'hidden', backgroundColor: '#0C0B10' },
  words: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: colors.text },
  pending: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
});
