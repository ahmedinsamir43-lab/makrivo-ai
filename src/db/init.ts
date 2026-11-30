import type { SQLiteDatabase } from 'expo-sqlite';
import { SCHEMA_V1, SCHEMA_V2, SCHEMA_V3, SCHEMA_V4 } from './schema.ts';

const CURRENT_VERSION = 4;

/** Schema migration is transactional and does not overwrite existing diary snapshots. */
export async function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  const current = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  const version = current?.user_version ?? 0;
  if (version > CURRENT_VERSION) {
    throw new Error('Diese Datenbank wurde mit einer neueren App-Version erstellt.');
  }
  if (version === CURRENT_VERSION) return;
  // V3 baut die foods-Tabelle neu auf. Fremdschlüssel lassen sich nur außerhalb einer Transaktion abschalten.
  const rebuildsFoods = version < 3;
  if (rebuildsFoods) await db.execAsync('PRAGMA foreign_keys = OFF;');
  try {
    await db.withExclusiveTransactionAsync(async tx => {
      if (version < 1) await tx.execAsync(SCHEMA_V1);
      if (version < 2) await tx.execAsync(SCHEMA_V2);
      // Für bestehende Profile ab Version 1 den aktuellen Wert als heutige Ausgangsmessung übernehmen.
      if (version === 1) {
        const now = new Date();
        const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        await tx.runAsync(`INSERT INTO weight_logs (local_date, weight_kg)
          SELECT ?, weight_kg FROM profiles WHERE id = 1 ON CONFLICT(local_date) DO NOTHING`, date);
      }
      if (version < 3) {
        await tx.execAsync(SCHEMA_V3);
        const broken = await tx.getAllAsync('PRAGMA foreign_key_check;');
        if (broken.length) throw new Error('Datenbank-Aktualisierung abgebrochen: Verweise auf Lebensmittel sind inkonsistent.');
      }
      if (version < 4) await tx.execAsync(SCHEMA_V4);
      await tx.execAsync(`PRAGMA user_version = ${CURRENT_VERSION};`);
    });
  } finally {
    if (rebuildsFoods) await db.execAsync('PRAGMA foreign_keys = ON;');
  }
}
