import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Entry, EntryType } from '../types';
import { colors, fonts } from '../theme';
import { formatDuration } from '../lib/time';
import { mic } from '../web/mic';
import { startRecording, type RecordingSession } from '../web/recorder';
import { location } from '../web/location';
import { afterSave } from '../web/afterSave';
import { Icon } from './Icon';
import { useCaptureTarget } from './captureTarget';

const MIN_HOLD_MS = 400;

interface Props {
  type: EntryType;
  size: number;
  onSaved?: (entry: Entry) => void;
  onHint?: (msg: string) => void;
  onRecordingChange?: (recording: boolean) => void;
  accessibilityLabel?: string;
  /** Line shown under the button when not recording. */
  idleHint?: string;
  gap?: number;
}

/** Press and hold to record; release to save. Interruptions save what was recorded so far. */
export function HoldToTalk({ type, size, onSaved, onHint, onRecordingChange, accessibilityLabel, idleHint, gap = 20 }: Props) {
  const target = useCaptureTarget();
  const targetRef = useRef(target);
  targetRef.current = target;
  const holding = useRef(false);
  const session = useRef<RecordingSession | null>(null);
  const starting = useRef<Promise<void> | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    onRecordingChange?.(recording);
    if (!recording) return;
    const t = setInterval(() => setElapsed(session.current?.elapsedMs() ?? 0), 250);
    return () => clearInterval(t);
  }, [recording]);

  const finish = async (s: RecordingSession, forced: boolean) => {
    if (session.current !== s) return;
    session.current = null;
    setRecording(false);
    setElapsed(0);
    try {
      if (!forced && s.elapsedMs() < MIN_HOLD_MS) {
        await s.cancel();
        onHint?.('Keep holding to record');
        return;
      }
      const entry = await s.finish();
      afterSave(entry);
      if (entry) {
        onSaved?.(entry);
        targetRef.current(entry);
      }
    } catch (err) {
      console.error(err);
      onHint?.('Could not save that recording');
    } finally {
      mic.release('voice');
    }
  };

  useEffect(
    () => () => {
      // Leaving the screen mid-recording still saves it.
      if (session.current) void finish(session.current, true);
    },
    [],
  );

  const onPressIn = () => {
    holding.current = true;
    void mic.resume();
    starting.current = (async () => {
      try {
        const stream = await mic.acquire('voice');
        if (!holding.current) {
          mic.release('voice');
          return;
        }
        const s = await startRecording(stream, 'audio', { type, ...location.snapshot() }, (rec) => {
          // Screen lock or app switch while holding: save what's there.
          holding.current = false;
          void finish(rec, true);
        });
        session.current = s;
        setRecording(true);
        if (!holding.current) void finish(s, false);
      } catch (err) {
        console.error(err);
        mic.release('voice');
        onHint?.('The microphone is not available');
      }
    })();
  };

  const onPressOut = () => {
    holding.current = false;
    if (session.current) void finish(session.current, false);
  };

  const ring = Math.round(size * 0.095);
  return (
    <View style={{ alignItems: 'center', gap }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? 'Hold to record a voice note'}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={[
          styles.button,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            boxShadow: `0 0 0 ${ring}px rgba(242,181,68,${recording ? 0.3 : 0.12})`,
          },
        ]}
      >
        <Icon name="mic" size={Math.round(size * 0.35)} color={colors.onAccent} />
      </Pressable>
      {recording ? (
        <Text style={styles.time}>{formatDuration(elapsed)} · release to save</Text>
      ) : idleHint ? (
        <Text style={styles.hint}>{idleHint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    userSelect: 'none',
  },
  time: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.accent },
  hint: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted },
});
