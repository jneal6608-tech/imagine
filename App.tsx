import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { SpaceGrotesk_500Medium } from '@expo-google-fonts/space-grotesk/500Medium';
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk/600SemiBold';
import { colors } from './src/theme';
import type { EntryType } from './src/types';
import { initStorage } from './src/data';
import { mic } from './src/web/mic';
import { location } from './src/web/location';
import { processGeocodeQueue } from './src/web/places';
import { transcriber } from './src/web/transcriber';
import { TabBar, type Tab } from './src/ui/TabBar';
import { ToastProvider, useToast } from './src/ui/Toast';
import { useRoomToneOn } from './src/ui/hooks';
import { CaptureScreen, type CaptureAction } from './src/screens/CaptureScreen';
import { ComposeSheet } from './src/screens/ComposeSheet';
import { PhotoSheet } from './src/screens/PhotoSheet';
import { VideoSheet } from './src/screens/VideoSheet';
import { GalleryScreen } from './src/screens/GalleryScreen';
import { EntryScreen } from './src/screens/EntryScreen';
import { ThreadsScreen } from './src/screens/ThreadsScreen';
import { EverythingScreen } from './src/screens/EverythingScreen';
import { PairScreen } from './src/screens/PairScreen';

type Sheet =
  | { kind: 'compose'; type: EntryType }
  | { kind: 'photo' }
  | { kind: 'video' }
  | { kind: 'entry'; id: string; backLabel: string }
  | { kind: 'everything' };

function useVisible(): boolean {
  const [visible, setVisible] = useState(typeof document === 'undefined' || document.visibilityState === 'visible');
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const on = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return visible;
}

function Shell() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('capture');
  const [stack, setStack] = useState<Sheet[]>([]);
  const roomToneOn = useRoomToneOn();
  const visible = useVisible();
  const toast = useToast();

  const push = useCallback((s: Sheet) => setStack((st) => [...st, s]), []);
  const pop = useCallback(() => setStack((st) => st.slice(0, -1)), []);
  const top = stack[stack.length - 1];

  // Launch: persistent storage, recover interrupted recordings, start GPS.
  useEffect(() => {
    initStorage().then(({ recovered }) => {
      if (recovered > 0) toast(recovered === 1 ? 'Recovered an interrupted recording' : `Recovered ${recovered} interrupted recordings`);
      online();
    });
    location.start();
    const online = () => {
      void processGeocodeQueue();
      void transcriber.run();
    };
    window.addEventListener('online', online);
    const t = setInterval(online, 60_000);
    return () => {
      window.removeEventListener('online', online);
      clearInterval(t);
    };
  }, []);

  // Room tone runs only while Capture (or one of its capture sheets) is open and the app is visible.
  const onCapture = tab === 'capture' && (!top || top.kind === 'compose' || top.kind === 'photo' || top.kind === 'video');
  useEffect(() => {
    if (roomToneOn === null) return;
    if (onCapture && visible && roomToneOn) {
      mic.startRoomTone().catch((err) => console.warn('room tone unavailable', err));
    } else {
      mic.stopRoomTone();
    }
  }, [onCapture, visible, roomToneOn]);

  const onCaptureAction = (a: CaptureAction) => push(a);
  const openEntry = (id: string, backLabel: string) => push({ kind: 'entry', id, backLabel });

  let content: React.ReactNode;
  if (top) {
    switch (top.kind) {
      case 'compose':
        content = <ComposeSheet key={stack.length} type={top.type} onClose={pop} />;
        break;
      case 'photo':
        content = <PhotoSheet onClose={pop} />;
        break;
      case 'video':
        content = <VideoSheet onClose={pop} />;
        break;
      case 'entry':
        content = <EntryScreen id={top.id} backLabel={top.backLabel} onBack={pop} />;
        break;
      case 'everything':
        content = <EverythingScreen onBack={pop} onOpen={(id) => openEntry(id, 'Everything')} />;
        break;
    }
  } else if (tab === 'capture') {
    content = <CaptureScreen onAction={onCaptureAction} />;
  } else if (tab === 'pair') {
    content = <PairScreen />;
  } else if (tab === 'gallery') {
    content = <GalleryScreen onOpen={(id) => openEntry(id, 'Gallery')} />;
  } else {
    content = <ThreadsScreen onEverything={() => push({ kind: 'everything' })} />;
  }

  const showTabs = !top;
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.content}>{content}</View>
      {showTabs ? (
        <TabBar
          tab={tab}
          bottomInset={insets.bottom}
          onChange={(t) => {
            setStack([]);
            setTab(t);
          }}
        />
      ) : (
        <View style={{ height: insets.bottom }} />
      )}
    </View>
  );
}

function Root() {
  const insets = useSafeAreaInsets();
  return (
    <ToastProvider top={insets.top}>
      <Shell />
    </ToastProvider>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
  });
  if (!fontsLoaded && !fontError) return <View style={styles.root} />;
  return (
    <SafeAreaProvider style={{ backgroundColor: colors.bg }}>
      <StatusBar style="light" />
      <Root />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { flex: 1 },
});
