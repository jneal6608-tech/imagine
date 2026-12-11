import { useMemo } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { TYPE_LABEL, type Entry } from '../types';
import { colors, fonts } from '../theme';
import { dayKey, formatClock, formatDay, formatDuration } from '../lib/time';
import { SheetBar } from '../ui/kit';
import { useEntries } from '../ui/hooks';

function summary(e: Entry): string {
  if (e.text !== undefined) return e.text;
  if (e.type === 'photo') return 'Photo';
  return formatDuration(e.media?.durationMs);
}

/** Every entry, oldest first, grouped by day. */
export function EverythingScreen({ onBack, onOpen }: { onBack: () => void; onOpen: (id: string) => void }) {
  const entries = useEntries();
  const sections = useMemo(() => {
    const out: { title: string; key: string; data: Entry[] }[] = [];
    for (const e of [...(entries ?? [])].reverse()) {
      const k = dayKey(e.createdAt);
      const last = out[out.length - 1];
      if (last && last.key === k) last.data.push(e);
      else out.push({ key: k, title: formatDay(e.createdAt), data: [e] });
    }
    return out;
  }, [entries]);

  return (
    <View style={{ flex: 1 }}>
      <SheetBar backLabel="Threads" onBack={onBack} title="Everything, in order" />
      <SectionList
        sections={sections}
        keyExtractor={(e) => e.id}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => <Text style={styles.day}>{section.title}</Text>}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" onPress={() => onOpen(item.id)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
            <Text style={styles.time}>{formatClock(item.createdAt)}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.type}>{TYPE_LABEL[item.type]}</Text>
              <Text style={styles.summary} numberOfLines={2}>
                {summary(item)}
              </Text>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={entries ? <Text style={styles.empty}>Nothing yet.</Text> : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 24, paddingBottom: 40 },
  day: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted, letterSpacing: 0.8, textTransform: 'uppercase', paddingTop: 20, paddingBottom: 8 },
  row: { flexDirection: 'row', gap: 14, paddingVertical: 12, minHeight: 44, borderBottomWidth: 1, borderBottomColor: colors.border },
  time: { fontFamily: fonts.body, fontSize: 13, color: colors.muted, width: 64, paddingTop: 1 },
  type: { fontFamily: fonts.semibold, fontSize: 11, color: colors.accent },
  summary: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.text },
  empty: { fontFamily: fonts.body, fontSize: 15, color: colors.muted, paddingTop: 24 },
});
