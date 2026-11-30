import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { Screen, Surface, Muted, Heading, TAB_BAR_SPACE } from '../../components/UI';
import { CalorieChart } from '../../components/CalorieChart';
import { AdaptiveTargetCard } from '../../components/AdaptiveTargetCard';
import { getPlan, getProfile, listEntriesBetween, listWeightLogs, saveWeightLog, deleteWeightLog, type WeightLog } from '../../db/repositories';
import { changeDay, dailyHistory, periodBars, rollingKeys, summarizeHistory, type DailyNutrition } from '../../domain/history';
import { localDateKey } from '../../domain/nutrition';
import { parseDecimal } from '../../domain/manualEntry';
import type { NutritionPlan, Profile } from '../../domain/types';
import { useAppTheme } from '../../theme/ThemeProvider';

/** Kachel wie in der Vorlage: Titel und Symbol oben, große Zahl unten. */
function StatTile({ label, value, unit, icon, color }: { label: string; value: string; unit: string; icon: React.ComponentProps<typeof Ionicons>['name']; color: string }) {
  const { palette } = useAppTheme();
  return <View accessible accessibilityLabel={`${label}: ${value} ${unit}`}
    style={{ flexBasis: '48%', flexGrow: 1, backgroundColor: palette.surface, borderRadius: 22, padding: 16, minHeight: 128, justifyContent: 'space-between' }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={{ color: palette.text, fontWeight: '600', fontSize: 14 }}>{label}</Text>
      <Ionicons name={icon} size={18} color={color} />
    </View>
    <Text style={{ color: palette.text, fontSize: 32, fontWeight: '400', letterSpacing: -1 }}>{value}<Text style={{ color: palette.subtle, fontSize: 13 }}>  {unit}</Text></Text>
  </View>;
}

const WEEKDAY_SHORT = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });
const LONG_DATE = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const toDate = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const longDate = (key: string) => LONG_DATE.format(toDate(key));

function WeightTrend({ logs, color, muted }: { logs: readonly WeightLog[]; color: string; muted: string }) {
  if (!logs.length) return <Muted>Noch keine Gewichtsmessungen im Zeitraum.</Muted>;
  const values = logs.map(x => x.weightKg);
  const high = Math.max(...values) + 1;
  const low = Math.min(...values) - 1;
  const timestamps = logs.map(x => new Date(`${x.localDate}T12:00:00`).getTime());
  const minTime = timestamps[0];
  const spanTime = Math.max(1, timestamps[timestamps.length - 1] - minTime);
  const points = logs.map((x, i) => ({ x: 16 + (logs.length === 1 ? 0.5 : (timestamps[i] - minTime) / spanTime) * 298,
    y: 132 - ((x.weightKg - low) / (high - low)) * 113 }));
  return <View style={{ gap: 6 }}>
    <Svg width="100%" height={152} viewBox="0 0 330 152" accessibilityLabel="Gewichtsverlauf als Liniendiagramm">
      {[20, 73, 128].map(y => <Line key={y} x1="12" x2="318" y1={y} y2={y} stroke={muted} strokeOpacity={0.28} strokeWidth="1" />)}
      {points.length > 1 ? <Polyline points={points.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {points.map((p, i) => <Circle key={logs[i].localDate} cx={p.x} cy={p.y} r="4" fill={color} />)}
    </Svg>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ color: muted, fontSize: 12 }}>{logs[0].localDate.slice(5).replace('-', '.')} · {values[0].toLocaleString('de-DE')} kg</Text>
      <Text style={{ color: muted, fontSize: 12 }}>{logs.length > 1 ? `${logs[logs.length - 1].localDate.slice(5).replace('-', '.')} · ` : ''}{values[values.length - 1].toLocaleString('de-DE')} kg</Text>
    </View>
  </View>;
}

