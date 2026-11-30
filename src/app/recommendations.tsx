import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Screen, Surface, Heading, Muted } from '../components/UI';
import { useAppTheme } from '../theme/ThemeProvider';
import { dayNutrition, MEALS } from '../domain/dashboard';
import { addNutrition, localDateKey, scaleNutrition } from '../domain/nutrition';
import { parseDecimal } from '../domain/manualEntry';
import { mealForHour, recommendFromHistory, type FoodSuggestion, type HistoricalObservation, type SuggestedItem } from '../domain/recommendations';
import type { DiaryEntry, Meal, NutritionPlan, Profile } from '../domain/types';
import { getPlan, getProfile, listEntries, listHistoricalEntries, saveSuggestedItems } from '../db/repositories';

export default function RecommendationsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { palette } = useAppTheme();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [plan, setPlan] = useState<NutritionPlan | null>(null);
  const [today, setToday] = useState<DiaryEntry[]>([]);
  const [history, setHistory] = useState<HistoricalObservation[]>([]);
  const [meal, setMeal] = useState<Meal>(() => mealForHour(new Date().getHours()));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<FoodSuggestion | null>(null);
  const [draftPortions, setDraftPortions] = useState<Record<string, string>>({});
  const [reload, setReload] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    const date = new Date();
    const since = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 180);
    setLoading(true);
    Promise.all([
      getProfile(db), getPlan(db), listEntries(db, localDateKey(date)),
      listHistoricalEntries(db, localDateKey(date), localDateKey(since)),
    ]).then(([p, n, entries, previous]) => {
      if (active) { setProfile(p); setPlan(n); setToday(entries); setHistory(previous); setError(''); }
    }).catch(() => { if (active) setError('Deine Empfehlungen konnten nicht geladen werden.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, reload]));

  const result = useMemo(() => plan && profile ? recommendFromHistory({
    plan, consumed: dayNutrition(today), history, meal,
    dietStyle: profile.dietStyle, exclusionsNote: profile.exclusionsNote,
  }) : null, [plan, profile, today, history, meal]);

  const editedItems = useMemo<SuggestedItem[] | null>(() => {
    if (!editing) return null;
    const result: SuggestedItem[] = [];
    for (const item of editing.items) {
      const portion = parseDecimal(draftPortions[item.key] ?? '');
      if (portion === null || portion < 1 || portion > 5000) return null;
      const per100 = (value: number) => value * 100 / item.portionG;
      const baseline: SuggestedItem['nutrition'] = {
        kcal: per100(item.nutrition.kcal),
        carbsG: per100(item.nutrition.carbsG),
        proteinG: per100(item.nutrition.proteinG),
        fatG: per100(item.nutrition.fatG),
      };
      result.push({ ...item, portionG: portion, nutrition: scaleNutrition(baseline, portion) });
    }
    return result;
  }, [editing, draftPortions]);
  const editedTotals = useMemo(() => editedItems ? addNutrition(editedItems.map(i => i.nutrition)) : null, [editedItems]);

  const openEditor = (suggestion: FoodSuggestion) => {
    if (saving) return;
    setDraftPortions(Object.fromEntries(suggestion.items.map(item => [item.key, String(item.portionG)])));
    setEditing(suggestion);
  };

  const confirmEdited = () => {
    if (!editing || !editedItems || !editedTotals || saving) return;
    const exceeded = editedTotals.kcal > (result?.gap.kcal ?? 0) + 0.06;
    const description = editedItems.map(item => `${item.name}: ${item.portionG} g`).join('\n');
    Alert.alert(exceeded ? 'Kalorienbudget überschritten' : 'Eintrag bestätigen?',
      `${description}\n\nGesamt: ${Math.round(editedTotals.kcal)} kcal · ${Math.round(editedTotals.proteinG)} g Eiweiß.\n${exceeded ? 'Diese Portion überschreitet deine verbleibenden Kalorien.\n' : ''}Bitte Nährwerte und mögliche Allergene kontrollieren.`,
      [{ text: 'Abbrechen', style: 'cancel' }, { text: exceeded ? 'Trotzdem eintragen' : 'Jetzt eintragen', onPress: () => { void saveSuggestion(editedItems, editing.id); } }]);
  };

  const saveSuggestion = async (items: SuggestedItem[], id: string) => {
    setSaving(id);
    try {
      await saveSuggestedItems(db, items, meal, localDateKey(new Date()));
      setEditing(null);
      router.back();
    } catch {
      Alert.alert('Nicht gespeichert', 'Der Vorschlag konnte nicht übernommen werden. Bitte erneut versuchen.');
    } finally { setSaving(null); }
  };

  return <Screen>
    <ScrollView contentContainerStyle={{ paddingTop: 20, paddingBottom: 70, gap: 20 }}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 8, alignSelf: 'flex-start' }}>
        <Ionicons name="chevron-back" color={palette.muted} size={21} /><Text style={{ color: palette.muted, fontWeight: '600' }}>Zurück</Text>
      </Pressable>
      <View style={{ gap: 9 }}>
        <View style={{ flexDirection: 'row', gap: 9, alignItems: 'center' }}>
          <Ionicons name="sparkles" color={palette.primary === '#2563EB' ? '#84B5FF' : palette.primary} size={21} />
          <Text style={{ color: palette.primary === '#2563EB' ? '#84B5FF' : palette.primary, fontSize: 12, fontWeight: '800', letterSpacing: 1.3 }}>SMART EMPFEHLUNGEN</Text>
        </View>
        <Heading size={30}>Was soll ich noch essen?</Heading>
        <Muted>Passende Portionen und Kombinationen aus deinem bisherigen Ernährungstagebuch – lokal berechnet, ohne automatische Speicherung.</Muted>
      </View>

      {loading ? <ActivityIndicator size="large" color={palette.primary} /> : error ? <Surface style={{ gap: 10 }}>
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={() => setReload(x => x + 1)}><Text style={{ color: palette.primary, fontWeight: '700' }}>Erneut versuchen</Text></Pressable>
      </Surface> : !result ? <Surface style={{ gap: 12 }}><Heading size={18}>Noch kein Ernährungsplan</Heading>
        <Muted>Schließe dein Onboarding ab, damit passende Empfehlungen entstehen.</Muted>
        <Pressable accessibilityRole="button" onPress={() => router.push('/onboarding')}><Text style={{ color: palette.primary, fontWeight: '700' }}>Onboarding öffnen</Text></Pressable>
      </Surface> : <>
        <Surface style={{ gap: 13, backgroundColor: palette.surface2 }}>
          <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1 }}>HEUTE NOCH OFFEN</Text>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 9, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 40, fontWeight: '800', color: palette.text }}>{Math.round(result.gap.kcal)}</Text>
            <Text style={{ color: palette.muted, fontSize: 16, fontWeight: '700' }}>kcal</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 9, flexWrap: 'wrap' }}>
            {([
              ['Eiweiß', result.gap.proteinG, palette.protein],
              ['Kohlenhydrate', result.gap.carbsG, palette.carbs],
              ['Fett', result.gap.fatG, palette.fat],
            ] as const).map(([label, amount, color]) => <View key={label} style={{ borderRadius: 12, backgroundColor: palette.surface, paddingHorizontal: 12, paddingVertical: 10, gap: 5 }}>
              <Text style={{ color: palette.muted, fontSize: 11 }}>{label}</Text>
              <Text style={{ color, fontWeight: '800', fontSize: 16 }}>{Math.round(amount)} g</Text>
            </View>)}
          </View>
        </Surface>

        {result.notices.map(notice => <View key={notice} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 14, borderRadius: 16, backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1 }}>
          <Ionicons name="information-circle-outline" color={palette.fat} size={20} />
          <Text style={{ color: palette.muted, fontSize: 13, flex: 1, lineHeight: 19 }}>{notice}</Text>
        </View>)}

        <View style={{ gap: 11 }}>
          <Heading size={18}>Für welche Mahlzeit?</Heading>
          <View style={{ flexDirection: 'row', gap: 7, flexWrap: 'wrap' }}>
            {MEALS.map(option => <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ checked: meal === option.id }}
              onPress={() => setMeal(option.id)} style={{ borderRadius: 13, paddingVertical: 10, paddingHorizontal: 13,
                borderColor: meal === option.id ? palette.primary : palette.border, borderWidth: 1,
                backgroundColor: meal === option.id ? palette.primarySoft : palette.surface }}>
              <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>{option.label}</Text>
            </Pressable>)}
          </View>
        </View>

        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 5 }}>
            <Heading size={21}>Deine Vorschläge</Heading>
            <Text style={{ color: palette.muted, fontSize: 12 }}>{result.historicalFoodCount} bekannte Lebensmittel</Text>
          </View>
          {result.suggestions.length === 0 ? <Surface style={{ gap: 10, paddingVertical: 28 }}>
            <Ionicons name="restaurant-outline" color={palette.subtle} size={30} />
            <Text style={{ color: palette.text, fontSize: 17, fontWeight: '700' }}>Noch keine passenden Vorschläge</Text>
            <Muted>Erfasse an mehreren Tagen Lebensmittel, damit die App deine typischen Mahlzeiten kennenlernen kann.</Muted>
            <Pressable onPress={() => router.push('/food-search')} accessibilityRole="button"><Text style={{ color: palette.primary, fontWeight: '700' }}>Lebensmittel erfassen</Text></Pressable>
          </Surface> : result.suggestions.map((suggestion, index) => <Surface key={suggestion.id} style={{ gap: 13 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: palette.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>VORSCHLAG {index + 1}</Text>
                <Text style={{ color: palette.text, fontSize: 19, fontWeight: '800', lineHeight: 26 }}>{suggestion.items.map(i => i.name).join(' + ')}</Text>
              </View>
              <View style={{ padding: 10, backgroundColor: palette.primarySoft, borderRadius: 12 }}><Ionicons name="sparkles-outline" color="#8BB6FF" size={19} /></View>
            </View>
            {suggestion.items.map(item => <View key={item.key} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <Text numberOfLines={2} style={{ flex: 1, color: palette.muted, fontSize: 14 }}>{item.name}{item.estimated ? ' · geschätzt' : ''}</Text>
              <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14 }}>{item.portionG} g</Text>
            </View>)}
            <View style={{ backgroundColor: palette.surface2, borderRadius: 14, padding: 13, gap: 8 }}>
              <Text style={{ color: palette.text, fontWeight: '800', fontSize: 23 }}>{Math.round(suggestion.nutrition.kcal)} kcal</Text>
              <Text style={{ color: palette.muted, fontSize: 13 }}>Eiweiß {Math.round(suggestion.nutrition.proteinG)} g  ·  KH {Math.round(suggestion.nutrition.carbsG)} g  ·  Fett {Math.round(suggestion.nutrition.fatG)} g</Text>
            </View>
            <Muted style={{ fontSize: 12 }}>{suggestion.explanation}</Muted>
            <Pressable accessibilityRole="button" disabled={!!saving} onPress={() => openEditor(suggestion)}
              style={({ pressed }) => ({ backgroundColor: palette.primary, borderRadius: 15, minHeight: 49,
                alignItems: 'center', justifyContent: 'center', opacity: !!saving || pressed ? 0.65 : 1 })}>
              {saving === suggestion.id ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14 }}>Portionen prüfen & anpassen</Text>}
            </Pressable>
          </Surface>)}
        </View>
        <Muted style={{ fontSize: 12 }}>Empfehlungen basieren ausschließlich auf deinen erfassten Lebensmitteln und deren früheren Nährwertangaben. Nicht mit einer medizinischen Empfehlung oder verifizierten Allergenkontrolle gleichzusetzen.</Muted>
      </>}
    </ScrollView>
    <Modal visible={!!editing} transparent animationType="slide" onRequestClose={() => { if (!saving) setEditing(null); }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#000000AA' }}>
        <View style={{ backgroundColor: palette.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 23, paddingTop: 24, paddingBottom: 42, gap: 15, maxHeight: '86%' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Heading size={23}>Vorschlag anpassen</Heading>
            <Pressable accessibilityRole="button" accessibilityLabel="Schließen" onPress={() => setEditing(null)} disabled={!!saving}>
              <Ionicons name="close-circle" size={28} color={palette.muted} />
            </Pressable>
          </View>
          <Muted>Portionen in Gramm ändern. Kalorien und Makros werden sofort neu berechnet.</Muted>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
            {editing?.items.map(item => <View key={item.key} style={{ gap: 8 }}>
              <Text style={{ color: palette.text, fontWeight: '700', fontSize: 15 }}>{item.name}{item.estimated ? ' · Schätzung' : ''}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: palette.surface2, borderWidth: 1, borderColor: palette.border, borderRadius: 14, paddingHorizontal: 14 }}>
                <TextInput accessibilityLabel={`Portion ${item.name} in Gramm`} keyboardType="decimal-pad" value={draftPortions[item.key] ?? ''}
                  onChangeText={value => setDraftPortions(previous => ({ ...previous, [item.key]: value }))}
                  style={{ flex: 1, fontSize: 18, paddingVertical: 13, color: palette.text }} />
                <Text style={{ color: palette.muted }}>g</Text>
              </View>
            </View>)}
            {editedTotals ? <Surface style={{ gap: 9 }}>
              <Text style={{ color: palette.text, fontSize: 26, fontWeight: '800' }}>{Math.round(editedTotals.kcal)} kcal</Text>
              <Muted>Eiweiß {Math.round(editedTotals.proteinG)} g · KH {Math.round(editedTotals.carbsG)} g · Fett {Math.round(editedTotals.fatG)} g</Muted>
              {result && editedTotals.kcal > result.gap.kcal + 0.06 ?
                <Text style={{ color: palette.danger, fontSize: 13, fontWeight: '600' }}>Diese Portion übersteigt dein verbleibendes Kalorienziel.</Text> : null}
            </Surface> : <Text accessibilityRole="alert" style={{ color: palette.danger }}>Bitte gültige Portionsgrößen zwischen 1 g und 5.000 g eingeben.</Text>}
            {profile?.exclusionsNote ? <Muted style={{ fontSize: 12 }}>Deine Notiz: {profile.exclusionsNote}. Zutaten und Allergene selbst überprüfen.</Muted> : null}
          </ScrollView>
          <Pressable accessibilityRole="button" onPress={confirmEdited} disabled={!editedItems || !!saving}
            style={{ minHeight: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.primary,
              opacity: !editedItems || saving ? 0.45 : 1 }}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 16 }}>Bestätigen & eintragen</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </Screen>;
}
