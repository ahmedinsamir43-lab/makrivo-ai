import type { NutritionValues, Meal, DiaryEntry, Food } from './types.ts';
import { addNutrition, localDateKey } from './nutrition.ts';

/** The exact public response contract. Values refer to the ESTIMATED portion, not 100 g. */
export interface VisionItem {
  name: string;
  geschaetzteMenge_g: number;
  kcal: number;
  kohlenhydrate_g: number;
  eiweiss_g: number;
  fett_g: number;
  konfidenz: number;
}
export interface VisionResult { items: VisionItem[]; }
export interface VisionDraft {
  key: string;
  selected: boolean;
  name: string;
  grams: string;
  kcal: string;
  carbs: string;
  protein: string;
  fat: string;
  confidence: number;
}

function obj(x: unknown): Record<string, unknown> | null {
  return x !== null && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : null;
}
function number(x: unknown, max: number): x is number {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max;
}

/** Treat all remote outputs as untrusted even when the upstream used a JSON schema. */
export function parseVisionResult(value: unknown): VisionResult {
  const root = obj(value);
  if (!root || Object.keys(root).some(k => k !== 'items') || !Array.isArray(root.items) || root.items.length > 12) {
    throw new Error('Das KI-Ergebnis hat ein ungültiges Format.');
  }
  const items: VisionItem[] = root.items.map((raw: unknown) => {
    const item = obj(raw);
    if (!item || Object.keys(item).length !== 7 ||
      !['name', 'geschaetzteMenge_g', 'kcal', 'kohlenhydrate_g', 'eiweiss_g', 'fett_g', 'konfidenz'].every(k => k in item) ||
      typeof item.name !== 'string' || !item.name.trim() || item.name.length > 120 ||
      !number(item.geschaetzteMenge_g, 5000) || item.geschaetzteMenge_g < 1 ||
      !number(item.kcal, 10000) || !number(item.kohlenhydrate_g, 1250) ||
      !number(item.eiweiss_g, 1250) || !number(item.fett_g, 1250) || !number(item.konfidenz, 1)) {
      throw new Error('Mindestens ein Lebensmittel enthält ungültige KI-Schätzwerte.');
    }
    return {
      name: (item.name as string).trim(),
      geschaetzteMenge_g: item.geschaetzteMenge_g,
      kcal: item.kcal, kohlenhydrate_g: item.kohlenhydrate_g,
      eiweiss_g: item.eiweiss_g, fett_g: item.fett_g, konfidenz: item.konfidenz,
    } as VisionItem;
  });
  return { items };
}

export function toVisionDrafts(result: VisionResult): VisionDraft[] {
  return result.items.map((x, i) => ({
    key: `vision_${i}`, selected: true, name: x.name, grams: String(x.geschaetzteMenge_g),
    kcal: String(x.kcal), carbs: String(x.kohlenhydrate_g), protein: String(x.eiweiss_g),
    fat: String(x.fett_g), confidence: x.konfidenz,
  }));
}
function decimal(s: string): number | null {
  const trimmed = s.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/** Portion edits scale from the currently displayed nutrition (including manual corrections). */
export function changeVisionPortion(draft: VisionDraft, text: string): VisionDraft {
  const oldGrams = decimal(draft.grams);
  const newGrams = decimal(text);
  if (!oldGrams || newGrams === null || newGrams <= 0) return { ...draft, grams: text };
  const scaled = { ...draft, grams: text };
  for (const key of ['kcal', 'carbs', 'protein', 'fat'] as const) {
    const n = decimal(draft[key]);
    if (n !== null) scaled[key] = String(Math.round(n * newGrams / oldGrams * 10) / 10);
  }
  return scaled;
}

export function validateVisionDrafts(drafts: readonly VisionDraft[]): string | null {
  const active = drafts.filter(d => d.selected);
  if (!active.length) return 'Bitte wähle mindestens ein Lebensmittel aus.';
  if (active.length > 12) return 'Maximal zwölf Lebensmittel pro Foto.';
  for (const d of active) {
    if (!d.name.trim() || d.name.trim().length > 120) return 'Bitte prüfe die Namen aller ausgewählten Lebensmittel.';
    const grams = decimal(d.grams);
    if (grams === null || grams < 1 || grams > 5000) return `Bitte gib für ${d.name} eine Menge zwischen 1 und 5.000 g an.`;
    for (const key of ['kcal', 'carbs', 'protein', 'fat'] as const) {
      const n = decimal(d[key]);
      if (n === null || n < 0 || n > (key === 'kcal' ? 10000 : 1250)) return `Bitte überprüfe die Nährwerte für ${d.name}.`;
    }
    if (decimal(d.kcal)! > grams * 10 || ['carbs', 'protein', 'fat'].some(key => decimal(d[key as 'carbs' | 'protein' | 'fat'])! > grams * 1.05)) {
      return `Die Nährwerte für ${d.name} wirken im Verhältnis zur Portionsgröße unplausibel.`;
    }
  }
  return null;
}

export function draftNutrition(d: VisionDraft): NutritionValues {
  return { kcal: decimal(d.kcal)!, carbsG: decimal(d.carbs)!, proteinG: decimal(d.protein)!, fatG: decimal(d.fat)! };
}
export function visionTotals(drafts: readonly VisionDraft[]): NutritionValues {
  return addNutrition(drafts.filter(d => d.selected && !validateVisionDrafts([d])).map(draftNutrition));
}
/** Pure projection; actual persistence only happens after explicit confirmation. */
export function prepareVisionEntries(drafts: readonly VisionDraft[], meal: Meal, when: Date, idFactory: () => string, localDate: string = localDateKey(when)): { food: Food; entry: DiaryEntry }[] {
  const error = validateVisionDrafts(drafts);
  if (error) throw new RangeError(error);
  return drafts.filter(d => d.selected).map(d => {
    const portionG = decimal(d.grams)!;
    const nutrition = draftNutrition(d);
    const id = idFactory();
    const food: Food = {
      id: `vision_food_${id}`, name: d.name.trim(), barcode: null, brand: null,
      source: 'vision', ingredientsText: null, allergensTags: null,
      nutritionPer100g: {
        kcal: Math.round(nutrition.kcal / portionG * 10000) / 100,
        carbsG: Math.round(nutrition.carbsG / portionG * 10000) / 100,
        proteinG: Math.round(nutrition.proteinG / portionG * 10000) / 100,
        fatG: Math.round(nutrition.fatG / portionG * 10000) / 100,
      },
    };
    const entry: DiaryEntry = {
      id: `vision_entry_${id}`, localDate, createdAt: when.toISOString(), meal,
      foodId: food.id, foodNameSnapshot: food.name, portionG, nutrition, confidence: d.confidence,
    };
    return { food, entry };
  });
}
