import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { Screen, Surface, Muted, Heading } from '../../components/UI';
import { getPlan, getProfile, listEntriesBetween, listWeightLogs, saveWeightLog, deleteWeightLog, type WeightLog } from '../../db/repositories';
import { changeDay, dailyHistory, periodBars, rollingKeys, summarizeHistory, type DailyNutrition } from '../../domain/history';
import { localDateKey } from '../../domain/nutrition';
import { parseDecimal } from '../../domain/manualEntry';
import type { NutritionPlan, Profile } from '../../domain/types';
import { useAppTheme } from '../../theme/ThemeProvider';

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
      setDays(dailyHistory(entries, keys));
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
  const chartTop = Math.max(plan?.dailyTargetKcal ?? 0, ...bars.map(x => x.value ?? 0), 1) * 1.08;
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
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 27, paddingBottom: 70, gap: 18 }}>
      <Heading size={31}>Dein Verlauf</Heading>
      <Muted>Deine echten Einträge – keine Demo-Werte. Tage ohne Daten werden nicht als Fastentage gewertet.</Muted>
      <View style={{ flexDirection: 'row', gap: 9 }}>
        {([7, 30, 90] as const).map(value => <Pressable key={value} accessibilityRole="button"
          accessibilityState={{ selected: period === value }} onPress={() => setPeriod(value)}
          style={{ flex: 1, borderRadius: 14, borderWidth: 1,
            borderColor: period === value ? palette.primary : palette.border,
            backgroundColor: period === value ? palette.primarySoft : palette.surface,
            paddingVertical: 14, alignItems: 'center' }}>
          <Text style={{ color: palette.text, fontWeight: '800' }}>{value} Tage</Text>
        </Pressable>)}
      </View>
      {error ? <Surface><Text accessibilityRole="alert" style={{ color: palette.danger }}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={() => setRefresh(r => r + 1)}><Text style={{ color: palette.primary }}>Erneut laden</Text></Pressable>
      </Surface> : null}
      {loading ? <ActivityIndicator color={palette.primary} size="large" /> : <>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Surface style={{ flex: 1, padding: 15, gap: 5 }}>
            <Muted style={{ fontSize: 12 }}>Ø Kalorien*</Muted>
            <Text style={{ fontWeight: '800', fontSize: 25, color: palette.text }}>{summary.avgCalories ?? '—'}</Text>
            <Muted style={{ fontSize: 12 }}>kcal</Muted>
          </Surface>
          <Surface style={{ flex: 1, padding: 15, gap: 5 }}>
            <Muted style={{ fontSize: 12 }}>Ø Eiweiß*</Muted>
            <Text style={{ fontWeight: '800', fontSize: 25, color: palette.text }}>{summary.avgProtein ?? '—'}</Text>
            <Muted style={{ fontSize: 12 }}>g</Muted>
          </Surface>
          <Surface style={{ flex: 1, padding: 15, gap: 5 }}>
            <Muted style={{ fontSize: 12 }}>Erfasste Tage</Muted>
            <Text style={{ fontWeight: '800', fontSize: 25, color: palette.text }}>{summary.loggedDays}/{period}</Text>
            <Muted style={{ fontSize: 12 }}>Tage</Muted>
          </Surface>
        </View>
        <Surface style={{ gap: 17 }}>
          <View style={{ flexDirection: 'row', gap: 9, alignItems: 'center' }}>
            <Ionicons name="stats-chart-outline" size={22} color={palette.primary} />
            <Text style={{ color: palette.text, fontSize: 18, fontWeight: '800' }}>Kalorienverlauf</Text>
          </View>
          {summary.loggedDays === 0 ? <Muted>Erfasse deine ersten Mahlzeiten, um hier eine Entwicklung zu sehen.</Muted> : <>
            <View style={{ flexDirection: 'row', height: 150, alignItems: 'flex-end', gap: 4, borderBottomWidth: 1, borderBottomColor: palette.border }}>
              {bars.map((bar, index) => <Pressable key={index} accessibilityRole="button"
                disabled={period !== 7 || !bar.loggedDays}
                onPress={() => router.push({ pathname: '/(tabs)/diary', params: { date: days[index].date } })}
                accessibilityLabel={`${bar.label} ${bar.value ?? 'Keine Daten'} kcal`}
                style={{ flex: 1, height: '100%', justifyContent: 'flex-end', gap: 4, alignItems: 'center' }}>
                <View style={{ width: '78%', maxWidth: 26, minHeight: 4,
                  height: bar.value === null ? 4 : Math.max(6, Math.round(bar.value / chartTop * 122)),
                  backgroundColor: bar.value === null ? palette.border : palette.primary, borderRadius: 5, opacity: bar.value === null ? 0.5 : 1 }} />
              </Pressable>)}
            </View>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {bars.map((bar, index) => <Text key={index} numberOfLines={1}
                style={{ flex: 1, textAlign: 'center', color: palette.subtle, fontSize: 9 }}>{bar.label}</Text>)}
            </View>
            <Muted style={{ fontSize: 12 }}>{period === 7 ? 'Tippe auf einen Balken, um den Tag im Tagebuch zu öffnen.' : 'Jeder Balken zeigt den Durchschnitt eines 7-Tage-Abschnitts – nur über Tage mit Einträgen.'}</Muted>
          </>}
          <Muted style={{ fontSize: 12 }}>* Durchschnitt nur für protokollierte Tage. {plan && summary.matchedGoalDays !== null ? `${summary.matchedGoalDays} von ${summary.loggedDays} Tagen liegen innerhalb ±10 % deines aktuellen Kalorienziels.` : ''}</Muted>
          <Muted style={{ fontSize: 12 }}>Das aktuelle Ziel wird als Vergleich verwendet; ältere Zieländerungen sind noch nicht historisiert.</Muted>
        </Surface>
      </>}
      <Surface style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
          <Ionicons name="fitness-outline" size={22} color={palette.primary} />
          <Text style={{ fontSize: 18, fontWeight: '800', color: palette.text }}>Gewichtsentwicklung</Text>
        </View>
        <Muted style={{ fontSize: 12 }}>Messungen aus den letzten 365 Tagen.</Muted>
        <WeightTrend logs={weights} color={palette.primary} muted={palette.muted} />
        {latest ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <View><Muted>Letzte Messung</Muted><Text style={{ color: palette.text, fontWeight: '800', fontSize: 21 }}>{latest.weightKg.toLocaleString('de-DE')} kg</Text></View>
          <View style={{ alignItems: 'flex-end' }}><Muted>Veränderung seit Beginn</Muted>
            <Text style={{ color: palette.text, fontWeight: '800', fontSize: 21 }}>{delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toLocaleString('de-DE')} kg`}</Text></View>
        </View> : null}
        {profile?.targetWeightKg != null ? <Muted>Zielgewicht: {profile.targetWeightKg.toLocaleString('de-DE')} kg</Muted> : null}
        <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>Gewicht eintragen</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 14, padding: 9, backgroundColor: palette.surface2 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Vortag für Gewicht" onPress={() => setLogDate(d => changeDay(d, -1))} style={{ padding: 9 }}>
            <Ionicons name="chevron-back" size={20} color={palette.text} />
          </Pressable>
          <View style={{ alignItems: 'center', gap: 3 }}>
            <Text style={{ color: palette.text, fontWeight: '700' }}>{logDate.split('-').reverse().join('.')}</Text>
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
            style={{ backgroundColor: palette.surface2, borderColor: palette.border, borderWidth: 1, borderRadius: 14,
              padding: 14, flex: 1, fontSize: 17, color: palette.text }} />
          <Pressable accessibilityRole="button" disabled={saving} onPress={saveWeight} style={{ paddingVertical: 16, paddingHorizontal: 18,
            backgroundColor: palette.primary, borderRadius: 14, opacity: saving ? 0.5 : 1 }}>
            <Text style={{ color: palette.onPrimary, fontWeight: '800' }}>Speichern</Text>
          </Pressable>
        </View>
        {weightForDate ? <Pressable accessibilityRole="button" onPress={confirmDeleteWeight} style={{ alignSelf: 'flex-start', padding: 6 }}>
          <Text style={{ color: palette.danger, fontWeight: '700', fontSize: 13 }}>Diese Messung löschen</Text>
        </Pressable> : null}
        <Muted style={{ fontSize: 12 }}>Eine Messung ändert deinen Kalorienplan nicht automatisch. Dein Berechnungsgewicht kannst du unter Einstellungen → Profil ändern und den Plan neu berechnen.</Muted>
      </Surface>
    </ScrollView>
  </Screen>;
}
