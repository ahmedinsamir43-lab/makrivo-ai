import type { NutritionValues } from './types';

export interface ManualFoodDraft {
  name: string;
  portion: string;
  kcal: string;
  carbs: string;
  protein: string;
  fat: string;
}

/** Komma als deutsches Dezimaltrennzeichen unterstützen, leere Werte nicht als Null behandeln. */
export function parseDecimal(input: string): number | null {
  const cleaned = input.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

export function validateManualFood(draft: ManualFoodDraft): string | null {
  if (!draft.name.trim() || draft.name.trim().length > 120) return 'Bitte gib einen Lebensmittelnamen mit maximal 120 Zeichen ein.';
  const portion = parseDecimal(draft.portion);
  if (portion === null || portion < 0.1 || portion > 5000) return 'Bitte gib eine Portion zwischen 0,1 und 5.000 g ein.';
  for (const [label, value, upper] of [
    ['Kalorien', draft.kcal, 1000], ['Kohlenhydrate', draft.carbs, 100],
    ['Eiweiß', draft.protein, 100], ['Fett', draft.fat, 100],
  ] as const) {
    const number = parseDecimal(value);
    if (number === null || number < 0 || number > upper) return `Bitte gib für ${label} einen Wert zwischen 0 und ${upper} pro 100 g ein.`;
  }
  return null;
}

export function manualNutritionPer100g(draft: ManualFoodDraft): NutritionValues {
  const validation = validateManualFood(draft);
  if (validation) throw new RangeError(validation);
  return {
    kcal: parseDecimal(draft.kcal)!, carbsG: parseDecimal(draft.carbs)!,
    proteinG: parseDecimal(draft.protein)!, fatG: parseDecimal(draft.fat)!,
  };
}
