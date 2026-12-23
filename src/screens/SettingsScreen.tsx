import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme';
import { Heading, SheetBar } from '../ui/kit';
import { NotificationsButton } from '../ui/NotificationsButton';

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  return (
    <View style={{ flex: 1 }}>
      <SheetBar backLabel="Capture" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Heading>Settings</Heading>
        <Section title="Pair notifications">
          <NotificationsButton />
        </Section>
      </ScrollView>
    </View>
  );
}

export const settingsStyles = StyleSheet.create({
  body: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted },
});

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 24, paddingBottom: 48, gap: 24 },
  section: { gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 16 },
  sectionTitle: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted, letterSpacing: 0.8, textTransform: 'uppercase' },
});
