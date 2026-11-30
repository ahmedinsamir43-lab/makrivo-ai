/** Versionierte, statische SQL-Migration. Niemals Benutzereingaben in SQL-Strings einbauen. */
export const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS profiles (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  first_name TEXT NOT NULL CHECK (length(trim(first_name)) > 0),
  age INTEGER NOT NULL CHECK (age BETWEEN 13 AND 120),
  biological_sex TEXT NOT NULL CHECK (biological_sex IN ('male','female')),
  height_cm REAL NOT NULL CHECK (height_cm > 0),
  weight_kg REAL NOT NULL CHECK (weight_kg > 0),
  goal TEXT NOT NULL CHECK (goal IN ('lose','maintain','gain')),
  target_weight_kg REAL CHECK (target_weight_kg > 0),
  activity_level TEXT NOT NULL CHECK (activity_level IN ('sedentary','light','moderate','very_active','athlete')),
  pace TEXT CHECK (pace IN ('gentle','steady','aggressive')),
  diet_style TEXT NOT NULL CHECK (diet_style IN ('balanced','high_protein','low_carb','keto','vegetarian','vegan')),
  exclusions_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  bmr REAL NOT NULL CHECK (bmr >= 0),
  tdee REAL NOT NULL CHECK (tdee >= 0),
  calorie_target INTEGER NOT NULL CHECK (calorie_target > 0),
  carbs_g INTEGER NOT NULL CHECK (carbs_g >= 0),
  protein_g INTEGER NOT NULL CHECK (protein_g >= 0),
  fat_g INTEGER NOT NULL CHECK (fat_g >= 0),
  warning TEXT,
  estimated_weeks REAL CHECK (estimated_weeks >= 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS foods (
  id TEXT PRIMARY KEY,
  barcode TEXT UNIQUE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  brand TEXT,
  kcal_100g REAL NOT NULL CHECK (kcal_100g >= 0),
  carbs_100g REAL NOT NULL CHECK (carbs_100g >= 0),
  protein_100g REAL NOT NULL CHECK (protein_100g >= 0),
  fat_100g REAL NOT NULL CHECK (fat_100g >= 0),
  ingredients_text TEXT,
  allergens_tags TEXT,
  source TEXT NOT NULL CHECK (source IN ('off','manual','vision')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS diary_entries (
  id TEXT PRIMARY KEY,
  local_date TEXT NOT NULL CHECK (length(local_date) = 10),
  meal TEXT NOT NULL CHECK (meal IN ('breakfast','lunch','dinner','snacks')),
  food_id TEXT REFERENCES foods(id) ON DELETE SET NULL,
  food_name_snapshot TEXT NOT NULL,
  portion_g REAL NOT NULL CHECK (portion_g > 0),
  kcal REAL NOT NULL CHECK (kcal >= 0),
  carbs_g REAL NOT NULL CHECK (carbs_g >= 0),
  protein_g REAL NOT NULL CHECK (protein_g >= 0),
  fat_g REAL NOT NULL CHECK (fat_g >= 0),
  confidence REAL CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_entries_date_meal ON diary_entries(local_date, meal, created_at);

CREATE TABLE IF NOT EXISTS favorites (
  food_id TEXT PRIMARY KEY REFERENCES foods(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS pending_lookups (
  barcode TEXT PRIMARY KEY,
  scanned_at TEXT NOT NULL DEFAULT (datetime('now')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

/** Phase 6: Gewichtstagebuch. Bestehende Tabellen/Snapshots bleiben unangetastet. */
export const SCHEMA_V2 = `
CREATE TABLE IF NOT EXISTS weight_logs (
  local_date TEXT PRIMARY KEY NOT NULL CHECK (length(local_date) = 10),
  weight_kg REAL NOT NULL CHECK (weight_kg BETWEEN 30 AND 400),
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_weight_logs_date ON weight_logs(local_date DESC);
`;

/**
 * Version 3: Lebensmittel aus dem Bundeslebensmittelschlüssel (source = 'bls').
 * SQLite kann CHECK-Bedingungen nicht ändern, daher Neuaufbau nach der offiziellen 12-Schritte-Methode.
 * Muss mit PRAGMA foreign_keys = OFF laufen, sonst würde DROP TABLE Favoriten löschen und Tagebuch-Verweise leeren.
 */
export const SCHEMA_V3 = `
CREATE TABLE foods_v3 (
  id TEXT PRIMARY KEY,
  barcode TEXT UNIQUE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  brand TEXT,
  kcal_100g REAL NOT NULL CHECK (kcal_100g >= 0),
  carbs_100g REAL NOT NULL CHECK (carbs_100g >= 0),
  protein_100g REAL NOT NULL CHECK (protein_100g >= 0),
  fat_100g REAL NOT NULL CHECK (fat_100g >= 0),
  ingredients_text TEXT,
  allergens_tags TEXT,
  source TEXT NOT NULL CHECK (source IN ('off','manual','vision','bls')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO foods_v3 (id, barcode, name, brand, kcal_100g, carbs_100g, protein_100g, fat_100g, ingredients_text, allergens_tags, source, updated_at)
  SELECT id, barcode, name, brand, kcal_100g, carbs_100g, protein_100g, fat_100g, ingredients_text, allergens_tags, source, updated_at FROM foods;
DROP TABLE foods;
ALTER TABLE foods_v3 RENAME TO foods;
`;

/**
 * Version 4: präziseres Ziel (Rekomposition/Muskelaufbau) und Trainingsangaben.
 * Nur neue, optionale Spalten – kein Tabellenneubau nötig, bestehende Profile behalten 'standard'.
 */
export const SCHEMA_V4 = `
ALTER TABLE profiles ADD COLUMN focus TEXT NOT NULL DEFAULT 'standard' CHECK (focus IN ('standard','recomp','muscle'));
ALTER TABLE profiles ADD COLUMN body_fat_pct REAL CHECK (body_fat_pct IS NULL OR (body_fat_pct >= 3 AND body_fat_pct <= 60));
ALTER TABLE profiles ADD COLUMN training_experience TEXT CHECK (training_experience IS NULL OR training_experience IN ('none','beginner','intermediate','advanced'));
ALTER TABLE profiles ADD COLUMN strength_days INTEGER CHECK (strength_days IS NULL OR (strength_days >= 0 AND strength_days <= 7));
`;
