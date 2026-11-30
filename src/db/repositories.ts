import type { SQLiteDatabase } from 'expo-sqlite';
import type { DiaryEntry, Food, NutritionValues, Profile, NutritionPlan } from '../domain/types';
import type { HistoricalObservation, SuggestedItem } from '../domain/recommendations';
import { scaleNutrition } from '../domain/nutrition.ts';
import { normalizeBarcode } from '../domain/barcodes.ts';
import { isDateKey } from '../domain/history.ts';
import { localDateKey } from '../domain/nutrition.ts';

export async function getProfile(db: SQLiteDatabase): Promise<Profile | null> {
  const x = await db.getFirstAsync<any>('SELECT * FROM profiles WHERE id = 1');
  if (!x) return null;
  return {
    id: 1, firstName: x.first_name, age: x.age, biologicalSex: x.biological_sex,
    heightCm: x.height_cm, currentWeightKg: x.weight_kg, goal: x.goal,
    targetWeightKg: x.target_weight_kg, activityLevel: x.activity_level,
    pace: x.pace, dietStyle: x.diet_style, exclusionsNote: x.exclusions_note,
    focus: x.focus ?? 'standard', bodyFatPct: x.body_fat_pct ?? null,
    trainingExperience: x.training_experience ?? null, strengthDaysPerWeek: x.strength_days ?? null,
  };
}

export async function saveProfile(db: Pick<SQLiteDatabase, 'runAsync'>, p: Profile): Promise<void> {
  await db.runAsync(`INSERT INTO profiles
    (id, first_name, age, biological_sex, height_cm, weight_kg, goal, target_weight_kg, activity_level, pace, diet_style, exclusions_note,
     focus, body_fat_pct, training_experience, strength_days)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET first_name=excluded.first_name, age=excluded.age,
    biological_sex=excluded.biological_sex, height_cm=excluded.height_cm, weight_kg=excluded.weight_kg,
    goal=excluded.goal, target_weight_kg=excluded.target_weight_kg,
    activity_level=excluded.activity_level, pace=excluded.pace, diet_style=excluded.diet_style,
    exclusions_note=excluded.exclusions_note, focus=excluded.focus, body_fat_pct=excluded.body_fat_pct,
    training_experience=excluded.training_experience, strength_days=excluded.strength_days, updated_at=datetime('now')`,
    p.firstName, p.age, p.biologicalSex, p.heightCm, p.currentWeightKg, p.goal,
    p.targetWeightKg, p.activityLevel, p.pace, p.dietStyle, p.exclusionsNote,
    p.focus ?? 'standard', p.bodyFatPct ?? null, p.trainingExperience ?? null, p.strengthDaysPerWeek ?? null);
}

export async function getPlan(db: SQLiteDatabase): Promise<NutritionPlan | null> {
  const x = await db.getFirstAsync<any>('SELECT * FROM plans WHERE id = 1');
  if (!x) return null;
  return { bmr: x.bmr, tdee: x.tdee, dailyTargetKcal: x.calorie_target,
    carbsG: x.carbs_g, proteinG: x.protein_g, fatG: x.fat_g,
    warning: x.warning, estimatedWeeks: x.estimated_weeks };
}

export async function savePlan(db: Pick<SQLiteDatabase, 'runAsync'>, p: NutritionPlan): Promise<void> {
  await db.runAsync(`INSERT INTO plans
    (id, bmr, tdee, calorie_target, carbs_g, protein_g, fat_g, warning, estimated_weeks)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET bmr=excluded.bmr, tdee=excluded.tdee,
    calorie_target=excluded.calorie_target, carbs_g=excluded.carbs_g,
    protein_g=excluded.protein_g, fat_g=excluded.fat_g, warning=excluded.warning,
    estimated_weeks=excluded.estimated_weeks, updated_at=datetime('now')`,
    p.bmr, p.tdee, p.dailyTargetKcal, p.carbsG, p.proteinG, p.fatG, p.warning, p.estimatedWeeks);
}

