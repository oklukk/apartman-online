import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const files=readdirSync('supabase/migrations').filter(f=>f.endsWith('_a22c_deferred_rewards_progression.sql'));assert.equal(files.length,1);
const sql=readFileSync('supabase/migrations/'+files[0],'utf8');
test('all15 predecessor migrations are byte-identical to merged b18c88c',()=>{
 const expected=JSON.parse(readFileSync('tests/fixtures/a22c/legacy-migrations.sha256.json','utf8'));assert.equal(Object.keys(expected).length,15);
 for(const [f,hash]of Object.entries(expected))assert.equal(createHash('sha256').update(readFileSync(f)).digest('hex'),hash,f);
});
test('deferred migration installs disabled metadata only; no real actor/content/reward/cron/API activation',()=>{
 assert.doesNotMatch(sql,/create(?: or replace)? function public\.|security definer|cron\.(?:schedule|unschedule)|set_config\(|request\.jwt|user_metadata/i);
 const top=sql.replace(/\bas\s*\$\$[\s\S]*?\$\$;/g,'as $$<body>$$;');
 assert.doesNotMatch(top,/(?:insert into|update|delete from)\s+(?:public\.|private\.(?:actors|actor_skills|xp_source_claims|xp_award_receipts|xp_verified_completions|xp_content_authorizations|xp_reward_entitlements))\b/i);
 assert.match(sql,/insert into private\.xp_c_runtime values\(true,false,clock_timestamp\(\)\)/);
 assert.doesNotMatch(sql,/drop (?:table|type)|disable trigger/i);
});
test('queue tests are fixed disposable-only and production TS cannot call deferred prototype',()=>{
 const code=readFileSync('tests/xp-deferred.mjs','utf8');assert.match(code,/127\.0\.0\.1:55432\/postgres/);
 assert.doesNotMatch(code,/process\.env|local-status|createClient|https:\/\//);
 function scan(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const f=dir+'/'+e.name;if(e.isDirectory())scan(f);else if(/\.tsx?$/.test(f))assert.doesNotMatch(readFileSync(f,'utf8'),/xp_c_process_rewards|xp_c_import_starters|xp_reward_entitlements/);}}
 scan('src');
});
