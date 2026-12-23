import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TYPE_LABEL } from '../types';
import type { SlotItem } from '../data';
import { colors, fonts } from '../theme';
import { CaptureScreen, type CaptureAction } from './CaptureScreen';
import { Icon } from '../ui/Icon';
import { entryLine } from '../ui/EntryCard';
import { useChain, useEntriesById } from '../ui/hooks';

/** Looks exactly like Capture, but saves become an answer to the pair. */
export function AnswerScreen({ item, onBack, onAction }: { item: SlotItem; onBack: () => void; onAction: (a: CaptureAction) => void }) {
  const chain = useChain(item.chainId ?? '');
  const ids = item.kind === 'pair' ? item.entryIds : chain?.entryIds;
  const entries = useEntriesById(ids);
  const shown = (ids ?? []).map((id) => entries.get(id)).filter((e): e is NonNullable<typeof e> => !!e);

  return (
    <CaptureScreen
      heading={item.kind === 'chain' ? 'Answer the chain' : 'Answer the pair'}
      saveAsLabel="Or answer with"
      onAction={onAction}
      headerLeft={
        <Pressable accessibilityRole="link" onPress={onBack} style={styles.back}>
          <Icon name="chevronLeft" size={18} color={colors.muted} strokeWidth={2} />
          <Text style={styles.backText}>{item.kind === 'chain' ? 'Back to the chain' : 'Back to the pair'}</Text>
        </Pressable>
      }
      bottom={
        <Pressable accessibilityRole="link" accessibilityLabel="Back to the pair" onPress={onBack} style={styles.card}>
          <Text style={styles.cardLabel}>Answering</Text>
          {shown.slice(-3).map((e) => (
            <Text key={e.id} style={styles.cardLine} numberOfLines={1}>
              <Text style={{ color: colors.muted }}>{TYPE_LABEL[e.type]} · </Text>
              {entryLine(e, 40)}
            </Text>
          ))}
        </Pressable>
      }
    />
  );
}

const styles = StyleSheet.create({
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -12 },
  backText: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  card: { gap: 8, padding: 14, paddingHorizontal: 16, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, marginBottom: 8 },
  cardLabel: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  cardLine: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.text },
});