export async function saveFood(db: Pick<SQLiteDatabase, 'runAsync'>, f: Food): Promise<void> {
  await db.runAsync(`INSERT INTO foods
    (id, barcode, name, brand, kcal_100g, carbs_100g, protein_100g, fat_100g, ingredients_text, allergens_tags, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET barcode=excluded.barcode, name=excluded.name,
    brand=excluded.brand, kcal_100g=excluded.kcal_100g, carbs_100g=excluded.carbs_100g,
    protein_100g=excluded.protein_100g, fat_100g=excluded.fat_100g,
    ingredients_text=excluded.ingredients_text, allergens_tags=excluded.allergens_tags,
    source=excluded.source, updated_at=datetime('now')`,
    f.id, f.barcode, f.name, f.brand, f.nutritionPer100g.kcal,
    f.nutritionPer100g.carbsG, f.nutritionPer100g.proteinG, f.nutritionPer100g.fatG,
    f.ingredientsText, f.allergensTags, f.source);
}

export async function queueBarcode(db: SQLiteDatabase, barcode: string): Promise<void> {
  if (normalizeBarcode(barcode) !== barcode) throw new Error('Ungültiger Barcode.');
  await db.runAsync('INSERT INTO pending_lookups (barcode) VALUES (?) ON CONFLICT(barcode) DO NOTHING', barcode);
}

