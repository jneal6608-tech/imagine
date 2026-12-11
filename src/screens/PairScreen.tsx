import { StyleSheet, View } from 'react-native';
import { Heading, Muted } from '../ui/kit';

/** Pairs arrive in phase 3. */
export function PairScreen() {
  return (
    <View style={styles.root}>
      <Heading>Today's pair</Heading>
      <Muted>Pairs start in the next update. Keep capturing.</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 28, paddingHorizontal: 24, gap: 8 },
});
