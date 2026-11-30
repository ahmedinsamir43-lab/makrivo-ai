"""SQLite-Schema-Integrationstest, ohne React-Native-Abhängigkeit."""
import pathlib
import re
import sqlite3

root = pathlib.Path(__file__).resolve().parents[1]
content = (root / 'src/db/schema.ts').read_text(encoding='utf-8')
match = re.search(r'export const SCHEMA_V1 = `([\s\S]+?)`;', content)
assert match, 'Schema-SQL nicht gefunden'
schema = match.group(1)

con = sqlite3.connect(':memory:')
con.execute('PRAGMA foreign_keys = ON')
con.executescript(schema)
expected = {'profiles', 'plans', 'foods', 'diary_entries', 'favorites', 'pending_lookups', 'app_settings'}
actual = {row[0] for row in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
assert expected.issubset(actual), expected - actual
con.execute("""INSERT INTO foods (id, barcode, name, kcal_100g, carbs_100g, protein_100g, fat_100g, source)
VALUES ('a', '1234567890123', 'Testessen', 150, 20, 10, 3, 'manual')""")
con.execute("INSERT INTO favorites (food_id) VALUES ('a')")
con.execute("""INSERT INTO diary_entries (id, local_date, meal, food_id, food_name_snapshot, portion_g, kcal, carbs_g, protein_g, fat_g)
VALUES ('e', '2026-11-23', 'lunch', 'a', 'Testessen', 100, 150, 20, 10, 3)""")
con.execute("DELETE FROM foods WHERE id='a'")
assert con.execute('SELECT COUNT(*) FROM favorites').fetchone()[0] == 0
assert con.execute("SELECT food_id, food_name_snapshot FROM diary_entries WHERE id='e'").fetchone() == (None, 'Testessen')
try:
    con.execute("INSERT INTO pending_lookups (barcode, attempts) VALUES ('1234', -1)")
    raise AssertionError('Negative Versuche müssen abgewiesen werden')
except sqlite3.IntegrityError:
    pass
# Phase 3: neue Lebensmittel und ihr erster Tagebucheintrag müssen atomar gespeichert sein.
with con:
    con.execute("""INSERT INTO foods (id, barcode, name, kcal_100g, carbs_100g, protein_100g, fat_100g, source)
        VALUES ('food2', NULL, 'Haferflocken', 360, 60, 12, 7, 'manual')""")
    con.execute("""INSERT INTO diary_entries
        (id, local_date, meal, food_id, food_name_snapshot, portion_g, kcal, carbs_g, protein_g, fat_g)
        VALUES ('entry2', '2026-11-24', 'breakfast', 'food2', 'Haferflocken', 150, 540, 90, 18, 10.5)""")
assert con.execute("SELECT kcal, carbs_g, protein_g, fat_g FROM diary_entries WHERE id='entry2'").fetchone() == (540, 90, 18, 10.5)
assert con.execute("SELECT COUNT(*) FROM foods WHERE name LIKE ?", ('%Hafer%',)).fetchone()[0] == 1
# Fehlschlag darf keinen verwaisten neuen Lebensmittel-Datensatz hinterlassen.
try:
    with con:
        con.execute("""INSERT INTO foods (id, name, kcal_100g, carbs_100g, protein_100g, fat_100g, source)
            VALUES ('badfood', 'Fehlerhaft', 120, 20, 3, 1, 'manual')""")
        con.execute("""INSERT INTO diary_entries
            (id, local_date, meal, food_id, food_name_snapshot, portion_g, kcal, carbs_g, protein_g, fat_g)
            VALUES ('badentry', '2026-11-24', 'invalid_meal', 'badfood', 'Fehlerhaft', 100, 120, 20, 3, 1)""")
except sqlite3.IntegrityError:
    pass
assert con.execute("SELECT COUNT(*) FROM foods WHERE id='badfood'").fetchone()[0] == 0
con.execute("DELETE FROM diary_entries WHERE id='entry2'")
assert con.execute("SELECT COUNT(*) FROM foods WHERE id='food2'").fetchone()[0] == 1
print(f'PASS: {len(expected)} Tabellen, Fremdschlüssel, Snapshots, manuelle Einträge, Rollback, Löschen')

# Historische Empfehlungen ziehen nur vergangene Tage samt optionalen Zutaten.
con.execute("INSERT INTO diary_entries (id, local_date, meal, food_id, food_name_snapshot, portion_g, kcal, carbs_g, protein_g, fat_g) VALUES ('hist1', '2026-11-22', 'dinner', 'food2', 'Haferflocken', 80, 288, 48, 9.6, 5.6)")
con.execute("INSERT INTO diary_entries (id, local_date, meal, food_id, food_name_snapshot, portion_g, kcal, carbs_g, protein_g, fat_g) VALUES ('today', '2026-11-24', 'dinner', 'food2', 'Haferflocken', 80, 288, 48, 9.6, 5.6)")
rows = con.execute("""SELECT d.*, f.ingredients_text, f.allergens_tags
    FROM diary_entries d LEFT JOIN foods f ON d.food_id = f.id
    WHERE d.local_date < ? AND d.local_date >= ?
    ORDER BY d.local_date DESC, d.created_at DESC LIMIT 1200""", ('2026-11-24', '2026-05-28')).fetchall()
assert 'hist1' in [r[0] for r in rows], 'Vortag muss als Historie gelten'
assert 'today' not in [r[0] for r in rows], 'Heutige Einträge dürfen nicht die Historie verfälschen'
con.commit()  # make baseline stable for rollback tests that follow
# Zwei empfohlene Lebensmittel müssen gemeinsam gespeichert oder gemeinsam zurückgerollt werden.
try:
    with con:
        con.execute("INSERT INTO diary_entries (id, local_date, meal, food_id, food_name_snapshot, portion_g, kcal, carbs_g, protein_g, fat_g) VALUES ('rec1', '2026-11-24', 'dinner', 'food2', 'Haferflocken', 80, 288, 48, 9.6, 5.6)")
        con.execute("INSERT INTO diary_entries (id, local_date, meal, food_id, food_name_snapshot, portion_g, kcal, carbs_g, protein_g, fat_g) VALUES ('rec2', '2026-11-24', 'illegal_meal', 'food2', 'Haferflocken', 80, 288, 48, 9.6, 5.6)")
except sqlite3.IntegrityError:
    pass
assert con.execute("SELECT COUNT(*) FROM diary_entries WHERE id IN ('rec1','rec2')").fetchone()[0] == 0
print('PASS: Empfehlungshistorie nach Datum + atomarer Mehrfach-Eintrag')

# Phase 4: Duplicate barcode scans do not create extra queue rows; no diary entry until confirmation.
con.execute("INSERT INTO pending_lookups (barcode) VALUES (?) ON CONFLICT(barcode) DO NOTHING", ('4006381333931',))
con.execute("INSERT INTO pending_lookups (barcode) VALUES (?) ON CONFLICT(barcode) DO NOTHING", ('4006381333931',))
assert con.execute("SELECT COUNT(*) FROM pending_lookups WHERE barcode = '4006381333931'").fetchone()[0] == 1
con.execute("UPDATE pending_lookups SET attempts = attempts+1, last_error = ? WHERE barcode = ?", ('offline', '4006381333931'))
assert con.execute("SELECT attempts FROM pending_lookups WHERE barcode = '4006381333931'").fetchone()[0] == 1
before = con.execute("SELECT COUNT(*) FROM diary_entries").fetchone()[0]
with con:
    con.execute("""INSERT INTO foods (id, barcode, name, kcal_100g, carbs_100g, protein_100g, fat_100g, source)
                   VALUES ('off_4006381333931','4006381333931','Skyr',64,4,11,0.2,'off')""")
    con.execute("DELETE FROM pending_lookups WHERE barcode = ?", ('4006381333931',))
assert con.execute("SELECT COUNT(*) FROM diary_entries").fetchone()[0] == before
assert con.execute("SELECT COUNT(*) FROM pending_lookups").fetchone()[0] == 0
assert con.execute("SELECT kcal_100g, protein_100g FROM foods WHERE barcode = '4006381333931'").fetchone() == (64, 11)
print('PASS: Barcode-Queue, Deduplizierung, lokales Cache ohne stillen Tagebucheintrag')
# Ein manuell korrigiertes lokal bekanntes Barcodeprodukt erhält weiterhin genau einen Katalogeintrag.
con.execute("UPDATE foods SET kcal_100g = 66, protein_100g = 12, source = 'manual' WHERE id = ?", ('off_4006381333931',))
assert con.execute("SELECT COUNT(*), kcal_100g, source FROM foods WHERE barcode='4006381333931'").fetchone() == (1,66,'manual')
# Bestehende Tagebuch-Snapshots bleiben dabei unverändert.
assert con.execute("SELECT kcal, food_name_snapshot FROM diary_entries WHERE id='e'").fetchone() == (150,'Testessen')
print('PASS: Barcode-Korrekturen ohne Dubletten oder Änderung historischer Tagesdaten')


# Phase 6 – migration V1 -> V2, retaining all old entries and table structure.
second = re.search(r'export const SCHEMA_V2 = `([\s\S]+?)`;', content)
assert second, 'Schema V2 nicht gefunden'
v2 = second.group(1)
assert 'weight_logs' not in actual, 'Weight table must be an additive V2 migration'
con.executescript(v2)
assert con.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='weight_logs'").fetchone() is not None
assert con.execute("SELECT food_name_snapshot FROM diary_entries WHERE id='hist1'").fetchone()[0] == 'Haferflocken'
# Upsert one measurement per calendar date, old entries preserved.
con.execute("INSERT INTO weight_logs (local_date, weight_kg) VALUES ('2026-11-22', 94.5)")
con.execute("INSERT INTO weight_logs (local_date, weight_kg) VALUES ('2026-11-22', 93.9) ON CONFLICT(local_date) DO UPDATE SET weight_kg=excluded.weight_kg")
assert con.execute('SELECT COUNT(*), weight_kg FROM weight_logs').fetchone() == (1, 93.9)
try:
    con.execute("INSERT INTO weight_logs (local_date, weight_kg) VALUES ('2026-11-24', -2)")
    raise AssertionError('Ungültiges Gewicht muss abgewiesen werden')
except sqlite3.IntegrityError:
    pass
# Editing one historic snapshot should not modify food catalog or other entries.
other_kcal = con.execute("SELECT kcal FROM diary_entries WHERE id='today'").fetchone()[0]
food_kcal = con.execute("SELECT kcal_100g FROM foods WHERE id='food2'").fetchone()[0]
with con:
    con.execute("UPDATE diary_entries SET meal = 'breakfast', portion_g = 100, kcal = 300, protein_g = 13 WHERE id = 'hist1'")
assert con.execute("SELECT meal, kcal, protein_g FROM diary_entries WHERE id='hist1'").fetchone() == ('breakfast', 300, 13)
assert con.execute("SELECT kcal FROM diary_entries WHERE id='today'").fetchone()[0] == other_kcal
assert con.execute("SELECT kcal_100g FROM foods WHERE id='food2'").fetchone()[0] == food_kcal
print('PASS: additive V2 migration, weight upsert, edit preserves other diary/catalog data')

# Verify the actual V1 -> V2 baseline SQL runs against SQLite without duplicating weight history.
upgrade = sqlite3.connect(':memory:')
upgrade.executescript(schema)
upgrade.execute("""INSERT INTO profiles (id, first_name, age, biological_sex, height_cm, weight_kg, goal, activity_level, diet_style)
VALUES (1, 'Test', 30, 'male', 185, 93, 'maintain', 'light', 'balanced')""")
upgrade.executescript(v2)
upgrade.execute("""INSERT INTO weight_logs (local_date, weight_kg)
    SELECT ?, weight_kg FROM profiles WHERE id = 1 ON CONFLICT(local_date) DO NOTHING""", ('2026-11-24',))
upgrade.execute("""INSERT INTO weight_logs (local_date, weight_kg)
    SELECT ?, weight_kg FROM profiles WHERE id = 1 ON CONFLICT(local_date) DO NOTHING""", ('2026-11-24',))
assert upgrade.execute('SELECT COUNT(*), weight_kg FROM weight_logs').fetchone() == (1, 93)
print('PASS: Bestandsprofil bei V1->V2-Upgrade als Ausgangsgewicht gespeichert')
