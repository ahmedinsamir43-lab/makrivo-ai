import test from 'node:test';
import assert from 'node:assert/strict';
import { queueBarcode, listPendingBarcodes } from '../src/db/repositories.ts';
import { syncPendingBarcodes } from '../src/services/offlineQueue.ts';

const code='4006381333931';
function fakeDb() {
  const pending = new Map();
  const foods = new Map();
  return {
    pending, foods,
    async runAsync(sql, ...args) {
      if (sql.includes('INSERT INTO pending_lookups')) { if (!pending.has(args[0])) pending.set(args[0], { barcode: args[0], attempts: 0, scanned_at: '2026-11-24', last_error: null }); }
      else if (sql.includes('UPDATE pending_lookups')) { const row=pending.get(args[1]); if (row) { row.attempts++; row.last_error=args[0]; } }
      else if (sql.includes('DELETE FROM pending_lookups')) pending.delete(args[0]);
      else if (sql.includes('INSERT INTO foods')) foods.set(args[0], { name: args[2], code: args[1] });
      else throw Error('unexpected SQL '+sql);
    },
    async getAllAsync(sql, limit=20) { if (sql.includes('pending_lookups')) return [...pending.values()].slice(0, limit); throw Error(sql); },
    async withExclusiveTransactionAsync(work) { await work(this); },
  };
}
const nutrition={kcal:60,carbsG:4,proteinG:10,fatG:0.2};
const food={id:`off_${code}`,barcode:code,name:'Quark',brand:null,nutritionPer100g:nutrition,ingredientsText:null,allergensTags:null,source:'off'};

test('Queue ist dedupliziert und lehnt falsche Prüfziffern ab', async () => {
 const db=fakeDb(); await queueBarcode(db, code); await queueBarcode(db,code);
 assert.equal((await listPendingBarcodes(db)).length,1);
 await assert.rejects(queueBarcode(db, '4006381333932'), /Ungültiger Barcode/);
});
test('Bei Verbindungsausfall bleibt Barcode gespeichert und Versuchszahl steigt', async () => {
 const db=fakeDb(); await queueBarcode(db,code);
 const state=await syncPendingBarcodes(db,async barcode => ({kind:'retryable',barcode,message:'offline'}));
 assert.equal(state.pending,1);assert.equal(db.pending.get(code).attempts,1);
 assert.equal(db.pending.get(code).last_error,'offline');
});
test('Nachladen cached Produkt ohne stilles Speichern ins Tagebuch', async () => {
 const db=fakeDb();await queueBarcode(db,code);
 const state=await syncPendingBarcodes(db,async barcode => ({kind:'found',barcode,food}));
 assert.equal(state.found,1);assert.equal(state.pending,0);
 assert.deepEqual([...db.foods.keys()],[food.id]);
});
test('Bekanntes Nicht-Fund-Ergebnis wird aus Queue entfernt', async () => {
 const db=fakeDb();await queueBarcode(db,code);
 const state=await syncPendingBarcodes(db,async barcode=>({kind:'not_found',barcode}));
 assert.equal(state.missing,1);assert.equal(state.pending,0);
});
