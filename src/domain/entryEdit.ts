import type { DiaryEntry, Meal, NutritionValues } from './types';
import { parseDecimal } from './manualEntry.ts';
import { scaleNutrition } from './nutrition.ts';

export interface EntryEditDraft {
  name: string;
  meal: Meal;
  portion: string;
  kcal100: string;
  carbs100: string;
  protein100: string;
  fat100: string;
}

/** Der alte Snapshot bildet die Grundlage, nie ein inzwischen verändertes Produkt. */
export function entryToEditDraft(entry: DiaryEntry): EntryEditDraft {
  if (entry.portionG <= 0) throw new RangeError('Ungültiger historischer Eintrag.');
  const fromPortion = (number: number) => String(Math.round(number * 100 / entry.portionG * 1000) / 1000);
  return {
    name: entry.foodNameSnapshot, meal: entry.meal, portion: String(entry.portionG),
    kcal100: fromPortion(entry.nutrition.kcal), carbs100: fromPortion(entry.nutrition.carbsG),
    protein100: fromPortion(entry.nutrition.proteinG), fat100: fromPortion(entry.nutrition.fatG),
  };
}

export function validateEntryEdit(d: EntryEditDraft): string | null {
  if (!d.name.trim() || d.name.trim().length > 120) return 'Bitte gib einen Lebensmittelnamen ein (max. 120 Zeichen).';
  if (!['breakfast', 'lunch', 'dinner', 'snacks'].includes(d.meal)) return 'Bitte wähle eine Mahlzeit.';
  const portion = parseDecimal(d.portion);
  if (portion === null || portion < 0.1 || portion > 5000) return 'Bitte gib eine Portion von 0,1 bis 5.000 g ein.';
  for (const [name, text, max] of [
    ['Kalorien', d.kcal100, 1000], ['Kohlenhydrate', d.carbs100, 100],
    ['Eiweiß', d.protein100, 100], ['Fett', d.fat100, 100],
  ] as const) {
    const num = parseDecimal(text);
    if (num === null || num < 0 || num > max) return `${name} pro 100 g muss zwischen 0 und ${max} liegen.`;
  }
  return null;
}

export function previewEditedNutrition(d: EntryEditDraft): NutritionValues {
  const issue = validateEntryEdit(d);
  if (issue) throw new RangeError(issue);
  return scaleNutrition({ kcal: parseDecimal(d.kcal100)!, carbsG: parseDecimal(d.carbs100)!,
    proteinG: parseDecimal(d.protein100)!, fatG: parseDecimal(d.fat100)! }, parseDecimal(d.portion)!);
}

export function applyEntryEdit(entry: DiaryEntry, draft: EntryEditDraft): DiaryEntry {
  const nutrition = previewEditedNutrition(draft);
  return { ...entry, meal: draft.meal, foodNameSnapshot: draft.name.trim(),
    portionG: parseDecimal(draft.portion)!, nutrition };
}
