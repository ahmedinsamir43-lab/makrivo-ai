import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Screen, Surface, Heading, Muted, PrimaryButton, EntryDateNote } from '../components/UI';
import { listFavoriteIds, saveFood, searchLocalFoods, setFavorite } from '../db/repositories';
import { blsDataset } from '../data/blsData';
import { BLS_ATTRIBUTION, blsToFood, searchBls, type BlsFood } from '../domain/bls';
import { searchOffProducts, OFF_ATTRIBUTION, type SearchHit } from '../services/openFoodFacts';
import { MEALS } from '../domain/dashboard';
import { entryDateFromParam } from '../domain/history';
import type { Food, Meal } from '../domain/types';
import { useAppTheme } from '../theme/ThemeProvider';

export default function FoodSearchScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { meal: rawMeal, date: rawDate } = useLocalSearchParams<{ meal?: string; date?: string }>();
  const date = entryDateFromParam(rawDate);
  const meal: Meal = MEALS.some(x => x.id === rawMeal) ? rawMeal as Meal : 'snacks';
  const { palette } = useAppTheme();
  const [query, setQuery] = useState('');
  const [foods, setFoods] = useState<Food[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [onlineFoods, setOnlineFoods] = useState<SearchHit[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineNotice, setOnlineNotice] = useState('');
  const lastOnlineSearch = React.useRef(0);
  const currentQueryRef = React.useRef(query);
  const [opening, setOpening] = useState<string | null>(null);
  // Offline-Grundlebensmittel; bereits übernommene BLS-Einträge erscheinen schon in den lokalen Treffern.
  const blsHits = useMemo(() => {
    if (query.trim().length < 2) return [];
    const local = new Set(foods.map(f => f.id));
    return searchBls(blsDataset().foods, query, 20).filter(f => !local.has(`bls_${f.code}`)).slice(0, 15);
  }, [query, foods]);

  async function openBls(item: BlsFood) {
    if (opening) return;
    setOpening(item.code);
    try {
      const food = blsToFood(item);
      await saveFood(db, food);
      router.push({ pathname: '/food-entry', params: { meal, date, foodId: food.id } });
    } catch {
      setError('Lebensmittel konnte nicht übernommen werden. Bitte erneut versuchen.');
    } finally { setOpening(null); }
  }

  useEffect(() => {
    let active = true;
    currentQueryRef.current = query;
    setOnlineFoods([]); setOnlineNotice('');
    setLoading(true);
    searchLocalFoods(db, query).then(result => {
      if (active) { setFoods(result); setError(''); }
    }).catch(() => { if (active) setError('Die lokale Suche ist gerade nicht verfügbar.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, query]);

  useFocusEffect(React.useCallback(() => {
    let active = true;
    listFavoriteIds(db).then(ids => { if (active) setFavorites(new Set(ids)); }).catch(() => {});
    return () => { active = false; };
  }, [db]));

  async function toggleFavorite(foodId: string) {
    const wasFavorite = favorites.has(foodId);
    setFavorites(previous => { const next = new Set(previous); if (wasFavorite) next.delete(foodId); else next.add(foodId); return next; });
    try { await setFavorite(db, foodId, !wasFavorite); }
    catch {
      setFavorites(previous => { const next = new Set(previous); if (wasFavorite) next.add(foodId); else next.delete(foodId); return next; });
      setError('Favorit konnte nicht gespeichert werden.');
    }
  }

  async function searchOnline() {
    if (onlineLoading) return;
    if (query.trim().length < 3) { setOnlineNotice('Mindestens drei Buchstaben eingeben.'); return; }
    const now = Date.now();
    if (now - lastOnlineSearch.current < 8000) { setOnlineNotice('Bitte einige Sekunden zwischen Online-Suchen warten.'); return; }
    lastOnlineSearch.current = now;
    setOnlineLoading(true); setOnlineNotice(''); setOnlineFoods([]);
    const searched = query;
    const response = await searchOffProducts(searched);
    if (searched !== currentQueryRef.current) { setOnlineLoading(false); return; }
    if (response.kind === 'ok') { setOnlineFoods(response.foods); if (!response.foods.length) setOnlineNotice('Online keine passenden Produkte gefunden.'); }
    else setOnlineNotice(response.message);
    setOnlineLoading(false);
  }

  return <Screen>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 23, paddingBottom: 35, gap: 18 }}>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={{ alignSelf: 'flex-start', paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        <Ionicons name="chevron-back" size={21} color={palette.muted} /><Text style={{ color: palette.muted, fontWeight: '600' }}>Zurück</Text>
      </Pressable>
      <Heading size={30}>Lebensmittel suchen</Heading>
      <EntryDateNote date={date} />
      <Muted>Über 7.000 Grundlebensmittel aus dem Bundeslebensmittelschlüssel sind offline durchsuchbar. Markenprodukte findest du per Barcode oder bei Open Food Facts.</Muted>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, backgroundColor: palette.surface, borderRadius: 17, borderWidth: 1, borderColor: palette.border }}>
        <Ionicons name="search-outline" size={22} color={palette.muted} />
        <TextInput accessibilityLabel="Lebensmittel suchen" placeholder="Lebensmittelname eingeben" placeholderTextColor={palette.subtle}
          autoCorrect={false} value={query} onChangeText={setQuery} style={{ flex: 1, paddingVertical: 17, fontSize: 16, color: palette.text }} />
        {query.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel="Suche leeren" onPress={() => setQuery('')}><Ionicons name="close-circle" size={20} color={palette.subtle} /></Pressable> : null}
      </View>
      <PrimaryButton title="Eigenes Lebensmittel erfassen" icon="add-circle-outline"
        onPress={() => router.push({ pathname: '/food-entry', params: { meal, date } })} />
      <Pressable accessibilityRole="button" disabled={onlineLoading} onPress={() => { void searchOnline(); }}
        style={{ minHeight: 51, borderRadius: 15, borderWidth: 1, borderColor: palette.primary, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 9 }}>
        {onlineLoading ? <ActivityIndicator color={palette.primary} /> : <Ionicons name="globe-outline" size={19} color={palette.primary} />}
        <Text style={{ color: palette.primary, fontWeight: '800' }}>Bei Open Food Facts suchen</Text>
      </Pressable>
      {onlineNotice ? <Text style={{ color: palette.muted, fontSize: 13 }}>{onlineNotice}</Text> : null}
      {onlineFoods.length ? <View style={{ gap: 10 }}>
        <Heading size={18}>Online-Produkte</Heading>
        {onlineFoods.map(hit => <Pressable key={hit.barcode} accessibilityRole="button"
          onPress={() => router.push({ pathname: '/barcode-scanner', params: { meal, date, barcode: hit.barcode } })}
          style={{ borderRadius: 17, padding: 15, backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Ionicons name="barcode-outline" size={22} color={palette.primary} />
          <View style={{ flex: 1, gap: 4 }}><Text style={{ color: palette.text, fontWeight: '700' }}>{hit.name}</Text>
            <Muted style={{ fontSize: 12 }}>{hit.brand ? `${hit.brand} · ` : ''}{hit.barcode}</Muted></View>
          <Ionicons name="chevron-forward" size={16} color={palette.muted} />
        </Pressable>)}
        <Muted style={{ fontSize: 11 }}>{OFF_ATTRIBUTION} · Nährwerte nach Produktauswahl prüfen.</Muted>
      </View> : null}
      <Heading size={18}>{query.trim() ? 'Lokale Suchergebnisse' : 'Favoriten und zuletzt gespeicherte Lebensmittel'}</Heading>
      {error ? <Text style={{ color: palette.danger }}>{error}</Text> : null}
      {loading ? <Muted>Suche läuft …</Muted> : foods.length === 0 ? <Surface style={{ gap: 10, alignItems: 'center', paddingVertical: 28 }}>
        <Ionicons name="nutrition-outline" color={palette.subtle} size={32} />
        <Text style={{ color: palette.text, fontWeight: '700' }}>Noch keine Lebensmittel gefunden</Text>
        <Muted style={{ textAlign: 'center' }}>{query.trim().length >= 2 ? 'Unten findest du passende Grundlebensmittel.' : 'Gib einen Namen ein, z. B. „Apfel“ oder „Haferflocken“.'}</Muted>
      </Surface> : [...foods].sort((a, b) => Number(favorites.has(b.id)) - Number(favorites.has(a.id))).map(food => <View key={food.id}
        style={{ backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 19,
          flexDirection: 'row', gap: 8, alignItems: 'center', paddingRight: 10 }}>
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/food-entry', params: { meal, date, foodId: food.id } })}
          style={({ pressed }) => ({ flex: 1, padding: 16, flexDirection: 'row', gap: 14, alignItems: 'center',
            borderRadius: 19, backgroundColor: pressed ? palette.surface2 : palette.surface })}>
        <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: palette.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="leaf-outline" size={21} color={palette.carbs} />
        </View>
        <View style={{ flex: 1, gap: 5 }}>
          <Text numberOfLines={1} style={{ color: palette.text, fontWeight: '700' }}>{food.name}</Text>
          <Text style={{ color: palette.muted, fontSize: 12 }}>{Math.round(food.nutritionPer100g.kcal)} kcal / 100 g{food.brand ? ` · ${food.brand}` : ''}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={palette.subtle} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={favorites.has(food.id) ? `${food.name} aus Favoriten entfernen` : `${food.name} favorisieren`}
          onPress={() => void toggleFavorite(food.id)} style={{ padding: 9, borderRadius: 12, backgroundColor: palette.surface2 }}>
          <Ionicons name={favorites.has(food.id) ? 'star' : 'star-outline'} size={20}
            color={favorites.has(food.id) ? palette.fat : palette.muted} />
        </Pressable>
      </View>)}
      {blsHits.length ? <View style={{ gap: 10 }}>
        <Heading size={18}>Grundlebensmittel</Heading>
        {blsHits.map(item => <Pressable key={item.code} accessibilityRole="button" disabled={!!opening}
          accessibilityLabel={`${item.name}, ${Math.round(item.kcal)} Kilokalorien pro 100 Gramm`}
          onPress={() => { void openBls(item); }}
          style={({ pressed }) => ({ borderRadius: 19, padding: 16, flexDirection: 'row', gap: 14, alignItems: 'center',
            backgroundColor: pressed ? palette.surface2 : palette.surface, opacity: opening && opening !== item.code ? 0.5 : 1 })}>
          <View style={{ width: 40, height: 40, borderRadius: 999, backgroundColor: palette.surface2, alignItems: 'center', justifyContent: 'center' }}>
            {opening === item.code ? <ActivityIndicator color={palette.primary} /> : <Ionicons name="nutrition-outline" size={20} color={palette.accent} />}
          </View>
          <View style={{ flex: 1, gap: 5 }}>
            <Text numberOfLines={2} style={{ color: palette.text, fontWeight: '600' }}>{item.name}</Text>
            <Text style={{ color: palette.muted, fontSize: 12 }}>
              {Math.round(item.kcal)} kcal · E {item.proteinG} g · K {item.carbsG} g · F {item.fatG} g <Text style={{ color: palette.subtle }}>/ 100 g</Text>
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={palette.subtle} />
        </Pressable>)}
        <Muted style={{ fontSize: 11, lineHeight: 16 }}>{BLS_ATTRIBUTION}</Muted>
      </View> : null}
    </ScrollView>
  </Screen>;
}