export async function addDiaryEntry(db: Pick<SQLiteDatabase, 'runAsync'>, entry: DiaryEntry): Promise<void> {
  await db.runAsync(`INSERT INTO diary_entries
    (id, local_date, meal, food_id, food_name_snapshot, portion_g, kcal, carbs_g, protein_g, fat_g, confidence, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    entry.id, entry.localDate, entry.meal, entry.foodId, entry.foodNameSnapshot,
    entry.portionG, entry.nutrition.kcal, entry.nutrition.carbsG,
    entry.nutrition.proteinG, entry.nutrition.fatG, entry.confidence, entry.createdAt);
}

export async function listEntries(db: SQLiteDatabase, localDate: string): Promise<DiaryEntry[]> {
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM diary_entries WHERE local_date = ? ORDER BY created_at DESC', localDate);
  return rows.map(rowToDiaryEntry);
}

/** Nutze diese Funktion nach Portionseingabe, aber speichere erst nach Nutzerbestätigung. */
export function prepareEntryNutrition(food: Food, portionG: number): NutritionValues {
  return scaleNutrition(food.nutritionPer100g, portionG);
}

/** Profil und Plan werden atomar gespeichert, damit kein veralteter Plan entsteht. */
export async function saveProfileAndPlan(db: SQLiteDatabase, profile: Profile, plan: NutritionPlan): Promise<void> {
  await db.withExclusiveTransactionAsync(async (tx) => {
    const previous = await tx.getFirstAsync<{ weight_kg: number }>('SELECT weight_kg FROM profiles WHERE id = 1');
    await saveProfile(tx, profile);
    await savePlan(tx, plan);
    // Startgewicht / explizite Profil-Gewichtsänderung im Verlauf festhalten.
    if (!previous || Math.abs(previous.weight_kg - profile.currentWeightKg) > 0.0001) {
      await tx.runAsync(`INSERT INTO weight_logs (local_date, weight_kg) VALUES (?, ?)
        ON CONFLICT(local_date) DO UPDATE SET weight_kg=excluded.weight_kg, recorded_at=datetime('now')`,
        localDateKey(new Date()), profile.currentWeightKg);
    }
  });
}

function rowToFood(x: any): Food {
  return {
    id: x.id, barcode: x.barcode, name: x.name, brand: x.brand,
    nutritionPer100g: { kcal: x.kcal_100g, carbsG: x.carbs_100g, proteinG: x.protein_100g, fatG: x.fat_100g },
    ingredientsText: x.ingredients_text, allergensTags: x.allergens_tags, source: x.source,
  };
}

/** Bereits erfasste Lebensmittel, lokal und ohne Netzwerk. */
export async function searchLocalFoods(db: SQLiteDatabase, query: string): Promise<Food[]> {
  const trimmed = query.trim();
  const rows = trimmed.length === 0
    ? await db.getAllAsync<any>(`SELECT f.* FROM foods f LEFT JOIN favorites fav ON fav.food_id = f.id
        ORDER BY (fav.food_id IS NULL) ASC, f.updated_at DESC, f.name LIMIT 25`)
    : await db.getAllAsync<any>(`SELECT f.* FROM foods f LEFT JOIN favorites fav ON fav.food_id = f.id
        WHERE f.name LIKE ? OR f.brand LIKE ? ORDER BY (fav.food_id IS NULL) ASC, f.name LIMIT 25`, `%${trimmed}%`, `%${trimmed}%`);
  return rows.map(rowToFood);
}

export async function getFoodById(db: SQLiteDatabase, id: string): Promise<Food | null> {
  const x = await db.getFirstAsync<any>('SELECT * FROM foods WHERE id = ?', id);
  return x ? rowToFood(x) : null;
}

/** Ein neues, manuell eingegebenes Lebensmittel und sein erster Eintrag sind atomar. */
export async function saveFoodAndDiaryEntry(db: SQLiteDatabase, food: Food | null, entry: DiaryEntry): Promise<void> {
  await db.withExclusiveTransactionAsync(async (tx) => {
    if (food) await saveFood(tx, food);
    await addDiaryEntry(tx, entry);
    if (food?.barcode) await tx.runAsync('DELETE FROM pending_lookups WHERE barcode = ?', food.barcode);
  });
}

export async function deleteDiaryEntry(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('DELETE FROM diary_entries WHERE id = ?', id);
}

/** Historical diary snapshots: only previous days, bounded for offline recommendation speed. */
export async function listHistoricalEntries(db: SQLiteDatabase, today: string, since: string): Promise<HistoricalObservation[]> {
  const rows = await db.getAllAsync<any>(`SELECT d.*, f.ingredients_text, f.allergens_tags
    FROM diary_entries d LEFT JOIN foods f ON d.food_id = f.id
    WHERE d.local_date < ? AND d.local_date >= ?
    ORDER BY d.local_date DESC, d.created_at DESC LIMIT 1200`, today, since);
  return rows.map(x => ({
    id: x.id, localDate: x.local_date, meal: x.meal, foodId: x.food_id,
    foodNameSnapshot: x.food_name_snapshot, portionG: x.portion_g,
    nutrition: { kcal: x.kcal, carbsG: x.carbs_g, proteinG: x.protein_g, fatG: x.fat_g },
    confidence: x.confidence, createdAt: x.created_at,
    ingredientsText: x.ingredients_text, allergensTags: x.allergens_tags,
  }));
}

/** Suggested entries remain a preview until the user confirms the whole set. */
export async function saveSuggestedItems(db: SQLiteDatabase, items: readonly SuggestedItem[], meal: DiaryEntry['meal'], date: string): Promise<void> {
  if (!items.length || items.length > 2) throw new RangeError('Ungültiger Vorschlag.');
  const now = new Date().toISOString();
  await db.withExclusiveTransactionAsync(async tx => {
    for (const item of items) {
      if (!Number.isFinite(item.portionG) || item.portionG <= 0) throw new RangeError('Ungültige Portion.');
      const id = `suggested_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
      await addDiaryEntry(tx, {
        id, localDate: date, meal, foodId: item.foodId,
        foodNameSnapshot: item.name, portionG: item.portionG, nutrition: item.nutrition,
        confidence: item.confidence, createdAt: now,
      });
    }
  });
}


export interface PendingBarcode {
  barcode: string;
  scannedAt: string;
  attempts: number;
  lastError: string | null;
}

export async function getFoodByBarcode(db: SQLiteDatabase, barcode: string): Promise<Food | null> {
  const x = await db.getFirstAsync<any>('SELECT * FROM foods WHERE barcode = ?', barcode);
  return x ? rowToFood(x) : null;
}

