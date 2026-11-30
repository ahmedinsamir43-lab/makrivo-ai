import type { Profile, NutritionPlan } from './types';

export const ACTIVITY_FACTORS = {
  sedentary: 1.2, light: 1.375, moderate: 1.55, very_active: 1.725, athlete: 1.9,
} as const;

const ADJUSTMENTS = {
  lose: { gentle: -300, steady: -500, aggressive: -750 },
  gain: { gentle: 200, steady: 300, aggressive: 500 },
} as const;

/** General population estimate, not a diagnosis or individually prescribed diet. */
export function calculateNutritionPlan(p: Profile): NutritionPlan {
  const invalid = validateProfile(p);
  if (invalid) throw new RangeError(invalid);

  const bmrRaw = 10 * p.currentWeightKg + 6.25 * p.heightCm - 5 * p.age + (p.biologicalSex === 'male' ? 5 : -161);
  const tdeeRaw = bmrRaw * ACTIVITY_FACTORS[p.activityLevel];
  const requestedAdjustment = p.goal === 'maintain' ? 0 : ADJUSTMENTS[p.goal][p.pace!];
  const minimum = Math.max(bmrRaw, p.biologicalSex === 'male' ? 1500 : 1200);
  const targetRaw = Math.max(minimum, tdeeRaw + requestedAdjustment);
  const calorieTarget = Math.round(targetRaw);
  const warnings: string[] = [];
  if (targetRaw > tdeeRaw + requestedAdjustment + 0.01) {
    warnings.push(`Die Sicherheitsuntergrenze von ${Math.ceil(minimum)} kcal greift. Dein Ziel wurde entsprechend angehoben.`);
  }

  const bmi = p.currentWeightKg / ((p.heightCm / 100) ** 2);
  const refWeight = bmi > 30 && p.targetWeightKg != null ? p.targetWeightKg : p.currentWeightKg;
  if (bmi > 30 && p.targetWeightKg === null) {
    warnings.push('Bei BMI über 30 wird normalerweise das Zielgewicht für die Eiweißberechnung verwendet. Ohne Zielgewicht wird das aktuelle Gewicht genutzt.');
  }

  const proteinRate = ({ balanced: 1.6, high_protein: 2.2, low_carb: 1.8, keto: 1.6, vegetarian: 1.8, vegan: 2.0 } as const)[p.dietStyle];
  const proteinWanted = Math.round(proteinRate * refWeight);
  let proteinG: number;
  let carbsG: number;
  let fatG: number;

  // Reserve fixed energy fractions for low-carb and conventional plans.
  // If an unusually large weight makes the protein quota impossible, cap it and warn.
  const fixedFraction = p.dietStyle === 'low_carb' ? 0.2 : p.dietStyle === 'high_protein' ? 0.25 :
    ['balanced', 'vegetarian', 'vegan'].includes(p.dietStyle) ? 0.3 : 0;
  if (p.dietStyle === 'low_carb') {
    carbsG = Math.round(calorieTarget * 0.2 / 4);
    proteinG = Math.min(proteinWanted, Math.floor((calorieTarget - carbsG * 4) / 4));
    fatG = Math.max(0, Math.round((calorieTarget - proteinG * 4 - carbsG * 4) / 9));
  } else if (p.dietStyle === 'keto') {
    carbsG = Math.min(30, Math.floor(calorieTarget / 4));
    proteinG = Math.min(proteinWanted, Math.floor((calorieTarget - carbsG * 4) / 4));
    fatG = Math.max(0, Math.round((calorieTarget - proteinG * 4 - carbsG * 4) / 9));
  } else {
    fatG = Math.round(calorieTarget * fixedFraction / 9);
    proteinG = Math.min(proteinWanted, Math.floor((calorieTarget - fatG * 9) / 4));
    carbsG = Math.max(0, Math.round((calorieTarget - proteinG * 4 - fatG * 9) / 4));
  }
  if (proteinG < proteinWanted) warnings.push(`Das rechnerische Eiweißziel von ${proteinWanted} g passt nicht in dein Kalorienbudget. Es wurde auf ${proteinG} g begrenzt.`);

  const effectiveDelta = p.goal === 'lose' ? tdeeRaw - calorieTarget : calorieTarget - tdeeRaw;
  const weeks = p.targetWeightKg !== null && p.goal !== 'maintain' && effectiveDelta > 0.01
    ? Math.abs(p.targetWeightKg - p.currentWeightKg) * 7700 / (effectiveDelta * 7)
    : null;
  return {
    bmr: Math.round(bmrRaw), tdee: Math.round(tdeeRaw), dailyTargetKcal: calorieTarget,
    carbsG, proteinG, fatG,
    warning: warnings.length ? warnings.join('\n') : null,
    estimatedWeeks: weeks === null ? null : Math.round(weeks * 10) / 10,
  };
}

export function validateProfile(p: Profile): string | null {
  if (!p.firstName.trim() || p.firstName.trim().length > 60) return 'Bitte gib einen Vornamen (maximal 60 Zeichen) ein.';
  if (!Number.isInteger(p.age) || p.age < 18 || p.age > 120) return 'Bitte gib ein Alter zwischen 18 und 120 Jahren ein.';
  if (!['male', 'female'].includes(p.biologicalSex)) return 'Bitte wähle eine Berechnungsgrundlage aus.';
  if (!Number.isFinite(p.heightCm) || p.heightCm < 100 || p.heightCm > 250) return 'Bitte gib eine Größe zwischen 100 und 250 cm ein.';
  if (!Number.isFinite(p.currentWeightKg) || p.currentWeightKg < 30 || p.currentWeightKg > 400) return 'Bitte gib ein Gewicht zwischen 30 und 400 kg ein.';
  if (!['lose', 'maintain', 'gain'].includes(p.goal)) return 'Bitte wähle ein Ziel aus.';
  if (p.goal !== 'maintain') {
    if (p.targetWeightKg === null || !Number.isFinite(p.targetWeightKg) || p.targetWeightKg < 30 || p.targetWeightKg > 400) return 'Bitte gib ein Zielgewicht zwischen 30 und 400 kg ein.';
    if (p.goal === 'lose' && p.targetWeightKg >= p.currentWeightKg) return 'Zum Abnehmen muss dein Zielgewicht unter deinem aktuellen Gewicht liegen.';
    if (p.goal === 'gain' && p.targetWeightKg <= p.currentWeightKg) return 'Zum Zunehmen muss dein Zielgewicht über deinem aktuellen Gewicht liegen.';
    if (!['gentle', 'steady', 'aggressive'].includes(p.pace ?? '')) return 'Bitte wähle ein Tempo aus.';
  }
  if (!Object.prototype.hasOwnProperty.call(ACTIVITY_FACTORS, p.activityLevel)) return 'Bitte wähle deine Aktivität aus.';
  if (!['balanced', 'high_protein', 'low_carb', 'keto', 'vegetarian', 'vegan'].includes(p.dietStyle)) return 'Bitte wähle deinen Ernährungsstil aus.';
  if ((p.exclusionsNote ?? '').length > 1000) return 'Die Notiz darf maximal 1000 Zeichen enthalten.';
  return null;
}

export function macroPercentages(plan: NutritionPlan): { carbs: number; protein: number; fat: number } {
  return {
    carbs: Math.round(plan.carbsG * 4 / plan.dailyTargetKcal * 100),
    protein: Math.round(plan.proteinG * 4 / plan.dailyTargetKcal * 100),
    fat: Math.round(plan.fatG * 9 / plan.dailyTargetKcal * 100),
  };
}
