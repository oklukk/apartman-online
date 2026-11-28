// Disposable PostgreSQL ONLY. No hosted URL/config, real actors or content seed.
import pg from 'pg';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
pg.types.setTypeParser(1082,value=>value); // DATE is a calendar key, never a host-timezone Date.
const {modules}=JSON.parse(await readFile('tests/fixtures/learning/starter-modules.json','utf8'));
const base='postgresql://postgres:local-test-only@127.0.0.1:55432/postgres';
const url=new URL(base);url.pathname='/apartman_a22b_xp';
const admin=new pg.Client({connectionString:base}),db=new pg.Client({connectionString:url.href});
const uuid=()=>crypto.randomUUID(),quote=s=>'"'+s.replaceAll('"','""')+'"';
const scalar=async(sql,args=[],c=db)=>Object.values((await c.query(sql,args)).rows[0])[0];
let count=0;
const check=async(name,fn)=>{await fn();count++;console.log('PASS',name);};
let inIsolated=false;
const rejects=async(fn,codes=['23514'])=>{
 if(inIsolated)await db.query('savepoint expected_failure');
 try{await assert.rejects(fn,e=>{assert.ok(codes.includes(e.code),e.code+': '+e.message);return true;});}
 finally{if(inIsolated){await db.query('rollback to savepoint expected_failure');await db.query('release savepoint expected_failure');}}
};
async function tx(fn,isolation='read committed'){
 assert.ok(['read committed','repeatable read','serializable'].includes(isolation));
 const c=new pg.Client({connectionString:url.href});await c.connect();
 try{await c.query('begin isolation level '+isolation);await c.query("set local statement_timeout='12s'");const r=await fn(c);await c.query('commit');return r;}
 catch(e){await c.query('rollback');throw e;}finally{await c.end();}
}
async function as(u,sql,args=[],role='authenticated'){
 assert.ok(['authenticated','anon','service_role'].includes(role));
 return tx(async c=>{await c.query('set local role '+role);await c.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[u,JSON.stringify({sub:u,aal:'aal2',user_metadata:{role:'postgres',completed:true,xp:999999}})]);return c.query(sql,args);});
}
const stage=(actor,m,answer=m.expectedAnswer,c=db,version=m.version)=>scalar('select private.stage_learning_evidence_draft($1,$2,$3,$4)',[actor,m.code,version,answer],c);
const sourceId=(actor,m,c=db)=>scalar('select private.learning_source_id($1,$2)',[actor,m.code],c);
async function hashes(tables){const out={};for(const{schemaname:s,tablename:t}of tables)out[s+'.'+t]=(await db.query(`select count(*)::int n,md5(coalesce(string_agg(to_jsonb(r)::text,E'\n' order by to_jsonb(r)::text),'')) hash from ${quote(s)}.${quote(t)} r`)).rows[0];return out;}
async function oldSchema(){return(await db.query(`select 'function' kind,p.oid::text key,jsonb_build_object('def',pg_get_functiondef(p.oid),'acl',p.proacl) value from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','private','auth','cron')
 union all select 'trigger',oid::text,to_jsonb(pg_get_triggerdef(oid)) from pg_trigger where not tgisinternal
 union all select 'policy',schemaname||'.'||tablename||'.'||policyname,to_jsonb(p) from pg_policies p
 union all select 'table',c.oid::text,jsonb_build_object('acl',relacl,'rls',relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','private','auth','cron')and relkind in('r','v')
 union all select 'publication',pubname,to_jsonb(p)from pg_publication p
 union all select 'publication_table',pubname||'.'||schemaname||'.'||tablename,to_jsonb(p)from pg_publication_tables p order by 1,2`)).rows;}
