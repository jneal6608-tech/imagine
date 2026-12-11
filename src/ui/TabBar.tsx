import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, TAB_BAR_HEIGHT } from '../theme';

export type Tab = 'capture' | 'pair' | 'gallery' | 'threads';
const TABS: { id: Tab; label: string }[] = [
  { id: 'capture', label: 'Capture' },
  { id: 'pair', label: 'Pair' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'threads', label: 'Threads' },
];

export function TabBar({ tab, onChange, bottomInset }: { tab: Tab; onChange: (t: Tab) => void; bottomInset: number }) {
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { height: TAB_BAR_HEIGHT + bottomInset, paddingBottom: bottomInset }]}>
      {TABS.map((t) => {
        const active = t.id === tab;
        return (
          <Pressable
            key={t.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(t.id)}
            style={styles.tab}
          >
            <Text style={[styles.label, active && styles.active]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  label: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  active: { color: colors.accent, fontFamily: fonts.semibold },
});
