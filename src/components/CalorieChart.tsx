import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { areaPath, chartPoints, chartY, smoothPath, type ChartBox } from '../domain/chart';
import { useAppTheme } from '../theme/ThemeProvider';

const HEIGHT = 210;
const LABEL_SPACE = 26;

/**
 * Kalorienkurve im Stil der Vorlage: weiche Linie mit Verlauf darunter, Ziel als gestrichelte Linie,
 * ausgewählter Punkt mit Akzent-Pille und senkrechter Markierung. Tage ohne Daten bleiben Lücken.
 */
export function CalorieChart({ labels, values, target, selected, onSelect }: {
  labels: readonly string[]; values: readonly (number | null)[]; target: number | null;
  selected: number | null; onSelect: (index: number) => void;
}) {
  const { palette } = useAppTheme();
  const [width, setWidth] = useState(0);
  const columnWidth = values.length ? width / values.length : 0;
  // Punkte liegen mittig über ihrer Spalte, damit Beschriftung und Tippfläche passen.
  const box: ChartBox = { width, height: HEIGHT, padX: columnWidth / 2, padTop: 44, padBottom: LABEL_SPACE };
  const points = width ? chartPoints(values, box, target ? target * 1.05 : undefined) : [];
  const baseline = HEIGHT - LABEL_SPACE;
  const targetY = width && target ? chartY(target, values, box, target * 1.05) : null;
  const active = points.find(p => p.index === selected) ?? null;

  return <View onLayout={e => setWidth(e.nativeEvent.layout.width)} style={{ height: HEIGHT }}
    accessibilityLabel={`Kalorienverlauf, ${points.length} Tage mit Einträgen`}>
    {width ? <Svg width={width} height={HEIGHT}>
      <Defs>
        <LinearGradient id="calorieFill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={palette.accent} stopOpacity={0.28} />
          <Stop offset="1" stopColor={palette.accent} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {values.map((_, i) => {
        const x = columnWidth * (i + 0.5);
        return <Line key={i} x1={x} x2={x} y1={box.padTop - 10} y2={baseline} stroke={palette.border} strokeWidth={1} opacity={0.6} />;
      })}
      {targetY !== null ? <Line x1={box.padX} x2={width - box.padX} y1={targetY} y2={targetY}
        stroke={palette.muted} strokeWidth={1} strokeDasharray="3 5" opacity={0.7} /> : null}
      {points.length > 1 ? <Path d={areaPath(points, baseline)} fill="url(#calorieFill)" /> : null}
      {points.length > 1 ? <Path d={smoothPath(points)} fill="none" stroke={palette.accent} strokeWidth={2} strokeLinecap="round" /> : null}
      {active ? <Line x1={active.x} x2={active.x} y1={active.y} y2={baseline} stroke={palette.primary} strokeWidth={1.5} strokeDasharray="4 4" /> : null}
      {points.map(p => <Circle key={p.index} cx={p.x} cy={p.y} r={p.index === selected ? 5 : 4}
        fill={p.index === selected ? palette.primary : palette.background}
        stroke={p.index === selected ? palette.primary : palette.accent} strokeWidth={1.5} />)}
    </Svg> : null}

    {active ? <View pointerEvents="none" style={{ position: 'absolute', top: Math.max(0, active.y - 38),
      left: Math.min(Math.max(0, active.x - 44), Math.max(0, width - 88)), width: 88, alignItems: 'center' }}>
      <View style={{ backgroundColor: palette.primary, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
        <Text style={{ color: palette.onPrimary, fontSize: 11, fontWeight: '600' }}>{Math.round(active.value).toLocaleString('de-DE')} kcal</Text>
      </View>
    </View> : null}

    {/* Tippflächen je Spalte, darunter die Beschriftung. */}
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row' }}>
      {values.map((value, i) => <Pressable key={i} disabled={value === null} onPress={() => onSelect(i)}
        accessibilityRole="button" accessibilityState={{ selected: i === selected, disabled: value === null }}
        accessibilityLabel={`${labels[i]}: ${value === null ? 'keine Einträge' : `${Math.round(value)} Kilokalorien`}`}
        style={{ width: columnWidth, justifyContent: 'flex-end', alignItems: 'center' }}>
        <Text numberOfLines={1} style={{ fontSize: 10, height: 16, fontWeight: i === selected ? '700' : '400',
          color: i === selected ? palette.primary : palette.subtle }}>{labels[i]}</Text>
      </Pressable>)}
    </View>
  </View>;
}
