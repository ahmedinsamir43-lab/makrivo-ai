import test from 'node:test';
import assert from 'node:assert/strict';
import { saveVisionItems } from '../src/db/repositories.ts';
import { prepareVisionEntries, toVisionDrafts } from '../src/domain/vision.ts';
const parsed={items:[{name:'Joghurt',geschaetzteMenge_g:150,kcal:100,kohlenhydrate_g:10,eiweiss_g:12,fett_g:2,konfidenz:0.75}]};
test('saveVisionItems saves food plus diary in one exclusive transaction',async()=>{
  const statements=[];
  const db={withExclusiveTransactionAsync:async(callback)=>callback({runAsync:async(query,...args)=>{statements.push({query,args});}})};
  const pairs=prepareVisionEntries(toVisionDrafts(parsed),'breakfast',new Date('2026-11-24T06:00:00'),()=> 'demo');
  await saveVisionItems(db,pairs);
  assert.equal(statements.length,2);
  assert.match(statements[0].query,/INSERT INTO foods/);
  assert.match(statements[1].query,/INSERT INTO diary_entries/);
});
test('tampered food reference is rejected before commit',async()=>{
  let attempted=false;
  const db={withExclusiveTransactionAsync:async(callback)=>callback({runAsync:async()=>{attempted=true;}})};
  const [pair]=prepareVisionEntries(toVisionDrafts(parsed),'breakfast',new Date(),()=> 'demo');
  await assert.rejects(()=>saveVisionItems(db,[{...pair,entry:{...pair.entry,foodId:'other'}}]),/Ungültiger/);
  assert.equal(attempted,false);
});
