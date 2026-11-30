import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { initializeDatabase } from '../src/db/init.ts';
import { SCHEMA_V1, SCHEMA_V2, SCHEMA_V3 } from '../src/db/schema.ts';

function mockDb(version) {
  const calls=[];
  const transaction = {
    execAsync: async query => calls.push(['tx.exec',query]),
    runAsync: async (query,...args) => calls.push(['tx.run',query,...args]),
    getAllAsync: async query => { calls.push(['tx.all',query]); return []; },
  };
  const db={
    execAsync: async q => calls.push(['exec',q]),
    getFirstAsync: async () => ({user_version:version}),
    withExclusiveTransactionAsync: async cb => cb(transaction),
  };
  return {db,calls};
}

/** Echte SQLite-Datenbank (node:sqlite) mit der expo-sqlite-Schnittstelle, die initializeDatabase nutzt. */
function realDb() {
  const raw = new DatabaseSync(':memory:');
  const api = {
    execAsync: async q => { raw.exec(q); },
    runAsync: async (q, ...args) => raw.prepare(q).run(...args),
    getFirstAsync: async (q, ...args) => raw.prepare(q).get(...args) ?? null,
    getAllAsync: async (q, ...args) => raw.prepare(q).all(...args),
  };
  api.withExclusiveTransactionAsync = async cb => {
    raw.exec('BEGIN EXCLUSIVE');
    try { await cb(api); raw.exec('COMMIT'); } catch (e) { raw.exec('ROLLBACK'); throw e; }
  };
  return { raw, db: api };
}

test('new database applies V1–V4 in one transaction', async () => {
  const {db,calls}=mockDb(0);
  await initializeDatabase(db);
  assert.equal(calls.filter(x=>x[0]==='tx.exec').length, 5);
  assert.ok(calls.some(x=>x[1].includes('CREATE TABLE IF NOT EXISTS weight_logs')));
  assert.ok(calls.some(x=>x[1].includes("'bls'")));
  assert.ok(calls.some(x=>x[1].includes('user_version = 4')));
});
test('existing V1 database adds weight table, seeds original profile and rebuilds foods', async()=>{
  const {db,calls}=mockDb(1);
  await initializeDatabase(db);
  assert.equal(calls.filter(x=>x[0]==='tx.exec').length, 4);
  assert.ok(!calls.some(x=>x[1].includes('CREATE TABLE IF NOT EXISTS profiles')));
  assert.ok(calls.some(x=>x[0]==='tx.run' && x[1].includes('FROM profiles')));
});
test('foods rebuild runs with foreign keys off and always switches them back on', async()=>{
  const {db,calls}=mockDb(2);
  await initializeDatabase(db);
  const outer = calls.filter(x=>x[0]==='exec').map(x=>x[1]);
  assert.deepEqual(outer.slice(1), ['PRAGMA foreign_keys = OFF;', 'PRAGMA foreign_keys = ON;']);
  assert.ok(calls.some(x=>x[0]==='tx.all' && x[1].includes('foreign_key_check')));
});
test('V3 database only adds profile columns without touching foreign keys', async()=>{
  const {db,calls}=mockDb(3);
  await initializeDatabase(db);
  assert.equal(calls.filter(x=>x[0]==='tx.exec').length, 2);
  assert.ok(!calls.some(x=>x[1]==='PRAGMA foreign_keys = OFF;'));
});
test('V4 database needs no migration; newer database is blocked', async()=>{
  const stable=mockDb(4);
  await initializeDatabase(stable.db);
  assert.equal(stable.calls.filter(x=>x[0]==='tx.exec').length, 0);
  const future=mockDb(5);
  await assert.rejects(()=>initializeDatabase(future.db), /neueren App-Version/);
});

