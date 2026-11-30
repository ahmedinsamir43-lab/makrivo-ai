import React, { useCallback, useState } from 'react';
import { Linking, ScrollView, Text, View, Pressable } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Surface, Muted, Heading, PrimaryButton } from '../../components/UI';
import { BrandMark } from '../../components/BrandMark';
import { useAppTheme } from '../../theme/ThemeProvider';
import { getPlan, getProfile } from '../../db/repositories';
import type { Profile, NutritionPlan } from '../../domain/types';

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
    <ScrollView contentContainerStyle={{ paddingTop: 27, paddingBottom: 32, gap: 20 }}>
      <Heading size={31}>Einstellungen</Heading>
      <Surface style={{ flexDirection: 'row', alignItems: 'center', gap: 15 }}>
        <BrandMark size={55} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: '700', color: palette.text }}>MAKRIVO AI</Text>
          <Muted>KI-Ernährungstracker · Dark Edition</Muted>
        </View>
      </Surface>
      <Heading size={20}>Dein Plan</Heading>
      {profile && plan ? <Surface style={{ gap: 12 }}>
        <Text style={{ color: palette.text, fontSize: 17, fontWeight: '700' }}>{profile.firstName} · {profile.currentWeightKg} kg</Text>
        <Muted>{plan.dailyTargetKcal} kcal pro Tag · {plan.proteinG} g Eiweiß · {plan.carbsG} g Kohlenhydrate · {plan.fatG} g Fett</Muted>
        <PrimaryButton title="Profil und Ziele bearbeiten" icon="create-outline" onPress={() => router.push('/onboarding?edit=1')} />
      </Surface> : <PrimaryButton title="Profil erstellen" icon="arrow-forward" onPress={() => router.push('/onboarding')} />}
      <Heading size={20}>Darstellung</Heading>
      <Surface style={{ gap: 15 }}>
        <Text style={{ color: palette.text, fontWeight: '600', fontSize: 15 }}>App-Design auswählen</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {(['dark', 'light'] as const).map(value => <Pressable key={value} accessibilityRole="button"
            accessibilityState={{ selected: mode === value }} onPress={() => setMode(value)}
            style={{ flex: 1, paddingVertical: 16, borderRadius: 15, borderWidth: 1.5,
              borderColor: mode === value ? palette.primary : palette.border,
              backgroundColor: mode === value ? palette.primarySoft : palette.surface2,
              flexDirection: 'row', gap: 9, justifyContent: 'center', alignItems: 'center' }}>
            <Ionicons name={value === 'dark' ? 'moon-outline' : 'sunny-outline'} size={18} color={mode === value ? palette.primary : palette.muted} />
            <Text style={{ color: palette.text, fontWeight: '700' }}>{value === 'dark' ? 'Dunkel' : 'Hell'}</Text>
          </Pressable>)}
        </View>
        <Muted>Deine Auswahl wird lokal gespeichert.</Muted>
      </Surface>
      <Heading size={20}>Privatsphäre</Heading>
      <Surface style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Ionicons name="lock-closed-outline" size={22} color={palette.success} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700' }}>Lokal auf deinem Smartphone</Text>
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
