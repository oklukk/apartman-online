import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const read = p => readFileSync(p,'utf8');
test('live player navigation exposes skill/library and social diaries',()=>{
 const nav=read('src/navigation.ts');
 const app=read('src/App.tsx');
 assert.match(nav,/key:\s*'yetenekler',\s*label:\s*'Yetenekler'/);
 assert.match(nav,/key:\s*'kutuphane',\s*label:\s*'Kitapçı \/ Kütüphane'/);
 assert.match(app,/LiveTimedScreen/);
 assert.match(app,/LiveCharacterJournal/);
});
test('live browser bridge never sends privileged actor XP or identity fields',()=>{
 const bridge=read('src/components/timed/LiveTimed.tsx');
 assert.match(bridge,/rpc\('timed_v1_snapshot'/);
 assert.match(bridge,/rpc\('timed_v1_command'/);
 assert.match(bridge,/request_id:cmd.requestId/);
 assert.doesNotMatch(bridge,/\.rpc\(['"]reserve_xp_source/);
 assert.doesNotMatch(bridge,/\.from\(['"](?:actor_skills|xp_award_receipts|timed_activities)/);
});
test('production RPC verifies request JWT identity and session, then delegates to private secured implementation',()=>{
 const sql=read('supabase/migrations/20261129120000_timed_learning_live_access.sql');
 assert.match(sql,/auth\.uid\(\)/);
 assert.match(sql,/auth\.jwt\(\)/);
 assert.match(sql,/claims->>'session_id'/);
 assert.match(sql,/claims->>'exp'/);
 assert.match(sql,/private\.timed_snapshot/);
 assert.match(sql,/private\.timed_command/);
 assert.match(sql,/grant execute on function public\.timed_v1_snapshot/);
 assert.match(sql,/to authenticated;/);
 assert.match(sql,/if current_database\(\)='postgres' then/);
 assert.match(sql,/Eski XP veya öğrenme sistemi açıkken/);
 assert.doesNotMatch(sql,/grant (?:all|select|insert|update) on (?:table|private)/i);
});