export async function listPendingBarcodes(db: SQLiteDatabase, limit = 20): Promise<PendingBarcode[]> {
  const rows = await db.getAllAsync<any>(
    'SELECT barcode, scanned_at, attempts, last_error FROM pending_lookups ORDER BY attempts ASC, scanned_at ASC LIMIT ?', limit);
  return rows.map(x => ({ barcode: x.barcode, scannedAt: x.scanned_at, attempts: x.attempts, lastError: x.last_error }));
}

export async function recordPendingError(db: SQLiteDatabase, barcode: string, message: string): Promise<void> {
  await db.runAsync(`UPDATE pending_lookups SET attempts = attempts + 1, last_error = ? WHERE barcode = ?`,
    message.slice(0, 250), barcode);
}

export async function removePendingBarcode(db: SQLiteDatabase, barcode: string): Promise<void> {
  await db.runAsync('DELETE FROM pending_lookups WHERE barcode = ?', barcode);
}

/** Produkt darf vor dem Eintragen im lokalen Katalog landen, NICHT im Tagebuch. */
export async function cachePendingProduct(db: SQLiteDatabase, food: Food): Promise<void> {
  if (!food.barcode || food.source !== 'off') throw new Error('Nur Open-Food-Facts-Barcodes dürfen vorgemerkt werden.');
  await db.withExclusiveTransactionAsync(async tx => {
    await saveFood(tx, food);
    await tx.runAsync('DELETE FROM pending_lookups WHERE barcode = ?', food.barcode!);
  });
}

/** Only confirmed photo suggestions are stored, atomically, including reusable food records. */
export async function saveVisionItems(db: SQLiteDatabase, pairs: readonly { food: Food; entry: DiaryEntry }[]): Promise<void> {
  if (!pairs.length || pairs.length > 12) throw new RangeError('Ungültige Anzahl von KI-Lebensmitteln.');
  await db.withExclusiveTransactionAsync(async tx => {
    for (const { food, entry } of pairs) {
      if (food.source !== 'vision' || entry.foodId !== food.id || entry.confidence === null) {
        throw new Error('Ungültiger KI-Eintrag.');
      }
      await saveFood(tx, food);
      await addDiaryEntry(tx, entry);
    }
  });
}


/** Phase 6: Reading a historical period never changes its nutrition snapshots. */
export async function listEntriesBetween(db: SQLiteDatabase, from: string, to: string): Promise<DiaryEntry[]> {
  if (!isDateKey(from) || !isDateKey(to) || from > to) throw new RangeError('Ungültiger Datumsbereich.');
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM diary_entries WHERE local_date BETWEEN ? AND ? ORDER BY local_date ASC, created_at DESC', from, to);
  return rows.map(rowToDiaryEntry);
}

function rowToDiaryEntry(x: any): DiaryEntry {
  return {
    id: x.id, localDate: x.local_date, meal: x.meal, foodId: x.food_id,
    foodNameSnapshot: x.food_name_snapshot, portionG: x.portion_g,
    nutrition: { kcal: x.kcal, carbsG: x.carbs_g, proteinG: x.protein_g, fatG: x.fat_g },
    confidence: x.confidence, createdAt: x.created_at,
  };
}

export async function getDiaryEntry(db: SQLiteDatabase, id: string): Promise<DiaryEntry | null> {
  const row = await db.getFirstAsync<any>('SELECT * FROM diary_entries WHERE id = ?', id);
  return row ? rowToDiaryEntry(row) : null;
}

