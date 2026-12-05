import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../backend/src/index.ts';
import { VISION_JSON_SCHEMA } from '../backend/src/index.ts';
const env={ ANTHROPIC_API_KEY:'secret', CLIENT_ACCESS_TOKEN:'super-secret-token' };
const photo='/9j/'+ 'a'.repeat(200); // syntactic JPEG-like payload, no real image required in the mocked upstream
function request(token='super-secret-token', body={mediaType:'image/jpeg',imageBase64:photo}){
  return new Request('https://example.workers.dev/analyze',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
}
const sample={items:[{name:'Skyr',geschaetzteMenge_g:250,kcal:160,kohlenhydrate_g:10,eiweiss_g:28,fett_g:0.5,konfidenz:0.8}]};
test('rejects absent or wrong token before calling Claude', async()=>{
  let calls=0; const call=async()=>{calls++;throw Error('should never call');};
  assert.equal((await handleRequest(request('wrong'),env,call)).status,401);
  assert.equal((await handleRequest(request(''),env,call)).status,401);
  assert.equal(calls,0);
});
test('validates route, content-type, size and malformed JSON', async()=>{
  assert.equal((await handleRequest(new Request('https://x.org/wrong'),env)).status,404);
  assert.equal((await handleRequest(new Request('https://x.org/analyze'),env)).status,405);
  assert.equal((await handleRequest(request(undefined,{mediaType:'image/png',imageBase64:photo}),env)).status,400);
  assert.equal((await handleRequest(request(undefined,{mediaType:'image/jpeg',imageBase64:'not jpeg'}),env)).status,400);
  assert.equal((await handleRequest(request(undefined,{mediaType:'image/jpeg',imageBase64:'a'.repeat(4_850_004)}),env)).status,413);
});
test('strict upstream payload and validated result',async()=>{
  let headers;let sent;
  const provider=async(url, options)=>{
    assert.equal(url,'https://api.anthropic.com/v1/messages');
    headers=options.headers;sent=JSON.parse(options.body);
    return new Response(JSON.stringify({stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify(sample)}]}),{status:200});
  };
  const r=await handleRequest(request(),env,provider);
  assert.equal(r.status,200);assert.deepEqual(await r.json(),sample);
  assert.equal(headers['x-api-key'],'secret');
  assert.equal(sent.model,'claude-opus-5-5'); assert.equal(sent.output_config.effort,'low'); assert.ok(sent.max_tokens>=16000);
  assert.equal(sent.fallbacks,'default'); assert.equal(headers['anthropic-beta'],'server-side-fallback-2026-07-01');
  assert.equal(sent.thinking,undefined); assert.equal(sent.tool_choice,undefined); assert.deepEqual(sent.output_config.format.schema,VISION_JSON_SCHEMA);
  assert.equal(sent.messages[0].content[0].source.media_type,'image/jpeg');
  assert.match(r.headers.get('Cache-Control'),/no-store/);
});
test('rate limit, incomplete and malformed AI response do not leak provider contents',async()=>{
  const limited=await handleRequest(request(),env,async()=>new Response('',{status:429}));
  assert.equal(limited.status,429);
  const malformed=await handleRequest(request(),env,async()=>new Response(JSON.stringify({stop_reason:'end_turn',content:[{type:'text',text:'{}'}]}),{status:200}));
  assert.equal(malformed.status,502);
  const truncated=await handleRequest(request(),env,async()=>new Response(JSON.stringify({stop_reason:'max_tokens',content:[{type:'text',text:JSON.stringify(sample)}]}),{status:200}));
  assert.equal(truncated.status,502);
});
