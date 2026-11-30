import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { Muted, PrimaryButton, RoundButton, Screen } from '../components/UI';
import { getProfile, saveProfileAndPlan } from '../db/repositories';
import { calculateNutritionPlan, macroPercentages, validateProfile } from '../domain/plan';
import { choiceFromGoal, goalFromChoice, visibleQuestionSteps, type GoalChoice } from '../domain/onboardingSteps';
import { coachingTips } from '../domain/coaching';
import type { Profile } from '../domain/types';
import { useAppTheme } from '../theme/ThemeProvider';

type Draft = {
  firstName: string; age: string; biologicalSex: string; heightCm: string; currentWeightKg: string;
  goal: string; targetWeightKg: string; activityLevel: string; pace: string; dietStyle: string; exclusionsNote: string;
  strengthDays: string; experience: string; bodyFatPct: string;
};
const blank: Draft = { firstName: '', age: '', biologicalSex: '', heightCm: '', currentWeightKg: '', goal: '', targetWeightKg: '', activityLevel: '', pace: '', dietStyle: '', exclusionsNote: '', strengthDays: '', experience: '', bodyFatPct: '' };

const questions: Record<number, { heading: string; helper: string }> = {
  0: { heading: 'Wie dürfen wir dich nennen?', helper: 'Dein Vorname erscheint nur in deiner App.' },
  1: { heading: 'Wie alt bist du?', helper: 'Das Alter fließt in deinen Grundumsatz ein.' },
  2: { heading: 'Berechnungsgrundlage', helper: 'Das biologische Geschlecht wird nur für die Formel des Grundumsatzes benötigt.' },
  3: { heading: 'Wie groß bist du?', helper: 'In Zentimetern.' },
  4: { heading: 'Wie viel wiegst du?', helper: 'Dein aktuelles Gewicht ist der Ausgangspunkt.' },
  5: { heading: 'Was möchtest du erreichen?', helper: 'Je genauer dein Ziel, desto besser passen Kalorien, Eiweiß und Tipps.' },
  6: { heading: 'Dein Zielgewicht', helper: 'In Kilogramm. Bei Rekomposition darf es ruhig vorsichtig gewählt sein – Muskeln wiegen mit.' },
  7: { heading: 'Wie aktiv ist dein Alltag?', helper: 'Inklusive Sport. Im Zweifel lieber eine Stufe niedriger wählen.' },
  8: { heading: 'Welches Tempo?', helper: 'Langsamer ist leichter durchzuhalten und schützt Muskulatur.' },
  9: { heading: 'Wie isst du am liebsten?', helper: 'Bestimmt die Verteilung auf Eiweiß, Fett und Kohlenhydrate.' },
  10: { heading: 'Etwas, das du meidest?', helper: 'Optional: Lebensmittel oder Unverträglichkeiten. Bleibt lokal auf deinem Gerät.' },
  11: { heading: 'Wie oft machst du Krafttraining?', helper: 'Einheiten pro Woche. Für Muskelaufbau ist das der wichtigste Reiz.' },
  12: { heading: 'Wie viel Trainingserfahrung hast du?', helper: 'Einsteiger bauen deutlich schneller Muskeln auf als Fortgeschrittene.' },
  13: { heading: 'Kennst du deinen Körperfettanteil?', helper: 'Optional, in Prozent. Damit rechnen wir mit deiner Magermasse genauer. Leer lassen, wenn du ihn nicht kennst – Waagen-Schätzungen sind oft ungenau.' },
};

