import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendFromHistory, remainingNutrition, mealForHour } from '../src/domain/recommendations.ts';

const plan = { bmr: 1800, tdee: 2600, dailyTargetKcal: 2500, carbsG: 270, proteinG: 160, fatG: 80, warning: null, estimatedWeeks: null };
const consumed = { kcal: 2000, carbsG: 240, proteinG: 60, fatG: 65 }; // 500 kcal / 100g protein
function item(name, nutritionPer100, portionG, { meal = 'dinner', foodId = name, note = null, confidence = null, day = '2026-11-20' } = {}) {
  return { id: `${name}-${day}-${meal}`, localDate: day, meal, foodId, foodNameSnapshot: name,
    portionG, nutrition: Object.fromEntries(Object.entries(nutritionPer100).map(([k, v]) => [k, v * portionG / 100])),
    confidence, ingredientsText: note, allergensTags: null, createdAt: `${day}T20:00:00` };
}
const chicken = item('Hähnchenbrust', { kcal: 110, carbsG: 0, proteinG: 23, fatG: 2 }, 170);
const whey = item('Whey Protein', { kcal: 380, carbsG: 7, proteinG: 80, fatG: 6 }, 30);
const pasta = item('Penne', { kcal: 350, carbsG: 71, proteinG: 13, fatG: 2 }, 100);
const quark = item('Magerquark', { kcal: 67, carbsG: 4, proteinG: 12, fatG: 0.2 }, 250, { note: 'Magermilch' });
function recommend(override = {}) {
  return recommendFromHistory({ plan, consumed, history: [chicken, whey, pasta, quark], meal: 'dinner', dietStyle: 'balanced', ...override });
}

test('Restwerte sind korrekt, negative Defizite werden auf Null begrenzt', () => {
  assert.deepEqual(remainingNutrition(plan, consumed), { kcal: 500, carbsG: 30, proteinG: 100, fatG: 15 });
  assert.equal(remainingNutrition(plan, { ...consumed, proteinG: 180 }).proteinG, 0);
  assert.throws(() => remainingNutrition(plan, { ...consumed, proteinG: NaN }), /Ungültiger/);
});

test('500 kcal und 100g Eiweiß: nur echte Historie, Budget stets eingehalten, Portionsvorschläge', () => {
  const { suggestions, gap, historicalFoodCount, notices } = recommend();
  assert.equal(gap.kcal, 500);
  assert.equal(historicalFoodCount, 4);
  assert.ok(suggestions.length >= 1);
  assert.ok(suggestions[0].nutrition.proteinG >= 75, 'Eiweißlücke wird bevorzugt gedeckt');
  assert.ok(notices.some(n => n.includes('Eiweiß')));
  for (const s of suggestions) {
    assert.ok(s.nutrition.kcal <= 500.06, `Kalorienüberschreitung ${s.nutrition.kcal}`);
    assert.ok(s.items.length === 1 || s.items.length === 2);
    assert.ok(s.items.every(i => i.portionG > 0 && ['Hähnchenbrust', 'Whey Protein', 'Penne', 'Magerquark'].includes(i.name)));
    assert.equal(Math.round(s.items.reduce((sum, i) => sum + i.nutrition.kcal, 0) * 10) / 10, s.nutrition.kcal);
  }
});

test('Mathematische Unmöglichkeit wird klar kommuniziert', () => {
  const output = recommend({ consumed: { ...consumed, kcal: 2150 } }); // 350 kcal, 100 g Eiweiß
  assert.equal(output.gap.kcal, 350);
  assert.ok(output.notices.some(n => n.includes('nicht vollständig erreichbar')));
  assert.ok(output.suggestions.every(s => s.nutrition.kcal <= 350.06));
});

test('Bei Null Restkalorien werden keine Speisen vorgeschlagen', () => {
  const output = recommend({ consumed: { ...consumed, kcal: 2500 } });
  assert.equal(output.suggestions.length, 0);
  assert.match(output.notices[0], /ausgeschöpft/);
});

