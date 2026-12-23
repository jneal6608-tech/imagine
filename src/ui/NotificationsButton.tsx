import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, fonts } from '../theme';
import { disablePush, enablePush, pushStatus, sendTestPush, type PushStatus } from '../web/push';
import { PillButton } from './kit';
import { useToast } from './Toast';

const EXPLAIN: Partial<Record<PushStatus, string>> = {
  unconfigured: 'Notifications need your Cloudflare Worker address in src/config.ts. See INSTALL.md.',
  'needs-install': 'Add Imagine to your Home Screen first (Share, then Add to Home Screen), and open it from there.',
  unsupported: 'This browser cannot receive notifications. On iPhone, iOS 16.4 or later is needed.',
  denied: 'Notifications are blocked. Turn them on in Settings > Notifications > Imagine.',
};

/** "Turn on pair notifications". Permission is only ever asked from this tap. */
export function NotificationsButton() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    void pushStatus().then(setStatus);
  }, []);
  if (!status) return null;

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
      setStatus(await pushStatus());
    }
  };

  if (status === 'on') {
    return (
      <View style={{ gap: 10 }}>
        <Text style={{ fontFamily: fonts.body, fontSize: 14, color: colors.muted }}>
          On. One a day, between 9am and 10pm, and a surprise once a week. The text never includes your entries.
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <PillButton label="Send a test" variant="outline" height={44} disabled={busy} onPress={() => run(sendTestPush, 'Test sent')} />
          <PillButton label="Turn off" variant="ghost" height={44} disabled={busy} onPress={() => run(disablePush, 'Notifications off')} />
        </View>
      </View>
    );
  }
  if (status === 'off') {
    return <PillButton label="Turn on pair notifications" icon="bell" variant="card" disabled={busy} onPress={() => run(enablePush, 'Notifications on')} />;
  }
  return (
    <Pressable accessibilityRole="text">
      <Text style={{ fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.muted }}>{EXPLAIN[status]}</Text>
    </Pressable>
  );
}
