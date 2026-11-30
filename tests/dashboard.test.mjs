import test from 'node:test';
import assert from 'node:assert/strict';
import { calorieStatus, macroStatus, summarizeMeals, dayNutrition, planIsAvailable } from '../src/domain/dashboard.ts';

const sample = (id, meal, nutrition) => ({
  id, localDate: '2026-11-24', meal, foodId: null, foodNameSnapshot: 'Test', portionG: 100,
  nutrition, confidence: null, createdAt: '2026-11-24T08:00:00Z',
});

test('Kalorienbilanz: Rest, Prozent und keine Überschreitung', () => {
  assert.deepEqual(calorieStatus(650, 2500), { remaining: 1850, exceeded: 0, ratio: 0.26 });
});
test('Kalorienbilanz: bei Überschreitung 0 verbleibend und separate Differenz', () => {
  assert.deepEqual(calorieStatus(2800, 2500), { remaining: 0, exceeded: 300, ratio: 1.12 });
});
test('Kalorienbilanz: ohne Plan keine irreführende Restkalorienzahl', () => {
  assert.deepEqual(calorieStatus(400, null), { remaining: null, exceeded: 0, ratio: 0 });
});
test('Kalorienbilanz lehnt ungültige Werte ab', () => {
  assert.throws(() => calorieStatus(-5, 1500), RangeError);
  assert.throws(() => calorieStatus(0, 0), RangeError);
  assert.throws(() => calorieStatus(NaN, 1500), RangeError);
});
test('Makro-Ring: anteilig und >100% korrekt berechnet', () => {
  assert.deepEqual(macroStatus(75, 150), { ratio: 0.5, percentage: 50, over: false });
  assert.deepEqual(macroStatus(165, 150), { ratio: 1.1, percentage: 110, over: true });
});
test('Makro-Ring: Nullziel ist definiert und kein Teilen durch Null', () => {
  assert.deepEqual(macroStatus(0, 0), { ratio: 0, percentage: 0, over: false });
  assert.deepEqual(macroStatus(5, 0), { ratio: 1, percentage: null, over: true });
});
test('Makro-Ring: fehlendes Ziel und ungültiger Istwert', () => {
  assert.deepEqual(macroStatus(15, null), { ratio: 0, percentage: null, over: false });
  assert.throws(() => macroStatus(-1, 15), RangeError);
});
test('Vier Mahlzeiten werden immer angezeigt, auch ohne Einträge', () => {
  const result = summarizeMeals([]);
  assert.deepEqual(result.map(x => x.meal), ['breakfast', 'lunch', 'dinner', 'snacks']);
  assert.ok(result.every(x => x.nutrition.kcal === 0 && x.entries.length === 0));
});
test('Tageswerte und Mahlzeiten werden korrekt aggregiert', () => {
  const entries = [sample('1', 'lunch', { kcal: 300, carbsG: 45, proteinG: 12, fatG: 8 }),
    sample('2', 'lunch', { kcal: 120, carbsG: 10, proteinG: 15, fatG: 2 }),
    sample('3', 'snacks', { kcal: 180, carbsG: 20, proteinG: 5, fatG: 9 })];
  const result = summarizeMeals(entries);
  assert.equal(result[1].entries.length, 2);
  assert.deepEqual(result[1].nutrition, { kcal: 420, carbsG: 55, proteinG: 27, fatG: 10 });
  assert.deepEqual(dayNutrition(entries), { kcal: 600, carbsG: 75, proteinG: 32, fatG: 19 });
});
test('Planverfügbarkeit wird nur bei positivem Ziel angenommen', () => {
  assert.equal(planIsAvailable(null), false);
  assert.equal(planIsAvailable({ dailyTargetKcal: 2000 }), true);
});

test('Mahlzeit-Empfehlung: Anteile ergeben das Tagesziel, Spannen sind auf 50 kcal gerundet', async () => {
  const { mealRecommendation, MEAL_SHARE } = await import('../src/domain/dashboard.ts');
  const total = Object.values(MEAL_SHARE).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
  assert.deepEqual(mealRecommendation('breakfast', 2000), { min: 450, max: 550 });
  assert.deepEqual(mealRecommendation('lunch', 2000), { min: 650, max: 750 });
  const snack = mealRecommendation('snacks', 1200);
  assert.ok(snack.min >= 50 && snack.max > snack.min && snack.min % 50 === 0 && snack.max % 50 === 0);
  assert.equal(mealRecommendation('dinner', null), null);
  assert.equal(mealRecommendation('dinner', 0), null);
});
