import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MediaRef } from '../types';
import { colors, fonts } from '../theme';
import { formatDuration } from '../lib/time';
import { useMediaUrl } from './hooks';
import { Icon } from './Icon';

const BARS = [10, 22, 16, 28, 12, 20, 26, 8, 18, 24, 14, 22, 10, 16, 6];

function usePlayer(url: string | null) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  useEffect(
    () => () => {
      audio.current?.pause();
      audio.current = null;
    },
    [url],
  );
  const toggle = () => {
    if (!url) return;
    if (!audio.current) {
      const a = new Audio(url);
      a.onended = () => {
        setPlaying(false);
        setProgress(0);
      };
      a.onpause = () => setPlaying(false);
      a.ontimeupdate = () => setProgress(a.duration ? a.currentTime / a.duration : 0);
      audio.current = a;
    }
    if (playing) audio.current.pause();
    else void audio.current.play().then(() => setPlaying(true));
  };
  return { playing, progress, toggle };
}

/** Play button + bars + duration, as on the Pair screen. */
export function AudioPlayer({ media, url: directUrl }: { media: MediaRef; url?: string }) {
  const stored = useMediaUrl(directUrl ? undefined : media);
  const url = directUrl ?? stored;
  const { playing, progress, toggle } = usePlayer(url);
  const lit = Math.round(progress * BARS.length);
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play voice note'} onPress={toggle} style={styles.play}>
        <Icon name={playing ? 'pause' : 'play'} size={18} color={colors.onAccent} />
      </Pressable>
      <View style={styles.bars} aria-hidden>
        {BARS.map((h, i) => (
          <View key={i} style={[styles.bar, { height: h, backgroundColor: i < lit ? colors.accent : '#6E6A78' }]} />
        ))}
      </View>
      <Text style={styles.dur}>{formatDuration(media.durationMs)}</Text>
    </View>
  );
}

/** "Hear the moment · 0:05" */
export function RoomToneButton({ media, overlay }: { media: MediaRef; overlay?: boolean }) {
  const url = useMediaUrl(media);
  const { playing, toggle } = usePlayer(url);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={toggle}
      style={[styles.tone, overlay ? styles.toneOverlay : styles.toneCard]}
    >
      <Icon name="wave" size={16} color={colors.accent} strokeWidth={2} />
      <Text style={styles.toneText}>{playing ? 'Stop' : `Hear the moment · ${formatDuration(media.durationMs)}`}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  play: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingLeft: 2 },
  bars: { flex: 1, height: 32, flexDirection: 'row', alignItems: 'center', gap: 3 },
  bar: { width: 3, borderRadius: 2 },
  dur: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  tone: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  toneOverlay: { position: 'absolute', right: 10, bottom: 10, backgroundColor: 'rgba(20,19,24,0.85)' },
  toneCard: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  toneText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
});
