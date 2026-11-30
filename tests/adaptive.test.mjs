import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAdaptiveTarget, applyAdaptiveTarget, weightSlopePerDay, ADAPTIVE_RULES } from '../src/domain/adaptive.ts';

const plan = { bmr: 1931, tdee: 2993, dailyTargetKcal: 2738, carbsG: 309, proteinG: 205, fatG: 76, warning: null, estimatedWeeks: 30.1 };
const MIN = 1931;
const key = i => { const d = new Date(Date.UTC(2026, 10, 1 + i)); return d.toISOString().slice(0, 10); };
const days = (n, kcal, skip = () => false) => Array.from({ length: n }, (_, i) => ({ date: key(i), logged: !skip(i), kcal: skip(i) ? 0 : kcal }));
/** Gewicht mit gegebener Änderung pro Woche, Messung jeden 2. Tag. */
const weights = (n, startKg, perWeek) => Array.from({ length: Math.ceil(n / 2) }, (_, j) => ({ localDate: key(j * 2), weightKg: startKg + perWeek / 7 * j * 2 }));

test('Steigung der Ausgleichsgeraden', () => {
  assert.ok(Math.abs(weightSlopePerDay(weights(28, 93, -0.7)) - (-0.1)) < 1e-9);
  assert.equal(weightSlopePerDay([{ localDate: key(0), weightKg: 90 }, { localDate: key(0), weightKg: 91 }]), 0);
});

test('Ohne genug Einträge: keine Anpassung, Fortschritt wird gemeldet', () => {
  const r = evaluateAdaptiveTarget(days(10, 2700), weights(10, 93, -0.2), plan, MIN, null);
  assert.equal(r.status, 'insufficient');
  assert.equal(r.loggedDays, 10);
  assert.equal(r.neededDays, ADAPTIVE_RULES.minLoggedDays);
  // genug Mahlzeiten, aber kaum Gewicht
  const fewWeights = evaluateAdaptiveTarget(days(28, 2700), weights(4, 93, -0.2), plan, MIN, null);
  assert.equal(fewWeights.status, 'insufficient');
  // genug Tage insgesamt, aber Lücken (nur jeden 2. Tag) → Abdeckung zu niedrig
  const gaps = evaluateAdaptiveTarget(days(28, 2700, i => i % 2 === 1), weights(28, 93, -0.2), plan, MIN, null);
  assert.equal(gaps.status, 'insufficient');
  assert.ok(gaps.coverage < ADAPTIVE_RULES.minCoverage);
});

test('Auffällig niedrige Tage zählen als unvollständig', () => {
  const lowDays = days(28, 2700).map((d, i) => i % 3 === 0 ? { ...d, kcal: 400 } : d);
  const r = evaluateAdaptiveTarget(lowDays, weights(28, 93, -0.2), plan, MIN, null);
  assert.equal(r.status, 'insufficient');
});

test('Kein Gewichtsverlust bei 2.738 kcal → Ziel sinkt, aber höchstens 150 kcal', () => {
  // Gewicht stabil bei 2.738 kcal → gemessener Verbrauch ≈ 2.738, geplantes Defizit 255 → ideal ≈ 2.483
  const r = evaluateAdaptiveTarget(days(28, 2738), weights(28, 93, 0), plan, MIN, null);
  assert.equal(r.status, 'suggest');
  assert.equal(r.observedTdee, 2738);
  assert.equal(r.change, -150);
  assert.equal(r.suggestedTarget, 2588);
});

test('Abnahme wie geplant → keine Änderung', () => {
  // 2.738 kcal und −0,23 kg/Woche entsprechen ziemlich genau dem Plan.
  const r = evaluateAdaptiveTarget(days(28, 2738), weights(28, 93, -0.2325), plan, MIN, null);
  assert.equal(r.status, 'no_change');
});

test('Schneller als geplant → Ziel steigt vorsichtig', () => {
  const r = evaluateAdaptiveTarget(days(28, 2738), weights(28, 93, -0.8), plan, MIN, null);
  assert.equal(r.status, 'suggest');
  assert.equal(r.change, 150);
});

test('Nie unter die Sicherheitsuntergrenze', () => {
  const low = { ...plan, tdee: 2100, dailyTargetKcal: 2000 };
  // Ideal wären ~1.790 kcal; −150 ergäbe 1.850 → wird auf die Untergrenze 1.950 angehoben.
  const r = evaluateAdaptiveTarget(days(28, 2000), weights(28, 93, 0.1), low, 1950, null);
  assert.equal(r.suggestedTarget, 1950);
  const atFloor = evaluateAdaptiveTarget(days(28, 2000), weights(28, 93, 0.1), { ...low, dailyTargetKcal: 1950, tdee: 2050 }, 1950, null);
  assert.equal(atFloor.suggestedTarget, 1950);
  assert.equal(atFloor.status, 'no_change');
});

test('Unplausibles Ergebnis wird nicht vorgeschlagen', () => {
  // 1.200 kcal eingetragen, aber Gewicht stabil → vermutlich vergessene Einträge
  const r = evaluateAdaptiveTarget(days(28, 1200), weights(28, 93, 0), plan, MIN, null);
  assert.equal(r.status, 'implausible');
});

test('Nach einer Übernahme 14 Tage Pause', () => {
  const r = evaluateAdaptiveTarget(days(28, 2738), weights(28, 93, 0), plan, MIN, 5);
  assert.deepEqual(r, { status: 'cooldown', daysLeft: 9 });
});

test('Übernahme: Eiweiß und Fett bleiben, Kohlenhydrate gleichen aus', () => {
  const next = applyAdaptiveTarget(plan, 2588, 2738);
  assert.equal(next.dailyTargetKcal, 2588);
  assert.equal(next.proteinG, 205);
  assert.equal(next.fatG, 76);
  assert.ok(Math.abs(next.carbsG * 4 + next.proteinG * 4 + next.fatG * 9 - 2588) <= 4);
  assert.equal(next.tdee, 2738);
  assert.match(next.warning, /angepasst/);
  const tiny = applyAdaptiveTarget(plan, 1000, 2738);
  assert.equal(tiny.carbsG, 0);
  assert.ok(tiny.fatG >= 0);
});
