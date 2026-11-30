import React, { Suspense } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { initializeDatabase } from '../db/init';
import { AppThemeProvider, useAppTheme } from '../theme/ThemeProvider';
import { colors } from '../theme/colors';

function RootNavigator() {
  const { mode } = useAppTheme();
  return <>
    <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
    <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="onboarding" />
      <Stack.Screen name="food-search" />
      <Stack.Screen name="food-entry" />
      <Stack.Screen name="barcode-scanner" />
      <Stack.Screen name="photo-analysis" />
      <Stack.Screen name="recommendations" />
      <Stack.Screen name="entry-edit" />
      <Stack.Screen name="tips" />
      <Stack.Screen name="(tabs)" />
    </Stack>
  </>;
}

export default function RootLayout() {
  return <SafeAreaProvider>
    <Suspense fallback={<View style={{ flex: 1, backgroundColor: colors.dark.background, justifyContent: 'center' }}><ActivityIndicator color={colors.dark.primary} size="large" /></View>}>
      <SQLiteProvider databaseName="makrivo.db" onInit={initializeDatabase} useSuspense>
        <AppThemeProvider><RootNavigator /></AppThemeProvider>
      </SQLiteProvider>
    </Suspense>
  </SafeAreaProvider>;
}
