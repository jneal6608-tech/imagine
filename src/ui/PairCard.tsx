import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme';
import { Icon } from './Icon';
import { useSlots } from './hooks';

/** "Today's pair is waiting" on the Capture screen, only while something is waiting. */
export function PairCard({ onOpen }: { onOpen: () => void }) {
  const slots = useSlots();
  if (!slots || (!slots.daily && !slots.surprise)) return null;
  const title = slots.surprise
    ? 'Two thoughts found their way back to you'
    : slots.daily?.kind === 'chain'
      ? "Today's chain is waiting"
      : "Today's pair is waiting";
  const sub = slots.surprise ? 'A surprise pair, today only' : slots.daily?.kind === 'chain' ? 'A chain you made, back again' : 'Two old thoughts, side by side';
  return (
    <Pressable accessibilityRole="link" onPress={onOpen} style={styles.card}>
      <View style={{ gap: 4, flexShrink: 1 }}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      <Icon name="chevronRight" size={20} color={colors.accent} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, paddingHorizontal: 18, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, marginBottom: 4 },
  title: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  sub: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
});
