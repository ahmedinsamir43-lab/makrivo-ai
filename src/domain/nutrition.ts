import type { NutritionValues } from './types';

export const ZERO_NUTRITION: Readonly<NutritionValues> = Object.freeze({
  kcal: 0, carbsG: 0, proteinG: 0, fatG: 0,
});

export function scaleNutrition(per100g: NutritionValues, portionG: number): NutritionValues {
  if (!Number.isFinite(portionG) || portionG <= 0) throw new RangeError('Portion muss größer als 0 g sein.');
  const result = {} as NutritionValues;
  for (const key of ['kcal', 'carbsG', 'proteinG', 'fatG'] as const) {
    const value = per100g[key];
    if (!Number.isFinite(value) || value < 0) throw new RangeError(`Ungültiger Nährwert: ${key}`);
    result[key] = Math.round(value * portionG / 100 * 10) / 10;
  }
  return result;
}

export function addNutrition(values: readonly NutritionValues[]): NutritionValues {
  const sum = { ...ZERO_NUTRITION };
  for (const nutrition of values) {
    sum.kcal += nutrition.kcal;
    sum.carbsG += nutrition.carbsG;
    sum.proteinG += nutrition.proteinG;
    sum.fatG += nutrition.fatG;
  }
  for (const key of ['kcal', 'carbsG', 'proteinG', 'fatG'] as const) {
    sum[key] = Math.round(sum[key] * 10) / 10;
  }
  return sum;
}

export function localDateKey(date: Date): string {
  if (Number.isNaN(date.getTime())) throw new RangeError('Ungültiges Datum.');
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
