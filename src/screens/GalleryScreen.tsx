import { useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ENTRY_TYPES, TYPE_PLURAL, type EntryType } from '../types';
import { colors, fonts } from '../theme';
import { Chip, Heading } from '../ui/kit';
import { useEntries } from '../ui/hooks';
import { Tile } from '../ui/Tile';
import { ModelStatus } from '../ui/ModelStatus';

const GAP = 8;
const PAD = 24;

export function GalleryScreen({ onOpen }: { onOpen: (id: string) => void }) {
  const entries = useEntries();
  const [filter, setFilter] = useState<EntryType | 'all'>('all');
  const [width, setWidth] = useState(0);
  const shown = useMemo(() => (entries ?? []).filter((e) => filter === 'all' || e.type === filter), [entries, filter]);
  const size = width > 0 ? Math.floor((width - PAD * 2 - GAP * 2) / 3) : 0;
  const pendingTranscripts = (entries ?? []).filter((e) => e.transcriptStatus === 'pending').length;

  return (
    <View style={styles.root} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={styles.head}>
        <Heading>Gallery</Heading>
        <Text style={styles.count}>
          {entries ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` : ''}
        </Text>
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
          {ENTRY_TYPES.map((t) => (
            <Chip key={t} label={TYPE_PLURAL[t]} selected={filter === t} onPress={() => setFilter(t)} />
          ))}
        </ScrollView>
      </View>
      {size > 0 ? (
        <FlatList
          key="grid"
          data={shown}
          keyExtractor={(e) => e.id}
          numColumns={3}
          columnWrapperStyle={{ gap: GAP }}
          contentContainerStyle={styles.grid}
          renderItem={({ item }) => <Tile entry={item} size={size} onPress={() => onOpen(item.id)} />}
          ListEmptyComponent={
            entries ? <Text style={styles.empty}>{filter === 'all' ? 'Nothing yet. Everything you capture shows up here.' : 'None of these yet.'}</Text> : undefined
          }
          ListFooterComponent={
            pendingTranscripts > 0 ? (
              <View style={{ gap: 4, paddingTop: 16 }}>
                <Text style={styles.footer}>
                  {pendingTranscripts} transcript{pendingTranscripts === 1 ? '' : 's'} pending
                </Text>
                <ModelStatus center />
              </View>
            ) : undefined
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 28, gap: 16 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: PAD },
  count: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  chips: { gap: 8, paddingHorizontal: PAD },
  grid: { paddingHorizontal: PAD, gap: GAP, paddingBottom: 24 },
  empty: { fontFamily: fonts.body, fontSize: 15, color: colors.muted, paddingTop: 24 },
  footer: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, textAlign: 'center' },
});
