export type ThemeMode = 'dark' | 'light';

/**
 * Design-Richtung: tiefschwarzer Grund, weiche anthrazitfarbene Kacheln,
 * Lime als Hauptakzent (aktive Pillen, Buttons, Kurve, Highlights) – wie die Highlights in Design 1.
 * Vorlage: docs/design-reference/01-nutrition-tracker-dark.png
 */
export const colors = {
  dark: {
    background: '#050505', surface: '#161618', surface2: '#202023',
    border: '#26262A', text: '#F5F5F5', muted: '#A1A1A6', subtle: '#6E6E73',
    primary: '#C9E36A', primarySoft: '#2A3312', onPrimary: '#141A04',
    accent: '#DDF29B',
    carbs: '#7CC7FF', protein: '#B9A6FF', fat: '#FFC27A',
    success: '#C9E36A', danger: '#FF6B6B', tabBar: '#0B0B0C',
  },
  light: {
    background: '#F4F5F5', surface: '#FFFFFF', surface2: '#ECEEEE',
    border: '#E0E3E3', text: '#0B0B0C', muted: '#5C6166', subtle: '#80868B',
    primary: '#4F6B0C', primarySoft: '#EAF3CF', onPrimary: '#FFFFFF',
    accent: '#5F7A10',
    carbs: '#1A7FC0', protein: '#6C55D9', fat: '#C4741F',
    success: '#2E8B57', danger: '#C7354D', tabBar: '#FFFFFF',
  },
} as const;
