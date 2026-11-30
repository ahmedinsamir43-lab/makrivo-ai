/**
 * Reihenfolge der Onboarding-Fragen (Indizes in `questions`).
 * 0 Name · 1 Alter · 2 Geschlecht · 3 Größe · 4 Gewicht · 5 Ziel · 6 Zielgewicht · 13 Körperfett (optional)
 * 7 Aktivität · 11 Krafttraining · 12 Erfahrung · 8 Tempo · 9 Ernährung · 10 Notiz
 * Bei „Gewicht halten“ entfallen Zielgewicht und Tempo.
 */
export const QUESTION_ORDER = [0, 1, 2, 3, 4, 5, 6, 13, 7, 11, 12, 8, 9, 10] as const;

export function visibleQuestionSteps(goal: string): number[] {
  return QUESTION_ORDER.filter(i => goal !== 'maintain' || (i !== 6 && i !== 8));
}

/** Auswahl im Onboarding → gespeichertes Ziel (Richtung) + Fokus. */
export type GoalChoice = 'recomp' | 'lose' | 'maintain' | 'muscle' | 'gain';
export function goalFromChoice(choice: GoalChoice): { goal: 'lose' | 'maintain' | 'gain'; focus: 'standard' | 'recomp' | 'muscle' } {
  if (choice === 'recomp') return { goal: 'lose', focus: 'recomp' };
  if (choice === 'muscle') return { goal: 'gain', focus: 'muscle' };
  return { goal: choice, focus: 'standard' };
}
export function choiceFromGoal(goal: 'lose' | 'maintain' | 'gain', focus: 'standard' | 'recomp' | 'muscle' | null | undefined): GoalChoice {
  if (focus === 'recomp') return 'recomp';
  if (focus === 'muscle') return 'muscle';
  return goal;
}
