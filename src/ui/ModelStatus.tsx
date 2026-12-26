import { Text } from 'react-native';
import { colors, fonts } from '../theme';
import { transcriber } from '../web/transcriber';
import { useService } from './hooks';

/** One quiet line about the speech model: first-time download progress, or why it's waiting. */
export function ModelStatus({ center }: { center?: boolean }) {
  useService(transcriber);
  const s = transcriber.state;
  let text: string | null = null;
  if (s.kind === 'downloading') {
    const pct = s.total ? Math.floor((s.loaded / s.total) * 100) : 0;
    text = `Downloading the speech model, once: ${pct}% of ${Math.round(s.total / 1e6)} MB`;
  } else if (s.kind === 'error') {
    text = typeof navigator !== 'undefined' && !navigator.onLine ? 'The speech model downloads the first time you are online.' : 'Speech model will try again shortly.';
  }
  if (!text) return null;
  return <Text style={{ fontFamily: fonts.body, fontSize: 12, color: colors.muted, textAlign: center ? 'center' : 'left' }}>{text}</Text>;
}
