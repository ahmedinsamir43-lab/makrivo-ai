import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Surface, Muted, Heading } from '../../components/UI';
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
    <ScrollView contentContainerStyle={{ paddingTop: 27, paddingBottom: 70, gap: 17 }}>
      <Heading size={31}>Tagebuch</Heading>
      <Surface style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Vorheriger Tag" onPress={() => setDate(d => changeDay(d, -1))}
          style={{ padding: 10 }}><Ionicons name="chevron-back" size={22} color={palette.text} /></Pressable>
        <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
          <Text style={{ fontWeight: '700', color: palette.text, fontSize: 14, textAlign: 'center' }}>{dayLabel(date)}</Text>
          {!isToday ? <Pressable accessibilityRole="button" onPress={() => setDate(localDateKey(new Date()))}>
            <Text style={{ fontSize: 12, color: palette.primary, fontWeight: '700' }}>Zu heute</Text>
          </Pressable> : <Text style={{ fontSize: 12, color: palette.muted }}>Heute</Text>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Nächster Tag" disabled={isToday}
          onPress={() => setDate(d => changeDay(d, 1))} style={{ padding: 10, opacity: isToday ? 0.25 : 1 }}>
          <Ionicons name="chevron-forward" size={22} color={palette.text} />
        </Pressable>
      </Surface>
      <Surface style={{ paddingVertical: 22, gap: 10 }}>
        <Text style={{ color: palette.muted, fontWeight: '700', fontSize: 12, letterSpacing: 1 }}>PROTOKOLLIERT</Text>
        <Text style={{ color: palette.text, fontSize: 37, fontWeight: '800' }}>{Math.round(total.kcal)} <Text style={{ color: palette.muted, fontSize: 16 }}>kcal</Text></Text>
        <Muted>{Math.round(total.carbsG)} g Kohlenhydrate · {Math.round(total.proteinG)} g Eiweiß · {Math.round(total.fatG)} g Fett</Muted>
        {entries.length === 0 ? <Muted style={{ fontSize: 12 }}>Für diesen Tag liegen keine Einträge vor. Das bedeutet nicht automatisch, dass du nichts gegessen hast.</Muted> : null}
      </Surface>
      {error ? <Surface style={{ gap: 10 }}>
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={() => setRefresh(x => x + 1)}><Text style={{ color: palette.primary }}>Erneut laden</Text></Pressable>
      </Surface> : null}
      {entries.length === 0 ? <Surface style={{ gap: 13, paddingVertical: 38, alignItems: 'center' }}>
        <Ionicons name="book-outline" color={palette.muted} size={34} />
        <Text style={{ color: palette.text, fontSize: 17, fontWeight: '700' }}>Noch keine Einträge</Text>
        <Muted style={{ textAlign: 'center' }}>{isToday ? 'Erfasse deine erste Mahlzeit für heute.' : 'Hier sind keine Mahlzeiten gespeichert.'}</Muted>
        {isToday ? <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/food-search', params: { meal: 'snacks' } })}>
          <Text style={{ color: palette.primary, fontWeight: '700' }}>Lebensmittel hinzufügen ›</Text>
        </Pressable> : null}
      </Surface> : groups.filter(group => group.entries.length > 0).map(group => {
        const meal = MEALS.find(x => x.id === group.meal)!;
        return <Surface key={group.meal} style={{ gap: 11 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: palette.text, fontSize: 17, fontWeight: '700' }}>{meal.label}</Text>
            <Text style={{ color: palette.muted, fontSize: 13 }}>{Math.round(group.nutrition.kcal)} kcal</Text>
          </View>
          {group.entries.map(item => <View key={item.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', borderTopWidth: 1, paddingTop: 12, borderColor: palette.border }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.foodNameSnapshot} bearbeiten`}
              onPress={() => router.push({ pathname: '/entry-edit', params: { entryId: item.id } })}
              style={{ flex: 1, gap: 4 }}>
              <Text numberOfLines={2} style={{ color: palette.text, fontWeight: '700' }}>{item.foodNameSnapshot}</Text>
              <Text style={{ color: palette.muted, fontSize: 12 }}>{item.portionG} g · {Math.round(item.nutrition.kcal)} kcal</Text>
              <Text style={{ color: palette.subtle, fontSize: 11 }}>KH {Math.round(item.nutrition.carbsG)} g · E {Math.round(item.nutrition.proteinG)} g · F {Math.round(item.nutrition.fatG)} g</Text>
              <Text style={{ color: palette.primary, fontWeight: '600', fontSize: 11 }}>Bearbeiten ›</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.foodNameSnapshot} entfernen`} onPress={() => confirmDelete(item)}
              style={{ padding: 10, borderRadius: 12, backgroundColor: palette.surface2 }}>
              <Ionicons name="trash-outline" color={palette.muted} size={19} />
            </Pressable>
          </View>)}
          {isToday ? <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/food-search', params: { meal: group.meal } })}
            style={{ paddingTop: 7, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Ionicons name="add-circle-outline" size={17} color={palette.primary} />
            <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 13 }}>Hinzufügen</Text>
          </Pressable> : null}
        </Surface>;
      })}
      {!isToday ? <Muted style={{ textAlign: 'center', fontSize: 12 }}>Vergangene Einträge kannst du bearbeiten oder löschen. Neue Lebensmittel werden derzeit für heute erfasst.</Muted> : null}
    </ScrollView>
  </Screen>;
}
