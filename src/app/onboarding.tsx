import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { MacroRing } from '../components/MacroRing';
import { Heading, Muted, PrimaryButton, Screen, Surface } from '../components/UI';
import { getProfile, saveProfileAndPlan } from '../db/repositories';
import { calculateNutritionPlan, macroPercentages, validateProfile } from '../domain/plan';
import { visibleQuestionSteps } from '../domain/onboardingSteps';
import type { Profile } from '../domain/types';
import { useAppTheme } from '../theme/ThemeProvider';

type Draft = {
  firstName: string; age: string; biologicalSex: string; heightCm: string; currentWeightKg: string;
  goal: string; targetWeightKg: string; activityLevel: string; pace: string; dietStyle: string; exclusionsNote: string;
};
const blank: Draft = { firstName: '', age: '', biologicalSex: '', heightCm: '', currentWeightKg: '', goal: '', targetWeightKg: '', activityLevel: '', pace: '', dietStyle: '', exclusionsNote: '' };
const questions = [
  { heading: 'Wie dürfen wir dich nennen?', helper: 'Dein Vorname erscheint nur in deiner persönlichen App.' },
  { heading: 'Wie alt bist du?', helper: 'Das Alter wird für deinen täglichen Energiebedarf benötigt.' },
  { heading: 'Welche Berechnungsgrundlage passt zu dir?', helper: 'Das biologische Geschlecht wird nur für die Berechnung des Grundumsatzes benötigt. Die Formel bietet zwei Varianten.' },
  { heading: 'Wie groß bist du?', helper: 'Wir verwenden deine Körpergröße in Zentimetern.' },
  { heading: 'Wie viel wiegst du aktuell?', helper: 'Dein aktuelles Körpergewicht dient als Ausgangspunkt.' },
  { heading: 'Was ist dein Ziel?', helper: 'Wir passen die tägliche Energiezufuhr an dieses Ziel an.' },
  { heading: 'Was ist dein Zielgewicht?', helper: 'Gib dein Wunschgewicht in Kilogramm an.' },
  { heading: 'Wie aktiv bist du?', helper: 'Schätze deinen durchschnittlichen Alltag inklusive regelmäßigem Sport ein.' },
  { heading: 'Wie schnell möchtest du vorgehen?', helper: 'Sanft ist meist leichter durchzuhalten. Alle Angaben sind rechnerische Schätzungen.' },
  { heading: 'Wie möchtest du dich ernähren?', helper: 'Damit legen wir fest, wie sich die Kalorien auf Eiweiß, Fett und Kohlenhydrate verteilen.' },
  { heading: 'Gibt es etwas, das du meiden möchtest?', helper: 'Optional: Lebensmittel, Unverträglichkeiten oder gesundheitliche Hinweise. Bleibt lokal auf deinem Gerät.' },
] as const;

const choices: Record<number, Array<{ value: string; label: string; help?: string }>> = {
  2: [{ value: 'male', label: 'Männlich' }, { value: 'female', label: 'Weiblich' }],
  5: [{ value: 'lose', label: 'Abnehmen', help: 'Ein moderates Kaloriendefizit' }, { value: 'maintain', label: 'Gewicht halten', help: 'Kalorienbedarf decken' }, { value: 'gain', label: 'Zunehmen', help: 'Ein kleiner Kalorienüberschuss' }],
  7: [
    { value: 'sedentary', label: 'Sitzend', help: 'Bürojob, kaum Sport' },
    { value: 'light', label: 'Leicht aktiv', help: 'Gelegentlich Bewegung, 1–3 Trainingstage' },
    { value: 'moderate', label: 'Mäßig aktiv', help: 'Regelmäßige Bewegung, etwa 3–5 Trainingstage' },
    { value: 'very_active', label: 'Sehr aktiv', help: 'Viel Bewegung oder intensives Training' },
    { value: 'athlete', label: 'Athlet', help: 'Täglich intensives Training oder körperlich schwere Arbeit' },
  ],
  8: [{ value: 'gentle', label: 'Sanft', help: 'Kleine Anpassung, gut für langfristige Gewohnheiten' }, { value: 'steady', label: 'Stetig', help: 'Mittlere Anpassung' }, { value: 'aggressive', label: 'Aggressiv', help: 'Große Anpassung, nicht für jeden geeignet' }],
  9: [
    { value: 'balanced', label: 'Keine Präferenz' }, { value: 'high_protein', label: 'Proteinreich' },
    { value: 'low_carb', label: 'Low Carb' }, { value: 'keto', label: 'Keto' },
    { value: 'vegetarian', label: 'Vegetarisch' }, { value: 'vegan', label: 'Vegan' },
  ],
};
const fieldForStep: Partial<Record<number, keyof Draft>> = { 2: 'biologicalSex', 5: 'goal', 7: 'activityLevel', 8: 'pace', 9: 'dietStyle' };