test('real SQLite: V2 → V3 keeps foods, favorites and diary links and accepts BLS foods', async()=>{
  const { raw, db } = realDb();
  raw.exec('PRAGMA foreign_keys = ON;');
  raw.exec(SCHEMA_V1); raw.exec(SCHEMA_V2); raw.exec('PRAGMA user_version = 2;');
  raw.exec(`INSERT INTO foods (id, barcode, name, kcal_100g, carbs_100g, protein_100g, fat_100g, source)
    VALUES ('f1', '4000000000001', 'Quark', 67, 4, 12, 0.2, 'off')`);
  raw.exec("INSERT INTO favorites (food_id) VALUES ('f1')");
  raw.exec(`INSERT INTO diary_entries (id, local_date, meal, food_id, food_name_snapshot, portion_g, kcal, carbs_g, protein_g, fat_g)
    VALUES ('e1', '2026-11-29', 'breakfast', 'f1', 'Quark', 250, 167.5, 10, 30, 0.5)`);
  assert.throws(() => raw.exec(`INSERT INTO foods (id, name, kcal_100g, carbs_100g, protein_100g, fat_100g, source)
    VALUES ('bls_x', 'Apfel roh', 54, 12, 0.3, 0.1, 'bls')`), /CHECK/);

  await initializeDatabase(db);

  assert.equal(raw.prepare('PRAGMA user_version').get().user_version, 4);
  assert.equal(raw.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.equal(raw.prepare("SELECT barcode FROM foods WHERE id = 'f1'").get().barcode, '4000000000001');
  assert.equal(raw.prepare('SELECT COUNT(*) n FROM favorites').get().n, 1);
  assert.equal(raw.prepare("SELECT food_id FROM diary_entries WHERE id = 'e1'").get().food_id, 'f1');
  raw.exec(`INSERT INTO foods (id, name, kcal_100g, carbs_100g, protein_100g, fat_100g, source)
    VALUES ('bls_F110100', 'Apfel roh', 54, 12, 0.3, 0.1, 'bls')`);
  assert.throws(() => raw.exec(`INSERT INTO foods (id, name, kcal_100g, carbs_100g, protein_100g, fat_100g, source)
    VALUES ('x', 'X', 1, 1, 1, 1, 'unbekannt')`), /CHECK/);
  // Fremdschlüssel greifen nach der Migration wieder: Löschen kaskadiert auf Favoriten, Tagebuch behält den Snapshot.
  raw.exec("DELETE FROM foods WHERE id = 'f1'");
  assert.equal(raw.prepare('SELECT COUNT(*) n FROM favorites').get().n, 0);
  assert.equal(raw.prepare("SELECT food_id FROM diary_entries WHERE id = 'e1'").get().food_id, null);
});

test('real SQLite: V3 → V4 keeps the profile and defaults focus to standard', async()=>{
  const { raw, db } = realDb();
  raw.exec(SCHEMA_V1); raw.exec(SCHEMA_V2); raw.exec(SCHEMA_V3);
  raw.exec('PRAGMA foreign_keys = ON;');
  raw.exec('PRAGMA user_version = 3;');
  raw.exec(`INSERT INTO profiles (id, first_name, age, biological_sex, height_cm, weight_kg, goal, target_weight_kg, activity_level, pace, diet_style)
    VALUES (1, 'Alex', 30, 'male', 180, 90, 'lose', 82, 'moderate', 'steady', 'balanced')`);
  await initializeDatabase(db);
  const row = raw.prepare('SELECT * FROM profiles WHERE id = 1').get();
  assert.equal(row.first_name, 'Alex');
  assert.equal(row.focus, 'standard');
  assert.equal(row.body_fat_pct, null);
  raw.exec("UPDATE profiles SET focus = 'recomp', body_fat_pct = 24, training_experience = 'beginner', strength_days = 3 WHERE id = 1");
  assert.throws(() => raw.exec("UPDATE profiles SET focus = 'bulk' WHERE id = 1"), /CHECK/);
  assert.throws(() => raw.exec('UPDATE profiles SET body_fat_pct = 80 WHERE id = 1'), /CHECK/);
  assert.throws(() => raw.exec('UPDATE profiles SET strength_days = 8 WHERE id = 1'), /CHECK/);
});
