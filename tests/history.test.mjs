import test from 'node:test';
import assert from 'node:assert/strict';
import { isDateKey, changeDay, rollingKeys, dailyHistory, periodBars, summarizeHistory } from '../src/domain/history.ts';
const n = (kcal, protein=0) => ({ kcal, carbsG: 0, proteinG: protein, fatG: 0 });
const entry = (date, kcal, protein=0) => ({ localDate: date, nutrition: n(kcal,protein) });

test('strict date validation rejects impossible dates', () => {
  for (const d of ['2026-02-29', '2026-13-01', '2026-00-01', '2026-11-31', '2026-2-01', 'wrong']) assert.equal(isDateKey(d), false, d);
  assert.equal(isDateKey('2024-02-29'), true);
});
test('calendar arithmetic respects month boundaries and DST-like local transitions', () => {
  assert.equal(changeDay('2026-03-01', -1), '2026-02-28');
  assert.equal(changeDay('2024-03-01', -1), '2024-02-29');
  assert.equal(changeDay('2026-03-28', 2), '2026-03-30');
  assert.deepEqual(rollingKeys('2026-11-24', 3), ['2026-11-22','2026-11-23','2026-11-24']);
  assert.throws(() => changeDay('invalid', 1), RangeError);
  assert.throws(() => rollingKeys('2026-11-24', 400), RangeError);
});
test('no records means unknown, not a zero-calorie diet day', () => {
  const days = dailyHistory([entry('2026-11-23', 1000, 50)], ['2026-11-22','2026-11-23','2026-11-24']);
  assert.equal(days[0].logged, false);
  assert.equal(days[1].logged, true);
  assert.equal(days[2].nutrition.kcal, 0);
  assert.deepEqual(summarizeHistory(days, null), {
    loggedDays: 1, days: 3, avgCalories: 1000, avgProtein: 50, matchedGoalDays: null,
  });
  assert.deepEqual(summarizeHistory(dailyHistory([], ['2026-11-22']), null), {
    loggedDays: 0, days: 1, avgCalories: null, avgProtein: null, matchedGoalDays: null,
  });
});
test('multiple meals in same day aggregate and count once', () => {
  const days = dailyHistory([entry('2026-11-23', 800, 50), entry('2026-11-23', 1000, 40)], ['2026-11-23']);
  assert.equal(days[0].entries, 2);
  assert.equal(days[0].nutrition.kcal, 1800);
  assert.equal(summarizeHistory(days, { dailyTargetKcal: 1900 }).matchedGoalDays, 1);
});
test('weekly bar averages only logged days and marks missing weeks', () => {
  const keys = rollingKeys('2026-11-24', 15);
  const days = dailyHistory([entry(keys[0], 700), entry(keys[2], 1100), entry(keys[14], 1500)], keys);
  const bars = periodBars(days, 7);
  assert.equal(bars.length, 3);
  assert.equal(bars[0].value, 900);
  assert.equal(bars[1].value, null);
  assert.equal(bars[2].value, 1500);
});

test('Nachtragen: vergangene Tage erlaubt, ungültige oder zukünftige Daten fallen auf heute zurück', async () => {
  const { entryDateFromParam } = await import('../src/domain/history.ts');
  const justAfterMidnight = new Date(2026, 10, 30, 0, 15);
  assert.equal(entryDateFromParam('2026-11-29', justAfterMidnight), '2026-11-29');
  assert.equal(entryDateFromParam('2026-11-30', justAfterMidnight), '2026-11-30');
  assert.equal(entryDateFromParam('2026-12-01', justAfterMidnight), '2026-11-30');
  assert.equal(entryDateFromParam('2026-02-30', justAfterMidnight), '2026-11-30');
  assert.equal(entryDateFromParam(undefined, justAfterMidnight), '2026-11-30');
  assert.equal(entryDateFromParam(['2026-11-29'], justAfterMidnight), '2026-11-30');
});