function parseNumber(s: string) { return Number(s.trim().replace(',', '.')); }
function fromDraft(d: Draft): Profile {
  return {
    id: 1, firstName: d.firstName.trim(), age: parseNumber(d.age),
    biologicalSex: d.biologicalSex as Profile['biologicalSex'], heightCm: parseNumber(d.heightCm),
    currentWeightKg: parseNumber(d.currentWeightKg), goal: d.goal as Profile['goal'],
    targetWeightKg: d.goal === 'maintain' ? null : parseNumber(d.targetWeightKg),
    activityLevel: d.activityLevel as Profile['activityLevel'],
    pace: d.goal === 'maintain' ? null : d.pace as Profile['pace'],
    dietStyle: d.dietStyle as Profile['dietStyle'], exclusionsNote: d.exclusionsNote.trim() || null,
  };
}
function toDraft(p: Profile): Draft {
  return { firstName: p.firstName, age: String(p.age), biologicalSex: p.biologicalSex, heightCm: String(p.heightCm),
    currentWeightKg: String(p.currentWeightKg), goal: p.goal, targetWeightKg: p.targetWeightKg == null ? '' : String(p.targetWeightKg),
    activityLevel: p.activityLevel, pace: p.pace ?? '', dietStyle: p.dietStyle, exclusionsNote: p.exclusionsNote ?? '' };
}
function validateStep(s: number, d: Draft): string | null {
  if (s === 0 && (d.firstName.trim().length === 0 || d.firstName.trim().length > 60)) return 'Bitte gib einen Vornamen mit maximal 60 Zeichen ein.';
  if (s === 1 && (!/^\d+$/.test(d.age.trim()) || parseNumber(d.age) < 18 || parseNumber(d.age) > 120)) return 'Bitte gib ein Alter zwischen 18 und 120 Jahren ein.';
  if (s === 3 && (!d.heightCm.trim() || !Number.isFinite(parseNumber(d.heightCm)) || parseNumber(d.heightCm) < 100 || parseNumber(d.heightCm) > 250)) return 'Bitte gib eine Größe zwischen 100 und 250 cm ein.';
  if (s === 4 && (!d.currentWeightKg.trim() || !Number.isFinite(parseNumber(d.currentWeightKg)) || parseNumber(d.currentWeightKg) < 30 || parseNumber(d.currentWeightKg) > 400)) return 'Bitte gib ein Gewicht zwischen 30 und 400 kg ein.';
  if (s === 6) {
    const n = parseNumber(d.targetWeightKg), current = parseNumber(d.currentWeightKg);
    if (!d.targetWeightKg.trim() || !Number.isFinite(n) || n < 30 || n > 400) return 'Bitte gib ein Zielgewicht zwischen 30 und 400 kg ein.';
    if (d.goal === 'lose' && n >= current) return 'Dein Zielgewicht muss unter deinem aktuellen Gewicht liegen.';
    if (d.goal === 'gain' && n <= current) return 'Dein Zielgewicht muss über deinem aktuellen Gewicht liegen.';
  }
  if (s === 10 && d.exclusionsNote.length > 1000) return 'Bitte kürze die Notiz auf maximal 1000 Zeichen.';
  const field = fieldForStep[s];
  if (field && !choices[s]?.some(c => c.value === d[field])) return 'Bitte wähle eine der Optionen aus.';
  return null;
}

