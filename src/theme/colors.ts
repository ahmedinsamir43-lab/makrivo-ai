export type ThemeMode = 'dark' | 'light';

export const colors = {
  dark: {
    background: '#090B10', surface: '#151922', surface2: '#1B202C',
    border: '#2B303B', text: '#F7F8FA', muted: '#A4ACBA', subtle: '#727A89',
    primary: '#2563EB', primarySoft: '#19315C', onPrimary: '#FFFFFF',
    carbs: '#5AB7F6', protein: '#9A8CFF', fat: '#F7B77A',
    success: '#4DD4A4', danger: '#FF7C85', tabBar: '#11151E',
  },
  light: {
    background: '#F6F8FC', surface: '#FFFFFF', surface2: '#EEF2F9',
    border: '#DDE2EC', text: '#111827', muted: '#5B6473', subtle: '#7B8697',
    primary: '#2563EB', primarySoft: '#E4EDFF', onPrimary: '#FFFFFF',
    carbs: '#1689CA', protein: '#7661E7', fat: '#D58A43',
    success: '#14916B', danger: '#C7354D', tabBar: '#FFFFFF',
  },
} as const;
