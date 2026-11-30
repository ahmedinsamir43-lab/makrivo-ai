import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupBarcode, parseOffProduct, searchOffProducts } from '../src/services/openFoodFacts.ts';
const code='4006381333931';
const product = { status:1, product: {product_name:'Skyr Natur', brands:'Example', ingredients_text_de:'Milch', allergens_tags:['en:milk'], nutriments:{'energy-kcal_100g':64,carbohydrates_100g:4,proteins_100g:11,fat_100g:0.2}}};
function mocked(status, data) { return async (url, opts) => { assert.match(url, /^https:\/\/world.openfoodfacts.org\//); assert.match(opts.headers['User-Agent'], /MakrivoAI\/0\.5\.0/); return {ok:status>=200&&status<300,status,json:async()=>data}; }; }
test('Valides OFF-Produkt mit Nährwerten pro 100 g und Allergenen', () => {
 const f=parseOffProduct(product,code);
 assert.equal(f.name,'Skyr Natur'); assert.equal(f.nutritionPer100g.proteinG,11);
 assert.equal(f.ingredientsText,'Milch'); assert.equal(f.barcode,code);
});
test('KJ-Fallback richtig in kcal', () => {
 const x=structuredClone(product);delete x.product.nutriments['energy-kcal_100g'];x.product.nutriments['energy-kj_100g']=418.4;
 assert.equal(parseOffProduct(x,code).nutritionPer100g.kcal,100);
});
test('Fehlende Makros, negative Angaben und fehlender Name werden nicht erfunden', () => {
 const x=structuredClone(product); delete x.product.nutriments.proteins_100g;
 assert.equal(parseOffProduct(x,code),null);
 x.product.nutriments.proteins_100g=-1;
 assert.equal(parseOffProduct(x,code),null);
 x.product.nutriments.proteins_100g=11;x.product.product_name='';
 assert.equal(parseOffProduct(x,code),null);
});
test('Fund, nicht gefunden, unvollständig', async () => {
 assert.equal((await lookupBarcode(code,mocked(200,product))).kind,'found');
 assert.equal((await lookupBarcode(code,mocked(200,{status:0}))).kind,'not_found');
 assert.equal((await lookupBarcode(code,mocked(200,{status:1,product:{product_name:'Test',nutriments:{}}}))).kind,'incomplete');
});
test('Netzausfall, 503 und 429 sind wiederholbar; 400 nicht', async () => {
 const offline = async () => {throw new TypeError('Network failed');};
 assert.equal((await lookupBarcode(code,offline)).kind,'retryable');
 assert.equal((await lookupBarcode(code,mocked(503,{}))).kind,'retryable');
 assert.equal((await lookupBarcode(code,mocked(429,{}))).kind,'retryable');
 assert.equal((await lookupBarcode(code,mocked(400,{}))).kind,'error');
});
test('Ungültige Codes lösen keinen Netzwerkaufruf aus', async () => {
 assert.equal((await lookupBarcode('bad',()=>{throw Error('unexpected');})).kind,'error');
});
test('Online-Textsuche nur explizit und mit gefilterten Ergebnissen', async () => {
 const x=await searchOffProducts('skyr',mocked(200,{products:[{code,product_name:'Skyr',brands:'Demo'},{code,product_name:'Duplikat'},{code:'wrong',product_name:'Fehler'}]}));
 assert.equal(x.kind,'ok');assert.equal(x.foods.length,1);assert.equal(x.foods[0].name,'Skyr');
});
test('Sehr kurze Suche wird ohne Netzwerk abgelehnt', async () => {
 assert.equal((await searchOffProducts('ab',()=>{throw Error('unexpected');})).kind,'error');
});