export default function OnboardingScreen() {
  const router = useRouter(); const { edit } = useLocalSearchParams<{ edit?: string }>();
  const editing = edit === '1';
  const db = useSQLiteContext(); const { palette } = useAppTheme();
  const [draft, setDraft] = useState<Draft>(blank);
  const [step, setStep] = useState(0);
  const [load, setLoad] = useState(editing); const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!editing) return;
    let alive = true;
    getProfile(db).then(profile => { if (alive && profile) setDraft(toDraft(profile)); })
      .catch(() => { if (alive) setError('Profil konnte nicht geladen werden.'); })
      .finally(() => { if (alive) setLoad(false); });
    return () => { alive = false; };
  }, [db, editing]);
  const visibleSteps = useMemo(() => visibleQuestionSteps(draft.goal), [draft.goal]);
  const index = visibleSteps.indexOf(step);
  const isReview = step === questions.length;
  const progress = isReview ? 1 : (Math.max(0, index) + 1) / visibleSteps.length;
  const planResult = useMemo(() => {
    if (!isReview) return null;
    try {
      const profile = fromDraft(draft);
      const problem = validateProfile(profile);
      if (problem) return { problem, profile: null, plan: null };
      return { problem: null, profile, plan: calculateNutritionPlan(profile) };
    } catch (err) { return { problem: (err as Error).message, profile: null, plan: null }; }
  }, [isReview, draft]);

  function update(field: keyof Draft, value: string) { setError(''); setDraft(prev => ({ ...prev, [field]: value })); }
  function next() {
    const validation = validateStep(step, draft);
    if (validation) { setError(validation); return; }
    Keyboard.dismiss(); setError('');
    const nextIndex = visibleSteps.indexOf(step) + 1;
    setStep(nextIndex >= visibleSteps.length ? questions.length : visibleSteps[nextIndex]);
  }
  function previous() {
    Keyboard.dismiss(); setError('');
    if (isReview) { setStep(visibleSteps[visibleSteps.length - 1]); return; }
    if (index > 0) setStep(visibleSteps[index - 1]);
    else router.back();
  }
  async function finish() {
    if (!planResult?.profile || !planResult.plan || saving) return;
    setSaving(true); setError('');
    try {
      await saveProfileAndPlan(db, planResult.profile, planResult.plan);
      router.replace('/(tabs)');
    } catch (err) {
      setError(`Dein Plan konnte nicht gespeichert werden. Bitte versuche es erneut. (${(err as Error).message})`);
    } finally { setSaving(false); }
  }
  function renderTextInput(field: keyof Draft, placeholder: string, numeric = false, multiline = false) {
    return <TextInput
      accessibilityLabel={questions[step]?.heading ?? field} value={draft[field]}
      onChangeText={value => update(field, value)} placeholder={placeholder} placeholderTextColor={palette.subtle}
      keyboardType={numeric ? 'decimal-pad' : 'default'} autoCapitalize={field === 'firstName' ? 'words' : 'sentences'}
      autoCorrect={!numeric} maxLength={multiline ? 1001 : 60} multiline={multiline}
      style={{ backgroundColor: palette.surface, borderWidth: 1, borderColor: error ? palette.danger : palette.border,
        color: palette.text, paddingHorizontal: 20, paddingVertical: 17, borderRadius: 20,
        fontSize: multiline ? 16 : 23, minHeight: multiline ? 160 : 66, textAlignVertical: multiline ? 'top' : 'center' }} />;
  }
  function renderQuestion() {
    const f = fieldForStep[step];
    if (f) return <View style={{ gap: 10 }}>
      {choices[step].map(option => {
        const selected = draft[f] === option.value;
        return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => update(f, option.value)}
          style={{ paddingHorizontal: 18, paddingVertical: 17, flexDirection: 'row', gap: 12, alignItems: 'center', borderWidth: 1.5,
            borderRadius: 19, borderColor: selected ? palette.primary : palette.border,
            backgroundColor: selected ? palette.primarySoft : palette.surface }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: palette.text }}>{option.label}</Text>
            {option.help ? <Muted style={{ fontSize: 13 }}>{option.help}</Muted> : null}
          </View>
          <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} color={selected ? palette.primary : palette.subtle} size={24} />
        </Pressable>;
      })}
    </View>;
    if (step === 0) return renderTextInput('firstName', 'Dein Vorname');
    if (step === 1) return renderTextInput('age', 'z. B. 30', true);
    if (step === 3) return renderTextInput('heightCm', 'z. B. 185 cm', true);
    if (step === 4) return renderTextInput('currentWeightKg', 'z. B. 93 kg', true);
    if (step === 6) return renderTextInput('targetWeightKg', 'Dein Zielgewicht in kg', true);
    if (step === 10) return renderTextInput('exclusionsNote', 'z. B. keine Erdnüsse, Laktose vermeiden …', false, true);
    return null;
  }

  if (load) return <Screen><View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={palette.primary} size="large" /></View></Screen>;
  return <Screen>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: 20, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable accessibilityLabel="Zurück" onPress={previous} style={{ padding: 8, marginLeft: -8 }}>
            <Ionicons name="arrow-back" size={24} color={palette.text} />
          </Pressable>
          <Text style={{ fontSize: 12, color: palette.muted, letterSpacing: 1.8, fontWeight: '800' }}>MAKRIVO AI · PROFIL</Text>
          <Text style={{ color: palette.muted, fontSize: 13, fontWeight: '700' }}>{isReview ? 'Fertig' : `${index + 1}/${visibleSteps.length}`}</Text>
        </View>
        <View style={{ height: 5, borderRadius: 10, backgroundColor: palette.border, overflow: 'hidden' }}>
          <View style={{ width: `${Math.round(progress * 100)}%`, height: '100%', backgroundColor: palette.primary, borderRadius: 10 }} />
        </View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: 36, paddingBottom: 22 }}>
        {isReview && planResult?.plan && planResult.profile ? <>
          <Muted>DEIN PERSÖNLICHER PLAN</Muted>
          <Heading size={33}>Das passt zu dir, {planResult.profile.firstName}.</Heading>
          <Muted style={{ marginTop: 12 }}>Geschätzter täglicher Bedarf, passend zu deinem Ziel und deinen Angaben.</Muted>
          <Surface style={{ marginTop: 26, paddingVertical: 23, gap: 12 }}>
            <Muted>Dein tägliches Kalorienziel</Muted>
            <Text style={{ color: palette.text, fontSize: 43, fontWeight: '800', letterSpacing: -1.5 }}>{planResult.plan.dailyTargetKcal.toLocaleString('de-DE')} <Text style={{ fontSize: 17, color: palette.muted }}>kcal</Text></Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Muted>Grundumsatz: {planResult.plan.bmr} kcal</Muted><Muted>Gesamtumsatz: {planResult.plan.tdee} kcal</Muted>
            </View>
          </Surface>
          <Heading size={22}>Deine Makroziele</Heading>
          <Surface style={{ marginTop: 10, gap: 18 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <MacroRing label="Kohlenhydrate" current={planResult.plan.carbsG} target={planResult.plan.carbsG} color={palette.carbs} size={86} />
              <MacroRing label="Eiweiß" current={planResult.plan.proteinG} target={planResult.plan.proteinG} color={palette.protein} size={86} />
              <MacroRing label="Fett" current={planResult.plan.fatG} target={planResult.plan.fatG} color={palette.fat} size={86} />
            </View>
            {(() => { const m = macroPercentages(planResult.plan!); return <Muted style={{ textAlign: 'center' }}>Kohlenhydrate {m.carbs}% · Eiweiß {m.protein}% · Fett {m.fat}%</Muted>; })()}
          </Surface>
          {planResult.plan.estimatedWeeks != null && <Surface style={{ marginTop: 14, gap: 6 }}>
            <Text style={{ color: palette.text, fontSize: 17, fontWeight: '700' }}>Geschätzte Dauer: {planResult.plan.estimatedWeeks} Wochen</Text>
            <Muted>Grobe Modellrechnung auf Basis von ca. 7.700 kcal je kg. Dein tatsächlicher Verlauf kann abweichen.</Muted>
          </Surface>}
          {!!planResult.plan.warning && <Surface style={{ marginTop: 14, gap: 8 }}>
            <Text style={{ color: palette.danger, fontWeight: '700' }}>Hinweis zur Berechnung</Text>
            <Muted>{planResult.plan.warning}</Muted>
          </Surface>}
          {!!planResult.profile.exclusionsNote && <Surface style={{ marginTop: 14, gap: 7 }}>
            <Text style={{ color: palette.text, fontWeight: '700' }}>Deine Notiz</Text><Muted>{planResult.profile.exclusionsNote}</Muted>
            <Text style={{ color: palette.danger, fontSize: 13 }}>Bei gesundheitlichen Einschränkungen stimme deinen Plan bitte ärztlich ab.</Text>
          </Surface>}
          <Muted style={{ marginTop: 16, fontSize: 12 }}>Orientierungswerte für Erwachsene; keine medizinische Ernährungsberatung.</Muted>
        </> : isReview ? <>
          <Heading size={25}>Bitte prüfe deine Angaben</Heading><Muted style={{ marginTop: 12 }}>{planResult?.problem ?? 'Unvollständige Eingaben.'}</Muted>
        </> : <>
          <Muted>DEINE ZIELE · SCHRITT {index + 1}</Muted>
          <Heading size={33}>{questions[step].heading}</Heading>
          <Muted style={{ marginTop: 12, marginBottom: 28, fontSize: 15, lineHeight: 23 }}>{questions[step].helper}</Muted>
          {renderQuestion()}
        </>}
        {!!error && <Text accessibilityRole="alert" style={{ color: palette.danger, fontSize: 14, marginTop: 15, lineHeight: 21 }}>{error}</Text>}
        <View style={{ flex: 1, minHeight: 34 }} />
        <PrimaryButton title={isReview ? saving ? 'Wird gespeichert …' : editing ? 'Plan aktualisieren' : 'Meinen Plan speichern' : 'Weiter'} icon="arrow-forward" onPress={isReview ? finish : next} />
        {index > 0 || isReview ? <Pressable onPress={previous} style={{ paddingVertical: 18 }} accessibilityRole="button"><Text style={{ color: palette.muted, textAlign: 'center', fontWeight: '600' }}>Zurück</Text></Pressable> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  </Screen>;
}
