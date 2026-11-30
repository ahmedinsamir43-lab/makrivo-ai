import type { DiaryEntry, DietStyle, Meal, NutritionPlan, NutritionValues } from './types';
import { addNutrition, scaleNutrition } from './nutrition.ts';

/** A diary snapshot augmented with optional ingredients from the local foods table. */
export interface HistoricalObservation extends DiaryEntry {
  ingredientsText?: string | null;
  allergensTags?: string | null;
}

export interface RecommendationGap {
  kcal: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
}

export interface SuggestedItem {
  key: string;
  name: string;
  foodId: string | null;
  portionG: number;
  nutrition: NutritionValues;
  estimated: boolean;
  confidence: number | null;
  previousTimes: number;
}

export interface FoodSuggestion {
  id: string;
  items: SuggestedItem[];
  nutrition: NutritionValues;
  matchScore: number;
  explanation: string;
}

export interface RecommendationResult {
  gap: RecommendationGap;
  suggestions: FoodSuggestion[];
  notices: string[];
  historicalFoodCount: number;
}

interface KnownFood {
  key: string;
  name: string;
  foodId: string | null;
  per100g: NutritionValues;
  typicalG: number;
  previousTimes: number;
  mealTimes: number;
  estimated: boolean;
  confidence: number | null;
}

interface Variant {
  food: KnownFood;
  portionG: number;
  nutrition: NutritionValues;
}

const MAX_HISTORY_FOODS = 28;
const MAX_CANDIDATES = 180;
const MAX_PORTION_G = 650;
const EPSILON = 0.06;

function round1(value: number): number { return Math.round(value * 10) / 10; }

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}

function safeNumber(value: number): boolean { return Number.isFinite(value) && value >= 0; }

export function remainingNutrition(plan: NutritionPlan, consumed: NutritionValues): RecommendationGap {
  for (const [key, value] of Object.entries(consumed)) {
    if (!safeNumber(value)) throw new RangeError(`Ungültiger Tageswert: ${key}`);
  }
  return {
    kcal: Math.max(0, round1(plan.dailyTargetKcal - consumed.kcal)),
    carbsG: Math.max(0, round1(plan.carbsG - consumed.carbsG)),
    proteinG: Math.max(0, round1(plan.proteinG - consumed.proteinG)),
    fatG: Math.max(0, round1(plan.fatG - consumed.fatG)),
  };
}

/** Only literal, food-like exclusions are parsed; medical notes are not medically interpreted. */
function exclusionTerms(note: string | null | undefined): string[] {
  if (!note?.trim()) return [];
  return note.split(/[,;\n]/)
    .map(chunk => chunk.trim().toLocaleLowerCase('de-DE')
      .replace(/^(?:meiden|ohne|nicht essen|kein(?:e|en|er)?|allergisch gegen)\s*[:\-]?\s*/i, '')
      .trim())
    .filter(term => term.length >= 3 && term.length <= 35 && term.split(/\s+/).length <= 3
      && !/[.!?]/.test(term)
      && !/\b(?:allergie|intoleranz|erkrankung|krankheit|diabetes|medikament|diagnose|unverträglich|bin|habe)\b/i.test(term));
}

/** Safety net for obvious meat/fish/dairy names; this is NOT vegan/allergen certification. */
function clearlyNotAllowed(label: string, dietStyle: DietStyle): boolean {
  if (dietStyle !== 'vegetarian' && dietStyle !== 'vegan') return false;
  const text = label.toLocaleLowerCase('de-DE');
  const meatFish = /hähnchen|huehnchen|huhn|chicken|pute|truthahn|fleisch|beef|rind|schwein|pork|speck|bacon|salami|schinken|wurst|lachs|salmon|thunfisch|tuna|fisch|shrimp|garnele|gelatine|gelatin/;
  if (meatFish.test(text)) return true;
  if (dietStyle !== 'vegan') return false;
  return /milch|milk|whey|molke|quark|skyr|joghurt|yogurt|butter|käse|cheese|parmesan|sahne|cream|honig|honey|eier|hühnerei|\bei\b|casein|kasein/.test(text);
}

