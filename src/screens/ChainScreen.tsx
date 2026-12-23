import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { isThread, THREAD_SIZE } from '../types';
import { needsName } from '../data';
import { colors, fonts } from '../theme';
import { formatStamp } from '../lib/time';
import { Heading, Muted, PillButton, SheetBar } from '../ui/kit';
import { Dots } from '../ui/Dots';
import { EntryCard } from '../ui/EntryCard';
import { AudioPlayer } from '../ui/AudioButton';
import { useChain, useEntriesById } from '../ui/hooks';

/** A chain or thread: its entries in the order they were connected, and the notes about them. */
export function ChainScreen({ id, onBack, onOpenEntry, onName, onAdd }: { id: string; onBack: () => void; onOpenEntry: (id: string) => void; onName: () => void; onAdd: () => void }) {
  const chain = useChain(id);
  const entries = useEntriesById(chain?.entryIds);
  if (!chain) return <View style={{ flex: 1 }}><SheetBar backLabel="Threads" onBack={onBack} /></View>;
  const thread = isThread(chain);

  return (
    <View style={{ flex: 1 }}>
      <SheetBar backLabel="Threads" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={{ gap: 6 }}>
          <Heading>{chain.name ?? (thread ? 'A thread without a name' : 'A chain, still growing')}</Heading>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Dots count={chain.entryIds.length} />
            <Muted style={{ fontSize: 13 }}>
              {thread ? `${chain.entryIds.length} entries` : `${chain.entryIds.length} of ${THREAD_SIZE}`}
            </Muted>
          </View>
        </View>
        <View style={styles.actions}>
          {needsName(chain) ? <PillButton label="Name this thread" variant="accent" height={44} onPress={onName} /> : null}
          {chain.name ? <PillButton label="Rename" variant="outline" height={44} onPress={onName} /> : null}
          <PillButton label="Add entries" variant="outline" height={44} onPress={onAdd} />
        </View>
        {chain.entryIds.map((eid) => {
          const e = entries.get(eid);
          return e ? <EntryCard key={eid} entry={e} onPress={() => onOpenEntry(eid)} /> : null;
        })}
        {chain.notes.length > 0 ? (
          <View style={{ gap: 10 }}>
            <Text style={styles.section}>Your notes</Text>
            {chain.notes.map((n) => (
              <View key={n.id} style={styles.note}>
                <Text style={styles.noteMeta}>{formatStamp(n.createdAt)}</Text>
                {n.text !== undefined ? <Text style={styles.noteText}>{n.text}</Text> : null}
                {n.media ? <AudioPlayer media={n.media} /> : null}
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 24, paddingBottom: 40, paddingTop: 8, gap: 14 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  section: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted, letterSpacing: 0.8, textTransform: 'uppercase', paddingTop: 8 },
  note: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  noteMeta: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  noteText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text },
});
