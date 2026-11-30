import test from 'node:test';
import assert from 'node:assert/strict';
import { listEntriesBetween, saveWeightLog, listWeightLogs, updateDiaryEntry } from '../src/db/repositories.ts';
const entry={id:'abc',localDate:'2026-11-20',foodNameSnapshot:'Reis',portionG:120,meal:'lunch',
  nutrition:{kcal:210,carbsG:44,proteinG:5,fatG:0.2}};
test('weight saving validates date and kg before inserting',async()=>{
  const calls=[]; const db={runAsync:async(query,...values)=>calls.push([query,...values])};
  await saveWeightLog(db,'2026-01-20',93.5);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].slice(1),['2026-01-20',93.5]);
  for (const [date,weight] of [['bad',93],['2026-02-30',93],['2026-01-20',-2],['2026-01-20',Infinity],['2100-01-01',90]]) {
    await assert.rejects(()=>saveWeightLog(db,date,weight), RangeError);
  }
  assert.equal(calls.length,1);
});
test('history query uses date-bounded SQL and rejects inverted interval',async()=>{
  const calls=[];
  const db={getAllAsync:async(...args)=>{calls.push(args);return[];}};
  await listEntriesBetween(db,'2026-01-01','2026-01-31');
  assert.equal(calls.length,1); assert.match(calls[0][0],/BETWEEN \? AND \?/);
  assert.deepEqual(calls[0].slice(1),['2026-01-01','2026-01-31']);
  await assert.rejects(()=>listEntriesBetween(db,'2026-02-01','2026-01-01'),RangeError);
  await assert.rejects(()=>listWeightLogs(db,'oops','2026-11-20'),RangeError);
});
test('only selected diary row is updated; missing entry raises error',async()=>{
  const calls=[];
  const db={runAsync:async(...args)=>{calls.push(args);return{changes:1};}};
  await updateDiaryEntry(db,entry);
  assert.match(calls[0][0],/UPDATE diary_entries SET/);
  assert.match(calls[0][0],/WHERE id = \?/);
  assert.equal(calls[0].at(-1),'abc');
  await assert.rejects(()=>updateDiaryEntry(db,{...entry,portionG:-1}),RangeError);
  const notFound={runAsync:async()=>({changes:0})};
  await assert.rejects(()=>updateDiaryEntry(notFound,entry), /nicht gefunden/);
});