/** Modify the one selected snapshot, never the reference food or other days. */
export async function updateDiaryEntry(db: SQLiteDatabase, entry: DiaryEntry): Promise<void> {
  if (!isDateKey(entry.localDate) || !entry.foodNameSnapshot.trim() ||
      !['breakfast', 'lunch', 'dinner', 'snacks'].includes(entry.meal) ||
      !Number.isFinite(entry.portionG) || entry.portionG <= 0 || entry.portionG > 5000 ||
      Object.values(entry.nutrition).some(v => !Number.isFinite(v) || v < 0)) {
    throw new RangeError('Der Tagebucheintrag enthält ungültige Werte.');
  }
  const result = await db.runAsync(`UPDATE diary_entries SET meal = ?, food_name_snapshot = ?, portion_g = ?,
    kcal = ?, carbs_g = ?, protein_g = ?, fat_g = ? WHERE id = ?`,
    entry.meal, entry.foodNameSnapshot.trim(), entry.portionG,
    entry.nutrition.kcal, entry.nutrition.carbsG, entry.nutrition.proteinG, entry.nutrition.fatG, entry.id);
  if (result.changes === 0) throw new Error('Dieser Eintrag wurde nicht gefunden.');
}

export interface WeightLog { localDate: string; weightKg: number }
export async function saveWeightLog(db: SQLiteDatabase, localDate: string, weightKg: number): Promise<void> {
  if (!isDateKey(localDate) || localDate > localDateKey(new Date())) throw new RangeError('Bitte wähle ein gültiges Datum bis heute.');
  if (!Number.isFinite(weightKg) || weightKg < 30 || weightKg > 400) throw new RangeError('Bitte gib ein Gewicht zwischen 30 und 400 kg ein.');
  await db.runAsync(`INSERT INTO weight_logs (local_date, weight_kg) VALUES (?, ?)
    ON CONFLICT(local_date) DO UPDATE SET weight_kg=excluded.weight_kg, recorded_at=datetime('now')`, localDate, weightKg);
}
export async function listWeightLogs(db: SQLiteDatabase, from: string, to: string): Promise<WeightLog[]> {
  if (!isDateKey(from) || !isDateKey(to) || from > to) throw new RangeError('Ungültiger Datumsbereich.');
  const rows = await db.getAllAsync<{ local_date: string; weight_kg: number }>(
    'SELECT local_date, weight_kg FROM weight_logs WHERE local_date BETWEEN ? AND ? ORDER BY local_date ASC', from, to);
  return rows.map(x => ({ localDate: x.local_date, weightKg: x.weight_kg }));
}
export async function deleteWeightLog(db: SQLiteDatabase, date: string): Promise<void> {
  if (!isDateKey(date)) throw new RangeError('Ungültiges Datum.');
  await db.runAsync('DELETE FROM weight_logs WHERE local_date = ?', date);
}

/** Favorites only refer to locally persisted foods. */
export async function listFavoriteIds(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ food_id: string }>('SELECT food_id FROM favorites ORDER BY created_at DESC');
  return rows.map(row => row.food_id);
}
export async function setFavorite(db: SQLiteDatabase, foodId: string, favorite: boolean): Promise<void> {
  if (!foodId.trim()) throw new RangeError('Lebensmittel fehlt.');
  if (favorite) {
    await db.runAsync('INSERT INTO favorites (food_id) VALUES (?) ON CONFLICT(food_id) DO NOTHING', foodId);
  } else {
    await db.runAsync('DELETE FROM favorites WHERE food_id = ?', foodId);
  }
}

/** Einfache Schlüssel/Wert-Einstellungen (z. B. Datum der letzten Zielanpassung). */
export async function getSetting(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', key);
  return row?.value ?? null;
}
export async function setSetting(db: Pick<SQLiteDatabase, 'runAsync'>, key: string, value: string): Promise<void> {
  await db.runAsync(`INSERT INTO app_settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value`, key, value);
}

export const ADAPTIVE_APPLIED_KEY = 'adaptive_applied_at';
/** Neuen Plan und Anpassungsdatum gemeinsam speichern (alles oder nichts). */
export async function applyAdaptivePlan(db: SQLiteDatabase, plan: NutritionPlan, localDate: string): Promise<void> {
  await db.withExclusiveTransactionAsync(async tx => {
    await savePlan(tx, plan);
    await setSetting(tx, ADAPTIVE_APPLIED_KEY, localDate);
  });
}
