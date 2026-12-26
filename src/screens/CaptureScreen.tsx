import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { EntryType } from '../types';
import { colors, fonts } from '../theme';
import { formatNow } from '../lib/time';
import { MOTION_LABEL } from '../lib/motion';
import { setRoomToneOn } from '../data';
import { location } from '../web/location';
import { placeForHeader } from '../web/places';
import { HoldToTalk } from '../ui/HoldToTalk';
import { Icon } from '../ui/Icon';
import { PillButton } from '../ui/kit';
import { useBackupWaiting, useNow, useRoomToneOn, useService } from '../ui/hooks';
import { useToast } from '../ui/Toast';
import { backupService } from '../web/backupService';
import { startGoogleSignIn } from '../web/googleAuth';

export type CaptureAction = { kind: 'compose'; type: EntryType } | { kind: 'photo' } | { kind: 'video' };

interface Props {
  onAction: (a: CaptureAction) => void;
  /** Answer screen reuses this layout with its own heading and extras. */
  heading?: string;
  headerLeft?: React.ReactNode;
  saveAsLabel?: string;
  bottom?: React.ReactNode;
}

export function CaptureHeader({ left }: { left?: React.ReactNode }) {
  const now = useNow(10_000);
  useService(location);
  const [place, setPlace] = useState<string | null>(null);
  const here = location.current();
  const motion = location.motion();

  useEffect(() => {
    if (!here) return;
    let alive = true;
    placeForHeader(here.lat, here.lon).then((p) => alive && setPlace(p));
    return () => {
      alive = false;
    };
  }, [here?.lat, here?.lon]);

  const where = [motion ? MOTION_LABEL[motion] : null, here ? place : null].filter(Boolean).join(' · ');
  return (
    <View style={styles.header}>
      {left ?? <Text style={styles.brand}>Imagine</Text>}
      <View style={styles.headerRight}>
        <Text style={styles.headerText}>{formatNow(now)}</Text>
        {where ? (
          <View style={styles.whereRow}>
            <Icon name="pin" size={12} color={colors.muted} strokeWidth={2} />
            <Text style={styles.headerText}>{where}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function BackupStatus() {
  const waiting = useBackupWaiting();
  useService(backupService);
  if (waiting === null) return null;
  const s = backupService.state;
  const text = waiting === 0 && s !== 'off' ? 'All backed up' : s === 'running' ? `Backing up · ${waiting} left` : `${waiting} waiting`;
  if (s === 'needs-auth' && waiting > 0) {
    return (
      <Pressable accessibilityRole="button" onPress={() => void startGoogleSignIn()} style={[styles.statusRow, { minHeight: 44 }]}>
        <Icon name="cloud" size={14} color={colors.accent} />
        <Text style={[styles.statusText, { color: colors.accent }]}>{waiting} waiting · Tap to reconnect Drive</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.statusRow}>
      <Icon name="cloud" size={14} color={colors.muted} />
      <Text style={styles.statusText}>{text}</Text>
    </View>
  );
}

export function CaptureScreen({ onAction, heading = "What's on your mind?", headerLeft, saveAsLabel = 'Or save it as', bottom }: Props) {
  const roomToneOn = useRoomToneOn();
  const toast = useToast();

  return (
    <View style={styles.root}>
      <CaptureHeader left={headerLeft} />
      <View style={styles.center}>
        <Text accessibilityRole="header" style={styles.h1}>
          {heading}
        </Text>
        <HoldToTalk type="voice" size={148} idleHint="Hold to talk. Saved word for word." onSaved={() => toast('Saved')} onHint={toast} />
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: !!roomToneOn }}
          onPress={() => void setRoomToneOn(!roomToneOn)}
          style={styles.roomTone}
        >
          <Icon name="wave" size={16} color={roomToneOn ? colors.accent : colors.muted} strokeWidth={2} />
          <Text style={styles.roomToneText}>Room tone: {roomToneOn ? 'on' : 'off'}</Text>
        </Pressable>

        <View style={styles.row}>
          <PillButton label="Write" icon="pen" onPress={() => onAction({ kind: 'compose', type: 'writing' })} />
          <PillButton label="Photo" icon="camera" onPress={() => onAction({ kind: 'photo' })} />
          <PillButton label="Video" icon="video" onPress={() => onAction({ kind: 'video' })} />
        </View>
        <View style={styles.saveAs}>
          <Text style={styles.saveAsLabel}>{saveAsLabel}</Text>
          <View style={styles.rowTight}>
            <PillButton label="Idea" variant="outline" height={44} onPress={() => onAction({ kind: 'compose', type: 'idea' })} />
            <PillButton label="Question" variant="outline" height={44} onPress={() => onAction({ kind: 'compose', type: 'question' })} />
            <PillButton label="Feeling" variant="outline" height={44} onPress={() => onAction({ kind: 'compose', type: 'feeling' })} />
          </View>
        </View>
      </View>
      {bottom}
      <BackupStatus />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 28, paddingHorizontal: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  brand: { fontFamily: fonts.headingBold, fontSize: 20, letterSpacing: 0.4, color: colors.text },
  headerRight: { alignItems: 'flex-end', gap: 3, flexShrink: 1, marginLeft: 12 },
  headerText: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  whereRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20, paddingBottom: 16 },
  h1: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 32, textAlign: 'center', color: colors.text },
  roomTone: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  roomToneText: { fontFamily: fonts.medium, fontSize: 13, color: colors.soft },
  row: { flexDirection: 'row', gap: 10, marginTop: 12 },
  saveAs: { alignItems: 'center', gap: 8, marginTop: 4 },
  saveAsLabel: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  rowTight: { flexDirection: 'row', gap: 8 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 32, marginBottom: 12 },
  statusText: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
});
