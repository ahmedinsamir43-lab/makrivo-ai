import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { macroStatus } from '../domain/dashboard';
import { useAppTheme } from '../theme/ThemeProvider';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Reale Ist-/Soll-Werte; ein Überziehen färbt den Bogen rot. SVG-Animation ohne zusätzliche Bibliothek. */
export function MacroRing({ label, current, target, color, size = 91 }: {
  label: string; current: number | null; target: number | null; color: string; size?: number;
}) {
  const { palette } = useAppTheme();
  const stroke = 8;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const status = macroStatus(current ?? 0, target);
  const progress = Math.max(0, Math.min(1, status.ratio));
  const animated = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const motion = Animated.timing(animated, {
      toValue: progress, duration: 650, delay: 80, easing: Easing.out(Easing.cubic), useNativeDriver: false,
    });
    motion.start();
    return () => motion.stop();
  }, [animated, progress]);

  const dashOffset = animated.interpolate({ inputRange: [0, 1], outputRange: [circumference, 0] });
  const valueLabel = target === null ? '—' : status.percentage === null ? 'Über' : `${status.percentage}%`;
  const currentLabel = current === null ? '—' : `${Math.round(current)}`;
  return <View accessible accessibilityRole="summary"
    accessibilityLabel={`${label}: ${currentLabel} von ${target ?? 'unbekannt'} Gramm${status.over ? ', Ziel überschritten' : ''}`}
    style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 7 }}>
    <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={palette.border} strokeWidth={stroke} fill="none" />
        <AnimatedCircle cx={size / 2} cy={size / 2} r={radius} stroke={status.over ? palette.danger : color}
          strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={dashOffset} />
      </Svg>
      <Text style={{ color: status.over ? palette.danger : palette.text, fontSize: 18, fontWeight: '600' }}>{valueLabel}</Text>
    </View>
    <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: palette.muted, fontSize: 11, fontWeight: '600', textAlign: 'center' }}>{label}</Text>
    <Text style={{ color: palette.text, fontSize: 12, fontWeight: '600' }}>{currentLabel} / {target ?? '—'} g</Text>
  </View>;
}