async function loadDraft(m,c=db){
 await c.query('insert into private.learning_modules(code,skill_code,ordinal,prerequisite_code)values($1,$2,$3,$4)',[m.code,m.skill,m.ordinal,m.prerequisite]);
 await draftVersion(m,c);
}
async function draftVersion(m,c=db){await c.query(`insert into private.learning_module_drafts(module_code,version,title_tr,description_tr,goal_tr,task_tr,success_criterion_tr,prompt,assessment_kind,expected_answer,success_feedback_tr,failure_feedback_tr)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[m.code,m.version,m.titleTr,m.descriptionTr,m.goalTr,m.taskTr,m.successCriterionTr,m.prompt,m.assessmentKind,m.expectedAnswer,m.successFeedbackTr,m.failureFeedbackTr]);}
await admin.connect();await admin.query('create database apartman_a22b_xp');await db.connect();
try{
 for(const role of['anon','authenticated','service_role'])if(!(await admin.query('select 1 from pg_roles where rolname=$1',[role])).rowCount)await admin.query('create role '+role+' nologin');
 await db.query(`create schema auth;create schema extensions;
 create table auth.users(id uuid primary key,raw_user_meta_data jsonb,email_confirmed_at timestamptz);create table auth.mfa_factors(user_id uuid references auth.users,status text);
 create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function auth.jwt()returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 grant usage on schema auth to anon,authenticated;grant execute on function auth.uid(),auth.jwt()to anon,authenticated;create publication supabase_realtime;
 -- Registry stub only; no real scheduler daemon or worker.
 create schema cron;create table cron.job(id bigint generated always as identity,jobname text unique,schedule text,command text);
 create function cron.schedule(n text,s text,c text)returns bigint language sql as $$insert into cron.job(jobname,schedule,command)values(n,s,c)returning id$$;`);
 const files=(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort();assert.ok(files.length>=14);
assert.match(files[12],/_a22a_passive_learning_foundation\.sql$/);
 for(const f of files.slice(0,12)){await db.query('begin');await db.query((await readFile('supabase/migrations/'+f,'utf8')).replace(/create extension if not exists pg_cron with schema pg_catalog;/g,''));await db.query('commit');}
 const [a,b,actorless,outsider,staff]=[uuid(),uuid(),uuid(),uuid(),uuid()];
 for(const[i,u]of[a,b,actorless,outsider,staff].entries())await db.query('insert into auth.users values($1,$2,now())',[u,{username:'a22a_fixture_'+i}]);
 const building=await scalar("select id from public.buildings where slug='cinar'");
 await db.query("insert into private.invitations(building_id,code_hash,expires_at,uses_remaining)values($1,sha256(convert_to('learning-fixture','UTF8')),now()+interval '1 day',12)",[building]);
 for(const u of[a,b,actorless])await as(u,"select public.join_building('learning-fixture')");
 await as(a,"select public.player_action('job','technical')");await as(a,"select public.send_message('Korunan öğrenme öncesi mesaj')");
 const poll=await scalar('select id from public.polls limit 1');await as(a,'select public.cast_vote($1,true)',[poll]);await db.query('select private.run_v02()');
 const election=await scalar('select id from public.elections limit 1');
 await db.query("insert into public.election_candidates(election_id,user_id,building_id,statement)values($1,$2,$3,'Korunan aday')",[election,a,building]);
 await db.query('insert into public.election_votes(election_id,user_id,candidate_id,building_id)values($1,$2,$2,$3)',[election,a,building]);
 await db.query("insert into public.dues(building_id,user_id,week_start,amount)values($1,$2,date_trunc('week',now()at time zone 'Europe/Istanbul')::date,150)",[building,a]);
 await db.query("insert into auth.mfa_factors values($1,'verified')",[staff]);await db.query("select private.staff_bootstrap($1,'Disposable öğrenme sahibi')",[staff]);
 const actorA=await scalar('select private.ensure_player_actor($1)',[a]),actorB=await scalar('select private.ensure_player_actor($1)',[b]);
 const oldSource=uuid(),oldClaim=await scalar("select private.reserve_xp_source('fixture_training',$1,$2,'plumbing','Korunan kaynak')",[oldSource,actorA]);
 const spec={code:'learning_fixture_plan',scope:'pilot',population_limit:2,required_teaching_fields:['plumbing','business'],buildings:[{key:'learning_fixture_building',name:'Disposable NPC binası',capacity:12}],bots:['plumbing','business'].map((field,i)=>({key:'fixture_'+field,name:'Disposable eğitmen '+i,building_key:'learning_fixture_building',home_number:i+1,role:'lecturer',field,teaching_fields:[field],levels:{[field]:6,basic_teaching:5,advanced_teaching:3}}))};
 const world=await scalar("select private.register_npc_world('learning_fixture_world','pilot',2,'fixture-ref','Disposable nüfus')");
 const approval=await scalar("select private.approve_npc_plan($1,$2,'fixture-ref','Disposable onay')",[world,spec]);await db.query('select private.provision_npc_plan($1)',[approval]);
 const bot=await scalar('select actor_id from private.bot_profiles limit 1');

 await db.query('begin');await db.query(await readFile('supabase/migrations/'+files[12],'utf8'));await db.query('commit');
 for(const m of modules)await loadDraft(m);
 const draftClaim=await stage(actorA,modules[0]);
 const extra=[];
 for(let i=0;i<9;i++){
  const u=uuid();await db.query('insert into auth.users values($1,$2,now())',[u,{username:'xp_fixture_'+i}]);
  await as(u,"select public.join_building('learning-fixture')");
  extra.push({u,actor:await scalar('select private.ensure_player_actor($1)',[u])});
 }
 // A pre-migration claim with EVEN the future exact namespace/reason must stay unapplied.
 const oldExactSource=await scalar(`select(substr(h,1,12)||'8'||substr(h,14,3)||'8'||substr(h,18,15))::uuid from(select encode(sha256(convert_to('apartman/verified-learning/v1/'||$1::text||'/business.book.24','UTF8')),'hex')h)s`,[actorB]);
 const oldExactClaim=await scalar("select private.reserve_xp_source('verified_learning',$1,$2,'business','verified completion:business.book.24')",[oldExactSource,actorB]);

 for(const f of files.slice(13,15)){await db.query('begin');await db.query(await readFile('supabase/migrations/'+f,'utf8'));await db.query('commit');}
 await db.query("update private.xp_runtime set mode='disposable_only'");
 const clock=async(t,c=db)=>{assert.match(t,/^20[0-9-]{8}T[0-9:.]+Z$/);await c.query(`create or replace function private.xp_server_now()returns timestamptz language sql volatile security invoker set search_path=''as $$select '${t}'::timestamptz$$`);};
 const day=(d)=>new Date(Date.UTC(2026,11,d,9)).toISOString();
 const refs=new Map();
 const completion=(actor,code,c=db)=>{const k=actor+'/'+code;if(!refs.has(k))refs.set(k,uuid());return scalar('select private.record_test_xp_completion($1,$2,$3,$4)',[actor,code,refs.get(k),Buffer.alloc(32,17)],c);};
 const oldAward=async(claim,c=db)=>(await c.query('select * from private.award_verified_xp($1)',[claim])).rows[0];
 const def=async(code,skill,kind,starter=null)=>db.query('insert into private.xp_completion_definitions(code,skill_code,activity_kind,starter_module)values($1,$2,$3,$4)',[code,skill,kind,starter]);
 for(const m of modules)await def(m.code,m.skill,'starter',m.code);
 for(const skill of['plumbing','business','basic_teaching','advanced_teaching']){
  await def(skill+'.orientation',skill,'orientation');
  for(let i=1;i<=110;i++)await def(skill+'.book.'+i,skill,'book');
  for(let i=1;i<=20;i++){await def(skill+'.practice.'+i,skill,'practice');await def(skill+'.course.'+i,skill,'course');}
  for(let i=1;i<=3;i++)await def(skill+'.middle_course.'+i,skill,'course');
  for(let i=1;i<=12;i++)await def(skill+'.middle_practice.'+i,skill,'practice');
 }
 await clock(day(1));await oldAward(await completion(actorA,'business.orientation'));
 for(let i=1;i<=16;i++){await clock(day(2+Math.floor((i-1)/8)));await oldAward(await completion(actorA,'business.book.'+i));}
 await clock(day(7));const legacyStarters=[];for(const m of modules.filter(m=>m.skill==='business'))legacyStarters.push(await completion(actorA,m.code));
 assert.equal(await scalar("select level from private.actor_skills where actor_id=$1 and skill='business'",[actorA]),3);
 const legacyPractice=await completion(extra[0].actor,'plumbing.practice.1');
 const legacyPaidPractice=await completion(extra[1].actor,'plumbing.practice.1');await oldAward(legacyPaidPractice);
 const oldTables=(await db.query("select schemaname,tablename from pg_tables where schemaname in('public','private','auth','cron')order by 1,2")).rows;
 const before=await hashes(oldTables),schemaBefore=await oldSchema();
 const checksBefore=(await db.query("select oid::text key,conrelid::regclass::text tab,conname,pg_get_constraintdef(oid) def from pg_constraint where connamespace in('public'::regnamespace,'private'::regnamespace)")).rows;
 const migration=await readFile('supabase/migrations/'+files[15],'utf8');assert.match(files[15],/_a22c_deferred_rewards_progression\.sql$/);
 await check('additive16 migration preserves all old rows/hashes, legacy reward and zero-XP transition history; rollback works',async()=>{
  await db.query('begin');await db.query(migration);await db.query('rollback');assert.equal(await scalar("select to_regclass('private.xp_reward_entitlements')"),null);
  assert.deepEqual(await hashes(oldTables),before);
  await db.query('begin');await db.query(migration);await db.query('commit');assert.deepEqual(await hashes(oldTables),before);
  const allowed=['a1_fixed_row_guard','xp_assert_skill','xp_receipt_guard','xp_receipt_apply','xp_level_after_fact','xp_reconcile_level','award_verified_xp'];
  const ids=(await db.query("select oid::text from pg_proc where pronamespace='private'::regnamespace and proname=any($1::text[])",[allowed])).rows.map(r=>r.oid);
  const after=await oldSchema();for(const item of schemaBefore)if(!(item.kind==='function'&&ids.includes(item.key)))assert.deepEqual(after.find(v=>v.kind===item.kind&&v.key===item.key),item);
  const checksAfter=(await db.query("select oid::text key,conrelid::regclass::text tab,conname,pg_get_constraintdef(oid) def from pg_constraint where connamespace in('public'::regnamespace,'private'::regnamespace)")).rows;
  for(const item of checksBefore)if(!(item.tab==='private.xp_award_receipts'&&['xp_award_receipts_check','xp_award_receipts_check1','xp_award_receipts_previous_level_check'].includes(item.conname)))assert.deepEqual(checksAfter.find(v=>v.key===item.key),item);
 });
 await check('default C mode closed, no auto-import or reward/progress facts created',async()=>{
  assert.equal(await scalar('select enabled from private.xp_c_runtime'),false);
  for(const t of['xp_reward_entitlements','xp_progress_events','xp_activity_usage','xp_content_authorizations'])assert.equal(await scalar('select count(*)::int from private.'+t),0);
  await rejects(()=>db.query('select private.xp_c_process_rewards($1)',[actorA]),['42501']);
 });
 await db.query('update private.xp_c_runtime set enabled=true');
 const authorize=async(code,stage,logical=uuid())=>db.query("insert into private.xp_content_authorizations values($1,$2,$3,'Disposable finite source approval')",[code,logical,stage]);
 for(const row of(await db.query('select * from private.xp_completion_definitions')).rows){
  const stage=row.activity_kind==='starter'?'starter':row.activity_kind==='orientation'?'orientation':row.code.includes('.middle_course.')?'middle_course':row.code.includes('.middle_practice.')?'middle_practice':row.activity_kind==='practice'?'basic_practice':'study';
  await authorize(row.code,stage);
 }
 const process=async(actor,c=db)=>scalar('select private.xp_c_process_rewards($1)',[actor],c);
 const state=async(actor,skill,c=db)=>(await c.query('select xp::text,level from private.actor_skills where actor_id=$1 and skill=$2',[actor,skill])).rows[0];
 const isolated=async(fn)=>{await db.query('begin');inIsolated=true;try{await fn(db);}finally{inIsolated=false;await db.query('rollback');}};
 const earn=async(actor,code,c=db)=>{const id=await completion(actor,code,c);await process(actor,c);return id;};
 await check('new source has immutable full entitlement, pays once and canonical audit chain agrees',async()=>{
  await clock(day(8));const id=await earn(actorB,'plumbing.book.1');assert.deepEqual(await state(actorB,'plumbing'),{xp:'8',level:0});
  assert.equal(await scalar('select amount from private.xp_reward_entitlements where claim_id=$1',[id]),8);
  assert.deepEqual((await process(actorB)).paid,[]);await db.query('select private.a1_assert_actor($1)',[actorB]);
 });
 const newTables=['xp_c_runtime','xp_c_policies','xp_content_authorizations','xp_activity_usage','xp_legacy_reward_approvals','xp_reward_entitlements','xp_progress_events','xp_progress_evidence'];
 const fresh=extra[8].actor;
 const qrow=async id=>(await db.query('select * from private.xp_reward_entitlements where claim_id=$1',[id])).rows[0];
 const history=async actor=>(await db.query('select * from private.xp_progress_history where actor_id=$1 order by skill_code,era,position',[actor])).rows;
 const countRows=(table,actor,c=db)=>scalar('select count(*)::int from private.'+table+' where actor_id=$1',[actor],c);
 const complete=(actor,skill,suffix,c=db)=>completion(actor,skill+'.'+suffix,c);
 const allBooks=async(actor,skill,from,to,d)=>{for(let i=from;i<=to;i++){await clock(day(d+Math.floor((i-from)/7)));await earn(actor,skill+'.book.'+i);}};
 await check('all new private tables/functions/view are closed, policies RLS, owner boundary survives accidental EXECUTE',async()=>{
  for(const role of['anon','authenticated','service_role']){
   for(const t of newTables){assert.equal(await scalar('select relrowsecurity from pg_class where oid=$1::regclass',['private.'+t]),true);assert.equal(await scalar('select has_table_privilege($1,$2,\'SELECT,INSERT,UPDATE,DELETE,TRUNCATE\')',[role,'private.'+t]),false);}
   for(const f of(await db.query("select oid::regprocedure::text signature,prosecdef,proconfig from pg_proc where pronamespace='private'::regnamespace and proname like 'xp_c_%'")).rows){
    assert.equal(f.prosecdef,false);assert.ok(f.proconfig.includes('search_path=""'));assert.equal(await scalar("select has_function_privilege($1,$2,'EXECUTE')",[role,f.signature]),false);
   }
   await rejects(()=>as(a,'select private.xp_c_process_rewards($1)',[actorA],role),['42501']);
  }
  assert.ok((await scalar("select reloptions from pg_class where oid='private.xp_progress_history'::regclass")).includes('security_invoker=true'));
  assert.equal(await scalar("select count(*)::int from pg_policies where tablename like 'xp_%'"),0);
  await assert.rejects(()=>tx(async c=>{await c.query('grant usage on schema private to service_role');await c.query('grant execute on all functions in schema private to service_role');await c.query('set local role service_role');await process(actorA,c);}),e=>e.code==='42501'&&/veritabanı sahibine/.test(e.message));
 });
 await check('60 of70 skill XP defers full32, next day pays same claim once without partial receipt',async()=>isolated(async()=>{
  await clock(day(8));for(const suffix of['orientation','course.1','course.2'])await earn(fresh,'plumbing.'+suffix);
  assert.deepEqual(await state(fresh,'plumbing'),{xp:'60',level:2});
  const m=modules.find(m=>m.skill==='plumbing'&&m.ordinal===1),id=await completion(fresh,m.code);const right=await qrow(id);
  assert.equal(right.amount,32);assert.equal((await oldAward(id)).claim_id,null);assert.deepEqual((await process(fresh)).paid,[]);assert.equal(await countRows('xp_award_receipts',fresh),3);
  assert.equal(await completion(fresh,m.code),id);await clock(day(9));assert.deepEqual((await process(fresh)).paid,[id]);
  assert.deepEqual(await state(fresh,'plumbing'),{xp:'92',level:2});assert.deepEqual(await qrow(id),right);assert.deepEqual(await oldAward(id),await oldAward(id));assert.deepEqual((await process(fresh)).paid,[]);
 }));
 await check('general110 applies across fields and deferred sources; new day resets consumption, never backdates',async()=>isolated(async()=>{
  await clock(day(8));for(const skill of['plumbing','business','basic_teaching'])await earn(fresh,modules.find(m=>m.skill===skill&&m.ordinal===1).code);
  const book1=await complete(fresh,'advanced_teaching','book.1'),book2=await complete(fresh,'business','book.1');await process(fresh);
  assert.equal(await scalar('select sum(awarded_xp)::int from private.xp_award_receipts where actor_id=$1',[fresh]),104);
  assert.equal((await process(fresh)).pending,1);await clock(day(9));await process(fresh);
  const rows=(await db.query('select * from private.xp_award_receipts where claim_id=any($1::uuid[])order by earned_at',[ [book1,book2] ])).rows;
  assert.deepEqual(rows.map(r=>r.awarded_xp),[8,8]);assert.deepEqual(rows.map(r=>r.earned_on),['2026-12-08','2026-12-09']);
 }));
 await check('per-skill FIFO preserves older32 while allowing another field; direct new receipt cannot bypass eligible old head',async()=>isolated(async()=>{
  await clock(day(8));for(const suffix of['orientation','course.1','course.2'])await earn(fresh,'plumbing.'+suffix);
  const old=await completion(fresh,modules.find(m=>m.skill==='plumbing'&&m.ordinal===1).code);await clock(day(8).replace('09:00:00','10:00:00'));
  const small=await complete(fresh,'plumbing','book.1'),other=await complete(fresh,'business','book.1');
  assert.deepEqual((await process(fresh)).paid,[other]);assert.equal(await scalar('select count(*)::int from private.xp_award_receipts where claim_id=$1',[small]),0);
  await clock(day(9));await rejects(()=>db.query('insert into private.xp_award_receipts(claim_id)values($1)',[small]));
  assert.deepEqual((await process(fresh)).paid,[old,small]);
 }));
 await check('practice consumes activity-day right, deferred payment next week consumes no second right',async()=>isolated(async()=>{
  await clock(day(7));for(const suffix of['orientation','course.1','course.2'])await earn(fresh,'plumbing.'+suffix); //60
  const id=await complete(fresh,'plumbing','practice.1');await process(fresh);assert.equal((await qrow(id)).amount,18);
  assert.equal(await scalar('select activity_day from private.xp_activity_usage where claim_id=$1',[id]),'2026-12-07');
  await rejects(()=>complete(fresh,'plumbing','practice.2'));assert.equal(await countRows('xp_activity_usage',fresh),1);
  await clock(day(14));await process(fresh);assert.equal(await scalar('select earned_on from private.xp_award_receipts where claim_id=$1',[id]),'2026-12-14');
  await complete(fresh,'plumbing','practice.2');assert.equal(await countRows('xp_activity_usage',fresh),2);
  await rejects(()=>complete(fresh,'plumbing','practice.3'));assert.equal(await completion(fresh,'plumbing.practice.1'),id);
 }));
 await check('Tuesday catch-up two, cumulative weekly7 and no failure/replay rights consumption',async()=>isolated(async()=>{
  await clock(day(8));await complete(fresh,'business','practice.1');await complete(fresh,'business','practice.2');
  await rejects(()=>complete(fresh,'business','practice.3'));assert.equal(await countRows('xp_activity_usage',fresh),2);
  for(let d=9;d<=13;d++){await clock(day(d));await complete(fresh,'business','practice.'+(d-6));}
  assert.equal(await countRows('xp_activity_usage',fresh),7);await rejects(()=>complete(fresh,'business','practice.8'));
  await completion(fresh,'business.practice.1');assert.equal(await countRows('xp_activity_usage',fresh),7);
  await clock(day(14));await process(fresh);assert.equal(await countRows('xp_activity_usage',fresh),7);
 }));
 await check('old paid practices retain historical budget; old unpaid practice cannot silently gain entitlement',async()=>isolated(async()=>{
  await rejects(()=>db.query('insert into private.xp_reward_entitlements(claim_id)values($1)',[legacyPractice]));
  assert.equal(await scalar('select count(*)::int from private.xp_reward_entitlements where claim_id=$1',[legacyPractice]),0);
  await clock(day(7));await rejects(()=>complete(extra[1].actor,'plumbing','practice.2'));
  await clock(day(8));await complete(extra[1].actor,'plumbing','practice.2');await rejects(()=>complete(extra[1].actor,'plumbing','practice.3'));
 }));
 await check('missing starters banks at most260; full8 above260 waits; late proof opens3 and preserved old reward',async()=>isolated(async()=>{
  await clock(day(1));await earn(fresh,'business.orientation');await allBooks(fresh,'business',1,31,2);
  assert.deepEqual(await state(fresh,'business'),{xp:'260',level:2});await clock(day(8));const blocked=await complete(fresh,'business','book.32');await process(fresh);
  assert.deepEqual(await state(fresh,'business'),{xp:'260',level:2});assert.equal(await scalar('select count(*)::int from private.xp_award_receipts where claim_id=$1',[blocked]),0);
  await clock(day(8).replace('09:00:00','10:00:00'));
  for(const m of modules.filter(m=>m.skill==='business'))await completion(fresh,m.code);
  assert.deepEqual(await state(fresh,'business'),{xp:'260',level:3});await clock(day(10));const paid=await process(fresh);assert.equal(paid.paid[0],blocked);
  assert.ok(Number((await state(fresh,'business')).xp)>260);await db.query('select private.a1_assert_actor($1)',[fresh]);
 }));
 await check('old15 pending32 claims import explicitly once, pay after old level transition, preserve every old receipt',async()=>isolated(async()=>{
  const oldReceipts=(await db.query('select * from private.xp_award_receipts where actor_id=$1 order by sequence',[actorA])).rows;
  const oldEvent=(await db.query('select * from private.xp_level_transitions where actor_id=$1',[actorA])).rows;
  const args=[actorA,'a22b_approved_20261128',1,'Disposable reviewed original policy1'];
  assert.equal(await scalar('select private.xp_c_import_starters($1,$2,$3,$4)',args),3);
  assert.equal(await scalar('select private.xp_c_import_starters($1,$2,$3,$4)',args),3);
  for(const id of legacyStarters)assert.equal((await qrow(id)).amount,32);
  await clock(day(15));await process(actorA);await clock(day(16));await process(actorA);assert.deepEqual(await state(actorA,'business'),{xp:'236',level:3});
  assert.deepEqual((await db.query('select * from private.xp_award_receipts where claim_id=any($1::uuid[])order by sequence',[oldReceipts.map(r=>r.claim_id)])).rows,oldReceipts);
  assert.deepEqual((await db.query('select * from private.xp_level_transitions where actor_id=$1',[actorA])).rows,oldEvent);
  assert.deepEqual((await process(actorA)).paid,[]);await db.query('select private.a1_assert_actor($1)',[actorA]);
 }));
 await check('L4/5/6 require cumulative1/3,2/6,3/10 middle proofs; bank700 cannot open7 even with all XP',async()=>isolated(async()=>{
  await clock(day(1));await earn(fresh,'business.orientation');await allBooks(fresh,'business',1,31,2); //260, level2
  await clock(day(7));for(const m of modules.filter(m=>m.skill==='business'))await completion(fresh,m.code);
  await complete(fresh,'business','middle_course.1');await complete(fresh,'business','middle_practice.1');
  await clock(day(8));await complete(fresh,'business','middle_practice.2');assert.equal((await state(fresh,'business')).level,3);
  await clock(day(9));await complete(fresh,'business','middle_practice.3');assert.equal((await state(fresh,'business')).level,4);
  await clock(day(10));await complete(fresh,'business','middle_practice.4');
  for(let i=32;i<=62;i++)await complete(fresh,'business','book.'+i);
  for(let d=11;d<=20;d++){await clock(day(d));await process(fresh);}
  assert.deepEqual(await state(fresh,'business'),{xp:'700',level:4});
  await clock(day(21));await complete(fresh,'business','middle_course.2');await complete(fresh,'business','middle_practice.5');assert.equal((await state(fresh,'business')).level,4);
  await clock(day(22));await complete(fresh,'business','middle_practice.6');assert.equal((await state(fresh,'business')).level,5);await complete(fresh,'business','middle_course.3');
  for(let i=7;i<=9;i++){await clock(day(i+16));await complete(fresh,'business','middle_practice.'+i);assert.equal((await state(fresh,'business')).level,5);}
  await clock(day(26));await complete(fresh,'business','middle_practice.10');assert.deepEqual(await state(fresh,'business'),{xp:'700',level:6});
  await complete(fresh,'business','book.63');assert.deepEqual((await process(fresh)).paid,[]);await db.query('select private.a1_assert_actor($1)',[fresh]);
  assert.equal(await scalar('select private.ensure_player_actor($1)',[extra[8].u]),fresh);
  assert.deepEqual((await db.query("select next_level from private.xp_progress_events where actor_id=$1 and kind='level'order by step",[fresh])).rows.map(r=>r.next_level),[1,2,3,4,5,6]);
 }));
 await check('basic practices and ordinary courses never count as middle successes; XP alone cannot bypass L4',async()=>isolated(async()=>{
  await clock(day(1));await earn(fresh,'business.orientation');await allBooks(fresh,'business',1,31,2);
  for(const m of modules.filter(m=>m.skill==='business'))await completion(fresh,m.code);
  await clock(day(8));for(let i=1;i<=3;i++)await complete(fresh,'business','course.'+i);
  await complete(fresh,'business','practice.1');await complete(fresh,'business','practice.2');await clock(day(9));await complete(fresh,'business','practice.3');
  assert.equal((await state(fresh,'business')).level,3);await process(fresh);assert.equal((await state(fresh,'business')).level,3);
 }));
 await check('440 ceiling at L3 defers full reward, middle1/3 later opens L4 without changing XP',async()=>isolated(async()=>{
  await clock(day(1));for(const m of modules.filter(m=>m.skill==='business'))await completion(fresh,m.code);
  for(let i=1;i<=43;i++)await complete(fresh,'business','book.'+i);
  for(let d=2;d<=12;d++){await clock(day(d));await process(fresh);}
  assert.deepEqual(await state(fresh,'business'),{xp:'440',level:3});const pending=await complete(fresh,'business','book.44');assert.deepEqual((await process(fresh)).paid,[]);
  await clock(day(21));await complete(fresh,'business','middle_course.1');await complete(fresh,'business','middle_practice.1');
  await clock(day(22));await complete(fresh,'business','middle_practice.2');await clock(day(23));await complete(fresh,'business','middle_practice.3');
  assert.deepEqual(await state(fresh,'business'),{xp:'440',level:4});await clock(day(24));assert.equal((await process(fresh)).paid[0],pending);
 }));
 await check('immutable rights/usage/progress cannot be deleted, re-targeted, truncated or directly used to change XP',async()=>{
  for(const t of newTables){if(await scalar('select count(*)::int from private.'+t))await rejects(()=>db.query('delete from private.'+t));await rejects(()=>db.query('truncate private.'+t+' cascade'));}
  await rejects(()=>db.query("update private.actor_skills set xp=999,level=6 where actor_id=$1 and skill='plumbing'",[actorB]));
  await rejects(()=>db.query("insert into private.xp_progress_events(actor_id,skill_code,kind,next_level)values($1,'plumbing','level',6)",[actorB]));
  await rejects(()=>db.query('update private.actor_skills set xp=1 where actor_id=$1',[bot]));await db.query('select private.a1_assert_actor($1)',[bot]);
 });
 await check('unapproved renamed source, alias of same logical content, random claim and client XP cannot mint rights',async()=>isolated(async()=>{
  await def('plumbing.book.alias','plumbing','book');const n=await countRows('xp_reward_entitlements',fresh);
  await rejects(()=>complete(fresh,'plumbing','book.alias'));
  const logical=await scalar("select logical_content_id from private.xp_content_authorizations where definition_code='plumbing.book.1'");
  await rejects(()=>authorize('plumbing.book.alias','study',logical),['23505']);
  await rejects(()=>db.query('insert into private.xp_reward_entitlements(claim_id,amount)values($1,999)',[uuid()]),['P0002','23503']);
  await rejects(()=>db.query('select private.award_verified_xp($1,999)',[oldClaim]),['42883']);
  assert.equal(await countRows('xp_reward_entitlements',fresh),n);
 }));
 await check('forged receipt actor, amount, policy and past date are replaced by pinned entitlement and server day',async()=>isolated(async()=>{
  await clock(day(8));const id=await complete(fresh,'plumbing','book.1');
  const r=(await db.query(`insert into private.xp_award_receipts(claim_id,actor_id,skill_code,awarded_xp,policy_id,policy_version,earned_at,earned_on,week_start)
   values($1,$2,'business',999,'fake',99,'1970-01-01','1970-01-01','1970-01-01')returning *`,[id,actorA])).rows[0];
  assert.equal(r.actor_id,fresh);assert.equal(r.skill_code,'plumbing');assert.equal(r.awarded_xp,8);assert.equal(r.policy_version,1);assert.equal(r.earned_on,'2026-12-08');
  await db.query('select private.a1_assert_actor($1)',[fresh]);
 }));
 await check('failed receipt transaction leaves no partial XP/history; failed completion consumes no right or claim',async()=>isolated(async()=>{
  await clock(day(8));const id=await complete(fresh,'plumbing','book.1');
  await rejects(async()=>{
   await db.query("create function pg_temp.c_fail()returns trigger language plpgsql as $$begin raise exception using errcode='23514',message='fixture failure';end$$");
   await db.query('create trigger zz_c_fail after insert on private.xp_award_receipts for each row execute function pg_temp.c_fail()');await process(fresh);
  });
  assert.deepEqual(await state(fresh,'plumbing'),{xp:'0',level:0});assert.equal(await countRows('xp_award_receipts',fresh),0);assert.equal(await countRows('xp_progress_events',fresh),0);assert.equal(await countRows('xp_reward_entitlements',fresh),1);
  await rejects(async()=>{
   await db.query("create function pg_temp.c_fail_completion()returns trigger language plpgsql as $$begin raise exception using errcode='23514',message='fixture completion failure';end$$");
   await db.query('create trigger zz_c_fail_completion after insert on private.xp_verified_completions for each row execute function pg_temp.c_fail_completion()');await complete(fresh,'plumbing','practice.1');
  });
  assert.equal(await countRows('xp_activity_usage',fresh),0);assert.equal(await countRows('xp_reward_entitlements',fresh),1);
  assert.deepEqual((await process(fresh)).paid,[id]);
 }));
 await check('mixed policy versions fail closed without changing entitlement amount, old consumption or chronology',async()=>isolated(async()=>{
  await clock(day(8));await earn(fresh,'plumbing.orientation');const old=await complete(fresh,'plumbing','book.1');const snapshot=await qrow(old);
  await db.query("insert into private.xp_policies select policy_id,2,thresholds,rewards,general_daily,skill_daily,practice_daily,practice_weekly,'Disposable equivalent policy2',created_at from private.xp_policies where version=1");
  await db.query('update private.xp_runtime set policy_version=2');await rejects(()=>process(fresh),['42501']); // no approved progress rows
  await db.query('insert into private.xp_c_policies select policy_id,2,target_level,minimum_xp,bank_limit,starter_count,middle_courses,middle_practices from private.xp_c_policies where version=1');
  const newer=await complete(fresh,'business','book.1');assert.deepEqual((await process(fresh)).paid,[newer]);assert.deepEqual(await qrow(old),snapshot);
  assert.equal(await scalar('select private.xp_c_blocker($1)',[old]),'policy_version');
  await db.query('update private.xp_runtime set policy_version=1');assert.deepEqual((await process(fresh)).paid,[old]);
  assert.equal(await scalar('select sum(awarded_xp)::int from private.xp_award_receipts where actor_id=$1',[fresh]),28);
 }));
 await check('ban/member loss/revocation pause or cancel payment without deleting rights; paid history never silently decreases',async()=>isolated(async()=>{
  await clock(day(8));const id=await complete(fresh,'plumbing','book.1');
  const sanction=async action=>{
   await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[staff,JSON.stringify({sub:staff,aal:'aal2'})]);
   await db.query('select public.staff_sanction($1,$2,null,$3,$4)',[extra[8].u,action,uuid(),'Disposable queue sanction']);
  };
  await sanction('ban');await rejects(()=>process(fresh),['42501']);assert.equal(await countRows('xp_reward_entitlements',fresh),1);await sanction('unban');
  await db.query('savepoint member_fixture');await db.query('delete from public.memberships where user_id=$1',[extra[8].u]);await rejects(()=>process(fresh),['42501']);await db.query('rollback to savepoint member_fixture');
  await db.query("insert into private.xp_completion_revocations(claim_id,reason)values($1,'Disposable canceled before payment')",[id]);assert.deepEqual((await process(fresh)).paid,[]);assert.equal(await countRows('xp_reward_entitlements',fresh),1);
  const paid=await earn(fresh,'plumbing.book.2');const before=await history(fresh);
  await db.query("insert into private.xp_completion_revocations(claim_id,reason)values($1,'Disposable paid evidence later invalid')",[paid]);
  await process(fresh);assert.deepEqual(await history(fresh),before);assert.deepEqual(await state(fresh,'plumbing'),{xp:'8',level:0});
 }));
 await check('Turkey Sunday/monday midnight separates activity week and payment day, preserving new Monday right',async()=>isolated(async()=>{
  await clock('2026-12-06T20:59:59Z');const id=await complete(fresh,'business','practice.1');
  await clock('2026-12-06T21:00:00Z');await process(fresh);
  assert.equal(await scalar('select activity_day from private.xp_activity_usage where claim_id=$1',[id]),'2026-12-06');
  assert.equal(await scalar('select week_start from private.xp_activity_usage where claim_id=$1',[id]),'2026-11-30');
  assert.equal(await scalar('select earned_on from private.xp_award_receipts where claim_id=$1',[id]),'2026-12-07');
  await complete(fresh,'business','practice.2');await rejects(()=>complete(fresh,'business','practice.3'));
 }));
 await check('C disabled stops both completion and payment but leaves pending right and existing game access intact',async()=>isolated(async()=>{
  await clock(day(8));const id=await complete(fresh,'plumbing','book.1');await db.query('update private.xp_c_runtime set enabled=false');
  await rejects(()=>process(fresh),['42501']);await rejects(()=>complete(fresh,'plumbing','book.2'),['42501']);
  assert.equal((await qrow(id)).amount,8);assert.equal((await as(actorless,'select public.my_actor()')).rows[0].my_actor,null);
  const initialized=await scalar('select private.ensure_player_actor($1)',[actorless]);assert.equal(await scalar('select count(*)::int from private.actor_skills where actor_id=$1 and xp=0 and level=0',[initialized]),4);
  assert.equal(await countRows('xp_reward_entitlements',initialized),0);
 }));
 await check('completion-time+claim tie order is deterministic and new arrivals cannot displace eligible old32',async()=>isolated(async()=>{
  await clock(day(8));for(const x of['orientation','course.1','course.2'])await earn(fresh,'plumbing.'+x);
  const old=await completion(fresh,modules.find(m=>m.skill==='plumbing'&&m.ordinal===1).code);await clock(day(9));
  const ids=[];for(let i=1;i<=3;i++)ids.push(await complete(fresh,'business','book.'+i));
  const out=await process(fresh);assert.equal(out.paid[0],old);assert.deepEqual(out.paid.slice(1),ids.sort());
 }));
 await check('two concurrent payment processors pay the same source once and retain a coherent combined chronology',async()=>{
  await clock(day(8));const actor=extra[2].actor,id=await complete(actor,'plumbing','book.1');
  const results=await Promise.all([tx(c=>process(actor,c)),tx(c=>process(actor,c))]);assert.equal(results.flatMap(r=>r.paid).filter(x=>x===id).length,1);
  assert.deepEqual(await state(actor,'plumbing'),{xp:'8',level:0});await db.query('select private.a1_assert_actor($1)',[actor]);
 });
 await check('parallel Tuesday activity completions cannot exceed2 even while no XP is paid',async()=>{
  await clock(day(8));const actor=extra[3].actor;
  const results=await Promise.allSettled([1,2,3].map(i=>tx(c=>complete(actor,'business','practice.'+i,c))));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,2);assert.equal(results.filter(r=>r.status==='rejected').length,1);
  assert.equal(await countRows('xp_activity_usage',actor),2);assert.equal(await countRows('xp_reward_entitlements',actor),2);assert.equal(await countRows('xp_award_receipts',actor),0);
  await clock(day(14));await process(actor);assert.deepEqual(await state(actor,'business'),{xp:'36',level:1});assert.equal(await countRows('xp_activity_usage',actor),2);
 });
 // The same transaction-lock harness as prior XP tests, no real worker/clock system.
 async function overlap(hold,op){
  const one=new pg.Client({connectionString:url.href}),two=new pg.Client({connectionString:url.href});await one.connect();await two.connect();let pending;
  try{
   await one.query('begin');await hold(one);const pid=await scalar('select pg_backend_pid()',[],two);
   pending=op(two).then(r=>({ok:true,r}),e=>({ok:false,code:e.code}));let waiting=false;
   for(let i=0;i<100;i++){waiting=await scalar("select wait_event_type='Lock'from pg_stat_activity where pid=$1",[pid]);if(waiting)break;await new Promise(r=>setTimeout(r,20));}
   assert.equal(waiting,true);await one.query('commit');return await pending;
  }finally{await one.query('rollback');if(pending)await pending;await one.end();await two.end();}
 }
 await check('source revoked while processor waits is never paid; immutable cancel/right remain',async()=>{
  await clock(day(8));const actor=extra[4].actor,id=await complete(actor,'plumbing','book.1');
  const result=await overlap(c=>c.query("insert into private.xp_completion_revocations(claim_id,reason)values($1,'Disposable parallel revoke')",[id]),c=>process(actor,c));
  assert.equal(result.ok,true);assert.deepEqual(result.r.paid,[]);assert.deepEqual(await state(actor,'plumbing'),{xp:'0',level:0});assert.equal(await countRows('xp_reward_entitlements',actor),1);
 });
 await check('server payment day is sampled after midnight lock wait, not reservation or caller day',async()=>{
  const actor=extra[5].actor;await clock('2026-12-06T20:59:59Z');const id=await complete(actor,'plumbing','book.1');
  const result=await overlap(async c=>{await c.query('select private.xp_lock_runtime()');await clock('2026-12-06T21:00:00Z',c);},c=>process(actor,c));
  assert.equal(result.ok,true);assert.equal(await scalar('select earned_on from private.xp_award_receipts where claim_id=$1',[id]),'2026-12-07');
 });
 await check('pending payments and last successes serialize in opposite orders without skipping stage3 or changing old facts',async()=>{
  await clock(day(1));const actor=extra[6].actor;await earn(actor,'business.orientation');await allBooks(actor,'business',1,31,2);
  const ms=modules.filter(m=>m.skill==='business');await clock(day(8));await completion(actor,ms[0].code);await completion(actor,ms[1].code);
  const result=await overlap(c=>process(actor,c),c=>completion(actor,ms[2].code,c));assert.equal(result.ok,true);
  assert.deepEqual(await state(actor,'business'),{xp:'260',level:3});await clock(day(9));await process(actor);
  assert.ok(Number((await state(actor,'business')).xp)>260);assert.equal((await state(actor,'business')).level,3);await db.query('select private.a1_assert_actor($1)',[actor]);
 });
 await check('two processors across fields cannot turn104 into112 or exceed global110',async()=>{
  const actor=extra[7].actor;await clock(day(8));for(const skill of['plumbing','business','basic_teaching'])await earn(actor,modules.find(m=>m.skill===skill&&m.ordinal===1).code);
  await complete(actor,'advanced_teaching','book.1');await complete(actor,'business','book.1');
  await Promise.all([tx(c=>process(actor,c)),tx(c=>process(actor,c))]);assert.equal(await scalar('select sum(awarded_xp)::int from private.xp_award_receipts where actor_id=$1',[actor]),104);
 });
 await check('deactivation committed ahead of waiting processor preserves full pending entitlement',async()=>{
  const actor=extra[5].actor;await clock(day(8));const id=await complete(actor,'business','book.1');
  const out=await overlap(c=>c.query('update private.xp_c_runtime set enabled=false'),c=>process(actor,c));assert.deepEqual(out,{ok:false,code:'42501'});
  assert.equal((await qrow(id)).amount,8);await db.query('update private.xp_c_runtime set enabled=true');
 });
 await check('last success first then overlapping processor safely resumes banked rewards and audit sequence',async()=>{
  const actor=extra[4].actor;await clock(day(1));await earn(actor,'business.orientation');await allBooks(actor,'business',1,31,2);
  await clock(day(8));const ms=modules.filter(m=>m.skill==='business');await completion(actor,ms[0].code);await completion(actor,ms[1].code);
  const out=await overlap(c=>completion(actor,ms[2].code,c),c=>process(actor,c));assert.equal(out.ok,true);
  assert.equal((await state(actor,'business')).level,3);assert.ok(Number((await state(actor,'business')).xp)>260);await db.query('select private.a1_assert_actor($1)',[actor]);
 });
 await check('unified audit independent check rejects orphan/incorrect canonical data; old public economy/chat/roles stay unchanged',async()=>{
  await rejects(()=>db.query("update private.actor_skills set level=6 where actor_id=$1 and skill='plumbing'",[actorB]));
  const stable=oldTables.filter(t=>t.schemaname!=='private'||['actors','bot_profiles','bot_teaching_fields','npc_worlds','npc_population_plans','npc_homes','npc_buildings','npc_plan_approvals','staff_roles','staff_assignments','staff_role_permissions'].includes(t.tablename));
  assert.deepEqual(await hashes(stable),Object.fromEntries(stable.map(t=>[t.schemaname+'.'+t.tablename,before[t.schemaname+'.'+t.tablename]])));
  assert.equal(await scalar('select count(*)::int from private.actor_skills where actor_id=$1 and xp<>0',[bot]),0);
 });
 const {runTrustedLearningUpgrade}=await import('./trusted-learning-upgrade.mjs');
 await runTrustedLearningUpgrade({db,check});
 const {runTimedUpgrade}=await import('./timed-learning-upgrade.mjs');
 await runTimedUpgrade({db,check});
 console.log(`${count} A2-2c disposable deferred/progress groups passed (33 original + d/2 and timed-model upgrade preservation). Production OFF; no real Auth/MFA/Realtime.`);
}finally{await db.end();await admin.query('drop database apartman_a22b_xp with(force)');await admin.end();}