test('Ohne bisherige Einträge keine erfundenen Lebensmittel', () => {
  const output = recommend({ history: [] });
  assert.equal(output.historicalFoodCount, 0);
  assert.equal(output.suggestions.length, 0);
  assert.match(output.notices.at(-1), /Noch keine/);
});

test('Offensichtliche Ausschlüsse im Lebensmittel oder Zutaten werden entfernt', () => {
  const output = recommend({ exclusionsNote: 'Hähnchen, Milch' });
  assert.ok(output.suggestions.every(s => s.items.every(i => i.name !== 'Hähnchenbrust' && i.name !== 'Magerquark')));
  assert.ok(output.notices.some(n => n.includes('Allergene')));
});

test('Gesundheitsnotizen werden nicht fälschlich als geprüfte Allergien interpretiert', () => {
  const output = recommend({ exclusionsNote: 'Ich habe eine Laktoseintoleranz.' });
  assert.ok(output.notices.some(n => n.includes('Allergene')));
  // No false guarantee: an explicit disclaimer is mandatory, not automatic safety certification.
});

test('Vegetarisch und vegan: eindeutig unpassende Lebensmittelnamen werden ausgeschlossen', () => {
  const vegetarian = recommend({ dietStyle: 'vegetarian' });
  const vegan = recommend({ dietStyle: 'vegan' });
  assert.ok(vegetarian.suggestions.every(s => s.items.every(i => i.name !== 'Hähnchenbrust')));
  assert.ok(vegan.suggestions.every(s => s.items.every(i => !['Hähnchenbrust', 'Magerquark', 'Whey Protein'].includes(i.name))));
});

test('Niedrige Vision-Konfidenz und defekte Datensätze werden ignoriert', () => {
  const history = [item('Ungewisses Essen', { kcal: 100, carbsG: 4, proteinG: 19, fatG: 1 }, 100, { confidence: 0.3 }),
    item('Defektes Essen', { kcal: NaN, carbsG: 4, proteinG: 19, fatG: 1 }, 100)];
  assert.equal(recommend({ history }).suggestions.length, 0);
  const highConfidence = recommend({ history: [item('Vision-Gericht', { kcal: 100, carbsG: 4, proteinG: 19, fatG: 1 }, 100, { confidence: 0.8 })] });
  assert.equal(highConfidence.suggestions[0].items[0].estimated, true);
  assert.ok(highConfidence.notices.some(n => n.includes('Schätzungen')));
});

test('Typische Portionen und Häufigkeit werden aus Historie abgeleitet', () => {
  const first = item('Skyr', { kcal: 60, carbsG: 4, proteinG: 11, fatG: 0.2 }, 250, { day: '2026-11-19' });
  const second = item('Skyr', { kcal: 60, carbsG: 4, proteinG: 11, fatG: 0.2 }, 500, { day: '2026-11-20' });
  const output = recommend({ history: [first, second] });
  assert.equal(output.suggestions.length, 1);
  assert.equal(output.suggestions[0].items[0].previousTimes, 2);
  assert.match(output.suggestions[0].explanation, /2×/);
});

test('Zeitfenster wählen die empfohlene Mahlzeit (lokale Gerätezeit)', () => {
  assert.equal(mealForHour(7), 'breakfast');
  assert.equal(mealForHour(13), 'lunch');
  assert.equal(mealForHour(19), 'dinner');
  assert.equal(mealForHour(22), 'snacks');
  assert.throws(() => mealForHour(-1), /Ungültige/);
});

test('Variation der Kalorienlücke führt nie zu Vorschlägen über dem Budget', () => {
  for (let remaining = 25; remaining <= 800; remaining += 25) {
    const result = recommend({ consumed: { ...consumed, kcal: plan.dailyTargetKcal - remaining } });
    for (const item of result.suggestions) assert.ok(item.nutrition.kcal <= remaining + .06, `budget ${remaining}: ${item.nutrition.kcal}`);
  }
});