type Option = { value: string; label: string; help?: string; icon?: React.ComponentProps<typeof Ionicons>['name'] };
function choicesFor(step: number, goal: string): Option[] | null {
  switch (step) {
    case 2: return [{ value: 'male', label: 'Männlich' }, { value: 'female', label: 'Weiblich' }];
    case 5: return [
      { value: 'recomp', label: 'Fett abbauen & Muskeln aufbauen', help: 'Gewicht senken, Muskulatur erhalten und aufbauen', icon: 'swap-vertical-outline' },
      { value: 'lose', label: 'Abnehmen', help: 'Klassisches Kaloriendefizit', icon: 'trending-down-outline' },
      { value: 'muscle', label: 'Muskeln aufbauen', help: 'Kleiner Überschuss, viel Eiweiß', icon: 'barbell-outline' },
      { value: 'maintain', label: 'Gewicht halten', help: 'Bedarf decken', icon: 'remove-outline' },
      { value: 'gain', label: 'Zunehmen', help: 'Gewicht gezielt erhöhen', icon: 'trending-up-outline' },
    ];
    case 7: return [
      { value: 'sedentary', label: 'Sitzend', help: 'Bürojob, kaum Bewegung' },
      { value: 'light', label: 'Leicht aktiv', help: '1–3 Trainingstage' },
      { value: 'moderate', label: 'Mäßig aktiv', help: '3–5 Trainingstage' },
      { value: 'very_active', label: 'Sehr aktiv', help: 'Viel Bewegung oder intensives Training' },
      { value: 'athlete', label: 'Athlet', help: 'Täglich intensiv oder körperliche Arbeit' },
    ];
    case 8: return goal === 'recomp' ? [
      { value: 'gentle', label: 'Sanft · 0,25 % pro Woche', help: 'Am besten für den Muskelaufbau' },
      { value: 'steady', label: 'Stetig · 0,5 % pro Woche', help: 'Empfohlener Mittelweg' },
      { value: 'aggressive', label: 'Zügig · 0,75 % pro Woche', help: 'Höheres Risiko für Muskelverlust' },
    ] : goal === 'muscle' ? [
      { value: 'gentle', label: 'Sanft · +0,25 % pro Woche', help: 'Wenig Fettzuwachs, für Fortgeschrittene' },
      { value: 'steady', label: 'Stetig · +0,5 % pro Woche', help: 'Gut für Einsteiger' },
      { value: 'aggressive', label: 'Zügig · +0,75 % pro Woche', help: 'Mehr Fettzuwachs' },
    ] : [
      { value: 'gentle', label: 'Sanft', help: goal === 'gain' ? '+200 kcal pro Tag' : '−300 kcal pro Tag' },
      { value: 'steady', label: 'Stetig', help: goal === 'gain' ? '+300 kcal pro Tag' : '−500 kcal pro Tag' },
      { value: 'aggressive', label: 'Zügig', help: goal === 'gain' ? '+500 kcal pro Tag' : '−750 kcal pro Tag' },
    ];
    case 9: return [
      { value: 'balanced', label: 'Keine Präferenz' }, { value: 'high_protein', label: 'Proteinreich' },
      { value: 'low_carb', label: 'Low Carb' }, { value: 'keto', label: 'Keto' },
      { value: 'vegetarian', label: 'Vegetarisch' }, { value: 'vegan', label: 'Vegan' },
    ];
    case 11: return [
      { value: '0', label: 'Gar nicht' }, { value: '1', label: '1× pro Woche' }, { value: '2', label: '2× pro Woche' },
      { value: '3', label: '3× pro Woche' }, { value: '4', label: '4× pro Woche' }, { value: '5', label: '5× oder öfter' },
    ];
    case 12: return [
      { value: 'none', label: 'Keine', help: 'Noch nie regelmäßig trainiert' },
      { value: 'beginner', label: 'Einsteiger', help: 'Weniger als 1 Jahr oder Wiedereinstieg' },
      { value: 'intermediate', label: 'Fortgeschritten', help: '1–3 Jahre regelmäßig' },
      { value: 'advanced', label: 'Erfahren', help: 'Mehr als 3 Jahre konsequent' },
    ];
    default: return null;
  }
}
const fieldForStep: Partial<Record<number, keyof Draft>> = { 2: 'biologicalSex', 5: 'goal', 7: 'activityLevel', 8: 'pace', 9: 'dietStyle', 11: 'strengthDays', 12: 'experience' };

