import type { Profile, NutritionPlan } from './types';

export const ACTIVITY_FACTORS = {
  sedentary: 1.2, light: 1.375, moderate: 1.55, very_active: 1.725, athlete: 1.9,
} as const;

const ADJUSTMENTS = {
  lose: { gentle: -300, steady: -500, aggressive: -750 },
  gain: { gentle: 200, steady: 300, aggressive: 500 },
} as const;

/**
 * Zieltempo in % Körpergewicht pro Woche für Rekomposition (Abnahme) und Muskelaufbau (Zunahme).
 * Abnahme: 0,5–1 %/Woche schützt Muskelmasse; langsamer ist für Trainierte besser
 * (Helms et al. 2014, JISSN; Garthe et al. 2011, IJSNEM: 0,7 % schlug 1,4 %/Woche).
 * Aufbau: ca. 0,25–0,5 %/Woche (Iraki et al. 2019, Sports).
 */
export const WEEKLY_RATE_PCT = {
  recomp: { gentle: 0.25, steady: 0.5, aggressive: 0.75 },
  muscle: { gentle: 0.25, steady: 0.5, aggressive: 0.75 },
} as const;
const KCAL_PER_KG = 7700;
/** Defizit bei Rekomposition höchstens 20 % des Gesamtumsatzes, damit Training und Regeneration tragbar bleiben. */
const RECOMP_MAX_DEFICIT_SHARE = 0.2;

export function leanMassKg(p: Pick<Profile, 'currentWeightKg' | 'bodyFatPct'>): number | null {
  return p.bodyFatPct == null ? null : p.currentWeightKg * (1 - p.bodyFatPct / 100);
}

/** General population estimate, not a diagnosis or individually prescribed diet. */
export function calculateNutritionPlan(p: Profile): NutritionPlan {
  const invalid = validateProfile(p);
  if (invalid) throw new RangeError(invalid);

  const focus = p.focus ?? 'standard';
  const lean = leanMassKg(p);
  // Mit bekanntem Körperfett ist Katch-McArdle (Magermasse) genauer, sonst Mifflin-St Jeor.
  const bmrRaw = lean !== null
    ? 370 + 21.6 * lean
    : 10 * p.currentWeightKg + 6.25 * p.heightCm - 5 * p.age + (p.biologicalSex === 'male' ? 5 : -161);
  const tdeeRaw = bmrRaw * ACTIVITY_FACTORS[p.activityLevel];
  const rateKcal = (rate: number) => p.currentWeightKg * rate / 100 * KCAL_PER_KG / 7;
  const requestedAdjustment = p.goal === 'maintain' ? 0
    : focus === 'recomp' ? -Math.min(tdeeRaw * RECOMP_MAX_DEFICIT_SHARE, rateKcal(WEEKLY_RATE_PCT.recomp[p.pace!]))
    : focus === 'muscle' ? rateKcal(WEEKLY_RATE_PCT.muscle[p.pace!])
    : ADJUSTMENTS[p.goal][p.pace!];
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
  // Rekomposition im Defizit: 2,3–3,1 g/kg Magermasse (Helms et al. 2014) bzw. ohne Körperfettwert 2,2 g/kg
  // (obere Grenze nach Morton et al. 2018, BJSM). Muskelaufbau: 2,0 g/kg (Mitte von 1,6–2,2).
  const focusProtein = focus === 'recomp' ? (lean !== null ? Math.round(2.6 * lean) : Math.round(2.2 * refWeight))
    : focus === 'muscle' ? Math.round(2.0 * refWeight) : 0;
  const proteinWanted = Math.max(Math.round(proteinRate * refWeight), focusProtein);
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
  const focus = p.focus ?? 'standard';
  if (!['standard', 'recomp', 'muscle'].includes(focus)) return 'Bitte wähle ein Ziel aus.';
  if (focus === 'recomp' && p.goal !== 'lose') return 'Rekomposition bedeutet hier: Gewicht senken bei Muskelaufbau.';
  if (focus === 'muscle' && p.goal !== 'gain') return 'Muskelaufbau ist hier mit einem kleinen Überschuss verbunden.';
  if (p.bodyFatPct != null && (!Number.isFinite(p.bodyFatPct) || p.bodyFatPct < 3 || p.bodyFatPct > 60)) return 'Bitte gib einen Körperfettanteil zwischen 3 und 60 % ein oder lass das Feld leer.';
  if (p.strengthDaysPerWeek != null && (!Number.isInteger(p.strengthDaysPerWeek) || p.strengthDaysPerWeek < 0 || p.strengthDaysPerWeek > 7)) return 'Bitte wähle 0 bis 7 Trainingstage.';
  if (p.trainingExperience != null && !['none', 'beginner', 'intermediate', 'advanced'].includes(p.trainingExperience)) return 'Bitte wähle deine Trainingserfahrung.';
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
