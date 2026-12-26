import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fonts } from '../theme';
import { Icon, type IconName } from './Icon';

export function Heading({ children, style }: { children: ReactNode; style?: object }) {
  return (
    <Text accessibilityRole="header" style={[styles.h1, style]}>
      {children}
    </Text>
  );
}

export function Muted({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

/** Rounded pill button (Write / Photo / Video style). */
export function PillButton({
  label,
  icon,
  onPress,
  variant = 'card',
  height = 52,
  disabled,
  style,
  accessibilityLabel,
}: {
  label: string;
  icon?: IconName;
  onPress?: () => void;
  variant?: 'card' | 'outline' | 'accent' | 'ghost';
  height?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const v = VARIANTS[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        { height, borderRadius: height / 2, backgroundColor: v.bg, borderColor: v.border, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={18} color={v.fg} /> : null}
      <Text style={[styles.pillText, { color: v.fg, fontFamily: variant === 'accent' ? fonts.semibold : fonts.medium }]}>{label}</Text>
    </Pressable>
  );
}

const VARIANTS = {
  card: { bg: colors.card, border: colors.border, fg: colors.text },
  outline: { bg: 'transparent', border: colors.border, fg: colors.text },
  accent: { bg: colors.accent, border: colors.accent, fg: colors.onAccent },
  ghost: { bg: 'transparent', border: 'transparent', fg: colors.muted },
};

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        selected ? { borderColor: colors.accent, backgroundColor: colors.accentTint } : { borderColor: colors.border, backgroundColor: colors.card },
      ]}
    >
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

/** Top bar for full-screen sheets: a back/cancel link on the left, optional action on the right. */
export function SheetBar({ backLabel, onBack, title, right }: { backLabel: string; onBack: () => void; title?: string; right?: ReactNode }) {
  return (
    <View style={styles.sheetBar}>
      <Pressable accessibilityRole="button" onPress={onBack} style={styles.backBtn} hitSlop={8}>
        <Icon name="chevronLeft" size={20} color={colors.muted} strokeWidth={2} />
        <Text style={styles.backText}>{backLabel}</Text>
      </Pressable>
      {title ? <Text style={styles.sheetTitle}>{title}</Text> : <View />}
      <View style={styles.sheetRight}>{right}</View>
    </View>
  );
}

export const styles = StyleSheet.create({
  h1: { fontFamily: fonts.heading, fontSize: 26, color: colors.text, lineHeight: 32 },
  muted: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  pill: {
    borderWidth: 1,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minWidth: 44,
  },
  pillText: { fontSize: 15 },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, justifyContent: 'center', flexShrink: 0 },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  sheetBar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  backBtn: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: 2, paddingRight: 8 },
  backText: { fontFamily: fonts.medium, fontSize: 15, color: colors.muted },
  sheetTitle: { fontFamily: fonts.headingBold, fontSize: 17, color: colors.text, position: 'absolute', left: 0, right: 0, textAlign: 'center', pointerEvents: 'none' },
  sheetRight: { minWidth: 44, alignItems: 'flex-end' },
});
