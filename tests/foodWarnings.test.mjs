import test from 'node:test';
import assert from 'node:assert/strict';
import { directExclusionMatches, formatAllergens } from '../src/domain/foodWarnings.ts';
const f={id:'demo',name:'Skyr mit Erdnuss',barcode:null,brand:null,nutritionPer100g:{kcal:100,carbsG:10,proteinG:10,fatG:3},ingredientsText:'Milch, Erdnuss, Honig',allergensTags:'de:milch,en:peanuts',source:'off'};
test('Direkte Ausschlüsse finden explizite Zutatenfragmente',()=>{
 assert.deepEqual(directExclusionMatches(f,'Erdnuss; Sesam'),['erdnuss']);
});
test('Unklare Notizen werden nicht fälschlich als geprüfte Allergie behandelt',()=>{
 assert.deepEqual(directExclusionMatches(f,'Ich habe eine Unverträglichkeit'),[]);
 assert.deepEqual(directExclusionMatches(f,null),[]);
});
test('Offene Allergen-Tags werden lesbar angezeigt',()=>{
 assert.equal(formatAllergens(f),'milch, peanuts');
});