function groupHistory(history: readonly HistoricalObservation[], meal: Meal, note: string | null | undefined, dietStyle: DietStyle): KnownFood[] {
  const excluded = exclusionTerms(note);
  const groups = new Map<string, HistoricalObservation[]>();
  for (const entry of history) {
    if (!entry.foodNameSnapshot?.trim() || !Number.isFinite(entry.portionG) || entry.portionG < 1 || entry.portionG > 5000) continue;
    if (entry.confidence !== null && (entry.confidence < 0.7 || entry.confidence > 1 || !Number.isFinite(entry.confidence))) continue;
    const n = entry.nutrition;
    if (![n.kcal, n.carbsG, n.proteinG, n.fatG].every(safeNumber) || n.kcal < 1) continue;
    const label = `${entry.foodNameSnapshot} ${entry.ingredientsText ?? ''} ${entry.allergensTags ?? ''}`.toLocaleLowerCase('de-DE');
    if (excluded.some(term => label.includes(term)) || clearlyNotAllowed(label, dietStyle)) continue;
    const key = entry.foodId ? `id:${entry.foodId}` : `name:${entry.foodNameSnapshot.trim().toLocaleLowerCase('de-DE')}`;
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }
  const foods: KnownFood[] = [];
  for (const [key, observations] of groups) {
    const per100g = {
      kcal: median(observations.map(o => o.nutrition.kcal / o.portionG * 100)),
      carbsG: median(observations.map(o => o.nutrition.carbsG / o.portionG * 100)),
      proteinG: median(observations.map(o => o.nutrition.proteinG / o.portionG * 100)),
      fatG: median(observations.map(o => o.nutrition.fatG / o.portionG * 100)),
    };
    if (![per100g.kcal, per100g.carbsG, per100g.proteinG, per100g.fatG].every(safeNumber) || per100g.kcal <= 0) continue;
    const typicalG = median(observations.map(o => o.portionG));
    const sameMeal = observations.filter(o => o.meal === meal).length;
    foods.push({ key, name: observations[0].foodNameSnapshot, foodId: observations[0].foodId,
      per100g, typicalG, previousTimes: observations.length, mealTimes: sameMeal,
      estimated: observations.some(o => o.confidence !== null),
      confidence: observations.find(o => o.confidence !== null)?.confidence ?? null });
  }
  return foods.sort((a, b) => (b.previousTimes + b.mealTimes * 1.4) - (a.previousTimes + a.mealTimes * 1.4)).slice(0, MAX_HISTORY_FOODS);
}

function variantsFor(food: KnownFood, gap: RecommendationGap): Variant[] {
  const budget = gap.kcal;
  // Up to ~2.5 times a historically eaten portion, never kilograms of a single product.
  const ceiling = Math.min(MAX_PORTION_G, Math.max(20, food.typicalG * 2.5));
  const highestAffordable = Math.min(ceiling, budget * 100 / food.per100g.kcal);
  if (highestAffordable < 5) return [];
  const portions = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5].map(x => food.typicalG * x);
  if (gap.proteinG > 0 && food.per100g.proteinG > 0) portions.push(gap.proteinG * 100 / food.per100g.proteinG);
  portions.push(highestAffordable);
  const seen = new Set<number>();
  const results: Variant[] = [];
  for (const value of portions) {
    const portionG = Math.round(Math.min(highestAffordable, value) / 5) * 5;
    if (portionG < 5 || seen.has(portionG)) continue;
    seen.add(portionG);
    const nutrition = scaleNutrition(food.per100g, portionG);
    if (nutrition.kcal > budget + EPSILON) continue;
    results.push({ food, portionG, nutrition });
  }
  return results;
}

function evaluate(variants: Variant[], gap: RecommendationGap): FoodSuggestion | null {
  const nutrition = addNutrition(variants.map(v => v.nutrition));
  if (nutrition.kcal > gap.kcal + EPSILON || nutrition.kcal <= 0) return null;
  const keys = ['proteinG', 'carbsG', 'fatG'] as const;
  let weightedMatched = 0;
  let weightSum = 0;
  let overshoot = 0;
  for (const key of keys) {
    const needed = gap[key];
    const value = nutrition[key];
    const kcalPerG = key === 'fatG' ? 9 : 4;
    if (needed > 0) {
      const weight = Math.min(gap.kcal, needed * kcalPerG) * (key === 'proteinG' ? 1.35 : 1);
      weightedMatched += weight * Math.min(1, value / needed);
      weightSum += weight;
      overshoot += Math.max(0, value - needed) * kcalPerG / gap.kcal;
    } else {
      overshoot += value * kcalPerG / gap.kcal;
    }
  }
  const macroFit = weightSum > 0 ? weightedMatched / weightSum : 0;
  const calorieFit = nutrition.kcal / gap.kcal;
  const familiar = variants.reduce((sum, v) => sum + Math.min(1, Math.log2(v.food.previousTimes + 1) / 4), 0) / variants.length;
  const mealMatch = variants.reduce((sum, v) => sum + Number(v.food.mealTimes > 0), 0) / variants.length;
  const score = (weightSum > 0 ? macroFit * 0.78 + calorieFit * 0.18 : calorieFit * 0.94)
    + familiar * 0.035 + mealMatch * 0.025 - overshoot * 0.32 - (variants.length - 1) * 0.018;
  const items: SuggestedItem[] = variants.map(v => ({
    key: v.food.key, name: v.food.name, foodId: v.food.foodId, portionG: v.portionG,
    nutrition: v.nutrition, estimated: v.food.estimated, confidence: v.food.confidence,
    previousTimes: v.food.previousTimes,
  }));
  const explanation = items.length === 1
    ? `Bereits ${items[0].previousTimes}× in deinem Tagebuch erfasst.`
    : 'Beide Lebensmittel kennst du bereits aus deinem Tagebuch.';
  return { id: items.map(item => item.key).sort().join('|'), items, nutrition, matchScore: score, explanation };
}

