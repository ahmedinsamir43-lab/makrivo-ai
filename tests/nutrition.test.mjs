import test from 'node:test';
import assert from 'node:assert/strict';
import { scaleNutrition, addNutrition, localDateKey } from '../src/domain/nutrition.ts';

test('Portion 150 g skaliert Nährwerte pro 100 g', () => {
  assert.deepEqual(scaleNutrition({ kcal: 200, carbsG: 20, proteinG: 10, fatG: 8 }, 150),
    { kcal: 300, carbsG: 30, proteinG: 15, fatG: 12 });
});
test('Dezimalwerte runden auf eine Nachkommastelle', () => {
  assert.equal(scaleNutrition({ kcal: 123.33, carbsG: 0, proteinG: 0, fatG: 0 }, 120).kcal, 148);
});
test('Null- und negative Portionsmengen sind ungültig', () => {
  for (const grams of [0, -10, NaN, Infinity]) assert.throws(() => scaleNutrition({ kcal: 100, carbsG: 1, proteinG: 1, fatG: 1 }, grams), RangeError);
});
test('Ungültige Werte werden nicht multipliziert', () => {
  assert.throws(() => scaleNutrition({ kcal: -1, carbsG: 0, proteinG: 0, fatG: 0 }, 100), RangeError);
});
test('Tagessumme ist korrekt', () => {
  assert.deepEqual(addNutrition([
    { kcal: 100.1, carbsG: 2, proteinG: 3, fatG: 4 },
    { kcal: 200.2, carbsG: 8, proteinG: 7, fatG: 6 },
  ]), { kcal: 300.3, carbsG: 10, proteinG: 10, fatG: 10 });
});
test('Lokaler Tag verwendet nicht automatisch ISO UTC', () => {
  const date = new Date(2026, 10, 23, 23, 45);
  assert.equal(localDateKey(date), '2026-11-23');
});
