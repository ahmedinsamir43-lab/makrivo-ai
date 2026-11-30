import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFoodPhoto } from '../src/services/visionClient.ts';
const original=process.env.EXPO_PUBLIC_VISION_PROXY_URL;
const image='/9j/'+ 'a'.repeat(200);
test('client never sends provider secret and validates HTTPS config / user access token',async()=>{
  delete process.env.EXPO_PUBLIC_VISION_PROXY_URL;
  await assert.rejects(()=>analyzeFoodPhoto(image,'private'),/HTTPS-Adresse/);
  process.env.EXPO_PUBLIC_VISION_PROXY_URL='https://example.workers.dev';
  await assert.rejects(()=>analyzeFoodPhoto(image,''),/Zugangscode/);
  let called=false;
  const result=await analyzeFoodPhoto(image,'private',async (url, options)=>{
    called=true;
    assert.equal(url,'https://example.workers.dev/analyze');
    assert.equal(options.headers.Authorization,'Bearer private');
    assert.equal(JSON.parse(options.body).mediaType,'image/jpeg');
    assert.ok(!('ANTHROPIC_API_KEY' in options.headers));
    return new Response(JSON.stringify({items:[{name:'Apfel',geschaetzteMenge_g:100,kcal:52,kohlenhydrate_g:14,eiweiss_g:0.3,fett_g:0.2,konfidenz:0.65}]}),{status:200});
  });
  assert.equal(result.items[0].name,'Apfel');assert.equal(called,true);
  if(original===undefined)delete process.env.EXPO_PUBLIC_VISION_PROXY_URL;else process.env.EXPO_PUBLIC_VISION_PROXY_URL=original;
});
