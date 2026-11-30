import type { DiaryEntry, Meal, NutritionPlan, NutritionValues } from './types';
import { addNutrition } from './nutrition.ts';

export const MEALS: ReadonlyArray<{ id: Meal; label: string; icon: string }> = [
  { id: 'breakfast', label: 'Frühstück', icon: 'sunny-outline' },
  { id: 'lunch', label: 'Mittagessen', icon: 'restaurant-outline' },
  { id: 'dinner', label: 'Abendessen', icon: 'moon-outline' },
  { id: 'snacks', label: 'Snacks', icon: 'cafe-outline' },
];

export interface MealSummary { meal: Meal; entries: DiaryEntry[]; nutrition: NutritionValues }

/** Jede Mahlzeit hat eine feste Position – auch ohne Einträge. */
export function summarizeMeals(entries: readonly DiaryEntry[]): MealSummary[] {
  return MEALS.map(({ id }) => {
    const group = entries.filter(entry => entry.meal === id);
    return { meal: id, entries: group, nutrition: addNutrition(group.map(entry => entry.nutrition)) };
  });
}

/** Überzieher werden nicht als negative „verbleibende“ kcal ausgegeben. */
export function calorieStatus(consumed: number, target: number | null) {
  if (!Number.isFinite(consumed) || consumed < 0) throw new RangeError('Ungültige Kaloriensumme.');
  if (target === null) return { remaining: null, exceeded: 0, ratio: 0 };
  if (!Number.isFinite(target) || target <= 0) throw new RangeError('Ungültiges Kalorienziel.');
  return {
    remaining: Math.max(0, target - consumed),
    exceeded: Math.max(0, consumed - target),
    ratio: consumed / target,
  };
}

export function macroStatus(current: number, target: number | null) {
  if (!Number.isFinite(current) || current < 0) throw new RangeError('Ungültiger Makro-Istwert.');
  if (target === null) return { ratio: 0, percentage: null, over: false };
  if (!Number.isFinite(target) || target < 0) throw new RangeError('Ungültiges Makroziel.');
  if (target === 0) return { ratio: current > 0 ? 1 : 0, percentage: current > 0 ? null : 0, over: current > 0 };
  const ratio = current / target;
  return { ratio, percentage: Math.round(ratio * 100), over: ratio > 1 };
}

export function dayNutrition(entries: readonly DiaryEntry[]): NutritionValues {
  return addNutrition(entries.map(entry => entry.nutrition));
}

export function planIsAvailable(plan: NutritionPlan | null): boolean {
  return plan !== null && plan.dailyTargetKcal > 0;
}

/** Übliche Verteilung des Tagesbedarfs (Orientierung, keine medizinische Vorgabe). */
export const MEAL_SHARE: Readonly<Record<Meal, number>> = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snacks: 0.1 };

/**
 * Empfohlene Spanne pro Mahlzeit wie in der Vorlage („Empfohlen: 400–500 kcal“):
 * Anteil am Tagesziel ±10 %, auf 50 kcal gerundet. Ohne Ziel: null.
 */
export function mealRecommendation(meal: Meal, dailyTargetKcal: number | null): { min: number; max: number } | null {
  if (dailyTargetKcal === null || !Number.isFinite(dailyTargetKcal) || dailyTargetKcal <= 0) return null;
  const center = dailyTargetKcal * MEAL_SHARE[meal];
  const round = (n: number) => Math.max(50, Math.round(n / 50) * 50);
  const min = round(center * 0.9);
  const max = Math.max(min + 50, round(center * 1.1));
  return { min, max };
}
