import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { colors, type ThemeMode } from './colors';

type AppColors = (typeof colors)['dark'] | (typeof colors)['light'];
interface ThemeContextValue { mode: ThemeMode; palette: AppColors; setMode: (next: ThemeMode) => void; }
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const db = useSQLiteContext();
  const [mode, setModeState] = useState<ThemeMode>('dark');

  useEffect(() => {
    let active = true;
    db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', 'theme')
      .then((row) => { if (active && (row?.value === 'dark' || row?.value === 'light')) setModeState(row.value); })
      .catch((error) => console.warn('Gespeichertes Design konnte nicht geladen werden:', error));
    return () => { active = false; };
  }, [db]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    db.runAsync(`INSERT INTO app_settings (key, value) VALUES ('theme', ?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value`, next)
      .catch((error) => console.warn('Design konnte nicht gespeichert werden:', error));
  }, [db]);

  const value = useMemo(() => ({ mode, palette: colors[mode], setMode }), [mode, setMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useAppTheme muss innerhalb AppThemeProvider verwendet werden.');
  return value;
}
