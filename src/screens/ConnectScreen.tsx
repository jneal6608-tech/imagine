import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { addToChain, closeItem, createChain, type SlotItem } from '../data';
import type { Chain } from '../types';
import { colors, fonts } from '../theme';
import { Icon } from '../ui/Icon';
import { Chip, Heading, PillButton } from '../ui/kit';
import { entryLine } from '../ui/EntryCard';
import { useChains, useEntries, useEntriesById } from '../ui/hooks';
import { NoteRecorder, type SpokenNote } from '../ui/NoteRecorder';
import { typeFlow } from '../ui/chainLabel';
import { useToast } from '../ui/Toast';

/** Link the pair into a chain without a new entry. */
export function ConnectScreen({ item, onBack, onDone }: { item: SlotItem; onBack: () => void; onDone: (chain: Chain) => void }) {
  const pair = useEntriesById(item.entryIds);
  const chains = useChains();
  const all = useEntries();
  const allMap = new Map((all ?? []).map((e) => [e.id, e]));
  const [name, setName] = useState('');
  const [target, setTarget] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const [spoken, setSpoken] = useState<SpokenNote | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const ids = item.entryIds ?? [];
  const [a, b] = ids.map((id) => pair.get(id));

  const save = async () => {
    if (saving || ids.length !== 2) return;
    setSaving(true);
    try {
      const note = { text: why, audio: spoken?.blob, audioMs: spoken?.durationMs };
      const chain = target ? await addToChain(target, ids, note) : await createChain(ids, { name, note });
      await closeItem(item.slot, 'connected');
      onDone(chain);
    } catch (err) {
      console.error(err);
      toast('Could not save the connection');
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Pressable accessibilityRole="link" onPress={onBack} style={styles.back}>
        <Icon name="chevronLeft" size={18} color={colors.muted} strokeWidth={2} />
        <Text style={styles.backText}>Back to the pair</Text>
      </Pressable>
      <Heading style={{ fontSize: 24 }}>Connect them</Heading>

      <View style={{ gap: 8 }}>
        <Text style={styles.pairCard}>{a ? entryLine(a, 80) : ' '}</Text>
        <View style={styles.link} aria-hidden />
        <Text style={styles.pairCard}>{b ? entryLine(b, 80) : ' '}</Text>
      </View>

      <View style={{ gap: 8, opacity: target ? 0.45 : 1 }}>
        <Text style={styles.label} nativeID="thread-name">
          Name a new thread (optional)
        </Text>
        <TextInput
          accessibilityLabelledBy="thread-name"
          value={name}
          onChangeText={(t) => {
            setName(t);
            if (t) setTarget(null);
          }}
          placeholder="Your words, or leave it blank"
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          spellCheck={false}
          style={styles.input}
        />
      </View>

      {chains && chains.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Or add to a thread you've made</Text>
          <View style={styles.chips}>
            {chains.map((c) => (
              <Chip
                key={c.id}
                label={c.name ?? typeFlow(c, allMap, 3) ?? 'Untitled'}
                selected={target === c.id}
                onPress={() => {
                  setTarget(target === c.id ? null : c.id);
                  setName('');
                }}
              />
            ))}
          </View>
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <Text style={styles.label} nativeID="why">
          What connects them? (optional, for you only)
        </Text>
        <TextInput
          accessibilityLabelledBy="why"
          value={why}
          onChangeText={setWhy}
          multiline
          placeholder="Type or hold the mic to say it"
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          spellCheck={false}
          style={[styles.input, styles.textarea]}
        />
        <NoteRecorder note={spoken} onChange={setSpoken} />
      </View>

      <PillButton label="Save connection" variant="accent" onPress={save} disabled={saving} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingTop: 20, paddingHorizontal: 24, paddingBottom: 40, gap: 18 },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  backText: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  pairCard: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.text },
  link: { alignSelf: 'center', width: 2, height: 14, backgroundColor: colors.accent },
  label: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  input: { minHeight: 48, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.dotOff, backgroundColor: colors.card, color: colors.text, fontFamily: fonts.body, fontSize: 16 },
  textarea: { minHeight: 88, paddingTop: 12, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
