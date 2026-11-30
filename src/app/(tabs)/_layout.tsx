import React from 'react';
import { View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../theme/ThemeProvider';

const tabIcons = {
  index: ['home-outline', 'home'], diary: ['book-outline', 'book'],
  insights: ['analytics-outline', 'analytics'], settings: ['person-outline', 'person'],
} as const;

/** Schwebende Pillen-Leiste (Vorlage 2): aktives Symbol sitzt in einem Akzent-Kreis, keine Beschriftung. */
export default function TabLayout() {
  const { palette, mode } = useAppTheme();
  const insets = useSafeAreaInsets();
  return <Tabs screenOptions={({ route }) => ({
    headerShown: false,
    tabBarShowLabel: false,
    tabBarActiveTintColor: palette.onPrimary,
    tabBarInactiveTintColor: palette.muted,
    tabBarStyle: {
      position: 'absolute', left: 24, right: 24, bottom: Math.max(insets.bottom, 12) + 4,
      height: 64, borderRadius: 999, paddingTop: 0, paddingBottom: 0, paddingHorizontal: 8,
      backgroundColor: palette.tabBar, borderTopWidth: 0, borderWidth: 1, borderColor: mode === 'dark' ? '#1E1E21' : palette.border,
      elevation: 16, shadowColor: '#000000', shadowOpacity: 0.45, shadowRadius: 22, shadowOffset: { width: 0, height: 10 },
    },
    tabBarItemStyle: { height: 64, justifyContent: 'center', alignItems: 'center', paddingVertical: 0 },
    tabBarIconStyle: { marginTop: 0 },
    tabBarIcon: ({ color, focused }) => {
      const icons = tabIcons[route.name as keyof typeof tabIcons] ?? ['ellipse-outline', 'ellipse'] as const;
      return <View style={{ width: 46, height: 46, borderRadius: 999, alignItems: 'center', justifyContent: 'center',
        backgroundColor: focused ? palette.primary : 'transparent' }}>
        <Ionicons name={focused ? icons[1] : icons[0]} size={21} color={typeof color === 'string' ? color : undefined} />
      </View>;
    },
  })}>
    <Tabs.Screen name="index" options={{ title: 'Heute', tabBarAccessibilityLabel: 'Heute' }} />
    <Tabs.Screen name="diary" options={{ title: 'Tagebuch', tabBarAccessibilityLabel: 'Tagebuch' }} />
    <Tabs.Screen name="insights" options={{ title: 'Verlauf', tabBarAccessibilityLabel: 'Verlauf' }} />
    <Tabs.Screen name="settings" options={{ title: 'Profil', tabBarAccessibilityLabel: 'Profil' }} />
  </Tabs>;
}
