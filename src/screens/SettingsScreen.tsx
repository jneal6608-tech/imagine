import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts } from '../theme';
import { countEntries, queueCount, restoreFromBackup } from '../data';
import { Heading, PillButton, SheetBar } from '../ui/kit';
import { NotificationsButton } from '../ui/NotificationsButton';
import { useBackupWaiting, useService } from '../ui/hooks';
import { useToast } from '../ui/Toast';
import { backupService, lastBackupAt } from '../web/backupService';
import { disconnectDrive, driveConfigured, getDriveToken, isDriveConnected, startGoogleSignIn } from '../web/googleAuth';
import { driveSource, readKeyInfo } from '../web/drive';
import { encryptionOn, getOpener, turnOnEncryption, unlockWithPassphrase } from '../web/encryption';
import { buildExport, shareOrDownload } from '../web/exportZip';
import { formatStamp, localIso } from '../lib/time';

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Body({ children }: { children: React.ReactNode }) {
  return <Text style={styles.body}>{children}</Text>;
}

function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): T | undefined {
  const [v, setV] = useState<T>();
  useEffect(() => {
    let alive = true;
    void fn().then((x) => alive && setV(x));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return v;
}

function DriveSection() {
  const tick = useService(backupService);
  const waiting = useBackupWaiting();
  const toast = useToast();
  const [rev, setRev] = useState(0);
  const connected = useAsync(isDriveConnected, [tick, rev]);
  const hasToken = useAsync(async () => !!(await getDriveToken()), [tick, rev]);
  const last = useAsync(lastBackupAt, [tick]);

  if (!driveConfigured()) {
    return <Body>Drive backup needs your Google client ID in src/config.ts. See INSTALL.md.</Body>;
  }
  if (!connected) {
    return (
      <View style={{ gap: 10 }}>
        <Body>Backs up every entry, untouched, to a folder called "Imagine Backup" in your own Google Drive. Imagine can only see files it made.</Body>
        <PillButton label="Connect Google Drive" icon="cloud" variant="card" onPress={() => void startGoogleSignIn()} />
      </View>
    );
  }
  const s = backupService.state;
  const line =
    s === 'running'
      ? `Backing up… ${waiting ?? ''} left`
      : waiting === 0
        ? `Everything is backed up${last ? ` (last ${formatStamp(localIso(last))})` : ''}.`
        : s === 'offline'
          ? `${waiting} waiting. They'll go up when you're back online.`
          : s === 'error'
            ? `${waiting} waiting. Last try: ${backupService.lastError}`
            : `${waiting} waiting.`;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {s === 'running' ? <ActivityIndicator color={colors.accent} size="small" /> : null}
        <Body>{line}</Body>
      </View>
      {!hasToken ? (
        <Body>Google asks Imagine to reconnect about once an hour. Tap below when you want to back up.</Body>
      ) : null}
      <View style={styles.row}>
        {!hasToken ? (
          <PillButton label="Reconnect" variant="accent" height={44} onPress={() => void startGoogleSignIn()} />
        ) : (
          <PillButton label="Back up now" variant="outline" height={44} disabled={s === 'running'} onPress={() => void backupService.run()} />
        )}
        <PillButton
          label="Disconnect"
          variant="ghost"
          height={44}
          onPress={async () => {
            await disconnectDrive();
            setRev((r) => r + 1);
            void backupService.refresh();
            toast('Drive disconnected. Your backup stays in your Drive.');
          }}
        />
      </View>
    </View>
  );
}

function PassField({ value, onChange, label }: { value: string; onChange: (s: string) => void; label: string }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      secureTextEntry
      autoCapitalize="none"
      autoCorrect={false}
      placeholder={label}
      placeholderTextColor={colors.muted}
      accessibilityLabel={label}
      style={styles.input}
    />
  );
}

function EncryptionSection() {
  const toast = useToast();
  const [rev, setRev] = useState(0);
  const on = useAsync(encryptionOn, [rev]);
  const connected = useAsync(isDriveConnected, []);
  const [open, setOpen] = useState(false);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);

  if (on) return <Body>On. Everything in your Drive backup is encrypted with your passphrase.</Body>;
  if (!connected) return <Body>Connect Google Drive first.</Body>;
  if (!open) {
    return (
      <View style={{ gap: 10 }}>
        <Body>Optional. Encrypts your backup so only someone with your passphrase can open it, Google included.</Body>
        <PillButton label="Set a passphrase" variant="card" onPress={() => setOpen(true)} />
      </View>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.warning}>
        If you forget this passphrase, your backup cannot be opened. Nobody can recover it, not even you. Write it down somewhere safe.
      </Text>
      <PassField value={a} onChange={setA} label="Passphrase" />
      <PassField value={b} onChange={setB} label="Passphrase again" />
      <View style={styles.row}>
        <PillButton
          label="Encrypt my backup"
          variant="accent"
          height={44}
          disabled={busy || a.length < 8 || a !== b}
          onPress={async () => {
            setBusy(true);
            try {
              await turnOnEncryption(a);
              toast('Encryption on. Re-uploading everything encrypted.');
              setRev((r) => r + 1);
              void backupService.run();
            } catch (err) {
              toast(err instanceof Error ? err.message : 'Could not turn on encryption');
            } finally {
              setBusy(false);
            }
          }}
        />
        <PillButton label="Cancel" variant="ghost" height={44} onPress={() => setOpen(false)} />
      </View>
      {a.length > 0 && a.length < 8 ? <Body>At least 8 characters.</Body> : a && b && a !== b ? <Body>The two don't match yet.</Body> : null}
    </View>
  );
}

