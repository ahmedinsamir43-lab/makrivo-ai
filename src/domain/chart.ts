/** Geometrie für Liniendiagramme, ohne React – damit testbar. */

export interface ChartPoint { index: number; x: number; y: number; value: number }

export interface ChartBox { width: number; height: number; padX: number; padTop: number; padBottom: number }

/**
 * Ordnet Werte auf die Zeichenfläche. `null` (Tag ohne Einträge) erzeugt keinen Punkt –
 * so wird ein fehlender Tag nicht als 0 kcal gezeichnet.
 */
export function chartPoints(values: readonly (number | null)[], box: ChartBox, maxValue?: number): ChartPoint[] {
  const present = values.filter((v): v is number => v !== null && Number.isFinite(v));
  const top = Math.max(maxValue ?? 0, ...present, 1);
  const innerW = box.width - box.padX * 2;
  const innerH = box.height - box.padTop - box.padBottom;
  const step = values.length > 1 ? innerW / (values.length - 1) : 0;
  const points: ChartPoint[] = [];
  values.forEach((value, index) => {
    if (value === null || !Number.isFinite(value)) return;
    const x = box.padX + (values.length > 1 ? step * index : innerW / 2);
    const y = box.padTop + innerH - (Math.max(0, value) / top) * innerH;
    points.push({ index, x, y, value });
  });
  return points;
}

/** y-Koordinate eines Werts auf derselben Skala (z. B. für die Ziellinie). */
export function chartY(value: number, values: readonly (number | null)[], box: ChartBox, maxValue?: number): number {
  const present = values.filter((v): v is number => v !== null && Number.isFinite(v));
  const top = Math.max(maxValue ?? 0, ...present, 1);
  const innerH = box.height - box.padTop - box.padBottom;
  return box.padTop + innerH - (Math.max(0, value) / top) * innerH;
}

/**
 * Weiche Kurve (monotone kubische Interpolation, schießt nicht über die Messwerte hinaus).
 * Liefert einen SVG-Pfad; bei einem einzelnen Punkt nur ein „M“.
 */
export function smoothPath(points: readonly ChartPoint[]): string {
  if (!points.length) return '';
  if (points.length === 1) return `M${r(points[0].x)},${r(points[0].y)}`;
  const n = points.length;
  const dx: number[] = []; const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    slope[i] = (points[i + 1].y - points[i].y) / dx[i];
  }
  const tangent: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  tangent[n - 1] = slope[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) { tangent[i] = 0; tangent[i + 1] = 0; continue; }
    const a = tangent[i] / slope[i]; const b = tangent[i + 1] / slope[i];
    const h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); tangent[i] = t * a * slope[i]; tangent[i + 1] = t * b * slope[i]; }
  }
  let d = `M${r(points[0].x)},${r(points[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const p = points[i]; const q = points[i + 1]; const third = dx[i] / 3;
    d += ` C${r(p.x + third)},${r(p.y + tangent[i] * third)} ${r(q.x - third)},${r(q.y - tangent[i + 1] * third)} ${r(q.x)},${r(q.y)}`;
  }
  return d;
}

/** Geschlossene Fläche unter der Kurve bis zur Grundlinie (für den Verlauf unter der Linie). */
export function areaPath(points: readonly ChartPoint[], baselineY: number): string {
  if (points.length < 2) return '';
  return `${smoothPath(points)} L${r(points[points.length - 1].x)},${r(baselineY)} L${r(points[0].x)},${r(baselineY)} Z`;
}

const r = (n: number) => Math.round(n * 10) / 10;
