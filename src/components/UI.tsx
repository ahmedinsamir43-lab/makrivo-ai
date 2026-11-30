import React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle, type StyleProp, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme/ThemeProvider';

export function Screen({ children, padded = true }: { children: React.ReactNode; padded?: boolean }) {
  const { palette } = useAppTheme();
  return <SafeAreaView style={[styles.screen, { backgroundColor: palette.background, paddingHorizontal: padded ? 22 : 0 }]} edges={['top']}>
    {children}
  </SafeAreaView>;
}

export function Surface({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { palette } = useAppTheme();
  return <View style={[styles.surface, { backgroundColor: palette.surface, borderColor: palette.border }, style]}>{children}</View>;
}

export function Heading({ children, size = 26 }: { children: React.ReactNode; size?: number }) {
  const { palette } = useAppTheme();
  return <Text style={{ color: palette.text, fontSize: size, fontWeight: '700', letterSpacing: -0.8 }}>{children}</Text>;
}

export function Muted({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const { palette } = useAppTheme();
  return <Text style={[{ color: palette.muted, fontSize: 14, lineHeight: 22 }, style]}>{children}</Text>;
}

export function PrimaryButton({ title, icon, onPress }: { title: string; icon?: React.ComponentProps<typeof Ionicons>['name']; onPress: () => void }) {
  const { palette } = useAppTheme();
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.button, { backgroundColor: palette.primary, opacity: pressed ? 0.82 : 1 }]}>
    <Text style={[styles.buttonText, { color: palette.onPrimary }]}>{title}</Text>
    {icon && <Ionicons name={icon} size={19} color={palette.onPrimary} />}
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  surface: { borderRadius: 24, borderWidth: 1, padding: 20 },
  button: { minHeight: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
