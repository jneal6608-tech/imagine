import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme';
import { formatShortDate } from '../lib/time';
import { Heading, Muted } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { useEntries } from '../ui/hooks';

export function ThreadsScreen({ onEverything }: { onEverything: () => void }) {
  const entries = useEntries();
  const count = entries?.length ?? 0;
  const first = entries && entries.length > 0 ? entries[entries.length - 1] : null;

  return (
    <View style={styles.root}>
      <View style={{ gap: 4 }}>
        <Heading>Your threads</Heading>
        <Muted>Big, mixed bodies of work. 5 entries or more, named by you.</Muted>
      </View>

      <Pressable accessibilityRole="button" onPress={onEverything} style={styles.everything}>
        <View style={{ gap: 4, flexShrink: 1 }}>
          <Text style={styles.title}>Everything, in order</Text>
          <Text style={styles.sub}>
            {count} {count === 1 ? 'entry' : 'entries'}
            {first ? ` since ${formatShortDate(first.createdAt)}` : ''} · untouched
          </Text>
        </View>
        <Icon name="chevronRight" size={20} color={colors.accent} strokeWidth={2} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 28, paddingHorizontal: 24, gap: 16 },
  everything: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 12,
  },
  title: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  sub: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
});
