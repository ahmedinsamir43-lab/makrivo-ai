export type BiologicalSex = 'male' | 'female';
export type Goal = 'lose' | 'maintain' | 'gain';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very_active' | 'athlete';
export type GoalPace = 'gentle' | 'steady' | 'aggressive';
/**
 * Präzisierung des Ziels. 'recomp' = Fett abbauen, Muskeln aufbauen und Gewicht senken (goal 'lose');
 * 'muscle' = Muskelaufbau mit kleinem Überschuss (goal 'gain'); 'standard' = reines Gewichtsziel.
 */
export type GoalFocus = 'standard' | 'recomp' | 'muscle';
export type TrainingExperience = 'none' | 'beginner' | 'intermediate' | 'advanced';
export type DietStyle = 'balanced' | 'high_protein' | 'low_carb' | 'keto' | 'vegetarian' | 'vegan';
export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snacks';
export type FoodSource = 'off' | 'manual' | 'vision' | 'bls';

export interface Profile {
  id: 1;
  firstName: string;
  age: number;
  biologicalSex: BiologicalSex;
  heightCm: number;
  currentWeightKg: number;
  goal: Goal;
  targetWeightKg: number | null;
  activityLevel: ActivityLevel;
  pace: GoalPace | null;
  dietStyle: DietStyle;
  exclusionsNote: string | null;
  /** Ab Schema 4. Fehlt bei älteren Profilen → 'standard'. */
  focus?: GoalFocus | null;
  /** Optional, 3–60 %. Erlaubt Katch-McArdle und Eiweiß pro kg Magermasse. */
  bodyFatPct?: number | null;
  trainingExperience?: TrainingExperience | null;
  /** Krafttrainingseinheiten pro Woche, 0–7. */
  strengthDaysPerWeek?: number | null;
}

export interface NutritionValues {
  kcal: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
}

export interface NutritionPlan {
  bmr: number;
  tdee: number;
  dailyTargetKcal: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  warning: string | null;
  estimatedWeeks: number | null;
}

export interface Food {
  id: string;
  barcode: string | null;
  name: string;
  brand: string | null;
  nutritionPer100g: NutritionValues;
  ingredientsText: string | null;
  allergensTags: string | null;
  source: FoodSource;
}

export interface DiaryEntry {
  id: string;
  localDate: string; // YYYY-MM-DD nach lokaler Uhr, nicht UTC
  meal: Meal;
  foodId: string | null;
  foodNameSnapshot: string;
  portionG: number;
  nutrition: NutritionValues; // Snapshot: alte Tage bleiben unverändert
  confidence: number | null;
  createdAt: string;
}
