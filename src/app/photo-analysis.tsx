import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Screen, Heading, Muted, Surface, EntryDateNote } from '../components/UI';
import { MEALS } from '../domain/dashboard';
import { entryDateFromParam } from '../domain/history';
import type { Meal, Profile } from '../domain/types';
import { getProfile, saveVisionItems } from '../db/repositories';
import { analyzeFoodPhoto } from '../services/visionClient';
import { changeVisionPortion, draftNutrition, prepareVisionEntries, toVisionDrafts, validateVisionDrafts, visionTotals, type VisionDraft } from '../domain/vision';
import { useAppTheme } from '../theme/ThemeProvider';

const LOW_CONFIDENCE = 0.7;
const fields = [
  ['grams', 'Menge', 'g'], ['kcal', 'Kalorien', 'kcal'], ['carbs', 'Kohlenhydrate', 'g'],
  ['protein', 'Eiweiß', 'g'], ['fat', 'Fett', 'g'],
] as const;

export default function PhotoAnalysisScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { meal: mealParam, date: dateParam } = useLocalSearchParams<{ meal?: string; date?: string }>();
  const { palette } = useAppTheme();
  const [meal, setMeal] = useState<Meal>(MEALS.some(m => m.id === mealParam) ? mealParam as Meal : 'snacks');
  const [photo, setPhoto] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [accessToken, setAccessToken] = useState(''); // MEMORY ONLY; never persisted or shipped in source code.
  const [drafts, setDrafts] = useState<VisionDraft[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [busy, setBusy] = useState<'analyzing' | 'saving' | null>(null);
  const [error, setError] = useState('');
  const [analyzed, setAnalyzed] = useState(false);

  async function choose(source: 'camera' | 'gallery') {
    if (busy) return;
    setError('');
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) { setError('Für ein Foto musst du der Kamera den Zugriff erlauben.'); return; }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 0.85, exif: false };
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets?.[0]) return;
      const image = result.assets[0];
      setPhoto({ uri: image.uri, width: image.width, height: image.height });
      setDrafts([]); setAnalyzed(false);
    } catch { setError('Das Foto konnte nicht geöffnet werden. Bitte erneut versuchen.'); }
  }

  async function analyze() {
    if (busy || !photo) return;
    setBusy('analyzing'); setError(''); setDrafts([]); setAnalyzed(false);
    try {
      const processor = ImageManipulator.ImageManipulator.manipulate(photo.uri);
      const longest = Math.max(photo.width, photo.height);
      if (longest > 1280) processor.resize(photo.width >= photo.height ? { width: 1280, height: null } : { width: null, height: 1280 });
      const result = await (await processor.renderAsync()).saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress: 0.68, base64: true });
      if (!result.base64) throw new Error('Das Foto konnte nicht vorbereitet werden.');
      const vision = await analyzeFoodPhoto(result.base64, accessToken);
      setDrafts(toVisionDrafts(vision)); setAnalyzed(true);
      const p = await getProfile(db);
      setProfile(p);
      if (!vision.items.length) setError('Es konnten keine Lebensmittel zuverlässig erkannt werden. Bitte manuell erfassen oder erneut fotografieren.');
    } catch (e) { setError((e as Error).message || 'Analyse fehlgeschlagen.'); }
    finally { setBusy(null); }
  }

  function updateDraft(key: string, property: keyof VisionDraft, value: string | boolean) {
    setDrafts(all => all.map(d => d.key !== key ? d :
      property === 'grams' ? changeVisionPortion(d, String(value)) : { ...d, [property]: value }));
    setError('');
  }

  function confirm() {
    const err = validateVisionDrafts(drafts);
    if (err) { setError(err); return; }
    const totals = visionTotals(drafts);
    Alert.alert('KI-Schätzung übernehmen?',
      `${drafts.filter(d => d.selected).length} Lebensmittel · ${Math.round(totals.kcal)} kcal · ${Math.round(totals.proteinG)} g Eiweiß.\n\nDu hast die Mengen und Nährwerte geprüft? Allergene und versteckte Zutaten können unerkannt bleiben.`,
      [{ text: 'Zurück', style: 'cancel' }, { text: 'Jetzt speichern', onPress: () => { void save(); } }]);
  }
  async function save() {
    if (busy) return;
    setBusy('saving'); setError('');
    try {
      const now = new Date();
      const pairs = prepareVisionEntries(drafts, meal, now, () => `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`, entryDateFromParam(dateParam, now));
      await saveVisionItems(db, pairs);
      router.replace({ pathname: '/(tabs)', params: { date: entryDateFromParam(dateParam) } });
    } catch (e) { setError(`Speichern fehlgeschlagen: ${(e as Error).message}`); }
    finally { setBusy(null); }
  }

  const totals = visionTotals(drafts);
  return <Screen>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 17, paddingBottom: 65, gap: 17 }}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={{ flexDirection: 'row', gap: 6, paddingVertical: 7, alignItems: 'center', alignSelf: 'flex-start' }}>
          <Ionicons name="chevron-back" size={21} color={palette.muted} /><Text style={{ color: palette.muted, fontWeight: '600' }}>Zurück</Text>
        </Pressable>
        <View style={{ gap: 8 }}>
          <Text style={{ color: palette.primary, letterSpacing: 1.5, fontSize: 12, fontWeight: '800' }}>KI-ERNÄHRUNGSANALYSE</Text>
          <Heading size={30}>Mahlzeit fotografieren</Heading>
          <EntryDateNote date={entryDateFromParam(dateParam)} />
          <Muted>Foto aufnehmen oder auswählen. Die KI schätzt Lebensmittel, Portionen und Nährwerte – du kontrollierst jedes Ergebnis.</Muted>
        </View>
        <Surface style={{ gap: 15, alignItems: 'center', paddingVertical: 24, backgroundColor: palette.surface2 }}>
          {photo ? <Image source={{ uri: photo.uri }} resizeMode="cover" style={{ width: '100%', height: 204, borderRadius: 16 }} />
            : <View style={{ width: 84, height: 84, borderRadius: 28, backgroundColor: palette.primarySoft, justifyContent: 'center', alignItems: 'center' }}>
              <Ionicons name="camera-outline" size={38} color={palette.primary} />
            </View>}
          <Text style={{ color: palette.text, fontSize: 17, fontWeight: '800' }}>{photo ? 'Dein ausgewähltes Foto' : 'Foto deiner Mahlzeit'}</Text>
          <View style={{ flexDirection: 'row', gap: 9 }}>
            {([['camera', 'Kamera', 'camera-outline'], ['gallery', 'Galerie', 'images-outline']] as const).map(([source, label, icon]) =>
              <Pressable key={source} disabled={!!busy} accessibilityRole="button" onPress={() => { void choose(source); }}
                style={{ backgroundColor: palette.primarySoft, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Ionicons name={icon} color={palette.primary} size={19} /><Text style={{ color: palette.text, fontWeight: '700' }}>{label}</Text>
              </Pressable>)}
          </View>
        </Surface>
        {photo && !analyzed ? <Surface style={{ gap: 12 }}>
          <Text style={{ color: palette.text, fontWeight: '700' }}>Privater Proxy-Zugangscode</Text>
          <TextInput accessibilityLabel="Proxy-Zugangscode" secureTextEntry autoCapitalize="none" autoCorrect={false}
            value={accessToken} onChangeText={setAccessToken} placeholder="Zugangscode eingeben" placeholderTextColor={palette.subtle}
            style={{ minHeight: 53, backgroundColor: palette.surface2, borderRadius: 14, paddingHorizontal: 15, color: palette.text, borderWidth: 1, borderColor: palette.border }} />
          <Muted style={{ fontSize: 12 }}>Wird nur in diesem Bildschirm gehalten und nicht gespeichert. Bei „Analysieren“ wird das komprimierte Foto an deinen Proxy und Claude übertragen.</Muted>
          <Pressable disabled={!!busy} onPress={() => { void analyze(); }} accessibilityRole="button"
            style={{ backgroundColor: palette.primary, padding: 17, borderRadius: 16, alignItems: 'center', opacity: busy ? 0.5 : 1 }}>
            <Text style={{ color: palette.onPrimary, fontWeight: '800', fontSize: 16 }}>Mit KI analysieren</Text>
          </Pressable>
        </Surface> : null}
        {busy ? <View style={{ flexDirection: 'row', gap: 11, alignItems: 'center' }}><ActivityIndicator color={palette.primary} />
          <Muted>{busy === 'analyzing' ? 'KI analysiert dein Foto …' : 'Speichere bestätigte Lebensmittel …'}</Muted></View> : null}
        {error ? <Text accessibilityRole="alert" style={{ color: palette.danger, lineHeight: 20 }}>{error}</Text> : null}
        {analyzed && drafts.length ? <>
          <View style={{ gap: 5 }}><Heading size={22}>Deine erkannten Lebensmittel</Heading>
            <Muted>Alle Werte sind Schätzungen und können bearbeitet werden. Tippe auf die Grammzahl, um die Makros proportional anzupassen.</Muted></View>
          {profile?.exclusionsNote ? <Surface style={{ borderColor: palette.fat, gap: 6 }}>
            <Text style={{ color: palette.fat, fontWeight: '800' }}>Ernährungshinweis prüfen</Text>
            <Muted>{profile.exclusionsNote}</Muted>
            <Muted style={{ fontSize: 12 }}>Ein Foto kann keine Allergene oder Zutaten sicher ausschließen. Im Zweifel nicht übernehmen.</Muted>
          </Surface> : null}
          {drafts.map((d, index) => <Surface key={d.key} style={{ gap: 13, opacity: d.selected ? 1 : 0.65 }}>
            <Pressable onPress={() => updateDraft(d.key, 'selected', !d.selected)} accessibilityRole="checkbox" accessibilityState={{ checked: d.selected }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
              <Ionicons name={d.selected ? 'checkbox' : 'square-outline'} size={23} color={palette.primary} />
              <Text style={{ color: palette.text, fontWeight: '800', fontSize: 16, flex: 1 }}>Lebensmittel {index + 1}</Text>
              <Text style={{ color: d.confidence < LOW_CONFIDENCE ? palette.fat : palette.muted, fontSize: 12, fontWeight: '700' }}>
                {d.confidence < LOW_CONFIDENCE ? 'Unsichere Schätzung' : 'KI-Schätzung'} · {Math.round(d.confidence * 100)} %
              </Text>
            </Pressable>
            <TextInput accessibilityLabel={`Name Lebensmittel ${index + 1}`} value={d.name} onChangeText={v => updateDraft(d.key, 'name', v)}
              maxLength={120} style={{ borderRadius: 13, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface2, minHeight: 49, paddingHorizontal: 13, color: palette.text, fontSize: 16 }} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {fields.map(([field, label, suffix]) => <View key={field} style={{ width: field === 'grams' ? '100%' : '47%', gap: 6 }}>
                <Text style={{ color: palette.muted, fontSize: 12, fontWeight: '600' }}>{label} ({suffix})</Text>
                <TextInput accessibilityLabel={`${label} Lebensmittel ${index + 1}`} keyboardType="decimal-pad"
                  value={d[field]} onChangeText={v => updateDraft(d.key, field, v)}
                  style={{ borderRadius: 12, minHeight: 48, borderWidth: 1, borderColor: palette.border, color: palette.text, fontWeight: '700', fontSize: 16, paddingHorizontal: 13, backgroundColor: palette.surface2 }} />
              </View>)}
            </View>
          </Surface>)}
          <Surface style={{ backgroundColor: palette.surface2, gap: 11 }}>
            <Text style={{ color: palette.muted, letterSpacing: 1.2, fontSize: 11, fontWeight: '800' }}>GESAMTSCHÄTZUNG</Text>
            <Heading size={31}>{Math.round(totals.kcal)} kcal</Heading>
            <Muted>{Math.round(totals.carbsG)} g Kohlenhydrate · {Math.round(totals.proteinG)} g Eiweiß · {Math.round(totals.fatG)} g Fett</Muted>
          </Surface>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {MEALS.map(m => <Pressable key={m.id} onPress={() => setMeal(m.id)} accessibilityRole="radio" accessibilityState={{ checked: meal === m.id }}
              style={{ borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, backgroundColor: meal === m.id ? palette.primarySoft : palette.surface, borderWidth: 1, borderColor: meal === m.id ? palette.primary : palette.border }}>
              <Text style={{ color: palette.text, fontSize: 12, fontWeight: '700' }}>{m.label}</Text>
            </Pressable>)}
          </View>
          <Pressable disabled={!!busy} onPress={confirm} accessibilityRole="button"
            style={{ backgroundColor: palette.primary, minHeight: 56, justifyContent: 'center', alignItems: 'center', borderRadius: 17, opacity: busy ? 0.6 : 1 }}>
            <Text style={{ color: 'white', fontSize: 16, fontWeight: '800' }}>Geprüfte Lebensmittel übernehmen</Text>
          </Pressable>
        </> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  </Screen>;
}
