import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { TYPE_LABEL, type Entry } from '../types';
import { colors, fonts } from '../theme';
import { formatDuration } from '../lib/time';
import { useMediaUrl } from './hooks';
import { Icon } from './Icon';

export function Waveform({ width = 60, height = 24 }: { width?: number; height?: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 60 24" aria-hidden>
      <Path
        d="M2 12v0M8 7v10M14 3v18M20 9v6M26 5v14M32 10v4M38 6v12M44 2v20M50 8v8M56 11v2"
        stroke={colors.muted}
        strokeWidth={2.5}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function isAudio(e: Entry) {
  return !!e.media && e.media.mime.startsWith('audio/');
}

/** One square in the gallery grid. */
export function Tile({ entry, size, onPress }: { entry: Entry; size: number; onPress: () => void }) {
  const thumbUrl = useMediaUrl(entry.type === 'photo' || entry.type === 'video' ? entry.thumb : undefined);
  const label = TYPE_LABEL[entry.type];
  const pending = entry.transcriptStatus === 'pending';

  let body: React.ReactNode;
  if (entry.type === 'photo') {
    body = thumbUrl ? <Image source={{ uri: thumbUrl }} style={styles.fill} accessibilityLabel="Photo" /> : <View style={[styles.fill, styles.dark]} />;
  } else if (entry.type === 'video') {
    body = (
      <View style={[styles.fill, styles.dark, styles.centered]}>
        {thumbUrl ? <Image source={{ uri: thumbUrl }} style={StyleSheet.absoluteFill} /> : null}
        <View style={styles.playBadge}>
          <Icon name="play" size={22} color={colors.text} />
        </View>
        <Text style={styles.duration}>{formatDuration(entry.media?.durationMs)}</Text>
      </View>
    );
  } else if (isAudio(entry)) {
    body = (
      <View style={[styles.fill, styles.card]}>
        <Text style={styles.label}>{label}</Text>
        <Waveform />
        <Text style={styles.cardDuration}>{formatDuration(entry.media?.durationMs)}</Text>
      </View>
    );
  } else {
    body = (
      <View style={[styles.fill, styles.card]}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.text} numberOfLines={Math.max(2, Math.floor((size - 44) / 16))}>
          {entry.text}
        </Text>
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, open`}
      onPress={onPress}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: 12, overflow: 'hidden', opacity: pressed ? 0.8 : 1 }]}
    >
      {body}
      {pending ? <View style={styles.pendingDot} accessibilityLabel="Transcript pending" /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  dark: { backgroundColor: '#24222A' },
  centered: { alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 10, gap: 6 },
  label: { fontFamily: fonts.semibold, fontSize: 11, color: colors.accent },
  text: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.text },
  cardDuration: { fontFamily: fonts.body, fontSize: 11, color: colors.muted, marginTop: 'auto' },
  playBadge: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(20,19,24,0.55)', alignItems: 'center', justifyContent: 'center', paddingLeft: 3 },
  duration: { position: 'absolute', right: 8, bottom: 6, fontFamily: fonts.body, fontSize: 11, color: colors.text },
  pendingDot: { position: 'absolute', top: 8, right: 8, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.muted },
});
