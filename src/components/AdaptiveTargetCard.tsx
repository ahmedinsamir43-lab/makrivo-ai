import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { ADAPTIVE_APPLIED_KEY, applyAdaptivePlan, getSetting, listEntriesBetween, listWeightLogs } from '../db/repositories';
import { ADAPTIVE_RULES, applyAdaptiveTarget, evaluateAdaptiveTarget, type AdaptiveResult } from '../domain/adaptive';
import { changeDay, dailyHistory, rollingKeys } from '../domain/history';
import { localDateKey } from '../domain/nutrition';
import type { NutritionPlan, Profile } from '../domain/types';
import { useAppTheme } from '../theme/ThemeProvider';

const dayNumber = (key: string) => { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };

/**
 * „Kalorienziel prüfen“: zeigt den Fortschritt bis genug Daten vorliegen und schlägt dann – nur nach Bestätigung –
 * ein angepasstes Ziel vor. Ohne Einträge passiert nichts.
 */
export function AdaptiveTargetCard({ plan, profile, onApplied }: { plan: NutritionPlan; profile: Profile; onApplied: () => void }) {
  const db = useSQLiteContext(); const { palette } = useAppTheme();
  const [result, setResult] = useState<AdaptiveResult | null>(null);
  const [saving, setSaving] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    const today = localDateKey(new Date());
    const yesterday = changeDay(today, -1);
    const keys = rollingKeys(yesterday, ADAPTIVE_RULES.windowDays);
    Promise.all([listEntriesBetween(db, keys[0], yesterday), listWeightLogs(db, keys[0], today), getSetting(db, ADAPTIVE_APPLIED_KEY)])
      .then(([entries, weights, applied]) => {
        if (!active) return;
        const days = dailyHistory(entries, keys).map(d => ({ date: d.date, logged: d.logged, kcal: d.nutrition.kcal }));
        const since = applied ? dayNumber(today) - dayNumber(applied) : null;
        const minimum = Math.max(plan.bmr, profile.biologicalSex === 'male' ? 1500 : 1200);
        setResult(evaluateAdaptiveTarget(days, weights, plan, minimum, since));
      })
      .catch(() => { if (active) setResult(null); });
    return () => { active = false; };
  }, [db, plan, profile.biologicalSex]));

  if (!result) return null;

  function confirm() {
    if (!result || result.status !== 'suggest' || saving) return;
    const r = result;
    Alert.alert('Kalorienziel anpassen?',
      `Neu: ${r.suggestedTarget.toLocaleString('de-DE')} kcal statt ${r.currentTarget.toLocaleString('de-DE')} kcal.\nEiweiß und Fett bleiben gleich, die Kohlenhydrate gleichen aus.`,
      [{ text: 'Abbrechen', style: 'cancel' }, { text: 'Übernehmen', onPress: () => {
        setSaving(true);
        applyAdaptivePlan(db, applyAdaptiveTarget(plan, r.suggestedTarget, r.observedTdee), localDateKey(new Date()))
          .then(onApplied)
          .catch(() => Alert.alert('Fehler', 'Das neue Ziel konnte nicht gespeichert werden.'))
          .finally(() => setSaving(false));
      } }]);
  }

  const tile = { backgroundColor: palette.surface, borderRadius: 22, padding: 16, gap: 10 } as const;
  const title = <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
    <Text style={{ color: palette.text, fontWeight: '500', fontSize: 15 }}>Kalorienziel prüfen</Text>
    <Ionicons name="sync" size={18} color={palette.primary} />
  </View>;

  if (result.status === 'insufficient') {
    const progress = Math.min(1, (Math.min(result.loggedDays / result.neededDays, 1) + Math.min(result.weighIns / result.neededWeighIns, 1)) / 2);
    return <View style={tile}>
      {title}
      <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19 }}>
        Sobald genug eingetragen ist, vergleicht die App deine echte Zufuhr mit deinem Gewichtsverlauf und schlägt bei Bedarf ein genaueres Ziel vor.
      </Text>
      <View style={{ height: 4, borderRadius: 4, backgroundColor: palette.surface2, overflow: 'hidden' }}>
        <View style={{ height: 4, width: `${Math.round(progress * 100)}%`, backgroundColor: palette.primary }} />
      </View>
      <Text style={{ color: palette.subtle, fontSize: 12 }}>
        Mahlzeiten: {result.loggedDays}/{result.neededDays} vollständige Tage · Gewicht: {result.weighIns}/{result.neededWeighIns} Messungen über mind. {ADAPTIVE_RULES.minWeightSpanDays} Tage
      </Text>
    </View>;
  }
  if (result.status === 'cooldown') return <View style={tile}>
    {title}
    <Text style={{ color: palette.muted, fontSize: 13 }}>Ziel wurde kürzlich angepasst. Nächste Prüfung in {result.daysLeft} Tagen.</Text>
  </View>;
  if (result.status === 'implausible') return <View style={tile}>
    {title}
    <Text style={{ color: palette.muted, fontSize: 13, lineHeight: 19 }}>
      Deine Einträge (Ø {result.avgIntake.toLocaleString('de-DE')} kcal) passen nicht zum Gewichtsverlauf ({result.weeklyChangeKg.toLocaleString('de-DE')} kg/Woche). Vermutlich fehlen Einträge – daher kein Vorschlag.
    </Text>
  </View>;

  return <View style={tile}>
    {title}
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: palette.subtle, fontSize: 12 }}>Gemessener Verbrauch</Text>
        <Text style={{ color: palette.text, fontSize: 24 }}>{result.observedTdee.toLocaleString('de-DE')}<Text style={{ color: palette.subtle, fontSize: 12 }}> kcal</Text></Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: palette.subtle, fontSize: 12 }}>Gewicht pro Woche</Text>
        <Text style={{ color: palette.text, fontSize: 24 }}>{result.weeklyChangeKg > 0 ? '+' : ''}{result.weeklyChangeKg.toLocaleString('de-DE')}<Text style={{ color: palette.subtle, fontSize: 12 }}> kg</Text></Text>
      </View>
    </View>
    {result.status === 'no_change' ? <Text style={{ color: palette.accent, fontSize: 14 }}>Dein Ziel passt – keine Änderung nötig.</Text> : <>
      <Text style={{ color: palette.text, fontSize: 15 }}>
        Vorschlag: <Text style={{ color: palette.accent }}>{result.suggestedTarget.toLocaleString('de-DE')} kcal</Text>
        <Text style={{ color: palette.muted }}> ({result.change > 0 ? '+' : ''}{result.change} kcal)</Text>
      </Text>
      <Pressable accessibilityRole="button" disabled={saving} onPress={confirm}
        style={({ pressed }) => ({ backgroundColor: palette.primary, borderRadius: 999, minHeight: 46, alignItems: 'center', justifyContent: 'center', opacity: saving ? 0.6 : pressed ? 0.85 : 1 })}>
        {saving ? <ActivityIndicator color={palette.onPrimary} /> : <Text style={{ color: palette.onPrimary, fontWeight: '600' }}>Ziel übernehmen</Text>}
      </Pressable>
    </>}
    <Text style={{ color: palette.subtle, fontSize: 11, lineHeight: 16 }}>Basis: Ø Zufuhr der letzten {ADAPTIVE_RULES.windowDays} Tage und Trend deiner Messungen. Pro Anpassung höchstens ±{ADAPTIVE_RULES.maxStepKcal} kcal.</Text>
  </View>;
}
