import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../../theme/ThemeProvider';

const tabIcons = { index: 'grid-outline', diary: 'book-outline', insights: 'stats-chart-outline', settings: 'person-circle-outline' } as const;

export default function TabLayout() {
  const { palette } = useAppTheme();
  return <Tabs screenOptions={({ route }) => ({
    headerShown: false,
    tabBarActiveTintColor: palette.primary === '#2563EB' ? '#6FA1FF' : palette.primary,
    tabBarInactiveTintColor: palette.subtle,
    tabBarStyle: { backgroundColor: palette.tabBar, borderTopColor: palette.border, height: 70, paddingTop: 8, paddingBottom: 10 },
    tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
    tabBarIcon: ({ color, size }) => <Ionicons name={tabIcons[route.name as keyof typeof tabIcons] ?? 'ellipse-outline'} size={size} color={typeof color === 'string' ? color : undefined} />,
  })}>
    <Tabs.Screen name="index" options={{ title: 'Heute' }} />
    <Tabs.Screen name="diary" options={{ title: 'Tagebuch' }} />
    <Tabs.Screen name="insights" options={{ title: 'Verlauf' }} />
    <Tabs.Screen name="settings" options={{ title: 'Profil' }} />
  </Tabs>;
}
