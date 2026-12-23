import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { addToChain } from '../data';
import type { Chain } from '../types';
import { colors, fonts } from '../theme';
import { PillButton, SheetBar } from '../ui/kit';
import { useChain, useEntries } from '../ui/hooks';
import { Tile } from '../ui/Tile';

const GAP = 8;
const PAD = 24;

/** Pick entries from everything to grow a chain or thread. */
export function AddEntriesScreen({ chainId, onBack, onDone }: { chainId: string; onBack: () => void; onDone: (c: Chain) => void }) {
  const chain = useChain(chainId);
  const entries = useEntries();
  const [picked, setPicked] = useState<string[]>([]);
  const [width, setWidth] = useState(0);
  const size = width > 0 ? Math.floor((width - PAD * 2 - GAP * 2) / 3) : 0;
  const choices = useMemo(() => (entries ?? []).filter((e) => !chain?.entryIds.includes(e.id)), [entries, chain]);

  const save = async () => {
    if (picked.length === 0) return;
    onDone(await addToChain(chainId, picked));
  };

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <SheetBar
        backLabel="Cancel"
        onBack={onBack}
        title="Add entries"
        right={<PillButton label={picked.length ? `Add ${picked.length}` : 'Add'} variant="accent" height={44} disabled={!picked.length} onPress={save} />}
      />
      {size > 0 ? (
        <FlatList
          data={choices}
          keyExtractor={(e) => e.id}
          numColumns={3}
          columnWrapperStyle={{ gap: GAP }}
          contentContainerStyle={{ paddingHorizontal: PAD, gap: GAP, paddingBottom: 24 }}
          ListEmptyComponent={<Text style={styles.empty}>Everything is already in this chain.</Text>}
          renderItem={({ item }) => {
            const on = picked.includes(item.id);
            return (
              <View>
                <Tile entry={item} size={size} onPress={() => setPicked(on ? picked.filter((x) => x !== item.id) : [...picked, item.id])} />
                {on ? (
                  <Pressable pointerEvents="none" style={[styles.check, { width: size, height: size }]}>
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{picked.indexOf(item.id) + 1}</Text>
                    </View>
                  </Pressable>
                ) : null}
              </View>
            );
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { fontFamily: fonts.body, fontSize: 15, color: colors.muted, paddingTop: 24 },
  check: { position: 'absolute', top: 0, left: 0, borderRadius: 12, borderWidth: 2, borderColor: colors.accent, alignItems: 'flex-end', padding: 6 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.onAccent },
});
