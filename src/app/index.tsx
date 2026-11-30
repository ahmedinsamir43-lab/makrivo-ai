import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { getProfile } from '../db/repositories';
import { ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Surface, PrimaryButton, Muted } from '../components/UI';
import { BrandMark } from '../components/BrandMark';
import { useAppTheme } from '../theme/ThemeProvider';

export default function WelcomeScreen() {
  const router = useRouter(); const { palette } = useAppTheme(); const db = useSQLiteContext();
  const [ready, setReady] = useState(false);
  useEffect(() => { let alive = true; getProfile(db).then(p => { if (!alive) return; if (p) router.replace('/(tabs)'); else setReady(true); }).catch(() => { if (alive) setReady(true); }); return () => { alive = false; }; }, [db, router]);
  if (!ready) return <Screen><View style={{ flex: 1, justifyContent: 'center' }}><Text style={{ color: palette.muted, textAlign: 'center' }}>MAKRIVO AI</Text></View></Screen>;
  return <Screen>
    <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', paddingTop: 36, paddingBottom: 32 }}>
      <View>
        <BrandMark size={72} />
        <Text style={{ color: palette.muted, letterSpacing: 3, marginTop: 28, fontSize: 12, fontWeight: '700' }}>MAKRIVO AI</Text>
        <Text style={{ color: palette.text, fontSize: 43, fontWeight: '800', letterSpacing: -2.2, lineHeight: 49, marginTop: 16 }}>
          Mehr Klarheit.{'\n'}Mehr Energie.{'\n'}Mehr du.
        </Text>
        <Muted style={{ marginTop: 20, fontSize: 16, lineHeight: 26 }}>Dein persönlicher Ernährungstracker. Bewusst essen, Fortschritte verstehen und deinen eigenen Weg gehen.</Muted>
        <Surface style={{ marginTop: 32, gap: 19 }}>
          {([
            ['ellipse-outline', 'Individuelle Ziele', 'Kalorien und Makros passend für dich'],
            ['scan-outline', 'Einfach erfassen', 'Barcode, Foto oder Suche'],
            ['shield-checkmark-outline', 'Deine Daten, dein Gerät', 'Lokale Speicherung mit SQLite'],
          ] as const).map(([icon, title, subtitle]) => <View key={title} style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: palette.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={icon} size={23} color={palette.primary === '#2563EB' ? '#74A7FF' : palette.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
              <Muted>{subtitle}</Muted>
            </View>
          </View>)}
        </Surface>
      </View>
      <View style={{ gap: 12, marginTop: 28 }}>
        <PrimaryButton title="Persönlichen Plan erstellen" icon="arrow-forward" onPress={() => router.push('/onboarding')} />
        <Text style={{ color: palette.subtle, textAlign: 'center', fontSize: 12 }}>Dein Start · 9 bis 11 kurze Fragen</Text>
      </View>
    </ScrollView>
  </Screen>;
}
