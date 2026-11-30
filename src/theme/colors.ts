export type ThemeMode = 'dark' | 'light';

/**
 * Design-Richtung: tiefschwarzer Grund, weiche anthrazitfarbene Kacheln,
 * Cyan als Hauptakzent (aktive Pillen, Buttons) und Lime für Highlights.
 * Vorlage: docs/design-reference/01-nutrition-tracker-dark.png
 */
export const colors = {
  dark: {
    background: '#050505', surface: '#161618', surface2: '#202023',
    border: '#26262A', text: '#F5F5F5', muted: '#A1A1A6', subtle: '#6E6E73',
    primary: '#8EF0F0', primarySoft: '#143536', onPrimary: '#041314',
    accent: '#C9E36A',
    carbs: '#7CC7FF', protein: '#B9A6FF', fat: '#FFC27A',
    success: '#C9E36A', danger: '#FF6B6B', tabBar: '#0B0B0C',
  },
  light: {
    background: '#F4F5F5', surface: '#FFFFFF', surface2: '#ECEEEE',
    border: '#E0E3E3', text: '#0B0B0C', muted: '#5C6166', subtle: '#80868B',
    primary: '#087A7C', primarySoft: '#D7F3F3', onPrimary: '#FFFFFF',
    accent: '#5F7A10',
    carbs: '#1A7FC0', protein: '#6C55D9', fat: '#C4741F',
    success: '#2E8B57', danger: '#C7354D', tabBar: '#FFFFFF',
  },
} as const;
