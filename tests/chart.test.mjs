import test from 'node:test';
import assert from 'node:assert/strict';
import { chartPoints, chartY, smoothPath, areaPath } from '../src/domain/chart.ts';

const box = { width: 320, height: 200, padX: 10, padTop: 20, padBottom: 30 };

test('Tage ohne Einträge erzeugen keinen Punkt (nicht als 0 kcal gezeichnet)', () => {
  const pts = chartPoints([1000, null, 2000], box);
  assert.deepEqual(pts.map(p => p.index), [0, 2]);
  assert.equal(pts[0].x, 10);
  assert.equal(pts[1].x, 310);
});

test('Skala: höchster Wert oben, 0 an der Grundlinie, Ziel kann die Skala anheben', () => {
  const [low, high] = chartPoints([0, 2000], box);
  assert.equal(high.y, 20);
  assert.equal(low.y, 170);
  const scaled = chartPoints([0, 2000], box, 2500);
  assert.ok(scaled[1].y > 20);
  assert.equal(chartY(2500, [0, 2000], box, 2500), 20);
});

test('Einzelner Wert liegt mittig, leere Reihe ergibt leere Pfade', () => {
  const [p] = chartPoints([null, 500, null], box);
  assert.equal(p.x, 160);
  assert.equal(smoothPath([]), '');
  assert.equal(areaPath([p], 170), '');
  assert.match(smoothPath([p]), /^M160,/);
});

test('Monotone Kurve schießt nicht über die Messwerte hinaus', () => {
  const pts = chartPoints([100, 2000, 2000, 100, 1500], box);
  const ys = [...smoothPath(pts).matchAll(/-?\d+(?:\.\d+)?,(-?\d+(?:\.\d+)?)/g)].map(m => Number(m[1]));
  const minY = Math.min(...pts.map(p => p.y)); const maxY = Math.max(...pts.map(p => p.y));
  for (const y of ys) assert.ok(y >= minY - 0.1 && y <= maxY + 0.1, `Kontrollpunkt ${y} außerhalb ${minY}–${maxY}`);
  assert.match(areaPath(pts, 170), / Z$/);
});
