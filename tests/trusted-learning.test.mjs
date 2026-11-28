import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {assertDisposableConfig,createAuthVerifier,createDisposableLearningService,LearningDenied} from '../server/learning/service.mjs';
const origin='http://127.0.0.1:59991';
const config={authUrl:origin,issuer:origin,publishableKey:'disposable-key',databaseUrl:'postgresql://learning_test_server:fixture-only@127.0.0.1:55434/apartman_a22d_learning'};
const{privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const jwk={...publicKey.export({format:'jwk'}),kid:'disposable-test-key',alg:'ES256',use:'sig'};
const subject=randomUUID(),session=randomUUID();
function jwt(changes={}){const h=Buffer.from(JSON.stringify({alg:'ES256',kid:jwk.kid,typ:'JWT'})).toString('base64url'),p=Buffer.from(JSON.stringify({iss:origin,sub:subject,session_id:session,role:'authenticated',aud:'authenticated',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+300,...changes})).toString('base64url');return h+'.'+p+'.'+sign('sha256',Buffer.from(h+'.'+p),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');}
function verifier(user={id:subject,email_confirmed_at:'2026-11-01T00:00:00Z',is_anonymous:false}){
 const calls=[];
 const verify=createAuthVerifier({...config,fetchImpl:async url=>{const path=new URL(url).pathname;calls.push(path);assert.equal(new URL(url).origin,origin);if(path.endsWith('/.well-known/jwks.json'))return Response.json({keys:[jwk]});if(path==='/user')return Response.json(user);throw Error('unexpected Auth path');}});
 return{verify,calls};
}
test('server refuses hosted/custom project/database URL or owner DB login; default is disposable-only',()=>{
 assert.doesNotThrow(()=>assertDisposableConfig(config));
 for(const c of[{authUrl:'https://rmoytuncahutqurttknt.supabase.co'},{issuer:'https://other.example/auth/v1'},{databaseUrl:'postgresql://postgres:fixture@127.0.0.1:55434/apartman_a22d_learning'},{databaseUrl:config.databaseUrl.replace('127.0.0.1','127.0.0.1.example.test')},{databaseUrl:config.databaseUrl+'?sslmode=disable'}])assert.throws(()=>assertDisposableConfig({...config,...c}),LearningDenied);
});
test('real ES256 verification with synthetic JWKS + current getUser produces only subject/session/expiry, never metadata authority',async()=>{
 const{verify,calls}=verifier();const result=await verify('Bearer '+jwt({user_metadata:{actor_id:'another',role:'postgres',xp:99999}}));
 assert.equal(result.subject,subject);assert.equal(result.session,session);assert.deepEqual(Object.keys(result).sort(),['expires','session','subject']);assert.ok(Object.isFrozen(result));
 assert.ok(calls.some(p=>p.endsWith('/.well-known/jwks.json')));assert.ok(calls.includes('/user'));
});
test('asymmetric wrong signature, issuer, audience, role, session and expired JWT fail closed (synthetic JWKS test)',async()=>{
 const{verify}=verifier();
 for(const c of[{iss:'https://another-project.example/auth/v1'},{aud:'service_role'},{role:'service_role'},{session_id:'forged'},{session_id:[session]},{sub:'not-uuid'},{sub:[subject]},{exp:1},{nbf:Math.floor(Date.now()/1000)+300},{is_anonymous:true}])await assert.rejects(()=>verify('Bearer '+jwt(c)),LearningDenied);
 const parts=jwt().split('.');parts[2]=(parts[2][0]==='a'?'b':'a')+parts[2].slice(1);await assert.rejects(()=>verify('Bearer '+parts.join('.')),LearningDenied);
});
test('current Auth user mismatch, missing email confirmation and anonymous account are rejected despite valid signature',async()=>{
 for(const user of[{id:randomUUID(),email_confirmed_at:'yes'},{id:subject},{id:subject,email_confirmed_at:'yes',is_anonymous:true}])await assert.rejects(()=>verifier(user).verify('Bearer '+jwt()),LearningDenied);
});
test('client cannot pass IDs/roles/XP/dates or declare completion; only module start and issued attempt response contracts exist',async()=>{
 const service=createDisposableLearningService(config);
 try{
  for(const key of['user_id','actor_id','building_id','role','xp','completed','date','version','variantId'])await assert.rejects(()=>service.start('irrelevant',{moduleCode:'plumbing.starter.safe_valve',[key]:'forged'}),LearningDenied);
  await assert.rejects(()=>service.submit('irrelevant',{attemptId:randomUUID(),response:{choice:'one'},xp:32}),LearningDenied);
  await assert.rejects(()=>service.submit('irrelevant',{attemptId:'fake',response:{completed:true}}),LearningDenied);
  await assert.rejects(()=>service.submit('irrelevant',{attemptId:randomUUID(),response:{large:'x'.repeat(5000)}}),LearningDenied);
 }finally{await service.close();}
});
test('new server never imports public answer fixtures, invokes XP writers or reads remote project configuration',()=>{
 const code=readFileSync('server/learning/service.mjs','utf8');
 assert.doesNotMatch(code,/evaluation-private|starter-modules\.json|\.getSession\(|xp_c_process|record_test_xp|learning_evidence_drafts|process\.env|local-status/);
 for(const p of['src/App.tsx','src/main.tsx','src/api.ts','src/navigation.ts','src/components/learning/LearningExercise.tsx'])assert.doesNotMatch(readFileSync(p,'utf8'),/server\/learning|learning_start|learning_submit|verified_success/);
});
test('new SQL is additive, empty, owner-closed, immutable and cannot emit XP or change old guard functions',()=>{
 const files=readdirSync('supabase/migrations').sort();assert.equal(files.length,17);
 const sql=readFileSync('supabase/migrations/'+files[16],'utf8');
 assert.doesNotMatch(sql,/create or replace|drop type|drop table|alter table private\.actor_skills|insert into private\.(xp_verified_completions|xp_reward_entitlements|xp_award_receipts)|xp_c_process_rewards|grant .* to (authenticated|service_role)/i);
 assert.match(sql,/insert into private\.learning_service_runtime values\(true,'disabled'\)/);
 assert.match(sql,/private\.learning_source_id\(actor,a.module_code\)/);
 assert.match(sql,/private\.xp_completion_source_id\(actor,a.module_code,'starter'\)/);
 assert.match(sql,/security definer set search_path=''/);
 assert.match(sql,/for share/);assert.match(sql,/auth\.sessions/);assert.match(sql,/a2_immutable_guard/);
});
