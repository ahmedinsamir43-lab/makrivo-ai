import React, { useCallback, useState } from 'react';
import { Linking, ScrollView, Text, View, Pressable } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Surface, Muted, Heading, PrimaryButton, TAB_BAR_SPACE } from '../../components/UI';
import { BrandMark } from '../../components/BrandMark';
import { useAppTheme } from '../../theme/ThemeProvider';
import { getPlan, getProfile } from '../../db/repositories';
import type { Profile, NutritionPlan } from '../../domain/types';

const GOAL_LABEL: Record<string, string> = { recomp: 'Fett abbauen & Muskeln aufbauen', muscle: 'Muskeln aufbauen', lose: 'Abnehmen', maintain: 'Gewicht halten', gain: 'Zunehmen' };

const SOURCES = [
  { title: 'Bundeslebensmittelschlüssel (BLS) 4.0', text: 'Herausgeber: Max Rubner-Institut, Karlsruhe (2025). Lizenz CC BY 4.0. In der App als Auszug (Energie, Makronährstoffe, Ballaststoffe, Zucker, Salz) mit gerundeten Werten.', url: 'https://www.blsdb.de' },
  { title: 'Open Food Facts', text: 'Produktdaten zu Barcodes. Lizenz Open Database License (ODbL).', url: 'https://world.openfoodfacts.org' },
] as const;

export default function SettingsScreen() {
  const router = useRouter(); const db = useSQLiteContext();
  const { palette, mode, setMode } = useAppTheme();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [plan, setPlan] = useState<NutritionPlan | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    Promise.all([getProfile(db), getPlan(db)]).then(([p, n]) => { if (active) { setProfile(p); setPlan(n); } }).catch(console.warn);
    return () => { active = false; };
  }, [db]));
  return <Screen>
    <ScrollView contentContainerStyle={{ paddingTop: 22, paddingBottom: TAB_BAR_SPACE, gap: 20 }}>
      <Heading size={32}>Profil</Heading>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        {profile ? <View style={{ width: 58, height: 58, borderRadius: 999, backgroundColor: palette.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: palette.onPrimary, fontSize: 24, fontWeight: '400' }}>{profile.firstName.trim().charAt(0).toUpperCase()}</Text>
        </View> : <BrandMark size={58} />}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 20, fontWeight: '500', color: palette.text }}>{profile ? profile.firstName : 'MAKRIVO AI'}</Text>
          <Muted style={{ fontSize: 13 }}>{profile ? `${profile.currentWeightKg.toLocaleString('de-DE')} kg${profile.targetWeightKg != null ? ` · Ziel ${profile.targetWeightKg.toLocaleString('de-DE')} kg` : ''}` : 'Noch kein Profil angelegt'}</Muted>
        </View>
      </View>
      {profile && plan ? <>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([['Kalorien', `${plan.dailyTargetKcal}`, 'kcal'], ['Eiweiß', `${plan.proteinG}`, 'g'], ['Kohlenh.', `${plan.carbsG}`, 'g'], ['Fett', `${plan.fatG}`, 'g']] as const).map(([label, value, unit]) =>
            <View key={label} style={{ flex: 1, backgroundColor: palette.surface, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 10, gap: 8 }}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: palette.muted, fontSize: 11 }}>{label}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: palette.text, fontSize: 18 }}>{value}<Text style={{ color: palette.subtle, fontSize: 11 }}> {unit}</Text></Text>
            </View>)}
        </View>
        <Pressable accessibilityRole="button" onPress={() => router.push('/tips')}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: palette.surface, borderRadius: 22, padding: 16, opacity: pressed ? 0.85 : 1 })}>
          <View style={{ width: 42, height: 42, borderRadius: 999, backgroundColor: palette.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="bulb-outline" size={20} color={palette.onPrimary} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: palette.text, fontSize: 16, fontWeight: '500' }}>Tipps zu deinem Ziel</Text>
            <Muted style={{ fontSize: 13 }}>{GOAL_LABEL[profile.focus === 'recomp' ? 'recomp' : profile.focus === 'muscle' ? 'muscle' : profile.goal]} · mit Studienquellen</Muted>
          </View>
          <Ionicons name="chevron-forward" size={18} color={palette.subtle} />
        </Pressable>
        <PrimaryButton title="Profil und Ziele bearbeiten" icon="create-outline" onPress={() => router.push('/onboarding?edit=1')} />
      </> : <PrimaryButton title="Profil erstellen" icon="arrow-forward" onPress={() => router.push('/onboarding')} />}
      <Heading size={20}>Darstellung</Heading>
      <Surface style={{ gap: 15 }}>
        <Text style={{ color: palette.text, fontWeight: '600', fontSize: 15 }}>App-Design auswählen</Text>
        <View style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 999, backgroundColor: palette.surface2 }} accessibilityRole="tablist">
          {(['dark', 'light'] as const).map(value => <Pressable key={value} accessibilityRole="tab"
            accessibilityState={{ selected: mode === value }} onPress={() => setMode(value)}
            style={{ flex: 1, paddingVertical: 11, borderRadius: 999,
              backgroundColor: mode === value ? palette.primary : 'transparent',
              flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center' }}>
            <Ionicons name={value === 'dark' ? 'moon-outline' : 'sunny-outline'} size={17} color={mode === value ? palette.onPrimary : palette.muted} />
            <Text style={{ color: mode === value ? palette.onPrimary : palette.muted, fontWeight: '600' }}>{value === 'dark' ? 'Dunkel' : 'Hell'}</Text>
          </Pressable>)}
        </View>
        <Muted>Deine Auswahl wird lokal gespeichert.</Muted>
      </Surface>
      <Heading size={20}>Privatsphäre</Heading>
      <Surface style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Ionicons name="lock-closed-outline" size={22} color={palette.success} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>Lokal auf deinem Smartphone</Text>
          <Muted>Profil und Ernährungsplan werden in SQLite gespeichert. Es ist kein Cloud-Konto erforderlich.</Muted>
        </View>
      </Surface>
      <Heading size={20}>Datenquellen</Heading>
      <Surface style={{ gap: 16 }}>
        {SOURCES.map(source => <View key={source.title} style={{ gap: 4 }}>
          <Text style={{ color: palette.text, fontSize: 15, fontWeight: '600' }}>{source.title}</Text>
          <Muted style={{ fontSize: 13, lineHeight: 19 }}>{source.text}</Muted>
          <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(source.url); }} hitSlop={6}>
            <Text style={{ color: palette.primary, fontSize: 13, fontWeight: '600' }}>{source.url.replace('https://', '')}</Text>
          </Pressable>
        </View>)}
        <Muted style={{ fontSize: 12, lineHeight: 17 }}>Nährwerte sind Durchschnittswerte. Bitte Verpackungsangaben und mögliche Allergene selbst prüfen.</Muted>
      </Surface>
    </ScrollView>
  </Screen>;
}
