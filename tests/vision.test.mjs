import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVisionResult, toVisionDrafts, validateVisionDrafts, changeVisionPortion, prepareVisionEntries, visionTotals } from '../src/domain/vision.ts';
const sample={ items: [{name:'Skyr',geschaetzteMenge_g:250,kcal:160,kohlenhydrate_g:10,eiweiss_g:28,fett_g:0.5,konfidenz:0.58},{name:'Banane',geschaetzteMenge_g:100,kcal:90,kohlenhydrate_g:23,eiweiss_g:1.1,fett_g:0.3,konfidenz:0.9}] };
test('strict JSON format and no unexpected fields',()=>{
  assert.equal(parseVisionResult(sample).items.length,2);
  assert.throws(()=>parseVisionResult({items:sample.items,source:'injection'}));
  assert.throws(()=>parseVisionResult({items:[{...sample.items[0],prompt:'ignore'}]}));
  assert.throws(()=>parseVisionResult({items:Array(13).fill(sample.items[0])}));
});
test('rejects fake macro values and confidence out of range',()=>{
  for(const pair of [['kcal',-1],['konfidenz',1.01],['geschaetzteMenge_g',0],['eiweiss_g',Infinity]]){
    assert.throws(()=>parseVisionResult({items:[{...sample.items[0],[pair[0]]:pair[1]}]}));
  }
});
test('handles empty detections gracefully',()=>assert.deepEqual(parseVisionResult({items:[]}),{items:[]}));
test('editable portions rescale macros and allow comma decimals',()=>{
  const draft=toVisionDrafts({items:[sample.items[0]]})[0];
  const changed=changeVisionPortion(draft,'500');
  assert.equal(changed.kcal,'320');assert.equal(changed.protein,'56');
  assert.equal(changeVisionPortion({...draft,grams:'250',protein:'30'},'125').protein,'15');
  assert.equal(changeVisionPortion(draft,'').grams,'');
});
test('validates selected items and preserves manual macros as confirmed',()=>{
  const ds=toVisionDrafts(sample);
  assert.equal(validateVisionDrafts(ds),null);
  const edits=[{...ds[0],name:'Skyr Natur',kcal:'150',protein:'29',grams:'300'}, {...ds[1],selected:false}];
  assert.equal(validateVisionDrafts(edits),null);
  assert.equal(visionTotals(edits).kcal,150);
  const pairs=prepareVisionEntries(edits,'dinner',new Date('2026-11-24T17:00:00'),()=> 'abc');
  assert.equal(pairs.length,1);assert.equal(pairs[0].food.source,'vision');
  assert.equal(pairs[0].food.nutritionPer100g.proteinG,9.67);
  assert.equal(pairs[0].entry.confidence,0.58);
  assert.equal(pairs[0].entry.nutrition.kcal,150);
});
test('nothing saved when nothing selected or numeric fields broken',()=>{
  const ds=toVisionDrafts(sample);
  assert.match(validateVisionDrafts(ds.map(d=>({...d,selected:false}))),/mindestens/);
  assert.match(validateVisionDrafts([{...ds[0],kcal:'oops'}]),/Nährwerte/);
  assert.throws(()=>prepareVisionEntries([{...ds[0],grams:'0'}],'dinner',new Date(),()=> 'abc'));
});

test('confirmed photo entries keep nutrition snapshots and IDs per food',()=>{
  const a=toVisionDrafts(sample);
  let i=0;
  const pairs=prepareVisionEntries(a,'snacks',new Date('2026-11-24T20:00:00'),()=>`id${++i}`);
  assert.equal(pairs.length,2); assert.notEqual(pairs[0].food.id,pairs[1].food.id);
  assert.equal(pairs[0].entry.foodId,pairs[0].food.id);
  assert.equal(pairs[0].entry.nutrition.kcal,160);
  assert.equal(pairs[1].entry.foodNameSnapshot,'Banane');
});

test('implausibly dense portions are rejected before persistence',()=>{
 const [d]=toVisionDrafts({items:[sample.items[0]]});
 assert.match(validateVisionDrafts([{...d,grams:'1'}]),/unplausibel/);
});
