import { View } from 'react-native';
import { THREAD_SIZE } from '../types';
import { colors } from '../theme';

/** Progress dots: "3 of 5". */
export function Dots({ count }: { count: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 5 }} accessibilityLabel={`${Math.min(count, THREAD_SIZE)} of ${THREAD_SIZE}`}>
      {Array.from({ length: THREAD_SIZE }, (_, i) => (
        <View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i < count ? colors.accent : colors.dotOff }} />
      ))}
    </View>
  );
}
