import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ComponentProps, ReactNode } from 'react';

export const colors = {
  ink: '#10281F', accent: '#B7F477', blue: '#236044', pale: '#E5F5E6',
  background: '#F6F9F3', surface: '#FFFFFF', white: '#FFFFFF', border: '#D7E4D9',
  muted: '#485F54', quiet: '#536C5E', danger: '#C35560', red: '#922C37',
} as const;

export const brandFont = Platform.select({
  web: '"Avenir Next", "Century Gothic", "Segoe UI", system-ui, sans-serif',
  ios: 'Avenir Next',
  default: 'sans-serif',
});

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 20, color = colors.blue }: {
  name: IconName; size?: number; color?: string;
}) {
  return <Ionicons name={name} size={size} color={color} accessible={false} aria-hidden />;
}

export function Button({ children, onPress, icon, tone = 'primary', disabled, busy, label }: {
  children: string; onPress: () => void; icon?: IconName;
  tone?: 'primary' | 'secondary' | 'danger' | 'dark'; disabled?: boolean; busy?: boolean; label?: string;
}) {
  const fg = tone === 'dark' ? colors.white : tone === 'danger' ? colors.red : colors.ink;
  return <Pressable
    accessibilityRole="button" accessibilityLabel={label ?? children} accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
    disabled={disabled || busy} onPress={onPress}
    style={({ pressed }) => [
      ui.button, tone === 'primary' && ui.primary, tone === 'dark' && ui.dark,
      tone === 'danger' && ui.danger, pressed && { opacity: 0.84 },
      (disabled || busy) && { opacity: 0.6 },
    ]}>
    {busy ? <ActivityIndicator color={fg} /> : icon && <Icon name={icon} color={fg} size={19} />}
    <Text style={[ui.buttonText, { color: fg }]}>{children}</Text>
  </Pressable>;
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={ui.card}>{children}</View>;
}

export function Pill({ children, neutral = false }: { children: string; neutral?: boolean }) {
  return <Text style={[ui.pill, neutral && ui.neutral]}>{children}</Text>;
}

export function Title({ children, small = false }: { children: string; small?: boolean }) {
  return <Text accessibilityRole="header" style={small ? ui.h2 : ui.h1}>{children}</Text>;
}

export function Copy({ children }: { children: ReactNode }) {
  return <Text style={ui.copy}>{children}</Text>;
}

export function Empty({ title, text, icon = 'trail-sign-outline' }: {
  title: string; text: string; icon?: IconName;
}) {
  return <Card><View style={ui.empty}>
    <Icon name={icon} size={30} /><Title small>{title}</Title><Copy>{text}</Copy>
  </View></Card>;
}

export function Notice({ children, error = false }: { children: string; error?: boolean }) {
  return <Text accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion="polite"
    style={[ui.notice, error && ui.noticeError]}>{children}</Text>;
}

export function Field({ label, style, ...props }: ComponentProps<typeof TextInput> & { label: string }) {
  return <View style={ui.field}>
    <Text style={ui.label}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor={colors.quiet}
      style={[ui.input, props.multiline && { minHeight: 86, textAlignVertical: 'top' }, style]} {...props} />
  </View>;
}

export const ui = StyleSheet.create({
  h1: { fontFamily: brandFont, color: colors.ink, fontSize: 34, fontWeight: '800', letterSpacing: -1.25 },
  h2: { fontFamily: brandFont, color: colors.ink, fontSize: 20, fontWeight: '800', letterSpacing: -0.45 },
  copy: { fontFamily: brandFont, color: colors.muted, fontSize: 14, lineHeight: 21 },
  label: { fontFamily: brandFont, color: colors.ink, fontSize: 13, fontWeight: '700' },
  card: { padding: 20, gap: 14, borderRadius: 20, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, boxShadow: '0px 4px 16px rgba(16,40,31,0.06)' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  stack: { gap: 10 },
  grow: { flex: 1, minWidth: 0 },
  button: { minHeight: 46, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, gap: 8,
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', backgroundColor: colors.background,
    borderWidth: 1, borderColor: colors.border },
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  dark: { backgroundColor: '#17382B', borderColor: '#17382B' },
  danger: { backgroundColor: '#FFF0F0', borderColor: colors.danger },
  buttonText: { fontFamily: brandFont, fontSize: 14, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
  pill: { alignSelf: 'flex-start', borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5,
    color: colors.blue, backgroundColor: colors.pale, fontSize: 11, fontWeight: '800' },
  neutral: { backgroundColor: '#EFF3EE', color: colors.muted },
  field: { gap: 6 },
  input: { width: '100%', minHeight: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 11,
    paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.background, color: colors.ink, fontFamily: brandFont, fontSize: 14 },
  empty: { paddingVertical: 18, alignItems: 'center', gap: 8 },
  notice: { backgroundColor: colors.pale, color: colors.blue, padding: 12, borderRadius: 10, fontSize: 13 },
  noticeError: { backgroundColor: '#FFF0F0', color: colors.red },
});

export const money = (amount: number) => '₹' + amount.toLocaleString('en-IN');

