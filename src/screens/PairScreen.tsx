import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { closeItem, type SlotItem } from '../data';
import { colors, fonts } from '../theme';
import { formatLongDay } from '../lib/time';
import { EntryCard } from '../ui/EntryCard';
import { Heading, Muted, PillButton } from '../ui/kit';
import { useChain, useEntriesById, useSlots } from '../ui/hooks';
import { NotificationsButton } from '../ui/NotificationsButton';

interface Props {
  onAnswer: (item: SlotItem) => void;
  onConnect: (item: SlotItem) => void;
  onOpenEntry: (id: string) => void;
  onOpenChain: (id: string) => void;
}

/** Today's pair (or chain) and, once a week, the surprise pair. No reason is ever given. */
export function PairScreen(props: Props) {
  const slots = useSlots();
  if (!slots) return <View style={styles.root} />;
  const { daily, surprise } = slots;
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      {surprise ? <Slot item={surprise} {...props} /> : null}
      {daily ? <Slot item={daily} {...props} /> : null}
      {!daily && !surprise ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Today's pair</Text>
          <Heading style={{ fontSize: 24 }}>{formatLongDay()}</Heading>
          <Muted>Nothing waiting right now. Pairs show up on their own, and nothing piles up.</Muted>
          <View style={{ marginTop: 16 }}>
            <NotificationsButton />
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

function Slot({ item, onAnswer, onConnect, onOpenEntry, onOpenChain }: { item: SlotItem } & Props) {
  const chain = useChain(item.chainId ?? '');
  const ids = item.kind === 'pair' ? item.entryIds : chain?.entryIds;
  const entries = useEntriesById(ids);
  const shown = (ids ?? []).map((id) => entries.get(id)).filter((e): e is NonNullable<typeof e> => !!e);
  const surprise = item.slot === 'surprise';
  const isChain = item.kind === 'chain';

  return (
    <View style={styles.slot}>
      <View style={{ gap: 4 }}>
        <Text style={styles.label}>{surprise ? 'Surprise pair' : isChain ? "Today's chain" : "Today's pair"}</Text>
        <Heading style={{ fontSize: 24 }}>
          {surprise ? 'Once a week, at a random moment' : isChain ? (chain?.name ?? formatLongDay(item.availableAt)) : formatLongDay(item.availableAt)}
        </Heading>
      </View>
      {shown.map((e) => (
        <EntryCard key={e.id} entry={e} onPress={isChain ? () => onOpenEntry(e.id) : undefined} />
      ))}
      <View style={styles.buttons}>
        {!surprise ? <PillButton label="Answer" variant="accent" style={styles.flex} onPress={() => onAnswer(item)} /> : null}
        {!isChain ? (
          <PillButton
            label={surprise ? 'Connect them' : 'Connect'}
            variant={surprise ? 'accent' : 'outline'}
            style={[styles.flex, !surprise && { borderColor: colors.accent }]}
            onPress={() => onConnect(item)}
          />
        ) : (
          <PillButton label="Open chain" variant="outline" style={[styles.flex, { borderColor: colors.accent }]} onPress={() => item.chainId && onOpenChain(item.chainId)} />
        )}
        <PillButton label="Let it go" variant="outline" style={styles.flex} onPress={() => void closeItem(item.slot, 'let-go')} />
      </View>
      <Text style={styles.foot}>
        {surprise
          ? 'Skip it and it quietly leaves. Nothing piles up.'
          : 'Always two different types, no reason given. Some days a chain shows up instead.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingTop: 28, paddingHorizontal: 24, paddingBottom: 32, gap: 40 },
  slot: { gap: 14 },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent, letterSpacing: 0.8, textTransform: 'uppercase' },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 4 },
  flex: { flex: 1, paddingHorizontal: 8 },
  foot: { fontFamily: fonts.body, fontSize: 13, color: colors.muted, textAlign: 'center' },
});
