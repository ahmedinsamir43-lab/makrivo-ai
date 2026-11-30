import type { SQLiteDatabase } from 'expo-sqlite';
import { cachePendingProduct, listPendingBarcodes, recordPendingError, removePendingBarcode } from '../db/repositories.ts';
import { lookupBarcode, type LookupResult } from './openFoodFacts.ts';

export interface QueueSyncReport { found: number; pending: number; missing: number; }
/** Explicit/focus triggered, at most two per batch to respect OFF product rate limits. */
export async function syncPendingBarcodes(
  db: SQLiteDatabase,
  request: (barcode: string) => Promise<LookupResult> = lookupBarcode,
): Promise<QueueSyncReport> {
  const pending = await listPendingBarcodes(db, 2);
  let found = 0, missing = 0;
  for (const item of pending) {
    let result: LookupResult;
    try { result = await request(item.barcode); }
    catch { result = { kind: 'retryable', barcode: item.barcode, message: 'Verbindungsfehler' }; }
    if (result.kind === 'found') {
      try { await cachePendingProduct(db, result.food); found++; }
      catch { await recordPendingError(db, item.barcode, 'Lokaler Speicherfehler'); }
    } else if (result.kind === 'not_found' || result.kind === 'incomplete') {
      // These are conclusive outcomes: remove queue; user can enter manually instead.
      await removePendingBarcode(db, item.barcode);
      missing++;
    } else {
      await recordPendingError(db, item.barcode, result.message);
    }
  }
  return { found, missing, pending: (await listPendingBarcodes(db)).length };
}
