import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Surface, Muted, Heading, MacroTile, WeekStrip, ProgressRing, TAB_BAR_SPACE } from '../../components/UI';
import { AddFoodMenu } from '../../components/AddFoodMenu';
import { useAppTheme } from '../../theme/ThemeProvider';
import { getPlan, getProfile, listEntries } from '../../db/repositories';
import { localDateKey } from '../../domain/nutrition';
import { entryDateFromParam } from '../../domain/history';
import { coachingTips } from '../../domain/coaching';
import { calorieStatus, dayNutrition, mealRecommendation, MEALS, summarizeMeals } from '../../domain/dashboard';
import type { Meal, Profile, NutritionPlan, DiaryEntry } from '../../domain/types';

export default function TodayScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { palette } = useAppTheme();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [plan, setPlan] = useState<NutritionPlan | null>(null);
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedMeal, setSelectedMeal] = useState<Meal>('snacks');
  const { date: dateParam } = useLocalSearchParams<{ date?: string }>();
  const [day, setDay] = useState(() => entryDateFromParam(dateParam));
  useEffect(() => { if (dateParam) setDay(entryDateFromParam(dateParam)); }, [dateParam]);
  const isToday = day === localDateKey(new Date());

  useFocusEffect(useCallback(() => {
    let active = true;
    Promise.all([getProfile(db), getPlan(db), listEntries(db, day)])
      .then(([p, n, result]) => { if (active) { setProfile(p); setPlan(n); setEntries(result); setLoadError(''); } })
      .catch(() => { if (active) setLoadError('Das Dashboard konnte nicht geladen werden. Bitte erneut versuchen.'); });
    return () => { active = false; };
  }, [db, day, refresh]));

  const today = dayNutrition(entries);
  const status = calorieStatus(today.kcal, plan?.dailyTargetKcal ?? null);
  const mealGroups = summarizeMeals(entries);
  const [dy, dm, dd] = day.split('-').map(Number);
  const dateLabel = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(dy, dm - 1, dd));
  const progress = Math.min(100, Math.max(0, status.ratio * 100));

  function recommendation(meal: Meal): string {
    const range = mealRecommendation(meal, plan?.dailyTargetKcal ?? null);
    return range ? `Empfohlen: ${range.min}–${range.max} kcal` : 'Noch keine Einträge';
  }

  function openMenu(meal: Meal = 'snacks') { setSelectedMeal(meal); setMenuOpen(true); }
  function navigateToBarcode() {
    setMenuOpen(false);
    router.push({ pathname: '/barcode-scanner', params: { meal: selectedMeal, date: day } });
  }
  function navigateToSearch() {
    setMenuOpen(false);
    router.push({ pathname: '/food-search', params: { meal: selectedMeal, date: day } });
  }

  return <Screen padded={false}>
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 22, paddingBottom: TAB_BAR_SPACE + 70, gap: 20 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: palette.muted, fontSize: 13, fontWeight: '500' }}>{dateLabel}</Text>
          <Heading size={32}>{!isToday ? 'Nachtragen' : profile ? `Hallo, ${profile.firstName}` : 'Makrivo'}</Heading>
        </View>
        {plan ? <Pressable accessibilityRole="button" accessibilityLabel="Smarte Essensempfehlungen anzeigen" onPress={() => router.push('/recommendations')}
          style={({ pressed }) => ({ backgroundColor: palette.surface, width: 46, height: 46, borderRadius: 999, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
          <Ionicons name="sparkles-outline" size={21} color={palette.primary} />
        </Pressable> : null}
      </View>

      <WeekStrip selected={day} onSelect={setDay} />

      {loadError ? <Surface style={{ gap: 10 }}>
        <Text style={{ color: palette.danger, fontWeight: '600' }}>{loadError}</Text>
        <Pressable accessibilityRole="button" onPress={() => setRefresh(x => x + 1)}><Text style={{ color: palette.primary }}>Erneut laden</Text></Pressable>
      </Surface> : null}

      <View accessible accessibilityRole="progressbar" accessibilityLabel={isToday ? 'Kalorien heute' : 'Kalorien am gewählten Tag'}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(progress) }} style={{ gap: 4, marginTop: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexShrink: 1 }}>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: palette.text, fontSize: 64, fontWeight: '400', letterSpacing: -3 }}>{Math.round(today.kcal)}</Text>
            <Text style={{ color: palette.text, fontSize: 30, fontWeight: '400', letterSpacing: -1 }}>kcal</Text>
          </View>
          {plan ? <ProgressRing ratio={status.ratio} over={status.exceeded > 0} size={74} /> : null}
        </View>
        {plan ? <Text style={{ color: status.exceeded > 0 ? palette.danger : palette.muted, fontSize: 16 }}>
          {status.exceeded > 0 ? `${Math.round(status.exceeded)} kcal über Ziel` : `${Math.round(status.remaining ?? 0)} kcal übrig`}
          <Text style={{ color: palette.subtle }}>  ·  Ziel {plan.dailyTargetKcal}</Text>
        </Text> : <Muted>Erstelle zunächst deinen persönlichen Ernährungsplan.</Muted>}
        <View style={{ height: 4, borderRadius: 4, backgroundColor: palette.surface2, marginTop: 12, overflow: 'hidden' }}>
          <View style={{ width: `${progress}%` as `${number}%`, height: 4, borderRadius: 4,
            backgroundColor: status.exceeded > 0 ? palette.danger : palette.accent }} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <MacroTile label="Eiweiß" current={today.proteinG} target={plan?.proteinG ?? null} color={palette.protein} />
        <MacroTile label="Kohlenhydrate" current={today.carbsG} target={plan?.carbsG ?? null} color={palette.carbs} />
        <MacroTile label="Fett" current={today.fatG} target={plan?.fatG ?? null} color={palette.fat} />
      </View>

      {profile && plan && isToday ? (() => {
        const top = coachingTips(profile, plan)[0];
        return <Pressable accessibilityRole="button" accessibilityLabel={`Tipp: ${top.title}. Alle Tipps öffnen`} onPress={() => router.push('/tips')}
          style={({ pressed }) => ({ backgroundColor: palette.surface, borderRadius: 22, padding: 16, gap: 8, opacity: pressed ? 0.85 : 1 })}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: palette.text, fontWeight: '500', fontSize: 14 }}>Tipp für dein Ziel</Text>
            <Ionicons name="bulb" size={18} color={palette.accent} />
          </View>
          <Text style={{ color: palette.text, fontSize: 18 }}>{top.title}</Text>
          <Text numberOfLines={2} style={{ color: palette.muted, fontSize: 13, lineHeight: 19 }}>{top.body}</Text>
          <Text style={{ color: palette.primary, fontSize: 13, fontWeight: '600' }}>Alle Tipps ansehen</Text>
        </Pressable>;
      })() : null}

      {plan && isToday ? <Pressable accessibilityRole="button" accessibilityLabel="Smarte Essensempfehlungen anzeigen"
        onPress={() => router.push('/recommendations')} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
        <Surface style={{ gap: 10, backgroundColor: palette.primarySoft, borderColor: palette.primarySoft }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="sparkles" size={22} color={palette.primary} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.text, fontSize: 17, fontWeight: '600' }}>Was soll ich noch essen?</Text>
              <Muted style={{ fontSize: 12 }}>Smarte Vorschläge aus deinen früheren Mahlzeiten</Muted>
            </View>
            <Ionicons name="chevron-forward" size={19} color={palette.muted} />
          </View>
          <Text style={{ color: palette.muted, fontSize: 13 }}>
            Noch {Math.round(status.remaining ?? 0)} kcal und {Math.max(0, Math.round(plan.proteinG - today.proteinG))} g Eiweiß offen.
          </Text>
        </Surface>
      </Pressable> : null}

      {!plan ? <Surface style={{ gap: 12 }}>
        <Text style={{ fontSize: 18, fontWeight: '600', color: palette.text }}>Deinen Plan erstellen</Text>
        <Muted>Berechne dein Kalorienziel und deine Makros in wenigen Schritten.</Muted>
        <Pressable accessibilityRole="button" onPress={() => router.push('/onboarding')}>
          <Text style={{ color: palette.primary, fontWeight: '600' }}>Onboarding starten  ›</Text>
        </Pressable>
      </Surface> : null}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
        <Heading size={22}>Mahlzeiten</Heading>
        <Text style={{ color: palette.muted, fontSize: 12 }}>{entries.length} {entries.length === 1 ? 'Eintrag' : 'Einträge'}</Text>
      </View>
      {mealGroups.map(group => {
        const definition = MEALS.find(m => m.id === group.meal)!;
        return <Surface key={group.meal} style={{ paddingVertical: 16, gap: 12, borderRadius: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
            <View style={{ width: 42, height: 42, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surface2 }}>
              <Ionicons name={definition.icon as React.ComponentProps<typeof Ionicons>['name']} size={20} color={palette.muted} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>{definition.label}</Text>
              <Text style={{ color: palette.subtle, fontSize: 12 }}>
                {group.entries.length ? `${Math.round(group.nutrition.kcal)} kcal · ` : ''}
                {recommendation(group.meal)}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`${definition.label} hinzufügen`} hitSlop={10} onPress={() => openMenu(group.meal)}
              style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 999, backgroundColor: palette.surface2, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
              <Ionicons name="add" size={22} color={palette.text} />
            </Pressable>
          </View>
          {group.entries.length ? <View style={{ paddingTop: 10, borderTopWidth: 1, borderColor: palette.surface2, gap: 8 }}>
            {group.entries.slice(0, 3).map(item => <View key={item.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text numberOfLines={1} style={{ color: palette.muted, fontSize: 13, flex: 1 }}>{item.foodNameSnapshot} · {Math.round(item.portionG)} g</Text>
              <Text style={{ color: palette.text, fontSize: 13, fontWeight: '500' }}>{Math.round(item.nutrition.kcal)} kcal</Text>
            </View>)}
            {group.entries.length > 3 ? <Muted style={{ fontSize: 12 }}>+ {group.entries.length - 3} weitere</Muted> : null}
          </View> : null}
        </Surface>;
      })}
    </ScrollView>
    <Pressable accessibilityRole="button" accessibilityLabel="Lebensmittel erfassen" onPress={() => openMenu()}
      style={({ pressed }) => ({ position: 'absolute', right: 24, bottom: 104, width: 62, height: 62, borderRadius: 999,
        backgroundColor: palette.primary, justifyContent: 'center', alignItems: 'center', opacity: pressed ? 0.84 : 1,
        elevation: 12, shadowColor: palette.primary, shadowOpacity: 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } })}>
      <Ionicons name="add" color={palette.onPrimary} size={32} />
    </Pressable>
    <AddFoodMenu visible={menuOpen} onClose={() => setMenuOpen(false)} onSearch={navigateToSearch}
      onBarcode={navigateToBarcode} onPhoto={() => { setMenuOpen(false); router.push({ pathname: '/photo-analysis', params: { meal: selectedMeal, date: day } }); }} />
  </Screen>;
}
