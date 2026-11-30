import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateNutritionPlan, validateProfile } from '../src/domain/plan.ts';
import { coachingTips, recompOutlook, SOURCES } from '../src/domain/coaching.ts';

const base = { id: 1, firstName: 'Alex', age: 30, biologicalSex: 'male', heightCm: 180, currentWeightKg: 90, goal: 'lose', targetWeightKg: 82, activityLevel: 'moderate', pace: 'steady', dietStyle: 'balanced', exclusionsNote: null, focus: 'recomp', bodyFatPct: 24, trainingExperience: 'beginner', strengthDaysPerWeek: 3 };
const tipsFor = o => { const p = { ...base, ...o }; return coachingTips(p, calculateNutritionPlan(p)); };

// ---------- Planberechnung für die neuen Ziele ----------
const std = { id: 1, firstName: 'Alex', age: 30, biologicalSex: 'male', heightCm: 180, currentWeightKg: 80, goal: 'maintain', targetWeightKg: null, activityLevel: 'moderate', pace: null, dietStyle: 'balanced', exclusionsNote: null };
const plan = o => calculateNutritionPlan({ ...std, ...o });

test('Rekomposition: Defizit nach % Körpergewicht/Woche, höchstens 20 % des Gesamtumsatzes', () => {
  // 80 kg × 0,5 %/Woche × 7700 kcal/kg ÷ 7 = 440 kcal/Tag
  assert.equal(plan({ goal: 'lose', focus: 'recomp', targetWeightKg: 75, pace: 'steady' }).dailyTargetKcal, Math.round(2759 - 440));
  const big = plan({ goal: 'lose', focus: 'recomp', currentWeightKg: 150, heightCm: 190, targetWeightKg: 110, pace: 'aggressive' });
  assert.ok(big.tdee - big.dailyTargetKcal <= Math.ceil(big.tdee * 0.2), 'Defizit über 20 %');
});
test('Rekomposition: Eiweiß 2,2 g/kg bzw. 2,6 g/kg Magermasse; Katch-McArdle mit Körperfett', () => {
  assert.equal(plan({ goal: 'lose', focus: 'recomp', targetWeightKg: 75, pace: 'steady' }).proteinG, 176);
  const m = plan({ goal: 'lose', focus: 'recomp', targetWeightKg: 75, pace: 'steady', bodyFatPct: 25 });
  assert.equal(m.bmr, Math.round(370 + 21.6 * 60));
  assert.equal(m.proteinG, Math.round(2.6 * 60));
  assert.ok(Math.abs(m.carbsG * 4 + m.proteinG * 4 + m.fatG * 9 - m.dailyTargetKcal) <= 6);
});
test('Muskelaufbau: kleiner Überschuss und mindestens 2,0 g/kg Eiweiß', () => {
  const g = plan({ goal: 'gain', focus: 'muscle', targetWeightKg: 85, pace: 'gentle' });
  assert.equal(g.dailyTargetKcal, Math.round(2759 + 80 * 0.0025 * 7700 / 7));
  assert.equal(g.proteinG, 160);
});
test('Validierung der neuen Felder', () => {
  assert.match(validateProfile({ ...std, focus: 'recomp' }), /Gewicht senken/);
  assert.match(validateProfile({ ...std, bodyFatPct: 70 }), /Körperfett/);
  assert.match(validateProfile({ ...std, strengthDaysPerWeek: 9 }), /Trainingstage/);
  assert.equal(validateProfile(base), null);
});

// ---------- Tipps ----------
test('Jeder Tipp hat Titel, Text und eine https-Quelle', () => {
  for (const tip of tipsFor({})) {
    assert.ok(tip.title && tip.body.length > 40, tip.id);
    assert.match(tip.source.url, /^https:\/\//, tip.id);
  }
  for (const s of Object.values(SOURCES)) assert.match(s.url, /^https:\/\//);
});
test('Rekomposition: Eiweiß, Tempo, Messung und Aussicht enthalten; Eiweißzahl stimmt mit Plan', () => {
  const p = { ...base }; const pl = calculateNutritionPlan(p); const tips = coachingTips(p, pl);
  const ids = tips.map(t => t.id);
  for (const id of ['protein-target', 'recomp-outlook', 'rate', 'measure', 'training', 'sleep']) assert.ok(ids.includes(id), id);
  assert.ok(tips.find(t => t.id === 'protein-target').title.includes(`${pl.proteinG} g`));
});
test('Zu wenig Krafttraining wird zum wichtigsten Hinweis', () => {
  const tips = tipsFor({ strengthDaysPerWeek: 0 });
  assert.equal(tips[0].id, 'training');
  assert.match(tips[0].title, /Krafttraining/);
});
test('Aussicht: Einsteiger gut, schlanke Fortgeschrittene schwer', () => {
  assert.equal(recompOutlook({ ...base }), 'good');
  assert.equal(recompOutlook({ ...base, trainingExperience: 'advanced', bodyFatPct: 12 }), 'hard');
  assert.equal(recompOutlook({ ...base, trainingExperience: 'intermediate', bodyFatPct: 17 }), 'moderate');
  assert.equal(recompOutlook({ ...base, trainingExperience: 'intermediate', bodyFatPct: 26 }), 'good');
});
test('Gewicht halten: keine Rekompositions-, Trainings- oder Schlaf-Defizit-Tipps', () => {
  const ids = tipsFor({ goal: 'maintain', focus: 'standard', targetWeightKg: null, pace: null }).map(t => t.id);
  assert.ok(!ids.includes('recomp-outlook') && !ids.includes('training') && !ids.includes('sleep'));
  assert.ok(ids.includes('protein-target'));
});
