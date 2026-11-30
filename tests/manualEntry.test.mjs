import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDecimal, validateManualFood, manualNutritionPer100g } from '../src/domain/manualEntry.ts';

const valid = { name: 'Vollkornbrot', portion: '85,5', kcal: '250', carbs: '45,0', protein: '9.5', fat: '4' };

test('Dezimalwerte akzeptieren deutschsprachige Kommaschreibweise', () => {
  assert.equal(parseDecimal('12,5'), 12.5);
  assert.equal(parseDecimal(' 0.5 '), 0.5);
  assert.equal(parseDecimal('0'), 0);
});
test('Fehlerhafte Zahlen werden nicht als Null interpretiert', () => {
  for (const value of ['', ' ', 'abc', 'NaN', 'Infinity', '1,2,3', '-5', '1e10']) {
    assert.equal(parseDecimal(value), null);
  }
});
test('Vollständiger manueller Eintrag wird akzeptiert', () => {
  assert.equal(validateManualFood(valid), null);
  assert.deepEqual(manualNutritionPer100g(valid), { kcal: 250, carbsG: 45, proteinG: 9.5, fatG: 4 });
});
test('Lebensmittelname muss ausgefüllt sein', () => {
  assert.match(validateManualFood({ ...valid, name: '  ' }), /Lebensmittelnamen/);
});
test('Portionen von 0 und > 5000 g werden abgewiesen', () => {
  assert.match(validateManualFood({ ...valid, portion: '0' }), /Portion/);
  assert.match(validateManualFood({ ...valid, portion: '5001' }), /Portion/);
});
test('Nährwerte benötigen explizite Angaben und Obergrenzen', () => {
  assert.match(validateManualFood({ ...valid, kcal: '' }), /Kalorien/);
  assert.match(validateManualFood({ ...valid, protein: '110' }), /Eiweiß/);
});
test('Validierung schützt gegen NaN und fehlerhafte Portion', () => {
  assert.throws(() => manualNutritionPer100g({ ...valid, portion: 'NaN' }), RangeError);
});
