import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { Muted, PrimaryButton, RoundButton, Screen } from '../components/UI';
import { getPlan, getProfile } from '../db/repositories';
import { coachingTips, recompOutlook, type Tip } from '../domain/coaching';
import { leanMassKg } from '../domain/plan';
import type { NutritionPlan, Profile } from '../domain/types';
import { useAppTheme } from '../theme/ThemeProvider';

const OUTLOOK = { good: 'Gute Voraussetzungen', moderate: 'Machbar, aber langsam', hard: 'Schwierig – Phasen empfohlen' } as const;

/** Persönliche, belegte Hinweise zum Ziel (Quelle pro Tipp, antippbar). */
export default function TipsScreen() {
  const router = useRouter(); const db = useSQLiteContext(); const { palette } = useAppTheme();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [plan, setPlan] = useState<NutritionPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    Promise.all([getProfile(db), getPlan(db)])
      .then(([p, n]) => { if (active) { setProfile(p); setPlan(n); } })
      .catch(() => {}).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db]));

  const tips: Tip[] = profile && plan ? coachingTips(profile, plan) : [];
  const recomp = profile?.focus === 'recomp';
  const lean = profile ? leanMassKg(profile) : null;

  return <Screen>
    <ScrollView contentContainerStyle={{ paddingTop: 16, paddingBottom: 40, gap: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <RoundButton icon="chevron-back" label="Zurück" onPress={() => router.back()} />
      </View>
      <Text style={{ color: palette.text, fontSize: 34, fontWeight: '400', letterSpacing: -0.8 }}>Deine Tipps</Text>
      {loading ? <ActivityIndicator color={palette.primary} /> : !profile || !plan ? <>
        <Muted>Erstelle zuerst dein Profil, dann bekommst du Hinweise passend zu deinem Ziel.</Muted>
        <PrimaryButton title="Profil erstellen" icon="arrow-forward" onPress={() => router.push('/onboarding')} />
      </> : <>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1, backgroundColor: palette.surface, borderRadius: 22, padding: 16, minHeight: 118, justifyContent: 'space-between' }}>
            <Text style={{ color: palette.text, fontWeight: '500' }}>Eiweiß</Text>
            <Text style={{ color: palette.text, fontSize: 30, fontWeight: '400' }}>{plan.proteinG}<Text style={{ color: palette.subtle, fontSize: 13 }}> g/Tag</Text></Text>
          </View>
          <View style={{ flex: 1, backgroundColor: palette.surface, borderRadius: 22, padding: 16, minHeight: 118, justifyContent: 'space-between' }}>
            <Text style={{ color: palette.text, fontWeight: '500' }}>{lean !== null ? 'Magermasse' : 'Krafttraining'}</Text>
            <Text style={{ color: palette.text, fontSize: 30, fontWeight: '400' }}>
              {lean !== null ? Math.round(lean) : profile.strengthDaysPerWeek ?? '—'}
              <Text style={{ color: palette.subtle, fontSize: 13 }}>{lean !== null ? ' kg' : ' ×/Woche'}</Text>
            </Text>
          </View>
        </View>
        {recomp ? <View style={{ backgroundColor: palette.surface, borderRadius: 22, padding: 16, gap: 4 }}>
          <Text style={{ color: palette.muted, fontSize: 13 }}>Rekomposition</Text>
          <Text style={{ color: palette.accent, fontSize: 20 }}>{OUTLOOK[recompOutlook(profile)]}</Text>
        </View> : null}

        {tips.map(tip => {
          const expanded = open === tip.id;
          return <Pressable key={tip.id} accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setOpen(expanded ? null : tip.id)}
            style={({ pressed }) => ({ backgroundColor: palette.surface, borderRadius: 22, padding: 16, gap: 8, opacity: pressed ? 0.85 : 1 })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={{ flex: 1, color: palette.text, fontSize: 16, fontWeight: '500' }}>{tip.title}</Text>
              <View style={{ width: 32, height: 32, borderRadius: 999, backgroundColor: palette.surface2, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={expanded ? 'remove' : 'add'} size={18} color={palette.text} />
              </View>
            </View>
            {expanded ? <>
              <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 21 }}>{tip.body}</Text>
              <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(tip.source.url); }} hitSlop={6}
                style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
                <Ionicons name="document-text-outline" size={14} color={palette.primary} style={{ marginTop: 2 }} />
                <Text style={{ flex: 1, color: palette.primary, fontSize: 12, lineHeight: 17 }}>{tip.source.label}</Text>
              </Pressable>
            </> : null}
          </Pressable>;
        })}
        <Muted style={{ fontSize: 12, lineHeight: 17 }}>Allgemeine, wissenschaftlich belegte Empfehlungen für gesunde Erwachsene. Keine medizinische Beratung – bei Vorerkrankungen bitte ärztlich abstimmen.</Muted>
      </>}
    </ScrollView>
  </Screen>;
}
