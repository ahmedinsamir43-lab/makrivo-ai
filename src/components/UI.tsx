import React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle, type StyleProp, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { macroStatus } from '../domain/dashboard';
import { localDateKey } from '../domain/nutrition';
import { useAppTheme } from '../theme/ThemeProvider';

export function Screen({ children, padded = true }: { children: React.ReactNode; padded?: boolean }) {
  const { palette } = useAppTheme();
  return <SafeAreaView style={[styles.screen, { backgroundColor: palette.background, paddingHorizontal: padded ? 22 : 0 }]} edges={['top']}>
    {children}
  </SafeAreaView>;
}

/** Weiche Kachel ohne harte Kontur: im dunklen Modus hebt sie sich nur über die Fläche ab. */
export function Surface({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { palette, mode } = useAppTheme();
  return <View style={[styles.surface, { backgroundColor: palette.surface, borderColor: mode === 'dark' ? palette.surface : palette.border }, style]}>{children}</View>;
}

export function Heading({ children, size = 26 }: { children: React.ReactNode; size?: number }) {
  const { palette } = useAppTheme();
  return <Text style={{ color: palette.text, fontSize: size, fontWeight: '400', letterSpacing: -0.6 }}>{children}</Text>;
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

const WEEKDAY = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

const DAY_LABEL = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });

/**
 * Wochenleiste wie in der Vorlage: die letzten sechs Tage, heute und morgen.
 * Der gewählte Tag ist eine Akzent-Pille; vergangene Tage sind antippbar (zum Nachtragen), zukünftige nicht.
 */
export function WeekStrip({ selected, onSelect }: { selected: string; onSelect: (dateKey: string) => void }) {
  const { palette } = useAppTheme();
  const now = new Date();
  const days = [-5, -4, -3, -2, -1, 0, 1].map(offset => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
  return <View style={styles.weekStrip} accessibilityRole="tablist">
    {days.map((day, index) => {
      const key = localDateKey(day);
      const active = key === selected;
      const future = index === days.length - 1;
      const label = index === 5 ? 'Heute' : index === 4 ? 'Gestern' : DAY_LABEL.format(day);
      return <Pressable key={key} disabled={future} onPress={() => onSelect(key)} hitSlop={4}
        accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: active, disabled: future }}
        style={({ pressed }) => [styles.weekDay, active && { backgroundColor: palette.primary }, { opacity: future ? 0.3 : pressed ? 0.7 : 1 }]}>
        <Text style={{ color: active ? palette.onPrimary : palette.subtle, fontSize: 10, fontWeight: '600' }}>{WEEKDAY.format(day).replace('.', '')}</Text>
        <Text style={{ color: active ? palette.onPrimary : palette.muted, fontSize: 14, fontWeight: active ? '700' : '500' }}>{day.getDate()}</Text>
      </Pressable>;
    })}
  </View>;
}

/** Makro-Kachel: Anteil am Tagesziel als große Zahl, darunter Ist/Soll und ein dünner Balken. Überschreitung wird rot. */
export function MacroTile({ label, current, target, color }: { label: string; current: number; target: number | null; color: string }) {
  const { palette } = useAppTheme();
  const status = macroStatus(current, target);
  const tone = status.over ? palette.danger : palette.text;
  const value = target === null ? '—' : status.percentage === null ? 'Über' : `${status.percentage}%`;
  return <View accessible accessibilityRole="summary"
    accessibilityLabel={`${label}: ${Math.round(current)} von ${target ?? 'unbekannt'} Gramm${status.over ? ', Ziel überschritten' : ''}`}
    style={[styles.macroTile, { backgroundColor: palette.surface }]}>
    <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: palette.muted, fontSize: 12, fontWeight: '500' }}>{label}</Text>
    <Text style={{ color: tone, fontSize: 24, fontWeight: '500', letterSpacing: -0.8, marginTop: 18 }}>{value}</Text>
    <Text style={{ color: palette.subtle, fontSize: 11 }}>{Math.round(current)} / {target ?? '—'} g</Text>
    <View style={{ height: 3, borderRadius: 3, backgroundColor: palette.surface2, marginTop: 8, overflow: 'hidden' }}>
      <View style={{ height: 3, borderRadius: 3, width: `${Math.min(100, Math.max(0, status.ratio * 100))}%` as `${number}%`, backgroundColor: status.over ? palette.danger : color }} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  surface: { borderRadius: 22, borderWidth: 1, padding: 18 },
  button: { minHeight: 54, borderRadius: 999, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  weekStrip: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  weekDay: { width: 40, height: 52, borderRadius: 999, alignItems: 'center', justifyContent: 'center', gap: 1 },
  macroTile: { flex: 1, minWidth: 0, borderRadius: 20, padding: 13 },
});

/** Hinweis-Pille, wenn ein Eintrag für einen vergangenen Tag nachgetragen wird. Für heute bleibt sie unsichtbar. */
export function EntryDateNote({ date }: { date: string }) {
  const { palette } = useAppTheme();
  const [y, m, d] = date.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today.getTime() - target.getTime()) / 86400000);
  if (days <= 0) return null;
  const label = days === 1 ? 'gestern' : new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(target);
  return <View accessibilityRole="text" style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: palette.primarySoft, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
    <Ionicons name="time-outline" size={14} color={palette.primary} />
    <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>Nachtrag für {label}</Text>
  </View>;
}

/** Platz unter scrollbaren Inhalten, damit die schwebende Tab-Leiste nichts verdeckt. */
export const TAB_BAR_SPACE = 120;

/** Prozent-Ring wie in Vorlage 2: Anteil am Tagesziel, rot bei Überschreitung. */
export function ProgressRing({ ratio, over = false, size = 74 }: { ratio: number; over?: boolean; size?: number }) {
  const { palette } = useAppTheme();
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const percent = Math.round((Number.isFinite(ratio) ? ratio : 0) * 100);
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={`${percent} Prozent des Tagesziels`}
    style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
      <Circle cx={size / 2} cy={size / 2} r={radius} stroke={palette.surface2} strokeWidth={stroke} fill="none" />
      <Circle cx={size / 2} cy={size / 2} r={radius} stroke={over ? palette.danger : palette.primary} strokeWidth={stroke} fill="none"
        strokeLinecap="round" strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - progress)} />
    </Svg>
    <Text style={{ color: over ? palette.danger : palette.text, fontSize: 16, fontWeight: '600' }}>{percent}%</Text>
  </View>;
}

/** Runder Symbol-Knopf (Zurück, Blättern, Info) wie in Vorlage 2. */
export function RoundButton({ icon, label, onPress, disabled = false }: {
  icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; disabled?: boolean;
}) {
  const { palette } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} hitSlop={6}
    style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 999, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center',
      opacity: disabled ? 0.3 : pressed ? 0.7 : 1 })}>
    <Ionicons name={icon} size={20} color={palette.text} />
  </Pressable>;
}

/** Auswahl-Pille wie in Design 1: ausgewählt = Akzentfarbe gefüllt, sonst dunkle Kachel. */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { palette } = useAppTheme();
  return <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress}
    style={({ pressed }) => ({ paddingVertical: 10, paddingHorizontal: 16, borderRadius: 999, opacity: pressed ? 0.8 : 1,
      backgroundColor: selected ? palette.primary : palette.surface })}>
    <Text style={{ color: selected ? palette.onPrimary : palette.muted, fontSize: 13, fontWeight: '600' }}>{label}</Text>
  </Pressable>;
}
