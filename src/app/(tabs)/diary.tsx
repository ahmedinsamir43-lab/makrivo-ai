import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Surface, Muted, Heading, RoundButton, TAB_BAR_SPACE } from '../../components/UI';
import { deleteDiaryEntry, listEntries } from '../../db/repositories';
import { dayNutrition, MEALS, summarizeMeals } from '../../domain/dashboard';
import { localDateKey } from '../../domain/nutrition';
import { changeDay, isDateKey } from '../../domain/history';
import type { DiaryEntry } from '../../domain/types';
import { useAppTheme } from '../../theme/ThemeProvider';

function dayLabel(key: string): string {
  return new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(`${key}T12:00:00`));
}

export default function DiaryScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { date: dateParam } = useLocalSearchParams<{ date?: string }>();
  const { palette } = useAppTheme();
  const today = localDateKey(new Date());
  const [date, setDate] = useState(() => dateParam && isDateKey(dateParam) && dateParam <= today ? dateParam : today);
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (dateParam && isDateKey(dateParam) && dateParam <= localDateKey(new Date())) setDate(dateParam);
  }, [dateParam]);

  useFocusEffect(useCallback(() => {
    let alive = true;
    listEntries(db, date)
      .then(items => { if (alive) { setEntries(items); setError(''); } })
      .catch(() => { if (alive) setError('Das Tagesprotokoll konnte nicht geladen werden.'); });
    return () => { alive = false; };
  }, [db, date, refresh]));

  function confirmDelete(entry: DiaryEntry) {
    Alert.alert('Eintrag entfernen?', `${entry.foodNameSnapshot} wird vom ${dayLabel(date)} gelöscht.`, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Entfernen', style: 'destructive', onPress: () => {
        deleteDiaryEntry(db, entry.id).then(() => setRefresh(r => r + 1))
          .catch(() => Alert.alert('Fehler', 'Der Eintrag konnte nicht gelöscht werden.'));
      } },
    ]);
  }

  const isToday = date === today;
  const groups = summarizeMeals(entries);
  const total = dayNutrition(entries);
  return <Screen>
    <ScrollView contentContainerStyle={{ paddingTop: 22, paddingBottom: TAB_BAR_SPACE, gap: 17 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <RoundButton icon="chevron-back" label="Vorheriger Tag" onPress={() => setDate(d => changeDay(d, -1))} />
        <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
          <Text style={{ color: palette.text, fontSize: 18, fontWeight: '500' }}>{isToday ? 'Heute' : dayLabel(date).split(',')[0]}</Text>
          <Text style={{ color: palette.muted, fontSize: 12 }}>{isToday ? dayLabel(date) : dayLabel(date).split(', ').slice(1).join(', ')}</Text>
        </View>
        <RoundButton icon="chevron-forward" label="Nächster Tag" disabled={isToday} onPress={() => setDate(d => changeDay(d, 1))} />
      </View>
      {!isToday ? <Pressable accessibilityRole="button" onPress={() => setDate(localDateKey(new Date()))} style={{ alignSelf: 'center' }}>
        <Text style={{ fontSize: 13, color: palette.primary, fontWeight: '600' }}>Zu heute springen</Text>
      </Pressable> : null}

      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Text style={{ color: palette.text, fontSize: 52, fontWeight: '400', letterSpacing: -2 }}>{Math.round(total.kcal)}</Text>
          <Text style={{ color: palette.text, fontSize: 24 }}>kcal</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([['Eiweiß', total.proteinG, palette.protein], ['Kohlenhydrate', total.carbsG, palette.carbs], ['Fett', total.fatG, palette.fat]] as const).map(([label, value, color]) =>
            <View key={label} style={{ flex: 1, backgroundColor: palette.surface, borderRadius: 18, padding: 12, gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: color }} />
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: palette.muted, fontSize: 11 }}>{label}</Text>
              </View>
              <Text style={{ color: palette.text, fontSize: 19 }}>{Math.round(value)} g</Text>
            </View>)}
        </View>
        {entries.length === 0 ? <Muted style={{ fontSize: 12 }}>Keine Einträge an diesem Tag – das heißt nicht automatisch, dass du nichts gegessen hast.</Muted> : null}
      </View>
      {error ? <Surface style={{ gap: 10 }}>
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={() => setRefresh(x => x + 1)}><Text style={{ color: palette.primary }}>Erneut laden</Text></Pressable>
      </Surface> : null}

      <Heading size={22}>Mahlzeiten</Heading>
      {groups.map(group => {
        const meal = MEALS.find(x => x.id === group.meal)!;
        return <Surface key={group.meal} style={{ gap: 12, paddingVertical: 16, borderRadius: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: palette.text, fontSize: 16, fontWeight: '600' }}>{meal.label}</Text>
              <Text style={{ color: palette.subtle, fontSize: 12 }}>{group.entries.length ? `${Math.round(group.nutrition.kcal)} kcal · ${group.entries.length} ${group.entries.length === 1 ? 'Eintrag' : 'Einträge'}` : 'Noch nichts eingetragen'}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`${meal.label} hinzufügen`} hitSlop={8}
              onPress={() => router.push({ pathname: '/food-search', params: { meal: group.meal, date } })}
              style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 999, backgroundColor: palette.surface2, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
              <Ionicons name="add" size={22} color={palette.text} />
            </Pressable>
          </View>
          {group.entries.map(item => <View key={item.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', borderTopWidth: 1, paddingTop: 12, borderColor: palette.surface2 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.foodNameSnapshot} bearbeiten`}
              onPress={() => router.push({ pathname: '/entry-edit', params: { entryId: item.id } })}
              style={({ pressed }) => ({ flex: 1, gap: 3, opacity: pressed ? 0.7 : 1 })}>
              <Text numberOfLines={2} style={{ color: palette.text, fontWeight: '500' }}>{item.foodNameSnapshot}</Text>
              <Text style={{ color: palette.muted, fontSize: 12 }}>{item.portionG} g · {Math.round(item.nutrition.kcal)} kcal · E {Math.round(item.nutrition.proteinG)} · K {Math.round(item.nutrition.carbsG)} · F {Math.round(item.nutrition.fatG)}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.foodNameSnapshot} entfernen`} onPress={() => confirmDelete(item)} hitSlop={6}
              style={{ width: 36, height: 36, borderRadius: 999, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="trash-outline" color={palette.subtle} size={18} />
            </Pressable>
          </View>)}
        </Surface>;
      })}
      <Muted style={{ textAlign: 'center', fontSize: 12 }}>Tippe auf einen Eintrag, um Portion oder Mahlzeit zu ändern.</Muted>
    </ScrollView>
  </Screen>;
}
