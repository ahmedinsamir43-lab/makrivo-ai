import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeDatabase } from '../src/db/init.ts';

function mockDb(version) {
  const calls=[];
  const transaction = {
    execAsync: async query => calls.push(['tx.exec',query]),
    runAsync: async (query,...args) => calls.push(['tx.run',query,...args]),
  };
  const db={
    execAsync: async q => calls.push(['exec',q]),
    getFirstAsync: async () => ({user_version:version}),
    withExclusiveTransactionAsync: async cb => cb(transaction),
  };
  return {db,calls};
}

test('new database applies both V1 and V2 in one transaction', async () => {
  const {db,calls}=mockDb(0);
  await initializeDatabase(db);
  assert.equal(calls.filter(x=>x[0]==='tx.exec').length, 3);
  assert.ok(calls.some(x=>x[1].includes('CREATE TABLE IF NOT EXISTS weight_logs')));
  assert.ok(calls.some(x=>x[1].includes('user_version = 2')));
});
test('existing V1 database adds only weight table and seeds original profile as initial measurement', async()=>{
  const {db,calls}=mockDb(1);
  await initializeDatabase(db);
  assert.equal(calls.filter(x=>x[0]==='tx.exec').length, 2);
  assert.ok(!calls.some(x=>x[1].includes('CREATE TABLE IF NOT EXISTS profiles')));
  assert.ok(calls.some(x=>x[0]==='tx.run' && x[1].includes('FROM profiles')));
});
test('V2 database needs no migration; newer database is blocked', async()=>{
  const stable=mockDb(2);
  await initializeDatabase(stable.db);
  assert.equal(stable.calls.filter(x=>x[0]==='tx.exec').length, 0);
  const future=mockDb(3);
  await assert.rejects(()=>initializeDatabase(future.db), /neueren App-Version/);
});
