import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, PrimaryButton, Muted } from '../components/UI';
import { getProfile } from '../db/repositories';
import { useAppTheme } from '../theme/ThemeProvider';

const FEATURES = [
  { title: 'Kalorien', value: 'Plan', icon: 'flame', tint: 'danger' },
  { title: 'Eiweiß', value: 'Ziel', icon: 'barbell', tint: 'protein' },
  { title: 'Lebensmittel', value: '7.000+', icon: 'nutrition', tint: 'carbs' },
  { title: 'Tipps', value: 'belegt', icon: 'pulse', tint: 'accent' },
] as const;

/** Startbildschirm im Stil von Design 1: große, dünne Typo, Wochenpille, Kachelraster. */
export default function WelcomeScreen() {
  const router = useRouter(); const { palette } = useAppTheme(); const db = useSQLiteContext();
  const [ready, setReady] = useState(false);
  useEffect(() => { let alive = true; getProfile(db).then(p => { if (!alive) return; if (p) router.replace('/(tabs)'); else setReady(true); }).catch(() => { if (alive) setReady(true); }); return () => { alive = false; }; }, [db, router]);
  if (!ready) return <Screen><View style={{ flex: 1, justifyContent: 'center' }}><Text style={{ color: palette.muted, textAlign: 'center' }}>Makrivo</Text></View></Screen>;
  return <Screen>
    <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', paddingTop: 30, paddingBottom: 28, gap: 28 }}>
      <View style={{ gap: 22 }}>
        <Text style={{ color: palette.text, fontSize: 40, fontWeight: '400', letterSpacing: -1.2, lineHeight: 46 }}>Makrivo{'\n'}Ernährungstracker</Text>
        <View style={{ alignSelf: 'flex-start', backgroundColor: palette.primary, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 }}>
          <Text style={{ color: palette.onPrimary, fontWeight: '600', fontSize: 13 }}>Dein Plan in 2 Minuten</Text>
        </View>
        <Text style={{ color: palette.text, fontSize: 18, lineHeight: 26 }}>
          Fett abbauen, Muskeln aufbauen oder einfach bewusster essen – mit Zielen, die <Text style={{ color: palette.accent }}>zu dir passen</Text>.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {FEATURES.map(f => <View key={f.title} style={{ flexBasis: '48%', flexGrow: 1, backgroundColor: palette.surface, borderRadius: 22, padding: 16, minHeight: 120, justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: palette.text, fontWeight: '500', fontSize: 14 }}>{f.title}</Text>
              <Ionicons name={f.icon} size={18} color={palette[f.tint]} />
            </View>
            <Text style={{ color: palette.text, fontSize: 30, fontWeight: '400', letterSpacing: -0.8 }}>{f.value}</Text>
          </View>)}
        </View>
      </View>
      <View style={{ gap: 12 }}>
        <PrimaryButton title="Los geht's" icon="arrow-forward" onPress={() => router.push('/onboarding')} />
        <Muted style={{ textAlign: 'center', fontSize: 12 }}>Deine Daten bleiben lokal auf deinem Gerät.</Muted>
      </View>
    </ScrollView>
  </Screen>;
}