function parseNumber(s: string) { return Number(s.trim().replace(',', '.')); }
function fromDraft(d: Draft): Profile {
  const { goal, focus } = goalFromChoice(d.goal as GoalChoice);
  return {
    id: 1, firstName: d.firstName.trim(), age: parseNumber(d.age),
    biologicalSex: d.biologicalSex as Profile['biologicalSex'], heightCm: parseNumber(d.heightCm),
    currentWeightKg: parseNumber(d.currentWeightKg), goal, focus,
    targetWeightKg: goal === 'maintain' ? null : parseNumber(d.targetWeightKg),
    activityLevel: d.activityLevel as Profile['activityLevel'],
    pace: goal === 'maintain' ? null : d.pace as Profile['pace'],
    dietStyle: d.dietStyle as Profile['dietStyle'], exclusionsNote: d.exclusionsNote.trim() || null,
    strengthDaysPerWeek: d.strengthDays === '' ? null : Number(d.strengthDays),
    trainingExperience: (d.experience || null) as Profile['trainingExperience'],
    bodyFatPct: d.bodyFatPct.trim() === '' ? null : parseNumber(d.bodyFatPct),
  };
}
function toDraft(p: Profile): Draft {
  return { firstName: p.firstName, age: String(p.age), biologicalSex: p.biologicalSex, heightCm: String(p.heightCm),
    currentWeightKg: String(p.currentWeightKg), goal: choiceFromGoal(p.goal, p.focus), targetWeightKg: p.targetWeightKg == null ? '' : String(p.targetWeightKg),
    activityLevel: p.activityLevel, pace: p.pace ?? '', dietStyle: p.dietStyle, exclusionsNote: p.exclusionsNote ?? '',
    strengthDays: p.strengthDaysPerWeek == null ? '' : String(Math.min(5, p.strengthDaysPerWeek)), experience: p.trainingExperience ?? '',
    bodyFatPct: p.bodyFatPct == null ? '' : String(p.bodyFatPct) };
}
function validateStep(s: number, d: Draft): string | null {
  if (s === 0 && (d.firstName.trim().length === 0 || d.firstName.trim().length > 60)) return 'Bitte gib einen Vornamen mit maximal 60 Zeichen ein.';
  if (s === 1 && (!/^\d+$/.test(d.age.trim()) || parseNumber(d.age) < 18 || parseNumber(d.age) > 120)) return 'Bitte gib ein Alter zwischen 18 und 120 Jahren ein.';
  if (s === 3 && (!d.heightCm.trim() || !Number.isFinite(parseNumber(d.heightCm)) || parseNumber(d.heightCm) < 100 || parseNumber(d.heightCm) > 250)) return 'Bitte gib eine Größe zwischen 100 und 250 cm ein.';
  if (s === 4 && (!d.currentWeightKg.trim() || !Number.isFinite(parseNumber(d.currentWeightKg)) || parseNumber(d.currentWeightKg) < 30 || parseNumber(d.currentWeightKg) > 400)) return 'Bitte gib ein Gewicht zwischen 30 und 400 kg ein.';
  if (s === 6) {
    const n = parseNumber(d.targetWeightKg), current = parseNumber(d.currentWeightKg);
    const down = d.goal === 'lose' || d.goal === 'recomp';
    if (!d.targetWeightKg.trim() || !Number.isFinite(n) || n < 30 || n > 400) return 'Bitte gib ein Zielgewicht zwischen 30 und 400 kg ein.';
    if (down && n >= current) return 'Dein Zielgewicht muss unter deinem aktuellen Gewicht liegen.';
    if (!down && n <= current) return 'Dein Zielgewicht muss über deinem aktuellen Gewicht liegen.';
  }
  if (s === 13 && d.bodyFatPct.trim() !== '') {
    const n = parseNumber(d.bodyFatPct);
    if (!Number.isFinite(n) || n < 3 || n > 60) return 'Bitte gib einen Wert zwischen 3 und 60 % ein oder lass das Feld leer.';
  }
  if (s === 10 && d.exclusionsNote.length > 1000) return 'Bitte kürze die Notiz auf maximal 1000 Zeichen.';
  const field = fieldForStep[s];
  if (field && !choicesFor(s, d.goal)?.some(c => c.value === d[field])) return 'Bitte wähle eine der Optionen aus.';
  return null;
}

