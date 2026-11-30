import React from 'react';
import { Text, View } from 'react-native';
import { useAppTheme } from '../theme/ThemeProvider';

/** Eigenes Monogramm statt fremder Marken-Assets. */
export function BrandMark({ size = 64 }: { size?: number }) {
  const { palette } = useAppTheme();
  return <View style={{ width: size, height: size, borderRadius: size * .3, backgroundColor: palette.primary, alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ color: palette.onPrimary, fontSize: size * .55, fontWeight: '800', letterSpacing: -size * .06 }}>M</Text>
  </View>;
}
