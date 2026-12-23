import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { isThread, THREAD_SIZE } from '../types';
import { needsName } from '../data';
import { colors, fonts } from '../theme';
import { formatShortDate } from '../lib/time';
import { Heading, Muted, PillButton } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { Dots } from '../ui/Dots';
import { useChains, useEntries } from '../ui/hooks';
import { typeFlow, typeSet } from '../ui/chainLabel';

interface Props {
  onEverything: () => void;
  onOpenChain: (id: string) => void;
  onName: (id: string) => void;
}

export function ThreadsScreen({ onEverything, onOpenChain, onName }: Props) {
  const entries = useEntries();
  const chains = useChains() ?? [];
  const map = new Map((entries ?? []).map((e) => [e.id, e]));
  const count = entries?.length ?? 0;
  const first = entries && entries.length > 0 ? entries[entries.length - 1] : null;
  const threads = chains.filter((c) => isThread(c) && c.name);
  const growing = chains.filter((c) => !(isThread(c) && c.name));

  return (
    <ScrollView contentContainerStyle={styles.root}>
      <View style={{ gap: 4 }}>
        <Heading>Your threads</Heading>
        <Muted>Big, mixed bodies of work. {THREAD_SIZE} entries or more, named by you.</Muted>
      </View>

      {threads.length > 0 ? (
        <View style={{ gap: 10 }}>
          {threads.map((c) => (
            <Pressable key={c.id} accessibilityRole="button" onPress={() => onOpenChain(c.id)} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.threadName} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text style={styles.muted13}>{c.entryIds.length} entries</Text>
              </View>
              <Text style={styles.muted13}>{typeSet(c, map)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {growing.length > 0 ? (
        <View style={{ gap: 10 }}>
          <Text style={styles.section}>Chains, still growing</Text>
          {growing.map((c) => {
            const ask = needsName(c);
            return (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                onPress={() => onOpenChain(c.id)}
                style={[styles.card, { gap: 10 }, ask && { borderColor: colors.accent }]}
              >
                <Text style={styles.flow}>{c.name ? `${c.name} · ` : ''}{typeFlow(c, map)}</Text>
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Dots count={c.entryIds.length} />
                    {!ask ? <Text style={styles.muted13}>{Math.min(c.entryIds.length, THREAD_SIZE)} of {THREAD_SIZE}</Text> : null}
                  </View>
                  {ask ? <PillButton label="Name this thread" variant="accent" height={44} onPress={() => onName(c.id)} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Pressable accessibilityRole="button" onPress={onEverything} style={styles.everything}>
        <View style={{ gap: 4, flexShrink: 1 }}>
          <Text style={styles.title}>Everything, in order</Text>
          <Text style={styles.muted13}>
            {count} {count === 1 ? 'entry' : 'entries'}
            {first ? ` since ${formatShortDate(first.createdAt)}` : ''} · untouched
          </Text>
        </View>
        <Icon name="chevronRight" size={20} color={colors.accent} strokeWidth={2} />
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { paddingTop: 28, paddingHorizontal: 24, paddingBottom: 32, gap: 16 },
  card: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  threadName: { fontFamily: fonts.semibold, fontSize: 17, color: colors.text, flexShrink: 1 },
  muted13: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  section: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted, letterSpacing: 0.8, textTransform: 'uppercase' },
  flow: { fontFamily: fonts.body, fontSize: 14, color: colors.text },
  everything: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  title: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
});
