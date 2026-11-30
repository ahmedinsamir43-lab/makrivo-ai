import test from 'node:test';
import assert from 'node:assert/strict';
import { listFavoriteIds, setFavorite } from '../src/db/repositories.ts';
test('favorites persisted separately from food catalog and do not log a meal', async()=>{
  const calls=[];
  const db={getAllAsync:async()=>[{food_id:'food3'},{food_id:'food1'}],runAsync:async(...args)=>calls.push(args)};
  assert.deepEqual(await listFavoriteIds(db),['food3','food1']);
  await setFavorite(db,'food1',true);
  await setFavorite(db,'food1',false);
  assert.match(calls[0][0],/INSERT INTO favorites/);
  assert.match(calls[1][0],/DELETE FROM favorites/);
  assert.ok(calls.every(x=>!x[0].includes('diary_entries')));
});
test('rejects empty favorites id', async()=>{
  const db={runAsync:async()=>{throw new Error('Not called');}};
  await assert.rejects(()=>setFavorite(db,' ',true),RangeError);
});
