import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { nameChain } from '../data';
import { colors, fonts } from '../theme';
import { Heading, PillButton, SheetBar } from '../ui/kit';
import { useChain } from '../ui/hooks';

/** "Name this thread". The name is always the user's own. Nothing is suggested. */
export function NameSheet({ chainId, onClose }: { chainId: string; onClose: () => void }) {
  const chain = useChain(chainId);
  const [name, setName] = useState<string | null>(null);
  const value = name ?? chain?.name ?? '';
  const save = async () => {
    await nameChain(chainId, value);
    onClose();
  };
  return (
    <View style={{ flex: 1 }}>
      <SheetBar backLabel="Later" onBack={onClose} />
      <View style={styles.body}>
        <Heading>{chain?.name ? 'Rename this thread' : 'Name this thread'}</Heading>
        {chain ? (
          <Text style={styles.sub}>
            {chain.entryIds.length} entries, connected by you.
          </Text>
        ) : null}
        <TextInput
          value={value}
          onChangeText={setName}
          autoFocus
          autoCorrect={false}
          spellCheck={false}
          placeholder="Your words"
          placeholderTextColor={colors.muted}
          style={styles.input}
          accessibilityLabel="Thread name"
          onSubmitEditing={save}
        />
        <PillButton label="Save name" variant="accent" onPress={save} disabled={value.trim().length === 0} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 24, gap: 16, paddingTop: 8 },
  sub: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  input: { minHeight: 52, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.dotOff, backgroundColor: colors.card, color: colors.text, fontFamily: fonts.body, fontSize: 18 },
});