const GOAL_LABEL: Record<string, string> = { recomp: 'Fett abbauen & Muskeln aufbauen', lose: 'Abnehmen', muscle: 'Muskeln aufbauen', maintain: 'Gewicht halten', gain: 'Zunehmen' };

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
  const isReview = step === -1;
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
    setStep(nextIndex >= visibleSteps.length ? -1 : visibleSteps[nextIndex]);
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
  function renderTextInput(field: keyof Draft, placeholder: string, numeric = false, multiline = false, unit?: string) {
    return <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: palette.surface, borderRadius: 22,
      borderWidth: 1, borderColor: error ? palette.danger : palette.surface, paddingHorizontal: 22 }}>
      <TextInput
        accessibilityLabel={questions[step]?.heading ?? field} value={draft[field]}
        onChangeText={value => update(field, value)} placeholder={placeholder} placeholderTextColor={palette.subtle}
        keyboardType={numeric ? 'decimal-pad' : 'default'} autoCapitalize={field === 'firstName' ? 'words' : 'sentences'}
        autoCorrect={!numeric} maxLength={multiline ? 1001 : 60} multiline={multiline} onSubmitEditing={multiline ? undefined : next}
        style={{ flex: 1, color: palette.text, paddingVertical: 18, fontSize: multiline ? 16 : 30, fontWeight: '400',
          minHeight: multiline ? 160 : 74, textAlignVertical: multiline ? 'top' : 'center' }} />
      {unit ? <Text style={{ color: palette.muted, fontSize: 18 }}>{unit}</Text> : null}
    </View>;
  }
  function renderQuestion() {
    const f = fieldForStep[step];
    const options = choicesFor(step, draft.goal);
    if (f && options) {
      const compact = step === 11;
      return <View style={{ gap: 8, flexDirection: compact ? 'row' : 'column', flexWrap: compact ? 'wrap' : 'nowrap' }}>
        {options.map(option => {
          const selected = draft[f] === option.value;
          return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => update(f, option.value)}
            style={({ pressed }) => ({ paddingHorizontal: 18, paddingVertical: compact ? 14 : 16, flexDirection: 'row', gap: 14, alignItems: 'center',
              borderRadius: compact ? 999 : 22, flexBasis: compact ? '31%' : undefined, flexGrow: compact ? 1 : undefined, justifyContent: compact ? 'center' : 'flex-start',
              backgroundColor: selected ? palette.primary : palette.surface, opacity: pressed ? 0.85 : 1 })}>
            {option.icon ? <View style={{ width: 38, height: 38, borderRadius: 999, alignItems: 'center', justifyContent: 'center',
              backgroundColor: selected ? 'rgba(0,0,0,0.12)' : palette.surface2 }}>
              <Ionicons name={option.icon} size={19} color={selected ? palette.onPrimary : palette.text} />
            </View> : null}
            <View style={{ flex: compact ? 0 : 1, gap: 3 }}>
              <Text style={{ fontSize: 16, fontWeight: '500', color: selected ? palette.onPrimary : palette.text }}>{option.label}</Text>
              {option.help ? <Text style={{ fontSize: 13, color: selected ? palette.onPrimary : palette.muted, opacity: selected ? 0.75 : 1 }}>{option.help}</Text> : null}
            </View>
          </Pressable>;
        })}
      </View>;
    }
    if (step === 0) return renderTextInput('firstName', 'Vorname');
    if (step === 1) return renderTextInput('age', '30', true, false, 'Jahre');
    if (step === 3) return renderTextInput('heightCm', '180', true, false, 'cm');
    if (step === 4) return renderTextInput('currentWeightKg', '85', true, false, 'kg');
    if (step === 6) return renderTextInput('targetWeightKg', '78', true, false, 'kg');
    if (step === 13) return renderTextInput('bodyFatPct', 'z. B. 22', true, false, '%');
    if (step === 10) return renderTextInput('exclusionsNote', 'z. B. keine Erdnüsse, Laktose vermeiden …', false, true);
    return null;
  }

  function renderReview() {
    if (!planResult?.plan || !planResult.profile) return <>
      <Text style={{ color: palette.text, fontSize: 30, fontWeight: '400' }}>Bitte prüfe deine Angaben</Text>
      <Muted style={{ marginTop: 12 }}>{planResult?.problem ?? 'Unvollständige Eingaben.'}</Muted>
    </>;
    const { plan, profile } = planResult;
    const pct = macroPercentages(plan);
    const tips = coachingTips(profile, plan).slice(0, 3);
    return <View style={{ gap: 18 }}>
      <View style={{ alignSelf: 'flex-start', backgroundColor: palette.primary, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 }}>
        <Text style={{ color: palette.onPrimary, fontWeight: '600', fontSize: 13 }}>{GOAL_LABEL[draft.goal]}</Text>
      </View>
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
          <Text style={{ color: palette.text, fontSize: 64, fontWeight: '400', letterSpacing: -3 }}>{plan.dailyTargetKcal.toLocaleString('de-DE')}</Text>
          <Text style={{ color: palette.text, fontSize: 30 }}>kcal</Text>
        </View>
        <Text style={{ color: palette.muted, fontSize: 16 }}>pro Tag · Gesamtumsatz {plan.tdee.toLocaleString('de-DE')} kcal</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([['Eiweiß', plan.proteinG, pct.protein], ['Kohlenh.', plan.carbsG, pct.carbs], ['Fett', plan.fatG, pct.fat]] as const).map(([label, g, p]) =>
          <View key={label} style={{ flex: 1, backgroundColor: palette.surface, borderRadius: 20, padding: 14, minHeight: 108, justifyContent: 'space-between' }}>
            <Text style={{ color: palette.muted, fontSize: 13 }}>{label}</Text>
            <View>
              <Text style={{ color: palette.text, fontSize: 26, fontWeight: '400' }}>{p}%</Text>
              <Text style={{ color: palette.subtle, fontSize: 12 }}>{g} g</Text>
            </View>
          </View>)}
      </View>
      {plan.estimatedWeeks != null ? <Text style={{ color: palette.text, fontSize: 16 }}>
        Ziel in etwa <Text style={{ color: palette.accent }}>{plan.estimatedWeeks.toLocaleString('de-DE')} Wochen</Text>
        <Text style={{ color: palette.muted }}> · grobe Schätzung</Text>
      </Text> : null}
      {plan.warning ? <View style={{ backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 6 }}>
        <Text style={{ color: palette.danger, fontWeight: '600' }}>Hinweis zur Berechnung</Text>
        <Muted>{plan.warning}</Muted>
      </View> : null}
      <Text style={{ color: palette.text, fontSize: 22, fontWeight: '400', marginTop: 6 }}>Worauf es für dich ankommt</Text>
      {tips.map(tip => <View key={tip.id} style={{ backgroundColor: palette.surface, borderRadius: 20, padding: 16, gap: 6 }}>
        <Text style={{ color: palette.text, fontSize: 16, fontWeight: '500' }}>{tip.title}</Text>
        <Muted style={{ fontSize: 13, lineHeight: 19 }}>{tip.body}</Muted>
        <Text style={{ color: palette.subtle, fontSize: 11 }}>Quelle: {tip.source.label}</Text>
      </View>)}
      <Muted style={{ fontSize: 12 }}>Orientierungswerte für gesunde Erwachsene, keine medizinische Beratung. Alle Tipps findest du später unter „Profil → Tipps“.</Muted>
    </View>;
  }

  if (load) return <Screen><View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={palette.primary} size="large" /></View></Screen>;
  return <Screen>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: 16, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <RoundButton icon="chevron-back" label="Zurück" onPress={previous} />
          <Text style={{ color: palette.muted, fontSize: 14 }}>{isReview ? 'Dein Plan' : `${index + 1} von ${visibleSteps.length}`}</Text>
        </View>
        <View style={{ height: 3, borderRadius: 3, backgroundColor: palette.surface2, overflow: 'hidden' }}>
          <View style={{ width: `${Math.round(progress * 100)}%`, height: '100%', backgroundColor: palette.primary, borderRadius: 3 }} />
        </View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: 30, paddingBottom: 22 }}>
        {isReview ? <>
          <Text style={{ color: palette.text, fontSize: 34, fontWeight: '400', letterSpacing: -0.8, marginBottom: 20 }}>
            {planResult?.profile ? `Dein Plan, ${planResult.profile.firstName}` : 'Fast geschafft'}
          </Text>
          {renderReview()}
        </> : <>
          <Text style={{ color: palette.text, fontSize: 34, fontWeight: '400', letterSpacing: -0.8 }}>{questions[step].heading}</Text>
          <Muted style={{ marginTop: 10, marginBottom: 26, fontSize: 15, lineHeight: 22 }}>{questions[step].helper}</Muted>
          {renderQuestion()}
        </>}
        {!!error && <Text accessibilityRole="alert" style={{ color: palette.danger, fontSize: 14, marginTop: 15, lineHeight: 21 }}>{error}</Text>}
        <View style={{ flex: 1, minHeight: 30 }} />
        <PrimaryButton title={isReview ? saving ? 'Wird gespeichert …' : editing ? 'Plan aktualisieren' : 'Plan speichern' : step === 13 && !draft.bodyFatPct.trim() ? 'Überspringen' : 'Weiter'}
          icon="arrow-forward" onPress={isReview ? finish : next} />
      </ScrollView>
    </KeyboardAvoidingView>
  </Screen>;
}
