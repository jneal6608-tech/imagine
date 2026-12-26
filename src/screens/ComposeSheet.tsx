import { useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { TYPE_LABEL, type EntryType } from '../types';
import { colors, fonts } from '../theme';
import { createEntry, getRoomToneOn } from '../data';
import { mic } from '../web/mic';
import { location } from '../web/location';
import { afterSave } from '../web/afterSave';
import { HoldToTalk } from '../ui/HoldToTalk';
import { PillButton, SheetBar } from '../ui/kit';
import { useToast } from '../ui/Toast';
import { useCaptureTarget } from '../ui/captureTarget';

const PLACEHOLDER: Partial<Record<EntryType, string>> = {
  writing: 'Write it down.',
  idea: 'The idea.',
  question: 'The question.',
  feeling: 'The feeling.',
};

/** Writing, idea, question or feeling. Text is kept exactly as typed. Idea/question/feeling can also be spoken. */
export function ComposeSheet({ type, onClose }: { type: EntryType; onClose: () => void }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const target = useCaptureTarget();
  const savedRef = useRef(false);
  const canSpeak = type === 'idea' || type === 'question' || type === 'feeling';
  const hasText = text.trim().length > 0;

  const save = async () => {
    if (!hasText || saving || savedRef.current) return;
    setSaving(true);
    try {
      const roomTone = (await getRoomToneOn()) ? mic.snapshotRoomTone() : null;
      const entry = await createEntry({
        type,
        text, // exactly as typed, never trimmed
        roomTone: roomTone ?? undefined,
        roomToneMs: roomTone ? Math.round(mic.roomToneSeconds * 1000) : undefined,
        ...location.snapshot(),
      });
      savedRef.current = true;
      afterSave(entry);
      toast('Saved');
      onClose();
      target(entry);
    } catch (err) {
      console.error(err);
      toast('Could not save. Your words are still here.');
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <SheetBar
        backLabel="Cancel"
        onBack={onClose}
        title={TYPE_LABEL[type]}
        right={<PillButton label="Save" variant="accent" height={44} disabled={!hasText || saving} onPress={save} />}
      />
      <View style={styles.body}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          multiline
          autoFocus={!canSpeak}
          autoCorrect={false}
          spellCheck={false}
          autoCapitalize="sentences"
          placeholder={PLACEHOLDER[type]}
          placeholderTextColor={colors.muted}
          accessibilityLabel={`${TYPE_LABEL[type]} text`}
        />
        {canSpeak && !hasText ? (
          <View style={styles.speak}>
            <HoldToTalk
              type={type}
              size={96}
              accessibilityLabel={`Hold to say the ${TYPE_LABEL[type].toLowerCase()}`}
              idleHint="Or hold to say it"
              gap={16}
              onHint={toast}
              onSaved={() => {
                toast('Saved');
                onClose();
              }}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1, paddingHorizontal: 24, paddingBottom: 24, gap: 24 },
  input: {
    flex: 1,
    minHeight: 160,
    fontFamily: fonts.body,
    fontSize: 18,
    lineHeight: 26,
    color: colors.text,
    textAlignVertical: 'top',
    paddingTop: 8,
  },
  speak: { alignItems: 'center', gap: 10, paddingBottom: 24 },
});