function RestoreSection() {
  const toast = useToast();
  const connected = useAsync(isDriveConnected, []);
  const [progress, setProgress] = useState<string | null>(null);
  const [needPass, setNeedPass] = useState(false);
  const [pass, setPass] = useState('');

  if (!connected) return <Body>Connect Google Drive to bring back a backup, for example on a new phone.</Body>;

  const run = async () => {
    try {
      if (!(await getDriveToken())) return void startGoogleSignIn();
      setProgress('Looking in your Drive…');
      const keyInfo = await readKeyInfo();
      if (keyInfo && !(await getOpener())) {
        if (!pass) {
          setNeedPass(true);
          setProgress(null);
          return;
        }
        if (!(await unlockWithPassphrase(pass, keyInfo))) {
          setProgress(null);
          return toast('That passphrase does not open this backup');
        }
      }
      const open = (await getOpener()) ?? undefined;
      const res = await restoreFromBackup(driveSource, { open, onProgress: (d, t) => setProgress(`Restoring ${d} of ${t}…`) });
      setProgress(null);
      setNeedPass(false);
      toast(res.restored === 0 ? 'Nothing to restore. This phone already has everything.' : `Restored ${res.restored} entries`);
    } catch (err) {
      setProgress(null);
      toast(err instanceof Error ? err.message : 'Restore failed');
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <Body>Brings back anything in your Drive backup that isn't on this phone. Nothing here is replaced.</Body>
      {needPass ? <PassField value={pass} onChange={setPass} label="Backup passphrase" /> : null}
      {progress ? <Body>{progress}</Body> : <PillButton label={needPass ? 'Unlock and restore' : 'Restore from Drive'} variant="card" onPress={run} />}
    </View>
  );
}

function ExportSection() {
  const toast = useToast();
  const [progress, setProgress] = useState<string | null>(null);
  return (
    <View style={{ gap: 10 }}>
      <Body>Every entry, with its original file, transcript and room tone, plus your chains, in one zip.</Body>
      {progress ? (
        <Body>{progress}</Body>
      ) : (
        <PillButton
          label="Export everything"
          variant="card"
          onPress={async () => {
            try {
              setProgress('Getting everything together…');
              const file = await buildExport((d, t) => setProgress(`Adding ${d} of ${t}…`));
              setProgress(null);
              await shareOrDownload(file);
            } catch (err) {
              setProgress(null);
              toast(err instanceof Error ? err.message : 'Export failed');
            }
          }}
        />
      )}
    </View>
  );
}

function StorageSection() {
  const info = useAsync(async () => {
    const persisted = (await navigator.storage?.persisted?.()) ?? false;
    const est = (await navigator.storage?.estimate?.()) ?? {};
    return { persisted, est, count: await countEntries(), transcripts: await queueCount('transcriptionQueue') };
  }, []);
  if (!info) return null;
  const mb = (n?: number) => (n === undefined ? '?' : n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
  return (
    <View style={{ gap: 6 }}>
      <Body>
        {info.count} entries · using {mb(info.est.usage)}
        {info.est.quota ? ` of ${mb(info.est.quota)} available` : ''}
      </Body>
      <Body>{info.persisted ? 'Storage is protected: the phone will not clear it to save space.' : 'Storage is not protected yet. Adding Imagine to your Home Screen usually fixes this.'}</Body>
      {info.transcripts > 0 ? <Body>{info.transcripts} transcripts waiting.</Body> : null}
    </View>
  );
}

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  return (
    <View style={{ flex: 1 }}>
      <SheetBar backLabel="Capture" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Heading>Settings</Heading>
        <Section title="Pair notifications">
          <NotificationsButton />
        </Section>
        <Section title="Google Drive backup">
          <DriveSection />
        </Section>
        <Section title="Encryption">
          <EncryptionSection />
        </Section>
        <Section title="Restore">
          <RestoreSection />
        </Section>
        <Section title="Export">
          <ExportSection />
        </Section>
        <Section title="On this phone">
          <StorageSection />
        </Section>
        <Pressable accessibilityRole="text">
          <Text style={[styles.body, { fontSize: 12, paddingTop: 8 }]}>
            No accounts, no analytics, no tracking. Your entries live on this phone and, if you connect it, in your own Google Drive.
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 24, paddingBottom: 48, gap: 24 },
  section: { gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 16 },
  sectionTitle: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted, letterSpacing: 0.8, textTransform: 'uppercase' },
  body: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted, flexShrink: 1 },
  warning: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.accent },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  input: { minHeight: 48, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.dotOff, backgroundColor: colors.card, color: colors.text, fontFamily: fonts.body, fontSize: 16 },
});
