import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Screen, Heading, Muted, PrimaryButton, Surface, EntryDateNote } from '../components/UI';
import { MEALS } from '../domain/dashboard';
import { manualNutritionPer100g, parseDecimal, validateManualFood, type ManualFoodDraft } from '../domain/manualEntry';
import { scaleNutrition } from '../domain/nutrition';
import { entryDateFromParam } from '../domain/history';
import type { Food, Meal, DiaryEntry, NutritionValues, Profile } from '../domain/types';
import { getFoodById, getProfile, saveFoodAndDiaryEntry } from '../db/repositories';
import { useAppTheme } from '../theme/ThemeProvider';

const initialDraft: ManualFoodDraft = { name: '', portion: '100', kcal: '', carbs: '', protein: '', fat: '' };
function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 13)}`;
}
function initialFromFood(food: Food): ManualFoodDraft {
  return { name: food.name, portion: '100', kcal: String(food.nutritionPer100g.kcal), carbs: String(food.nutritionPer100g.carbsG),
    protein: String(food.nutritionPer100g.proteinG), fat: String(food.nutritionPer100g.fatG) };
}
function matchesOriginal(draft: ManualFoodDraft, food: Food | null, values: NutritionValues): boolean {
  return !!food && draft.name.trim() === food.name &&
    values.kcal === food.nutritionPer100g.kcal && values.carbsG === food.nutritionPer100g.carbsG &&
    values.proteinG === food.nutritionPer100g.proteinG && values.fatG === food.nutritionPer100g.fatG;
}

export default function FoodEntryScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { meal: mealParam, date: dateParam, foodId, barcode, draftName, draftKcal, draftCarbs, draftProtein, draftFat } = useLocalSearchParams<{ meal?: string; date?: string; foodId?: string; barcode?: string; draftName?: string; draftKcal?: string; draftCarbs?: string; draftProtein?: string; draftFat?: string }>();
  const { palette } = useAppTheme();
  const [meal, setMeal] = useState<Meal>(MEALS.some(x => x.id === mealParam) ? mealParam as Meal : 'snacks');
  const [food, setFood] = useState<Food | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [draft, setDraft] = useState<ManualFoodDraft>(() => ({ ...initialDraft, name: draftName ?? '', kcal: draftKcal ?? '', carbs: draftCarbs ?? '', protein: draftProtein ?? '', fat: draftFat ?? '' }));
  const [loading, setLoading] = useState(Boolean(foodId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([foodId ? getFoodById(db, foodId) : Promise.resolve(null), getProfile(db)])
      .then(([existing, p]) => {
        if (!active) return;
        setProfile(p);
        if (foodId && !existing) setError('Das gespeicherte Lebensmittel wurde nicht gefunden.');
        if (existing) { setFood(existing); setDraft(initialFromFood(existing)); }
      }).catch(() => { if (active) setError('Das Lebensmittel konnte nicht geladen werden.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, foodId]);

  const validation = validateManualFood(draft);
  const preview = useMemo(() => {
    if (validation) return null;
    return scaleNutrition(manualNutritionPer100g(draft), parseDecimal(draft.portion)!);
  }, [draft, validation]);

  function update(field: keyof ManualFoodDraft, value: string) {
    setDraft(current => ({ ...current, [field]: value }));
    setError('');
  }

  async function save() {
    if (saving) return;
    if (validation) { setError(validation); return; }
    setSaving(true); setError('');
    try {
      const nutritionPer100g = manualNutritionPer100g(draft);
      const nutrition = scaleNutrition(nutritionPer100g, parseDecimal(draft.portion)!);
      const useOriginal = matchesOriginal(draft, food, nutritionPer100g);
      const foodToSave: Food | null = useOriginal ? null : {
        id: food?.barcode ? food.id : newId('food'), barcode: food?.barcode || barcode || null, name: draft.name.trim(), brand: food?.brand ?? null,
        nutritionPer100g, ingredientsText: null, allergensTags: null, source: 'manual',
      };
      const now = new Date();
      const entry: DiaryEntry = {
        id: newId('entry'), localDate: entryDateFromParam(dateParam, now), meal, foodId: useOriginal ? food!.id : foodToSave!.id,
        foodNameSnapshot: draft.name.trim(), portionG: parseDecimal(draft.portion)!, nutrition,
        confidence: null, createdAt: now.toISOString(),
      };
      await saveFoodAndDiaryEntry(db, foodToSave, entry);
      router.replace({ pathname: '/(tabs)', params: { date: entryDateFromParam(dateParam) } });
    } catch (e) {
      setError(`Der Eintrag konnte nicht gespeichert werden. ${(e as Error).message}`);
    } finally { setSaving(false); }
  }

  function formField(label: string, field: keyof ManualFoodDraft, suffix: string, placeholder: string) {
    const numeric = field !== 'name';
    return <View style={{ gap: 7, flex: 1 }}>
      <Text style={{ color: palette.muted, fontWeight: '700', fontSize: 13 }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: palette.surface2, borderColor: palette.border, borderWidth: 1,
        borderRadius: 14, paddingHorizontal: 12, minHeight: 54 }}>
        <TextInput value={draft[field]} onChangeText={value => update(field, value)}
          accessibilityLabel={`${label}${suffix ? ` (${suffix})` : ''}`} keyboardType={numeric ? 'decimal-pad' : 'default'}
          maxLength={numeric ? 12 : 120} placeholder={placeholder} placeholderTextColor={palette.subtle}
          style={{ flex: 1, minWidth: 0, paddingVertical: 13, fontSize: 16, color: palette.text }} />
        {suffix ? <Text style={{ color: palette.subtle, fontSize: 12 }}>{suffix}</Text> : null}
      </View>
    </View>;
  }

  return <Screen>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 20, paddingBottom: 54, gap: 19 }}>
        <Pressable accessibilityRole="button" onPress={() => router.back()}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', paddingVertical: 8 }}>
          <Ionicons name="chevron-back" size={21} color={palette.muted} />
          <Text style={{ color: palette.muted, fontWeight: '600' }}>Zurück</Text>
        </Pressable>
        <Heading size={29}>{food ? 'Portion hinzufügen' : 'Lebensmittel erfassen'}</Heading>
        <EntryDateNote date={entryDateFromParam(dateParam)} />
        <Muted>Trage Nährwerte pro 100 g ein. Deine Portion wird automatisch umgerechnet. Gespeichert wird erst nach Bestätigung.</Muted>
        {loading ? <ActivityIndicator color={palette.primary} /> : <>
          <Surface style={{ gap: 16 }}>
            {formField('Lebensmittel', 'name', '', 'z. B. Haferflocken')}
            {formField('Portionsgröße', 'portion', 'g', '100')}
            <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700' }}>Nährwerte je 100 g</Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {formField('Kalorien', 'kcal', 'kcal', '350')}
              {formField('Kohlenhydrate', 'carbs', 'g', '50')}
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {formField('Eiweiß', 'protein', 'g', '12')}
              {formField('Fett', 'fat', 'g', '7')}
            </View>
          </Surface>
          <View style={{ gap: 10 }}>
            <Text style={{ color: palette.text, fontWeight: '700', fontSize: 16 }}>Mahlzeit auswählen</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {MEALS.map(m => <Pressable key={m.id} accessibilityRole="radio" accessibilityState={{ checked: meal === m.id }}
                onPress={() => setMeal(m.id)} style={{ paddingVertical: 11, paddingHorizontal: 15, borderRadius: 13,
                  borderWidth: 1, borderColor: meal === m.id ? palette.primary : palette.border,
                  backgroundColor: meal === m.id ? palette.primarySoft : palette.surface }}>
                <Text style={{ color: palette.text, fontSize: 13, fontWeight: '700' }}>{m.label}</Text>
              </Pressable>)}
            </View>
          </View>
          <Surface style={{ gap: 13, backgroundColor: palette.surface2 }}>
            <Text style={{ color: palette.muted, fontWeight: '700', fontSize: 12, letterSpacing: 1 }}>VORSCHAU DEINER PORTION</Text>
            <Text style={{ color: palette.text, fontSize: 29, fontWeight: '800' }}>{preview ? Math.round(preview.kcal) : '—'} <Text style={{ color: palette.muted, fontSize: 14 }}>kcal</Text></Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {([['Kohlenhydrate', preview?.carbsG, palette.carbs], ['Eiweiß', preview?.proteinG, palette.protein], ['Fett', preview?.fatG, palette.fat]] as const).map(([label, value, color]) =>
                <View key={label} style={{ gap: 5 }}><Text style={{ color, fontSize: 12, fontWeight: '600' }}>{label}</Text>
                  <Text style={{ color: palette.text, fontSize: 16, fontWeight: '800' }}>{value === undefined ? '—' : value} g</Text></View>)}
            </View>
          </Surface>
          {profile?.exclusionsNote ? <Surface style={{ flexDirection: 'row', gap: 10, borderColor: palette.fat }}>
            <Ionicons name="alert-circle-outline" size={23} color={palette.fat} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.text, fontWeight: '700' }}>Deinen Ernährungshinweis beachten</Text>
              <Muted>{profile.exclusionsNote}</Muted>
              <Muted style={{ fontSize: 12 }}>Ein automatischer Zutaten- und Allergenabgleich ist in dieser Phase noch nicht verfügbar.</Muted>
            </View>
          </Surface> : null}
          {error ? <Text accessibilityRole="alert" style={{ color: palette.danger, fontWeight: '600' }}>{error}</Text> : null}
          <Pressable accessibilityRole="button" disabled={saving} onPress={save}
            style={{ minHeight: 56, borderRadius: 18, backgroundColor: palette.primary, alignItems: 'center', justifyContent: 'center', opacity: saving ? 0.6 : 1 }}>
            {saving ? <ActivityIndicator color={palette.onPrimary} /> : <Text style={{ color: palette.onPrimary, fontSize: 16, fontWeight: '800' }}>Bestätigen & hinzufügen</Text>}
          </Pressable>
          <Text style={{ color: palette.subtle, textAlign: 'center', fontSize: 12 }}>Dein Eintrag wird nur lokal in SQLite gespeichert.</Text>
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  </Screen>;
}
