/** Phase-2-Onboarding: Bei Halten sind Zielgewicht und Tempo nicht notwendig. */
export function visibleQuestionSteps(goal: string): number[] {
  return Array.from({ length: 11 }, (_, i) => i).filter(i => goal !== 'maintain' || (i !== 6 && i !== 8));
}
