import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(p,'utf8');

test('deferred A1 actor integrity runs as its owner at COMMIT without public execute grants',()=>{
 const sql=read('supabase/migrations/20261129131500_timed_deferred_actor_commit_fix.sql');
 assert.match(sql,/alter function private\.a1_actor_constraint\(\) security definer/i);
 assert.match(sql,/revoke all on function private\.a1_actor_constraint\(\) from public,anon,authenticated,service_role/i);
 assert.doesNotMatch(sql,/grant execute|grant all/i);
});
test('both learning tabs mount independently and failed fetch is not shown as endless loading',()=>{
 const app=read('src/App.tsx');
 const live=read('src/components/timed/LiveTimed.tsx');
 assert.match(app,/key=\{session\.user\.id \+ ':' \+ section\}/);
 assert.match(live,/Yetenek bilgileri yüklenemedi/);
 assert.match(live,/section==='skills'\?'Yetenekler':'Kitapçı \/ Kütüphane'/);
});
