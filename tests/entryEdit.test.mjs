import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEntryEdit, entryToEditDraft, previewEditedNutrition, validateEntryEdit } from '../src/domain/entryEdit.ts';
const old = { id:'entry1', localDate:'2026-11-22', meal:'lunch', foodId:'food1', foodNameSnapshot:'Lachs',
  portionG: 200, nutrition: { kcal: 400, carbsG: 0, proteinG: 40, fatG: 26 }, confidence: 0.9, createdAt:'some-date' };
test('edit uses snapshot not current catalog, and doubles nutrition with doubled portion', () => {
  const d = entryToEditDraft(old);
  assert.equal(d.kcal100, '200');
  d.portion='400';
  const n = previewEditedNutrition(d);
  assert.equal(n.kcal, 800);
  assert.equal(n.proteinG, 80);
});
test('changes modify only selected snapshot without altering identity or date', () => {
  const d = entryToEditDraft(old);
  d.name='Lachs mit Dill'; d.meal='dinner'; d.kcal100='210';
  const changed = applyEntryEdit(old, d);
  assert.equal(changed.localDate, old.localDate);
  assert.equal(changed.foodId, old.foodId);
  assert.equal(changed.confidence, old.confidence);
  assert.equal(changed.nutrition.kcal, 420);
  assert.equal(old.nutrition.kcal, 400);
});
test('invalid macro, impossible portion and missing name are rejected', () => {
  const d = entryToEditDraft(old);
  assert.equal(validateEntryEdit(d), null);
  d.portion='0'; assert.match(validateEntryEdit(d), /Portion/);
  d.portion='100'; d.protein100='101'; assert.match(validateEntryEdit(d), /Eiweiß/);
  d.protein100='30'; d.name=' '; assert.match(validateEntryEdit(d), /Lebensmittel/);
  d.name='X'; d.kcal100='NaN'; assert.match(validateEntryEdit(d), /Kalorien/);
  assert.throws(() => applyEntryEdit(old, d), RangeError);
});
test('German decimals are accepted', () => {
  const d = entryToEditDraft(old);
  d.portion='250,5'; d.kcal100='200,5';
  assert.equal(validateEntryEdit(d), null);
  assert.equal(previewEditedNutrition(d).kcal, 502.3);
});