/** Completely offline; generates no invented product or nutrition data. Never auto-saves. */
export function recommendFromHistory(options: {
  plan: NutritionPlan;
  consumed: NutritionValues;
  history: readonly HistoricalObservation[];
  meal: Meal;
  exclusionsNote?: string | null;
  dietStyle: DietStyle;
  limit?: number;
}): RecommendationResult {
  const { plan, consumed, history, meal, exclusionsNote, dietStyle } = options;
  const gap = remainingNutrition(plan, consumed);
  const notices: string[] = [];
  if (exclusionsNote?.trim()) notices.push('Deine Notiz wird nur auf offensichtliche Lebensmittelbegriffe geprüft. Zutaten und Allergene vor dem Essen selbst kontrollieren.');
  if (dietStyle === 'vegan' || dietStyle === 'vegetarian') notices.push('Deinen Ernährungsstil bitte anhand der Zutaten überprüfen – eine vollständige Eignungsprüfung ist nicht möglich.');
  if (gap.kcal < 25) return { gap, suggestions: [], notices: ['Dein Kalorienbudget ist für heute bereits ausgeschöpft.', ...notices], historicalFoodCount: 0 };
  if (gap.proteinG * 4 > gap.kcal + 1) notices.unshift(`${Math.round(gap.proteinG)} g Eiweiß benötigen rechnerisch mindestens ${Math.round(gap.proteinG * 4)} kcal. Innerhalb der verbleibenden ${Math.round(gap.kcal)} kcal ist das Ziel nicht vollständig erreichbar.`);
  else if (gap.proteinG * 4 >= gap.kcal * 0.8) notices.unshift('Das offene Eiweißziel beansprucht fast dein gesamtes Kalorienbudget. Die Vorschläge sind deshalb sehr eiweißbetont.');
  const foods = groupHistory(history, meal, exclusionsNote, dietStyle);
  if (!foods.length) return { gap, suggestions: [], notices: [...notices, 'Noch keine passenden historischen Lebensmittel vorhanden. Erfasse zunächst Mahlzeiten im Tagebuch.'], historicalFoodCount: 0 };
  const variants = foods.flatMap(food => variantsFor(food, gap)).slice(0, MAX_CANDIDATES);
  const bestBySignature = new Map<string, FoodSuggestion>();
  const add = (choices: Variant[]) => {
    const candidate = evaluate(choices, gap);
    if (!candidate) return;
    const previous = bestBySignature.get(candidate.id);
    if (!previous || candidate.matchScore > previous.matchScore) bestBySignature.set(candidate.id, candidate);
  };
  for (const variant of variants) add([variant]);
  for (let i = 0; i < variants.length; i++) {
    for (let j = i + 1; j < variants.length; j++) {
      if (variants[i].food.key !== variants[j].food.key) add([variants[i], variants[j]]);
    }
  }
  const suggestions = [...bestBySignature.values()]
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, Math.max(1, Math.min(5, options.limit ?? 3)));
  if (gap.proteinG >= 20 && suggestions.length && suggestions[0].nutrition.proteinG < gap.proteinG * 0.9) {
    notices.push('Deine bisher erfassten Lebensmittel decken das offene Eiweißziel innerhalb des Kalorienbudgets nicht vollständig ab.');
  }
  if (suggestions.some(s => s.items.some(i => i.estimated))) notices.push('Einige Nährwerte stammen aus früheren Schätzungen und können ungenau sein.');
  return { gap, suggestions, notices, historicalFoodCount: foods.length };
}

export function mealForHour(hour: number): Meal {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new RangeError('Ungültige Uhrzeit.');
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  if (hour < 21) return 'dinner';
  return 'snacks';
}
