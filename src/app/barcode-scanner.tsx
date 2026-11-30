import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Screen, Surface, Muted, Heading, PrimaryButton, EntryDateNote } from '../components/UI';
import { useAppTheme } from '../theme/ThemeProvider';
import { normalizeBarcode, type BarcodeKind } from '../domain/barcodes';
import { scaleNutrition } from '../domain/nutrition';
import { entryDateFromParam } from '../domain/history';
import { parseDecimal } from '../domain/manualEntry';
import { directExclusionMatches, formatAllergens } from '../domain/foodWarnings';
import { MEALS } from '../domain/dashboard';
import { getFoodByBarcode, getProfile, listPendingBarcodes, queueBarcode, removePendingBarcode, saveFoodAndDiaryEntry, type PendingBarcode } from '../db/repositories';
import { lookupBarcode, OFF_ATTRIBUTION, type LookupResult } from '../services/openFoodFacts';
import { syncPendingBarcodes } from '../services/offlineQueue';
import type { DiaryEntry, Meal, Profile } from '../domain/types';

function uid(prefix: string): string { return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 13)}`; }

export default function BarcodeScannerScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { palette } = useAppTheme();
  const params = useLocalSearchParams<{ meal?: string; barcode?: string; date?: string }>();
  const [meal, setMeal] = useState<Meal>(MEALS.some(m => m.id === params.meal) ? params.meal as Meal : 'snacks');
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [isFocused, setFocused] = useState(false);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [portion, setPortion] = useState('100');
  const [working, setWorking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [pending, setPending] = useState<PendingBarcode[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');
  const locked = useRef(false);
  const syncingRef = useRef(false);
  const autoFetched = useRef(false);

  const reloadQueue = useCallback(async () => { setPending(await listPendingBarcodes(db)); }, [db]);
  const syncQueue = useCallback(async () => {
    if (syncingRef.current) return;
    syncingRef.current = true; setSyncing(true);
    try { const report = await syncPendingBarcodes(db); await reloadQueue();
      if (report.found) setSyncNotice(`${report.found} Produkt(e) nachgeladen. Du findest sie jetzt in deiner lokalen Suche.`);
      else if (report.missing) setSyncNotice(`${report.missing} Barcode(s) ohne vollständige Produktdaten. Du kannst diese manuell erfassen.`);
    }
    catch { setError('Die vorgemerkten Barcodes konnten nicht synchronisiert werden.'); }
    finally { syncingRef.current = false; setSyncing(false); }
  }, [db, reloadQueue]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setFocused(true);
    getProfile(db).then(p => { if (active) setProfile(p); }).catch(() => {});
    reloadQueue().then(() => { if (active) void syncQueue(); }).catch(() => {});
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && active) void syncQueue();
    });
    return () => { active = false; setFocused(false); sub.remove(); };
  }, [db, reloadQueue, syncQueue]));

  const lookup = useCallback(async (code: string, kind: BarcodeKind = 'manual') => {
    if (locked.current) return;
    const normalized = normalizeBarcode(code, kind);
    if (!normalized) { setError('Barcode ungültig. Bitte EAN-8, EAN-13, UPC-A oder UPC-E prüfen.'); return; }
    locked.current = true; setWorking(true); setError(''); setResult(null);
    let settled = false;
    setManualCode(normalized);
    try {
      const cached = await getFoodByBarcode(db, normalized);
      const response: LookupResult = cached
        ? { kind: 'found', barcode: normalized, food: cached }
        : await lookupBarcode(normalized);
      if (response.kind === 'retryable') {
        await queueBarcode(db, normalized);
        await reloadQueue();
      } else if (response.kind === 'found') {
        await removePendingBarcode(db, normalized);
        await reloadQueue();
      }
      setResult(response);
      settled = true;
    } catch {
      setError('Der Barcode konnte nicht verarbeitet werden. Bitte erneut versuchen.');
    } finally { setWorking(false); if (!settled) locked.current = false; }
  }, [db, reloadQueue]);

  useEffect(() => {
    if (!autoFetched.current && typeof params.barcode === 'string' && params.barcode) {
      autoFetched.current = true;
      void lookup(params.barcode);
    }
  }, [params.barcode, lookup]);

  const food = result?.kind === 'found' ? result.food : null;
  const portionG = parseDecimal(portion);
  const validPortion = portionG !== null && portionG >= 0.1 && portionG <= 5000;
  const nutrition = useMemo(() => {
    if (!food || !validPortion) return null;
    return scaleNutrition(food.nutritionPer100g, portionG!);
  }, [food, portionG, validPortion]);
  const exclusions = food ? directExclusionMatches(food, profile?.exclusionsNote ?? null) : [];
  const allergens = food ? formatAllergens(food) : null;

  function resetScan() { locked.current = false; setResult(null); setError(''); setManualCode(''); setPortion('100'); setTorch(false); }
  function scanned(scan: BarcodeScanningResult) {
    if (locked.current || working || result) return;
    void lookup(scan.data, scan.type as BarcodeKind);
  }
  async function save() {
    if (!food || !nutrition || !validPortion || saving) { setError('Bitte eine gültige Portion eingeben.'); return; }
    setSaving(true); setError('');
    try {
      const now = new Date();
      const entry: DiaryEntry = {
        id: uid('entry'), localDate: entryDateFromParam(params.date, now), meal, foodId: food.id,
        foodNameSnapshot: food.name, portionG: portionG!, nutrition, confidence: null, createdAt: now.toISOString(),
      };
      await saveFoodAndDiaryEntry(db, food, entry);
      router.replace({ pathname: '/(tabs)', params: { date: entryDateFromParam(params.date) } });
    } catch {
      setError('Produkt konnte nicht eingetragen werden. Bitte erneut versuchen.');
    } finally { setSaving(false); }
  }
  function editManually() {
    const p = food?.nutritionPer100g;
    router.push({ pathname: '/food-entry', params: {
      meal, date: entryDateFromParam(params.date), barcode: result?.barcode || manualCode,
      ...(food?.barcode ? { foodId: food.id } : {}),
      ...(food && p ? { draftName: food.name, draftKcal: String(p.kcal), draftCarbs: String(p.carbsG), draftProtein: String(p.proteinG), draftFat: String(p.fatG) } : {}),
    } });
  }

  return <Screen>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 17, paddingTop: 15, paddingBottom: 75 }}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, alignSelf: 'flex-start' }}>
          <Ionicons name="chevron-back" size={21} color={palette.muted} /><Text style={{ color: palette.muted }}>Zurück</Text>
        </Pressable>
        <View style={{ gap: 6 }}><Heading size={29}>Barcode scannen</Heading><EntryDateNote date={entryDateFromParam(params.date)} />
          <Muted>EAN-13, EAN-8, UPC-A und UPC-E. Nährwerte werden aus Open Food Facts abgerufen.</Muted></View>

        {!result && !working ? <Surface style={{ gap: 14, padding: 14 }}>
          {!isFocused ? <ActivityIndicator color={palette.primary} /> : !permission ? <ActivityIndicator color={palette.primary} /> : !permission.granted ? <View style={{ gap: 12, paddingVertical: 22, alignItems: 'center' }}>
            <Ionicons name="camera-outline" size={42} color={palette.muted} />
            <Text style={{ color: palette.text, textAlign: 'center', fontWeight: '700' }}>Kamerazugriff benötigt</Text>
            <Muted style={{ textAlign: 'center' }}>Erlaubnis erteilen, damit du Produktbarcodes scannen kannst. Alternativ den Code unten eingeben.</Muted>
            <PrimaryButton title="Kamera erlauben" icon="camera-outline" onPress={() => { void requestPermission(); }} />
          </View> : <View style={{ gap: 9 }}>
            <View style={{ height: 255, borderRadius: 19, overflow: 'hidden', backgroundColor: '#04060A' }}>
              <CameraView style={{ flex: 1 }} facing="back" enableTorch={torch}
                barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
                onBarcodeScanned={scanned} />
              <View pointerEvents="none" style={{ position: 'absolute', top: 65, left: 30, right: 30, bottom: 65, borderWidth: 2, borderRadius: 15, borderColor: palette.primary }} />
            </View>
            <Pressable onPress={() => setTorch(v => !v)} accessibilityRole="button" style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9 }}>
              <Ionicons name={torch ? 'flash' : 'flash-outline'} size={18} color={palette.muted} />
              <Text style={{ color: palette.muted }}>{torch ? 'Licht ausschalten' : 'Licht einschalten'}</Text>
            </Pressable>
          </View>}
        </Surface> : null}

        {working ? <Surface style={{ alignItems: 'center', gap: 14, paddingVertical: 36 }}>
          <ActivityIndicator color={palette.primary} size="large" /><Heading size={18}>Produkt wird gesucht …</Heading>
        </Surface> : null}

        {!result && !working ? <Surface style={{ gap: 10 }}>
          <Text style={{ color: palette.text, fontWeight: '700' }}>Barcode manuell eingeben</Text>
          <View style={{ backgroundColor: palette.surface2, borderWidth: 1, borderColor: palette.border, borderRadius: 14, paddingHorizontal: 14 }}>
            <TextInput accessibilityLabel="Barcodeziffern" value={manualCode} onChangeText={setManualCode} keyboardType="number-pad" maxLength={13}
              placeholder="z. B. 4006381333931" placeholderTextColor={palette.subtle}
              style={{ minHeight: 53, color: palette.text, fontSize: 17 }} />
          </View>
          <PrimaryButton title="Produkt suchen" icon="search-outline" onPress={() => { void lookup(manualCode); }} />
        </Surface> : null}

        {result?.kind === 'found' && food && <>
          <Surface style={{ gap: 14, backgroundColor: palette.surface2 }}>
            <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '800', letterSpacing: 1 }}>PRODUKT GEFUNDEN</Text>
            <Heading size={23}>{food.name}</Heading>
            {food.brand ? <Muted>{food.brand}</Muted> : null}
            <Muted>{food.barcode} · {food.source === 'off' ? OFF_ATTRIBUTION : 'Lokal gespeichertes Produkt'}</Muted>
            <View style={{ borderTopWidth: 1, borderColor: palette.border, paddingTop: 13, gap: 10 }}>
              <Text style={{ fontWeight: '800', fontSize: 16, color: palette.text }}>Portion in Gramm</Text>
              <TextInput value={portion} onChangeText={setPortion} accessibilityLabel="Portionsgröße in Gramm" keyboardType="decimal-pad" maxLength={9}
                style={{ backgroundColor: palette.surface, color: palette.text, fontSize: 21, fontWeight: '700', borderColor: palette.border, borderWidth: 1, borderRadius: 15, padding: 14 }} />
              {!validPortion ? <Text style={{ color: palette.danger }}>Bitte 0,1 bis 5.000 g eingeben.</Text> : null}
              <Text style={{ color: palette.muted, fontSize: 12 }}>Angaben je 100 g (bzw. bei Getränken Verpackungsangaben prüfen)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>
                {([['Kalorien', nutrition?.kcal, 'kcal'], ['Kohlenhydrate', nutrition?.carbsG, 'g'], ['Eiweiß', nutrition?.proteinG, 'g'], ['Fett', nutrition?.fatG, 'g']] as const).map(([label, value, suffix]) =>
                  <View key={label} style={{ backgroundColor: palette.surface, borderRadius: 14, padding: 12, minWidth: '46%', flexGrow: 1, gap: 4 }}>
                    <Muted style={{ fontSize: 12 }}>{label}</Muted><Text style={{ color: palette.text, fontWeight: '800', fontSize: 20 }}>{value ?? '—'} {suffix}</Text>
                  </View>)}
              </View>
            </View>
          </Surface>
          {exclusions.length || allergens || profile?.exclusionsNote ? <Surface style={{ gap: 8, borderColor: palette.fat }}>
            <Text style={{ color: palette.text, fontWeight: '700' }}>Zutaten und Verträglichkeit prüfen</Text>
            {exclusions.length ? <Text style={{ color: palette.danger, fontWeight: '700' }}>Möglicher Treffer deiner Ausschlüsse: {exclusions.join(', ')}</Text> : null}
            {allergens ? <Muted>Gemeldete Allergene: {allergens}</Muted> : null}
            {profile?.exclusionsNote ? <Muted>Deine Notiz: {profile.exclusionsNote}</Muted> : null}
            <Muted style={{ fontSize: 12 }}>Automatische Worttreffer sind keine verlässliche Allergenprüfung. Bitte Verpackung kontrollieren.</Muted>
          </Surface> : null}
          <View style={{ gap: 10 }}>
            <Heading size={17}>Welche Mahlzeit?</Heading>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {MEALS.map(m => <Pressable accessibilityRole="radio" accessibilityState={{ checked: meal === m.id }} key={m.id} onPress={() => setMeal(m.id)}
                style={{ borderRadius: 13, padding: 11, borderWidth: 1, borderColor: meal === m.id ? palette.primary : palette.border, backgroundColor: meal === m.id ? palette.primarySoft : palette.surface }}>
                <Text style={{ color: palette.text, fontWeight: '700' }}>{m.label}</Text>
              </Pressable>)}
            </View>
          </View>
          <PrimaryButton title={saving ? 'Wird gespeichert …' : 'Bestätigen & hinzufügen'} icon="checkmark-circle-outline" onPress={() => { if (!saving) void save(); }} />
          <Pressable onPress={editManually} accessibilityRole="button" style={{ padding: 9, alignSelf: 'center' }}>
            <Text style={{ color: palette.primary, fontWeight: '700' }}>Nährwerte korrigieren</Text>
          </Pressable>
        </>}

        {result && result.kind !== 'found' ? <Surface style={{ gap: 13 }}>
          <Ionicons name={result.kind === 'retryable' ? 'cloud-offline-outline' : 'information-circle-outline'} size={35} color={palette.fat} />
          <Heading size={20}>{result.kind === 'not_found' ? 'Produkt nicht gefunden' : result.kind === 'retryable' ? 'Offline vorgemerkt' : 'Produktdaten nicht verwendbar'}</Heading>
          <Muted>{result.kind === 'not_found' ? 'Für diesen Barcode gibt es noch keinen Eintrag bei Open Food Facts.' : result.message}</Muted>
          {result.kind === 'retryable' ? <Muted>Der Code bleibt in deiner Offline-Warteschlange. Beim nächsten Öffnen oder über „Jetzt erneut abrufen“ wird er geprüft; es entsteht kein Tagebucheintrag ohne Bestätigung.</Muted> : null}
          <PrimaryButton title="Lebensmittel manuell eingeben" icon="create-outline" onPress={editManually} />
          <Pressable accessibilityRole="button" onPress={resetScan} style={{ alignSelf: 'center', padding: 10 }}><Text style={{ color: palette.primary }}>Weiteren Barcode scannen</Text></Pressable>
        </Surface> : null}

        {error ? <Text accessibilityRole="alert" style={{ color: palette.danger, fontWeight: '600' }}>{error}</Text> : null}
        {result?.kind === 'found' ? <Pressable accessibilityRole="button" onPress={resetScan} style={{ alignSelf: 'center', paddingVertical: 9 }}>
          <Text style={{ color: palette.primary }}>Anderes Produkt scannen</Text></Pressable> : null}

        <Surface style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: palette.text, fontSize: 16, fontWeight: '800' }}>Offline-Warteschlange</Text>
            <Text style={{ color: palette.muted }}>{pending.length} offen</Text>
          </View>
          <Muted style={{ fontSize: 12 }}>Gespeicherte Barcodes werden später nachgeladen. Gefundene Produkte landen zunächst nur in deiner lokalen Produktliste.</Muted>
          {syncNotice ? <Text style={{ color: palette.success, fontSize: 12 }}>{syncNotice}</Text> : null}
          {pending.slice(0, 4).map(item => <Text key={item.barcode} style={{ color: palette.muted, fontSize: 12 }}>
            {item.barcode} · {item.attempts} {item.attempts === 1 ? 'Versuch' : 'Versuche'}
          </Text>)}
          {pending.length ? <PrimaryButton title={syncing ? 'Prüfe Barcodes …' : 'Jetzt erneut abrufen'} icon="refresh-outline" onPress={() => { if (!syncing) void syncQueue(); }} /> : null}
          <Muted style={{ fontSize: 11 }}>{OFF_ATTRIBUTION}. Einträge aus der Community können Fehler enthalten.</Muted>
        </Surface>
      </ScrollView>
    </KeyboardAvoidingView>
  </Screen>;
}
