import assert from 'node:assert/strict';
import test from 'node:test';
import { visibleQuestionSteps } from '../src/domain/onboardingSteps.ts';
test('Abnehmen und Zunehmen: alle elf Fragen', () => { for (const goal of ['lose','gain']) assert.deepEqual(visibleQuestionSteps(goal), Array.from({length:11}, (_,i)=>i)); });
test('Halten: Zielgewicht und Tempo überspringen', () => { assert.deepEqual(visibleQuestionSteps('maintain'),[0,1,2,3,4,5,7,9,10]); });
