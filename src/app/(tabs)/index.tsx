import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Surface, Muted, Heading } from '../../components/UI';
import { MacroRing } from '../../components/MacroRing';
import { AddFoodMenu } from '../../components/AddFoodMenu';
import { useAppTheme } from '../../theme/ThemeProvider';
import { getPlan, getProfile, listEntries } from '../../db/repositories';
import { localDateKey } from '../../domain/nutrition';
import { calorieStatus, dayNutrition, MEALS, summarizeMeals } from '../../domain/dashboard';
import type { Meal, Profile, NutritionPlan, DiaryEntry } from '../../domain/types';

export default function TodayScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { palette } = useAppTheme();
  const { width } = useWindowDimensions();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [plan, setPlan] = useState<NutritionPlan | null>(null);
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedMeal, setSelectedMeal] = useState<Meal>('snacks');

  useFocusEffect(useCallback(() => {
    let active = true;
    Promise.all([getProfile(db), getPlan(db), listEntries(db, localDateKey(new Date()))])
      .then(([p, n, result]) => { if (active) { setProfile(p); setPlan(n); setEntries(result); setLoadError(''); } })
      .catch(() => { if (active) setLoadError('Das Dashboard konnte nicht geladen werden. Bitte erneut versuchen.'); });
    return () => { active = false; };
  }, [db, refresh]));

  const today = dayNutrition(entries);
  const status = calorieStatus(today.kcal, plan?.dailyTargetKcal ?? null);
  const mealGroups = summarizeMeals(entries);
  const ringSize = Math.max(76, Math.min(98, Math.floor((width - 90) / 3)));
  const dateLabel = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  function openMenu(meal: Meal = 'snacks') { setSelectedMeal(meal); setMenuOpen(true); }
  function navigateToBarcode() {
    setMenuOpen(false);
    router.push({ pathname: '/barcode-scanner', params: { meal: selectedMeal } });
  }
  function navigateToSearch() {
    setMenuOpen(false);
    router.push({ pathname: '/food-search', params: { meal: selectedMeal } });
  }

  return <Screen padded={false}>
    <ScrollView contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 26, paddingBottom: 128, gap: 21 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, gap: 5 }}>
          <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1.5, textTransform: 'uppercase' }}>{dateLabel}</Text>
          <Heading size={30}>{profile ? `Hallo, ${profile.firstName}.` : 'MAKRIVO AI'}</Heading>
        </View>
        <View style={{ backgroundColor: palette.surface, padding: 13, borderRadius: 18, borderColor: palette.border, borderWidth: 1 }}>
          <Ionicons name="sparkles-outline" size={24} color={palette.primary === '#2563EB' ? '#77A9FF' : palette.primary} />
        </View>
      </View>

      {loadError ? <Surface style={{ gap: 10 }}>
        <Text style={{ color: palette.danger, fontWeight: '700' }}>{loadError}</Text>
        <Pressable accessibilityRole="button" onPress={() => setRefresh(x => x + 1)}><Text style={{ color: palette.primary }}>Erneut laden</Text></Pressable>
      </Surface> : null}

      <Surface style={{ gap: 6, paddingVertical: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Muted>Kalorien heute</Muted>
          <Text style={{ color: palette.primary === '#2563EB' ? '#81AEFF' : palette.primary, fontWeight: '700', fontSize: 12 }}>TAGESZIEL</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 8, marginTop: 7 }}>
          <Text style={{ color: palette.text, fontSize: 48, fontWeight: '800', letterSpacing: -2.5 }}>{Math.round(today.kcal)}</Text>
          <Text style={{ color: palette.muted, fontSize: 16, fontWeight: '600' }}>/ {plan?.dailyTargetKcal ?? '—'} kcal</Text>
        </View>
        <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.min(100, Math.round(status.ratio * 100)) }}
          style={{ height: 9, borderRadius: 10, backgroundColor: palette.border, marginTop: 12, marginBottom: 9, overflow: 'hidden' }}>
          <View style={{ width: `${Math.min(100, Math.max(0, status.ratio * 100))}%` as `${number}%`, height: 9,
            backgroundColor: status.exceeded > 0 ? palette.danger : palette.primary, borderRadius: 10 }} />
        </View>
        {plan ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <Ionicons name={status.exceeded > 0 ? 'alert-circle-outline' : 'checkmark-circle-outline'} size={17}
            color={status.exceeded > 0 ? palette.danger : palette.success} />
          <Text style={{ color: status.exceeded > 0 ? palette.danger : palette.muted, fontWeight: '600' }}>
            {status.exceeded > 0 ? `${Math.round(status.exceeded)} kcal über deinem Ziel` : `${Math.round(status.remaining ?? 0)} kcal verbleibend`}
          </Text>
        </View> : <Muted>Erstelle zunächst deinen persönlichen Ernährungsplan.</Muted>}
      </Surface>

      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Heading size={21}>Makronährstoffe</Heading>
          <Muted style={{ fontSize: 12 }}>Ist / Soll</Muted>
        </View>
        <Surface style={{ flexDirection: 'row', gap: 2, paddingHorizontal: 9, paddingVertical: 23 }}>
          <MacroRing label="Kohlenhydrate" current={today.carbsG} target={plan?.carbsG ?? null} color={palette.carbs} size={ringSize} />
          <MacroRing label="Eiweiß" current={today.proteinG} target={plan?.proteinG ?? null} color={palette.protein} size={ringSize} />
          <MacroRing label="Fett" current={today.fatG} target={plan?.fatG ?? null} color={palette.fat} size={ringSize} />
        </Surface>
        <Muted style={{ fontSize: 12 }}>Bei Überschreitung wird der entsprechende Ring rot markiert.</Muted>
      </View>

      {plan ? <Pressable accessibilityRole="button" accessibilityLabel="Smarte Essensempfehlungen anzeigen"
        onPress={() => router.push('/recommendations')} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
        <Surface style={{ gap: 11, backgroundColor: palette.surface2, borderColor: palette.primarySoft }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="sparkles" size={23} color="#83AEFF" />
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.text, fontSize: 17, fontWeight: '800' }}>Was soll ich noch essen?</Text>
              <Muted style={{ fontSize: 12 }}>Smarte Vorschläge aus deinen früheren Mahlzeiten</Muted>
            </View>
            <Ionicons name="chevron-forward" size={19} color={palette.muted} />
          </View>
          <Text style={{ color: palette.muted, fontSize: 13 }}>
            Noch {Math.round(status.remaining ?? 0)} kcal und {Math.max(0, Math.round(plan.proteinG - today.proteinG))} g Eiweiß offen.
            Finde passende Portionen und Kombinationen.
          </Text>
        </Surface>
      </Pressable> : null}

      {!plan ? <Surface style={{ gap: 12 }}>
        <Text style={{ fontSize: 18, fontWeight: '700', color: palette.text }}>Deinen Plan erstellen</Text>
        <Muted>Berechne dein Kalorienziel und deine Makros in wenigen Schritten.</Muted>
        <Pressable accessibilityRole="button" onPress={() => router.push('/onboarding')}>
          <Text style={{ color: palette.primary, fontWeight: '700' }}>Onboarding starten  ›</Text>
        </Pressable>
      </Surface> : null}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 3 }}>
        <Heading size={21}>Mahlzeiten</Heading>
        <Text style={{ color: palette.muted, fontSize: 12 }}>{entries.length} {entries.length === 1 ? 'Eintrag' : 'Einträge'}</Text>
      </View>
      {mealGroups.map(group => {
        const definition = MEALS.find(m => m.id === group.meal)!;
        return <Surface key={group.meal} style={{ paddingVertical: 16, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
            <View style={{ width: 43, height: 43, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surface2 }}>
              <Ionicons name={definition.icon as React.ComponentProps<typeof Ionicons>['name']} size={21} color={palette.muted} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: palette.text, fontSize: 16, fontWeight: '700' }}>{definition.label}</Text>
              <Text style={{ color: palette.muted, fontSize: 13 }}>{Math.round(group.nutrition.kcal)} kcal · {group.entries.length} {group.entries.length === 1 ? 'Eintrag' : 'Einträge'}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`${definition.label} hinzufügen`} hitSlop={10} onPress={() => openMenu(group.meal)}
              style={{ width: 41, height: 41, borderRadius: 14, backgroundColor: palette.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="add" size={23} color={palette.primary === '#2563EB' ? '#8BB6FF' : palette.primary} />
            </Pressable>
          </View>
          {group.entries.length ? <View style={{ paddingTop: 10, borderTopWidth: 1, borderColor: palette.border, gap: 8 }}>
            {group.entries.slice(0, 3).map(item => <View key={item.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text numberOfLines={1} style={{ color: palette.muted, fontSize: 13, flex: 1 }}>{item.foodNameSnapshot} · {Math.round(item.portionG)} g</Text>
              <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>{Math.round(item.nutrition.kcal)} kcal</Text>
            </View>)}
            {group.entries.length > 3 ? <Muted style={{ fontSize: 12 }}>+ {group.entries.length - 3} weitere</Muted> : null}
          </View> : null}
        </Surface>;
      })}
    </ScrollView>
    <Pressable accessibilityRole="button" accessibilityLabel="Lebensmittel erfassen" onPress={() => openMenu()}
      style={({ pressed }) => ({ position: 'absolute', right: 23, bottom: 24, width: 64, height: 64, borderRadius: 22,
        backgroundColor: palette.primary, justifyContent: 'center', alignItems: 'center', opacity: pressed ? 0.84 : 1,
        elevation: 12, shadowColor: palette.primary, shadowOpacity: 0.30, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } })}>
      <Ionicons name="add" color="#FFFFFF" size={34} />
    </Pressable>
    <AddFoodMenu visible={menuOpen} onClose={() => setMenuOpen(false)} onSearch={navigateToSearch}
      onBarcode={navigateToBarcode} onPhoto={() => { setMenuOpen(false); router.push({ pathname: '/photo-analysis', params: { meal: selectedMeal } }); }} />
  </Screen>;
}
