import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchBls, normalizeSearch, blsToFood } from '../src/domain/bls.ts';

const data = JSON.parse(readFileSync(new URL('../src/data/bls.json', import.meta.url), 'utf8'));

test('BLS-Datensatz: Herkunft, Lizenz und plausible Werte', () => {
  assert.equal(data.publisher, 'Max Rubner-Institut');
  assert.equal(data.license, 'CC BY 4.0');
  assert.ok(data.foods.length > 7000, `nur ${data.foods.length} Lebensmittel`);
  const codes = new Set();
  for (const [code, name, kcal, protein, carbs, fat] of data.foods) {
    assert.ok(code && name.trim(), 'Code und Name nötig');
    assert.ok(!codes.has(code), `doppelter Code ${code}`); codes.add(code);
    for (const v of [kcal, protein, carbs, fat]) assert.ok(Number.isFinite(v) && v >= 0, `${name}: ungültiger Wert`);
    assert.ok(kcal <= 950 && protein + carbs + fat <= 101, `${name}: unplausibel`);
  }
});

test('Umlaute und Schreibweisen werden vereinheitlicht', () => {
  assert.equal(normalizeSearch('Hähnchen-Brust, gegrillt'), 'haehnchen brust gegrillt');
  assert.equal(normalizeSearch('Weißbrot'), 'weissbrot');
});

test('Suche findet Grundlebensmittel und rankt schlichte Treffer nach oben', () => {
  const apfel = searchBls(data.foods, 'Apfel', 5);
  assert.ok(apfel.length === 5);
  assert.ok(apfel.every(f => normalizeSearch(f.name).startsWith('apfel')), apfel.map(f => f.name).join(' | '));
  assert.ok(apfel.slice(0, 3).some(f => /roh/.test(f.name)), apfel.map(f => f.name).join(' | '));

  const haehnchen = searchBls(data.foods, 'haehnchen brust');
  assert.ok(haehnchen.length > 0);
  assert.ok(haehnchen.every(f => /Hähnchen/.test(f.name) && /Brust/i.test(f.name)));
  assert.ok(haehnchen[0].proteinG > 20);
});

test('zu kurze oder leere Anfragen liefern nichts, Limit wird eingehalten', () => {
  assert.deepEqual(searchBls(data.foods, ''), []);
  assert.deepEqual(searchBls(data.foods, 'a'), []);
  assert.ok(searchBls(data.foods, 'milch', 7).length <= 7);
  assert.deepEqual(searchBls(data.foods, 'xyzqwv'), []);
});

test('Übernahme als lokales Lebensmittel mit stabiler ID und Quelle bls', () => {
  const [reis] = searchBls(data.foods, 'Reis gekocht', 1);
  const food = blsToFood(reis);
  assert.equal(food.id, `bls_${reis.code}`);
  assert.equal(food.source, 'bls');
  assert.equal(food.barcode, null);
  assert.deepEqual(food.nutritionPer100g, { kcal: reis.kcal, carbsG: reis.carbsG, proteinG: reis.proteinG, fatG: reis.fatG });
});
