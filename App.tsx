import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { SpaceGrotesk_500Medium } from '@expo-google-fonts/space-grotesk/500Medium';
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk/600SemiBold';
import { colors, fonts } from './src/theme';
import type { Chain, Entry, EntryType } from './src/types';
import { addToChain, closeItem, createChain, initStorage, needsName, type SlotItem } from './src/data';
import { mic } from './src/web/mic';
import { location } from './src/web/location';
import { processGeocodeQueue } from './src/web/places';
import { transcriber } from './src/web/transcriber';
import { startBackgroundWork } from './src/web/background';
import { consumeAuthRedirect } from './src/web/googleAuth';
import { TabBar, type Tab } from './src/ui/TabBar';
import { ToastProvider, useToast } from './src/ui/Toast';
import { Icon } from './src/ui/Icon';
import { PairCard } from './src/ui/PairCard';
import { CaptureTargetContext } from './src/ui/captureTarget';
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
import { AnswerScreen } from './src/screens/AnswerScreen';
import { ConnectScreen } from './src/screens/ConnectScreen';
import { ChainScreen } from './src/screens/ChainScreen';
import { NameSheet } from './src/screens/NameSheet';
import { AddEntriesScreen } from './src/screens/AddEntriesScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';

type Sheet =
  | { kind: 'compose'; type: EntryType }
  | { kind: 'photo' }
  | { kind: 'video' }
  | { kind: 'entry'; id: string; backLabel: string }
  | { kind: 'everything' }
  | { kind: 'answer'; item: SlotItem }
  | { kind: 'connect'; item: SlotItem }
  | { kind: 'chain'; id: string }
  | { kind: 'name'; chainId: string }
  | { kind: 'addEntries'; chainId: string }
  | { kind: 'settings' };

const CAPTURE_SHEETS = new Set(['compose', 'photo', 'video', 'answer']);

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

function initialTab(): Tab {
  if (typeof window === 'undefined') return 'capture';
  const open = new URLSearchParams(window.location.search).get('open');
  if (open === 'pair') {
    // Opened from a notification: show the pair, then tidy the address.
    window.history.replaceState(null, '', window.location.pathname);
    return 'pair';
  }
  return 'capture';
}

