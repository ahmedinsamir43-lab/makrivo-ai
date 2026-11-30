import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { getDiaryEntry, updateDiaryEntry } from '../db/repositories';
import { MEALS } from '../domain/dashboard';
import { applyEntryEdit, entryToEditDraft, previewEditedNutrition, validateEntryEdit, type EntryEditDraft } from '../domain/entryEdit';
import type { DiaryEntry } from '../domain/types';
import { useAppTheme } from '../theme/ThemeProvider';
import { Heading, Muted, Screen, Surface } from '../components/UI';

const fields: { key: 'kcal100' | 'carbs100' | 'protein100' | 'fat100'; label: string; unit: string }[] = [
  { key: 'kcal100', label: 'Kalorien', unit: 'kcal' },
  { key: 'carbs100', label: 'Kohlenhydrate', unit: 'g' },
  { key: 'protein100', label: 'Eiweiß', unit: 'g' },
  { key: 'fat100', label: 'Fett', unit: 'g' },
];

export default function EntryEditScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { palette } = useAppTheme();
  const { entryId } = useLocalSearchParams<{ entryId?: string }>();
  const [entry, setEntry] = useState<DiaryEntry | null>(null);
  const [draft, setDraft] = useState<EntryEditDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!entryId) { setError('Der Tagebucheintrag fehlt.'); setLoading(false); return; }
    getDiaryEntry(db, entryId).then(result => {
      if (!active) return;
      if (!result) { setError('Der Eintrag wurde nicht gefunden.'); return; }
      setEntry(result);
      setDraft(entryToEditDraft(result));
    }).catch(() => { if (active) setError('Der Eintrag konnte nicht geladen werden.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, entryId]);

  const validation = draft ? validateEntryEdit(draft) : null;
  const preview = useMemo(() => {
    if (!draft || validation) return null;
    try { return previewEditedNutrition(draft); } catch { return null; }
  }, [draft, validation]);
  function change(field: keyof EntryEditDraft, value: string) {
    setDraft(previous => previous ? { ...previous, [field]: value } : previous);
    setError('');
  }
  async function save() {
    if (!draft || !entry || saving) return;
    const problem = validateEntryEdit(draft);
    if (problem) { setError(problem); return; }
    setSaving(true); setError('');
    try {
      await updateDiaryEntry(db, applyEntryEdit(entry, draft));
      router.back();
    } catch (err) {
      setError(`Änderung nicht gespeichert: ${(err as Error).message}`);
    } finally { setSaving(false); }
  }
  function field(label: string, value: string, onChange: (s: string) => void, numeric = false, suffix = '') {
    return <View style={{ gap: 7, flex: 1 }}>
      <Text style={{ color: palette.muted, fontSize: 13, fontWeight: '700' }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 15, borderWidth: 1,
        borderColor: palette.border, backgroundColor: palette.surface2, paddingHorizontal: 14, minHeight: 52 }}>
        <TextInput value={value} onChangeText={onChange} accessibilityLabel={label}
          keyboardType={numeric ? 'decimal-pad' : 'default'} maxLength={numeric ? 15 : 120}
          style={{ color: palette.text, fontSize: 16, flex: 1, paddingVertical: 12 }} />
        {suffix ? <Text style={{ color: palette.muted, fontSize: 12 }}>{suffix}</Text> : null}
      </View>
    </View>;
  }
  return <Screen>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 19, paddingTop: 20, paddingBottom: 45 }}>
        <Pressable accessibilityRole="button" onPress={() => router.back()}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 8 }}>
          <Ionicons name="chevron-back" size={20} color={palette.muted} />
          <Text style={{ color: palette.muted, fontWeight: '700' }}>Zurück</Text>
        </Pressable>
        <Heading size={30}>Eintrag bearbeiten</Heading>
        <Muted>Nur dieser Tagebucheintrag wird angepasst. Die Lebensmittel-Datenbank und andere Tage bleiben unverändert.</Muted>
        {loading ? <ActivityIndicator color={palette.primary} /> : draft ? <>
          <Surface style={{ gap: 17 }}>
            {field('Lebensmittelname', draft.name, v => change('name', v))}
            {field('Portion', draft.portion, v => change('portion', v), true, 'g')}
            <Text style={{ fontSize: 15, fontWeight: '800', color: palette.text }}>Nährwerte pro 100 g</Text>
            <Muted style={{ fontSize: 12 }}>Aus dem damaligen Eintrag abgeleitet. Du kannst die Angaben korrigieren.</Muted>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {fields.slice(0, 2).map(f => <React.Fragment key={f.key}>
                {field(f.label, draft[f.key], v => change(f.key, v), true, f.unit)}
              </React.Fragment>)}
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {fields.slice(2).map(f => <React.Fragment key={f.key}>
                {field(f.label, draft[f.key], v => change(f.key, v), true, f.unit)}
              </React.Fragment>)}
            </View>
          </Surface>
          <Surface style={{ gap: 13 }}>
            <Text style={{ color: palette.text, fontWeight: '800' }}>Mahlzeit</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {MEALS.map(m => <Pressable key={m.id} accessibilityRole="radio" accessibilityState={{ checked: draft.meal === m.id }}
                onPress={() => change('meal', m.id)} style={{ borderWidth: 1, borderColor: draft.meal === m.id ? palette.primary : palette.border,
                  backgroundColor: draft.meal === m.id ? palette.primarySoft : palette.surface2,
                  borderRadius: 14, paddingVertical: 12, paddingHorizontal: 13 }}>
                <Text style={{ color: palette.text, fontWeight: '700' }}>{m.label}</Text>
              </Pressable>)}
            </View>
          </Surface>
          <Surface style={{ gap: 9, backgroundColor: palette.surface2 }}>
            <Text style={{ color: palette.muted, fontWeight: '700', fontSize: 12 }}>AKTUALISIERTE PORTION</Text>
            <Text style={{ color: palette.text, fontSize: 31, fontWeight: '800' }}>{preview ? Math.round(preview.kcal) : '—'} <Text style={{ fontSize: 14 }}>kcal</Text></Text>
            <Muted>KH {preview?.carbsG ?? '—'} g · Eiweiß {preview?.proteinG ?? '—'} g · Fett {preview?.fatG ?? '—'} g</Muted>
          </Surface>
          {error ? <Text accessibilityRole="alert" style={{ color: palette.danger }}>{error}</Text> : null}
          <Pressable accessibilityRole="button" disabled={saving} onPress={save}
            style={{ backgroundColor: palette.primary, minHeight: 56, borderRadius: 18, opacity: saving ? 0.6 : 1,
              alignItems: 'center', justifyContent: 'center' }}>
            {saving ? <ActivityIndicator color={palette.onPrimary} /> : <Text style={{ color: palette.onPrimary, fontWeight: '800', fontSize: 16 }}>Änderungen speichern</Text>}
          </Pressable>
        </> : <Surface><Text accessibilityRole="alert" style={{ color: palette.danger }}>{error || 'Eintrag nicht verfügbar.'}</Text></Surface>}
      </ScrollView>
    </KeyboardAvoidingView>
  </Screen>;
}
