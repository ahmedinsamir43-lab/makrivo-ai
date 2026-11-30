import assert from 'node:assert/strict';
import test from 'node:test';
import { visibleQuestionSteps, goalFromChoice, choiceFromGoal, QUESTION_ORDER } from '../src/domain/onboardingSteps.ts';

test('Abnehmen, Zunehmen, Rekomposition, Muskelaufbau: alle 14 Fragen in fester Reihenfolge', () => {
  for (const goal of ['lose', 'gain', 'recomp', 'muscle']) assert.deepEqual(visibleQuestionSteps(goal), [...QUESTION_ORDER]);
  assert.equal(new Set(QUESTION_ORDER).size, 14);
});
test('Halten: Zielgewicht und Tempo überspringen', () => {
  assert.deepEqual(visibleQuestionSteps('maintain'), [0, 1, 2, 3, 4, 5, 13, 7, 11, 12, 9, 10]);
});
test('Zielauswahl wird auf Richtung + Fokus abgebildet und zurück', () => {
  assert.deepEqual(goalFromChoice('recomp'), { goal: 'lose', focus: 'recomp' });
  assert.deepEqual(goalFromChoice('muscle'), { goal: 'gain', focus: 'muscle' });
  assert.deepEqual(goalFromChoice('maintain'), { goal: 'maintain', focus: 'standard' });
  for (const c of ['recomp', 'lose', 'maintain', 'muscle', 'gain']) { const g = goalFromChoice(c); assert.equal(choiceFromGoal(g.goal, g.focus), c); }
  assert.equal(choiceFromGoal('lose', undefined), 'lose');
});