function Shell() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [stack, setStack] = useState<Sheet[]>([]);
  const roomToneOn = useRoomToneOn();
  const visible = useVisible();
  const toast = useToast();

  const push = useCallback((s: Sheet) => setStack((st) => [...st, s]), []);
  const pop = useCallback(() => setStack((st) => st.slice(0, -1)), []);
  const top = stack[stack.length - 1];
  const answering = stack.find((s): s is Extract<Sheet, { kind: 'answer' }> => s.kind === 'answer')?.item ?? null;
  const answeringRef = useRef(answering);
  answeringRef.current = answering;

  // Launch: persistent storage, recover interrupted recordings, start GPS and background work.
  useEffect(() => {
    location.start();
    consumeAuthRedirect().then((r) => {
      if (r === 'connected') toast('Google Drive connected');
      else if (r === 'error') toast('Google sign-in did not finish. Try again from Settings.');
    });
    initStorage().then(({ recovered }) => {
      if (recovered > 0) toast(recovered === 1 ? 'Recovered an interrupted recording' : `Recovered ${recovered} interrupted recordings`);
      startBackgroundWork();
    });
  }, []);

  useEffect(() => {
    if (window.location.search.includes('open=pair')) setTab('pair');
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'open-pair') {
        setStack([]);
        setTab('pair');
      }
    };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
  }, []);

  // Room tone runs only while Capture (or Answer, or one of their capture sheets) is open and the app is visible.
  const onCapture = (tab === 'capture' && (!top || CAPTURE_SHEETS.has(top.kind))) || (!!top && CAPTURE_SHEETS.has(top.kind) && !!answering);
  useEffect(() => {
    if (roomToneOn === null) return;
    if (onCapture && visible && roomToneOn) mic.startRoomTone().catch((err) => console.warn('room tone unavailable', err));
    else mic.stopRoomTone();
  }, [onCapture, visible, roomToneOn]);

  useEffect(() => {
    if (visible) {
      void processGeocodeQueue();
      void transcriber.run();
    }
  }, [visible]);

  /** After joining: offer to name a new thread, else show it on Threads. */
  const afterChain = useCallback(
    (chain: Chain, message: string) => {
      setStack([]);
      setTab('threads');
      if (needsName(chain)) push({ kind: 'name', chainId: chain.id });
      else toast(message);
    },
    [push, toast],
  );

  // Any capture saved while answering becomes the answer: the pair plus the answer is a chain.
  const onCaptureSaved = useCallback(
    (entry: Entry) => {
      const item = answeringRef.current;
      if (!item) return;
      setTimeout(async () => {
        try {
          const chain =
            item.kind === 'chain' && item.chainId
              ? await addToChain(item.chainId, [entry.id])
              : await createChain([...(item.entryIds ?? []), entry.id]);
          await closeItem(item.slot, 'answered');
          afterChain(chain, 'Answer saved. The three are now a chain.');
        } catch (err) {
          console.error(err);
          toast('Your answer is saved, but it could not be linked');
        }
      }, 0);
    },
    [afterChain, toast],
  );

  const openEntry = (id: string, backLabel: string) => push({ kind: 'entry', id, backLabel });
  const onCaptureAction = (a: CaptureAction) => push(a);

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
      case 'answer':
        content = <AnswerScreen item={top.item} onBack={pop} onAction={onCaptureAction} />;
        break;
      case 'connect':
        content = <ConnectScreen item={top.item} onBack={pop} onDone={(c) => afterChain(c, 'Connected.')} />;
        break;
      case 'chain':
        content = (
          <ChainScreen
            id={top.id}
            onBack={pop}
            onOpenEntry={(id) => openEntry(id, 'Back')}
            onName={() => push({ kind: 'name', chainId: top.id })}
            onAdd={() => push({ kind: 'addEntries', chainId: top.id })}
          />
        );
        break;
      case 'name':
        content = <NameSheet chainId={top.chainId} onClose={pop} />;
        break;
      case 'addEntries':
        content = (
          <AddEntriesScreen
            chainId={top.chainId}
            onBack={pop}
            onDone={(c) => {
              pop();
              if (needsName(c)) push({ kind: 'name', chainId: c.id });
            }}
          />
        );
        break;
      case 'settings':
        content = <SettingsScreen onBack={pop} />;
        break;
    }
  } else if (tab === 'capture') {
    content = (
      <CaptureScreen
        onAction={onCaptureAction}
        headerLeft={
          <View style={styles.brandRow}>
            <Text style={styles.brand}>Imagine</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => push({ kind: 'settings' })} style={styles.gear}>
              <Icon name="settings" size={18} color={colors.muted} />
            </Pressable>
          </View>
        }
        bottom={<PairCard onOpen={() => setTab('pair')} />}
      />
    );
  } else if (tab === 'pair') {
    content = (
      <PairScreen
        onAnswer={(item) => push({ kind: 'answer', item })}
        onConnect={(item) => push({ kind: 'connect', item })}
        onOpenEntry={(id) => openEntry(id, 'Pair')}
        onOpenChain={(id) => push({ kind: 'chain', id })}
      />
    );
  } else if (tab === 'gallery') {
    content = <GalleryScreen onOpen={(id) => openEntry(id, 'Gallery')} />;
  } else {
    content = (
      <ThreadsScreen
        onEverything={() => push({ kind: 'everything' })}
        onOpenChain={(id) => push({ kind: 'chain', id })}
        onName={(id) => push({ kind: 'name', chainId: id })}
      />
    );
  }

  // Answer keeps the tab bar, like Capture; the other full-screen sheets hide it.
  const showTabs = !top || top.kind === 'answer' || top.kind === 'connect';
  return (
    <CaptureTargetContext.Provider value={onCaptureSaved}>
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.content}>{content}</View>
        {showTabs ? (
          <TabBar
            tab={top ? 'pair' : tab}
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
    </CaptureTargetContext.Provider>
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
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: -12 },
  brand: { fontFamily: fonts.headingBold, fontSize: 20, letterSpacing: 0.4, color: colors.text },
  gear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
