export type BiologicalSex = 'male' | 'female';
export type Goal = 'lose' | 'maintain' | 'gain';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very_active' | 'athlete';
export type GoalPace = 'gentle' | 'steady' | 'aggressive';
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