export default function InsightsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { palette } = useAppTheme();
  const [period, setPeriod] = useState<7 | 30 | 90>(7);
  const [days, setDays] = useState<DailyNutrition[]>([]);
  const [weights, setWeights] = useState<WeightLog[]>([]);
  const [plan, setPlan] = useState<NutritionPlan | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [logDate, setLogDate] = useState(localDateKey(new Date()));
  const [weightValue, setWeightValue] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<number | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    const until = localDateKey(new Date());
    const keys = rollingKeys(until, period);
    setLoading(true);
    Promise.all([
      listEntriesBetween(db, keys[0], until),
      listWeightLogs(db, changeDay(until, -364), until),
      getPlan(db), getProfile(db),
    ]).then(([entries, weightLogs, targetPlan, currentProfile]) => {
      if (!active) return;
      const history = dailyHistory(entries, keys);
      setDays(history);
      // Standardmäßig den letzten Tag/Abschnitt mit Daten hervorheben, wie die Pille in der Vorlage.
      const lastWithData = periodBars(history, period === 7 ? 1 : 7).map(b => b.value !== null).lastIndexOf(true);
      setSelected(lastWithData >= 0 ? lastWithData : null);
      setWeights(weightLogs);
      setPlan(targetPlan);
      setProfile(currentProfile);
      setError('');
    }).catch(() => { if (active) setError('Dein Verlauf konnte nicht geladen werden.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, period, refresh]));

  const summary = useMemo(() => summarizeHistory(days, plan), [days, plan]);
  const bars = useMemo(() => periodBars(days, period === 7 ? 1 : 7), [days, period]);
  const chartLabels = period === 7 ? days.map(d => WEEKDAY_SHORT.format(toDate(d.date)).replace('.', '')) : bars.map(b => b.label);
  const totalKcal = Math.round(days.reduce((sum, d) => sum + (d.logged ? d.nutrition.kcal : 0), 0));
  const latest = weights.length ? weights[weights.length - 1] : null;
  const first = weights.length ? weights[0] : null;
  const delta = latest && first && latest.localDate !== first.localDate ? Math.round((latest.weightKg - first.weightKg) * 10) / 10 : null;

  async function saveWeight() {
    if (saving) return;
    const value = parseDecimal(weightValue);
    if (value === null || value < 30 || value > 400) { setError('Bitte gib ein gültiges Gewicht zwischen 30 und 400 kg ein.'); return; }
    setSaving(true); setError('');
    try {
      await saveWeightLog(db, logDate, value);
      setWeightValue(''); setRefresh(n => n + 1);
    } catch (err) {
      setError(`Gewicht konnte nicht gespeichert werden: ${(err as Error).message}`);
    } finally { setSaving(false); }
  }
  function confirmDeleteWeight() {
    Alert.alert('Gewichtseintrag löschen?', `Die Messung vom ${logDate} wird entfernt.`, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Löschen', style: 'destructive', onPress: () => deleteWeightLog(db, logDate)
        .then(() => setRefresh(n => n + 1))
        .catch(() => Alert.alert('Fehler', 'Gewicht konnte nicht gelöscht werden.')) },
    ]);
  }
  const weightForDate = weights.find(x => x.localDate === logDate);

  return <Screen>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 22, paddingBottom: TAB_BAR_SPACE, gap: 20 }}>
      <Heading size={32}>Dein Verlauf</Heading>
      <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="tablist">
        {([7, 30, 90] as const).map(value => <Pressable key={value} accessibilityRole="tab"
          accessibilityState={{ selected: period === value }} onPress={() => { setPeriod(value); setSelected(null); }}
          style={({ pressed }) => ({ flex: 1, borderRadius: 999, paddingVertical: 11, alignItems: 'center', opacity: pressed ? 0.8 : 1,
            backgroundColor: period === value ? palette.primary : palette.surface })}>
          <Text style={{ color: period === value ? palette.onPrimary : palette.muted, fontWeight: '600', fontSize: 13 }}>
            {value === 7 ? 'Diese Woche' : `${value} Tage`}
          </Text>
        </Pressable>)}
      </View>
      {error ? <Surface><Text accessibilityRole="alert" style={{ color: palette.danger }}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={() => setRefresh(r => r + 1)}><Text style={{ color: palette.primary }}>Erneut laden</Text></Pressable>
      </Surface> : null}
      {loading ? <ActivityIndicator color={palette.primary} size="large" /> : <>
        <View style={{ gap: 4 }}>
          <Text style={{ color: palette.text, fontSize: 18 }}>
            {period === 7 ? 'Kalorien gesamt: ' : 'Ø Kalorien pro Tag: '}
            <Text style={{ color: palette.accent }}>{period === 7 ? `${totalKcal.toLocaleString('de-DE')} kcal` : summary.avgCalories === null ? '—' : `${summary.avgCalories.toLocaleString('de-DE')} kcal`}</Text>
          </Text>
          <Muted style={{ fontSize: 12 }}>{period === 7 ? 'Tippe auf einen Punkt für die Tageswerte.' : 'Jeder Punkt ist der Durchschnitt eines 7-Tage-Abschnitts (nur Tage mit Einträgen).'}</Muted>
        </View>
        {summary.loggedDays === 0 ? <Surface style={{ alignItems: 'center', gap: 8, paddingVertical: 30 }}>
          <Ionicons name="analytics-outline" size={30} color={palette.subtle} />
          <Muted style={{ textAlign: 'center' }}>Erfasse deine ersten Mahlzeiten, um hier eine Entwicklung zu sehen.</Muted>
        </Surface> : <CalorieChart labels={chartLabels} values={bars.map(b => b.value)} target={plan?.dailyTargetKcal ?? null}
          selected={selected} onSelect={setSelected} />}
        {period === 7 && selected !== null && days[selected]?.logged ? <Pressable accessibilityRole="button"
          onPress={() => router.push({ pathname: '/(tabs)/diary', params: { date: days[selected].date } })}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.surface, borderRadius: 18, padding: 14, opacity: pressed ? 0.8 : 1 })}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: palette.text, fontWeight: '600' }}>{longDate(days[selected].date)}</Text>
            <Muted style={{ fontSize: 12 }}>E {Math.round(days[selected].nutrition.proteinG)} g · K {Math.round(days[selected].nutrition.carbsG)} g · F {Math.round(days[selected].nutrition.fatG)} g · {days[selected].entries} Einträge</Muted>
          </View>
          <Text style={{ color: palette.primary, fontWeight: '600', fontSize: 13 }}>Tagebuch</Text>
          <Ionicons name="chevron-forward" size={16} color={palette.primary} />
        </Pressable> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <StatTile label="Ø Kalorien" value={summary.avgCalories === null ? '—' : summary.avgCalories.toLocaleString('de-DE')} unit="kcal" icon="flame" color={palette.danger} />
          <StatTile label="Ø Eiweiß" value={summary.avgProtein === null ? '—' : String(summary.avgProtein)} unit="g" icon="barbell" color={palette.protein} />
          <StatTile label="Erfasst" value={`${summary.loggedDays}/${period}`} unit="Tage" icon="calendar" color={palette.carbs} />
          <StatTile label="Im Ziel ±10 %" value={summary.matchedGoalDays === null ? '—' : String(summary.matchedGoalDays)} unit="Tage" icon="pulse" color={palette.accent} />
        </View>
        <Muted style={{ fontSize: 12 }}>Durchschnitte nur über Tage mit Einträgen. Verglichen wird mit deinem aktuellen Kalorienziel.</Muted>
        {plan && profile ? <AdaptiveTargetCard plan={plan} profile={profile} onApplied={() => setRefresh(n => n + 1)} /> : null}
      </>}
      <Surface style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
          <Ionicons name="fitness-outline" size={22} color={palette.primary} />
          <Text style={{ fontSize: 18, fontWeight: '600', color: palette.text }}>Gewichtsentwicklung</Text>
        </View>
        <Muted style={{ fontSize: 12 }}>Messungen aus den letzten 365 Tagen.</Muted>
        <WeightTrend logs={weights} color={palette.primary} muted={palette.muted} />
        {latest ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <View><Muted>Letzte Messung</Muted><Text style={{ color: palette.text, fontWeight: '600', fontSize: 21 }}>{latest.weightKg.toLocaleString('de-DE')} kg</Text></View>
          <View style={{ alignItems: 'flex-end' }}><Muted>Veränderung seit Beginn</Muted>
            <Text style={{ color: palette.text, fontWeight: '600', fontSize: 21 }}>{delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toLocaleString('de-DE')} kg`}</Text></View>
        </View> : null}
        {profile?.targetWeightKg != null ? <Muted>Zielgewicht: {profile.targetWeightKg.toLocaleString('de-DE')} kg</Muted> : null}
        <Text style={{ color: palette.text, fontWeight: '600', fontSize: 15 }}>Gewicht eintragen</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 14, padding: 9, backgroundColor: palette.surface2 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Vortag für Gewicht" onPress={() => setLogDate(d => changeDay(d, -1))} style={{ padding: 9 }}>
            <Ionicons name="chevron-back" size={20} color={palette.text} />
          </Pressable>
          <View style={{ alignItems: 'center', gap: 3 }}>
            <Text style={{ color: palette.text, fontWeight: '600' }}>{logDate.split('-').reverse().join('.')}</Text>
            <Pressable accessibilityRole="button" onPress={() => setLogDate(localDateKey(new Date()))}><Text style={{ color: palette.primary, fontSize: 12 }}>Heute wählen</Text></Pressable>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Folgetag für Gewicht" disabled={logDate === localDateKey(new Date())}
            onPress={() => setLogDate(d => changeDay(d, 1))} style={{ padding: 9, opacity: logDate === localDateKey(new Date()) ? 0.25 : 1 }}>
            <Ionicons name="chevron-forward" size={20} color={palette.text} />
          </Pressable>
        </View>
        {weightForDate ? <Muted style={{ fontSize: 12 }}>Bereits eingetragen: {weightForDate.weightKg} kg. Speichern ersetzt die Messung für dieses Datum.</Muted> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <TextInput accessibilityLabel="Gewicht in Kilogramm" value={weightValue} onChangeText={setWeightValue}
            placeholder="z. B. 93,5" placeholderTextColor={palette.subtle} keyboardType="decimal-pad" maxLength={7}
            style={{ backgroundColor: palette.surface2, borderWidth: 0, borderRadius: 14,
              padding: 14, flex: 1, fontSize: 17, color: palette.text }} />
          <Pressable accessibilityRole="button" disabled={saving} onPress={saveWeight} style={{ paddingVertical: 16, paddingHorizontal: 18,
            backgroundColor: palette.primary, borderRadius: 14, opacity: saving ? 0.5 : 1 }}>
            <Text style={{ color: palette.onPrimary, fontWeight: '600' }}>Speichern</Text>
          </Pressable>
        </View>
        {weightForDate ? <Pressable accessibilityRole="button" onPress={confirmDeleteWeight} style={{ alignSelf: 'flex-start', padding: 6 }}>
          <Text style={{ color: palette.danger, fontWeight: '600', fontSize: 13 }}>Diese Messung löschen</Text>
        </Pressable> : null}
        <Muted style={{ fontSize: 12 }}>Eine Messung ändert deinen Kalorienplan nicht automatisch. Dein Berechnungsgewicht kannst du unter Einstellungen → Profil ändern und den Plan neu berechnen.</Muted>
      </Surface>
    </ScrollView>
  </Screen>;
}
