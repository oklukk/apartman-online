import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const files=readdirSync('supabase/migrations').filter(f=>f.endsWith('_a22b_level_achievement_transitions.sql'));
assert.equal(files.length,1);
const sql=readFileSync('supabase/migrations/'+files[0],'utf8');
test('achievement-only migration cannot activate XP, change policies, pay or consume XP sources',()=>{
 assert.doesNotMatch(sql,/create(?: or replace)? function public\.|security definer|set_config\(|request\.jwt|user_metadata|cron\./i);
 assert.doesNotMatch(sql,/(?:insert into|update|delete from) private\.(?:xp_policies|xp_runtime|xp_source_claims|xp_award_receipts|xp_verified_completions)\b/i);
 assert.doesNotMatch(sql,/update private\.actor_skills set xp|create or replace function private\.a1_assert_actor/);
 assert.match(sql,/set level=new\.next_level/);assert.match(sql,/xp_require_disposable\(\)/);
 assert.match(sql,/revoke all on private\.xp_level_transitions from public,anon,authenticated,service_role/);
 assert.match(sql,/create trigger xp_level_no_truncate/);
});
test('achievement-only facts bind the three immutable proofs to one last XP receipt, without a second XP balance',()=>{
 assert.match(sql,/basis_claim uuid not null references private\.xp_award_receipts/);
 for(const ordinal of['first','second','third'])assert.match(sql,new RegExp(ordinal+'_starter_claim uuid not null references private\\.xp_verified_completions'));
 assert.match(sql,/unique\(actor_id,skill_code,next_level\)/);
 assert.match(sql,/check\(at_xp=140\)/);assert.match(sql,/check\(previous_level=2\)/);assert.match(sql,/check\(next_level=3\)/);
 assert.match(sql,/candidate_xp<>total/);assert.match(sql,/lag\(next_xp,1,0::bigint\)/);
 assert.doesNotMatch(sql,/\b(awarded_xp|remaining_xp)\s+(?:integer|bigint)/);
});
