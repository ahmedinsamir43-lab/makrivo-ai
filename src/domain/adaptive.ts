import type { NutritionPlan } from './types';

/**
 * Adaptives Kalorienziel aus echten Daten statt nur aus der Formel.
 *
 * Idee (Energiebilanz): tatsächlicher Verbrauch ≈ Ø Zufuhr − Gewichtsänderung × 7.700 kcal/kg.
 * Bewusst konservativ:
 *  - greift NUR, wenn ausreichend eingetragen wurde (Mahlzeiten UND Gewicht), sonst bleibt die Formel;
 *  - der heutige (noch unvollständige) Tag und auffällig niedrige Tage zählen nicht;
 *  - pro Anpassung höchstens ±150 kcal, nie unter die Sicherheitsuntergrenze;
 *  - unplausible Ergebnisse (wahrscheinlich vergessene Einträge) werden nicht vorgeschlagen;
 *  - nichts wird automatisch geändert – der Vorschlag muss bestätigt werden.
 */
export const ADAPTIVE_RULES = {
  windowDays: 28,
  minLoggedDays: 14,
  minCoverage: 0.8,
  minWeighIns: 6,
  minWeightSpanDays: 14,
  /** Tage unter diesem Wert gelten als unvollständig protokolliert. */
  incompleteDayKcal: 800,
  maxStepKcal: 150,
  minChangeKcal: 50,
  cooldownDays: 14,
  kcalPerKg: 7700,
} as const;

export interface DayIntake { date: string; logged: boolean; kcal: number }
export interface WeighIn { localDate: string; weightKg: number }

export type AdaptiveResult =
  | { status: 'insufficient'; loggedDays: number; neededDays: number; weighIns: number; neededWeighIns: number; coverage: number; weightSpanDays: number }
  | { status: 'cooldown'; daysLeft: number }
  | { status: 'implausible'; observedTdee: number; avgIntake: number; weeklyChangeKg: number }
  | { status: 'no_change' | 'suggest'; observedTdee: number; avgIntake: number; weeklyChangeKg: number; currentTarget: number; suggestedTarget: number; change: number };

const dayNumber = (key: string) => { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };

/** Steigung der Ausgleichsgeraden (kg pro Tag). */
export function weightSlopePerDay(weights: readonly WeighIn[]): number {
  const xs = weights.map(w => dayNumber(w.localDate));
  const ys = weights.map(w => w.weightKg);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  return den === 0 ? 0 : num / den;
}

/**
 * @param days    Tage im Fenster, chronologisch, OHNE heute.
 * @param weights Messungen im selben Fenster.
 * @param minimumKcal Sicherheitsuntergrenze (Grundumsatz bzw. 1.500/1.200 kcal).
 * @param daysSinceLastApplied Tage seit der letzten übernommenen Anpassung (null = noch nie).
 */
export function evaluateAdaptiveTarget(days: readonly DayIntake[], weights: readonly WeighIn[], plan: NutritionPlan,
  minimumKcal: number, daysSinceLastApplied: number | null): AdaptiveResult {
  const R = ADAPTIVE_RULES;
  if (daysSinceLastApplied !== null && daysSinceLastApplied < R.cooldownDays) return { status: 'cooldown', daysLeft: R.cooldownDays - daysSinceLastApplied };

  const complete = days.filter(d => d.logged && d.kcal >= R.incompleteDayKcal);
  const firstLogged = days.findIndex(d => d.logged);
  const considered = firstLogged < 0 ? 0 : days.length - firstLogged;
  const coverage = considered ? complete.length / considered : 0;
  const sorted = [...weights].sort((a, b) => a.localDate.localeCompare(b.localDate));
  const weightSpanDays = sorted.length > 1 ? dayNumber(sorted[sorted.length - 1].localDate) - dayNumber(sorted[0].localDate) : 0;

  if (complete.length < R.minLoggedDays || coverage < R.minCoverage || sorted.length < R.minWeighIns || weightSpanDays < R.minWeightSpanDays) {
    return { status: 'insufficient', loggedDays: complete.length, neededDays: R.minLoggedDays, weighIns: sorted.length,
      neededWeighIns: R.minWeighIns, coverage: Math.round(coverage * 100) / 100, weightSpanDays };
  }

  const avgIntake = complete.reduce((s, d) => s + d.kcal, 0) / complete.length;
  const slope = weightSlopePerDay(sorted);
  const observedTdee = avgIntake - slope * R.kcalPerKg;
  const weeklyChangeKg = Math.round(slope * 7 * 100) / 100;
  const base = { observedTdee: Math.round(observedTdee), avgIntake: Math.round(avgIntake), weeklyChangeKg };

  // Weit weg von der Formel → vermutlich unvollständige Einträge oder Wassereffekte: nichts vorschlagen.
  if (observedTdee < plan.tdee * 0.7 || observedTdee > plan.tdee * 1.4) return { status: 'implausible', ...base };

  const plannedDelta = plan.tdee - plan.dailyTargetKcal; // > 0 Defizit, < 0 Überschuss
  const ideal = observedTdee - plannedDelta;
  const step = Math.max(-R.maxStepKcal, Math.min(R.maxStepKcal, ideal - plan.dailyTargetKcal));
  const suggestedTarget = Math.round(Math.max(minimumKcal, plan.dailyTargetKcal + step));
  const change = suggestedTarget - plan.dailyTargetKcal;
  return { status: Math.abs(change) < R.minChangeKcal ? 'no_change' : 'suggest', ...base, currentTarget: plan.dailyTargetKcal, suggestedTarget, change };
}

/** Übernimmt das neue Ziel: Eiweiß und Fett bleiben, Kohlenhydrate gleichen aus (Fett nur falls nötig). */
export function applyAdaptiveTarget(plan: NutritionPlan, target: number, observedTdee: number): NutritionPlan {
  let fatG = plan.fatG;
  let carbsG = Math.round((target - plan.proteinG * 4 - fatG * 9) / 4);
  if (carbsG < 0) { carbsG = 0; fatG = Math.max(0, Math.round((target - plan.proteinG * 4) / 9)); }
  const note = `Kalorienziel an deine Einträge angepasst (gemessener Verbrauch ca. ${observedTdee.toLocaleString('de-DE')} kcal).`;
  return { ...plan, tdee: Math.round(observedTdee), dailyTargetKcal: Math.round(target), carbsG, fatG,
    warning: plan.warning ? `${plan.warning}\n${note}` : note };
}
