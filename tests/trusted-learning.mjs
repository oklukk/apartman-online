// Genuine PostgreSQL transactions/constraints, SYNTHETIC auth rows/claims. No Auth HTTP here.
import pg from 'pg';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {bootstrap,connect,join,asPlayer,snapshot,dbName,insertTestBan} from './fixtures/trusted-learning/database.mjs';
import {assessmentFixtures,installAssessmentFixtures,installVariant} from './fixtures/trusted-learning/definitions.mjs';
const admin=new pg.Client({connectionString:'postgresql://postgres:local-test-only@127.0.0.1:55432/postgres'});
await admin.connect();await admin.query('create database '+dbName);const db=await connect();
const scalar=async(sql,args=[],c=db)=>Object.values((await c.query(sql,args)).rows[0])[0];
let groups=0;
const check=async(name,fn)=>{await fn();groups++;console.log('PASS',name);};
const reject=async(fn,codes=['42501','23514','22023','23502'])=>assert.rejects(fn,e=>{assert.ok(codes.includes(e.code),e.code+':'+e.message);return true;});
const exp=()=>Math.floor(Date.now()/1000)+3600;
const start=(u,s,m,c=db)=>scalar('select private.learning_start($1,$2,$3,$4)',[u,s,exp(),m],c);
const submit=(u,s,a,answer,c=db)=>scalar('select private.learning_submit($1,$2,$3,$4,$5)',[u,s,exp(),a,answer],c);
const modules=await assessmentFixtures();const all=modules.flatMap(m=>m.variants);
const answer=a=>all.find(v=>v.question.id===a.question.id&&v.question.version===a.question.version).expected;
const u=crypto.randomUUID(),v=crypto.randomUUID(),s=crypto.randomUUID(),z=crypto.randomUUID();let actor,other;
async function tx(fn){const c=await connect();try{await c.query("begin;set local statement_timeout='10s'");const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{await c.end();}}
try{
 const migration=await bootstrap(db);
 for(const[id,name]of[[u,'learning_server_a'],[v,'learning_server_b']])await db.query('insert into auth.users(id,raw_user_meta_data,email_confirmed_at)values($1,$2,now())',[id,{username:name}]);
 await db.query('insert into auth.sessions(id,user_id)values($1,$2),($3,$4)',[s,u,z,v]);actor=await join(db,u);other=await join(db,v);
 await asPlayer(db,u,"select public.player_action('job','technical')");await asPlayer(db,u,"select public.send_message('Korunan sunucu değerlendirme mesajı')");
 await asPlayer(db,u,'select public.cast_vote($1,true)',[await scalar('select id from public.polls limit 1')]);
 await db.query('select private.run_v02()');
 const npcSpec={code:'trusted_fixture_plan',scope:'pilot',population_limit:2,required_teaching_fields:['plumbing','business'],buildings:[{key:'trusted_fixture_home',name:'Disposable NPC',capacity:12}],bots:['plumbing','business'].map((field,i)=>({key:'test_'+field,name:'Disposable educator '+i,building_key:'trusted_fixture_home',home_number:i+1,role:'lecturer',field,teaching_fields:[field],levels:{[field]:6,basic_teaching:5,advanced_teaching:3}}))};
 const world=await scalar("select private.register_npc_world('trusted_fixture_world','pilot',2,'fixture-ref','Disposable population')");
 const approval=await scalar("select private.approve_npc_plan($1,$2,'fixture-ref','Disposable approval')",[world,npcSpec]);await db.query('select private.provision_npc_plan($1)',[approval]);
 const before=await snapshot(db);
 const oldFunctions=(await db.query("select p.oid,pg_get_functiondef(p.oid)def,p.proacl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('private','public','auth','cron')")).rows;
 await check('empty additive migration preserves all old rows, source journals, game function bodies and ACLs; rollback is safe',async()=>{
  await db.query('begin');await db.query(migration);await db.query('rollback');assert.deepEqual(await snapshot(db),before);
  await db.query('begin');await db.query(migration);await db.query('commit');
  const after=await snapshot(db);for(const t in before)assert.deepEqual(after[t],before[t],t);
  for(const f of oldFunctions)assert.deepEqual((await db.query('select pg_get_functiondef($1::oid)def,proacl from pg_proc where oid=$1',[f.oid])).rows[0],{def:f.def,proacl:f.proacl});
  assert.equal(await scalar("select mode from private.learning_service_runtime"),'disabled');
  await reject(()=>start(u,s,modules[0].code));
 });
 await db.query('select private.learning_set_disposable(true)');await installAssessmentFixtures(db,modules);
 await check('pre-existing evaluator role memberships are rejected without altering any existing role',async()=>{
  const roleGuard=migration.slice(migration.indexOf('do $$'),migration.indexOf('end $$;')+7);
  await db.query('begin');await db.query('grant authenticated to apartman_learning_evaluator');await db.query('savepoint denied');
  await reject(()=>db.query(roleGuard),['P0001']);await db.query('rollback');
  assert.equal(await scalar("select count(*)::int from pg_auth_members where member='apartman_learning_evaluator'::regrole or roleid='apartman_learning_evaluator'::regrole"),0);
 });
 const stable=await snapshot(db,"schemaname in('public','auth','cron')or(schemaname='private'and tablename not like 'learning_%'and tablename<>'xp_source_claims')");
 await check('all API roles and evaluator have no table writes/read; only three narrow checked functions are granted',async()=>{
  for(const role of['anon','authenticated','service_role','apartman_learning_evaluator']){
   const tables=(await db.query("select tablename from pg_tables where schemaname='private'and tablename like 'learning_%'")).rows;
   for(const{tablename:t}of tables)for(const p of['SELECT','INSERT','UPDATE','DELETE','TRUNCATE'])assert.equal(await scalar('select has_table_privilege($1,$2,$3)',[role,'private.'+t,p]),false);
   for(const{tablename:t}of tables)assert.equal(await scalar('select relrowsecurity from pg_class where oid=$1::regclass',['private.'+t]),true);
   if(role!=='apartman_learning_evaluator')assert.equal(await scalar("select has_function_privilege($1,'private.learning_start(uuid,uuid,bigint,text)','EXECUTE')",[role]),false);
  }
  const allowed=(await db.query("select p.proname,p.prosecdef,p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private'and has_function_privilege('apartman_learning_evaluator',p.oid,'EXECUTE')")).rows;
  assert.deepEqual(allowed.map(x=>x.proname).sort(),['learning_actor_context','learning_start','learning_submit']);
  for(const f of allowed){assert.equal(f.prosecdef,true);assert.ok(f.proconfig.includes('search_path=""'));}
  await tx(async c=>{await c.query('set local role authenticated');await reject(()=>start(u,s,modules[0].code,c));});
 });
 await check('real player actor/owned active skill/account/session are required; subject cannot use another session',async()=>{
  await reject(()=>start(u,z,modules[0].code));await reject(()=>start(v,s,modules[0].code));
  await reject(()=>start(u,crypto.randomUUID(),modules[0].code));
  await reject(()=>scalar('select private.learning_start($1,$2,$3,$4)',[u,s,1,modules[0].code]));
  await reject(async()=>start(await scalar('select actor_id from private.bot_profiles limit 1'),s,modules[0].code));
 });
 await check('second/third module require nonrevoked canonical success, not another field or old draft evidence',async()=>{
  await reject(()=>start(u,s,modules[1].code));await reject(()=>start(u,s,modules[2].code));
 });
 let attempt=await start(u,s,modules[0].code);
 await check('server supplies an opaque attempt and public question only; parallel starts reuse one pending attempt',async()=>{
  assert.equal(attempt.status,'attempt_ready');assert.equal(attempt.module_code,modules[0].code);
  assert.ok(!/expected|definition_hash|answer_hash|rubric|pass_feedback/.test(JSON.stringify(attempt)));
  const two=await Promise.all([tx(c=>start(u,s,modules[0].code,c)),tx(c=>start(u,s,modules[0].code,c))]);assert.equal(two[0].attempt_id,attempt.attempt_id);assert.equal(two[1].attempt_id,attempt.attempt_id);
 });
 await check('foreign/fabricated attempt rejected; failed answer has no proof/source/practice/XP and is terminal',async()=>{
  await reject(()=>submit(v,z,attempt.attempt_id,answer(attempt)));await reject(()=>submit(u,s,crypto.randomUUID(),answer(attempt)));
  const r=await submit(u,s,attempt.attempt_id,{completed:true,xp:999});assert.equal(r.status,'retry');assert.equal(await scalar('select count(*)::int from private.learning_success_evidence'),0);assert.equal(await scalar('select count(*)::int from private.xp_source_claims'),0);
  assert.deepEqual(await submit(u,s,attempt.attempt_id,{completed:true,xp:999}),r);
  await reject(()=>submit(u,s,attempt.attempt_id,answer(attempt)));
 });
 const failedVariant=attempt.question.id;
 attempt=await start(u,s,modules[0].code);assert.notEqual(attempt.question.id,failedVariant);let proof;
 await check('two concurrent valid submissions produce one canonical evidence/source, replay returns same result, no XP side effect',async()=>{
  const r=await Promise.all([tx(c=>submit(u,s,attempt.attempt_id,answer(attempt),c)),tx(c=>submit(u,s,attempt.attempt_id,answer(attempt),c))]);assert.deepEqual(r[0],r[1]);proof=r[0];assert.equal(proof.status,'verified_success');assert.equal(proof.xp_awarded,false);
  assert.deepEqual(await submit(u,s,attempt.attempt_id,answer(attempt)),proof);assert.equal(await scalar('select count(*)::int from private.learning_success_evidence'),1);assert.equal(await scalar('select count(*)::int from private.xp_source_claims'),1);
  assert.equal(await scalar('select count(*)::int from private.xp_verified_completions'),0);assert.equal(await scalar('select count(*)::int from private.xp_reward_entitlements'),0);assert.equal(await scalar('select count(*)::int from private.xp_award_receipts'),0);
  assert.equal(await scalar('select sum(xp)::int from private.actor_skills'),0);
 });
 await check('another variant/start cannot generate another success or source; public evidence excludes hidden digest/answer',async()=>{
  assert.deepEqual(await start(u,s,modules[0].code),proof);assert.ok(!/hash|expected|answer|claim/.test(JSON.stringify(proof)));
  assert.equal(await scalar('select count(*)::int from private.learning_attempts where actor_id=$1 and module_code=$2',[actor,modules[0].code]),2);
  await reject(()=>start(u,s,modules[4].code));
 });
 await check('all four sequential paths complete; each of24 stored rubrics grades valid/invalid responses independently',async()=>{
  for(const variant of all){assert.equal(await scalar('select private.a22_answer_matches($1,$2,$2)',[variant.question.kind,variant.expected]),true);assert.equal(await scalar('select private.a22_answer_matches($1,$2,$3)',[variant.question.kind,variant.expected,{completed:true}]),false);}
  for(const m of modules){
   if(m.code===modules[0].code)continue;
   const a=await start(u,s,m.code);const r=await submit(u,s,a.attempt_id,answer(a));assert.equal(r.status,'verified_success');
  }
  assert.equal(await scalar('select count(*)::int from private.learning_success_evidence where actor_id=$1',[actor]),12);
  assert.equal(await scalar('select count(*)::int from private.learning_assessment_definitions'),24);
 });
 await check('old draft/source reservation is reused only after a new genuine assessment; draft alone never qualifies',async()=>{
  const m=modules[0];
  const legacy=JSON.parse(await readFile('tests/fixtures/learning/starter-modules.json','utf8')).modules[0];
  await db.query(`insert into private.learning_module_drafts(module_code,version,title_tr,description_tr,goal_tr,task_tr,success_criterion_tr,prompt,assessment_kind,expected_answer,success_feedback_tr,failure_feedback_tr)
   values($1,1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[legacy.code,legacy.titleTr,legacy.descriptionTr,legacy.goalTr,legacy.taskTr,legacy.successCriterionTr,legacy.prompt,legacy.assessmentKind,legacy.expectedAnswer,legacy.successFeedbackTr,legacy.failureFeedbackTr]);
  const claim=await scalar('select private.stage_learning_evidence_draft($1,$2,1,$3)',[other,m.code,legacy.expectedAnswer]);
  const oldDraft=await snapshot(db,"schemaname='private'and tablename='learning_evidence_drafts'");
  await reject(()=>start(v,z,modules[1].code));
  const a=await start(v,z,m.code);
  const oldClaim=(await db.query('select * from private.xp_source_claims where id=$1',[claim])).rows[0];
  const r=await submit(v,z,a.attempt_id,answer(a));
  assert.equal(await scalar('select claim_id from private.learning_success_evidence where id=$1',[r.evidence_id]),claim);
  assert.deepEqual((await db.query('select * from private.xp_source_claims where id=$1',[claim])).rows[0],oldClaim);
  assert.deepEqual(await snapshot(db,"schemaname='private'and tablename='learning_evidence_drafts'"),oldDraft);
 });
 await check('published assessment revisions cannot rewrite old attempt/evidence; old attempt still grades against old immutable revision',async()=>{
  const m=modules[1],a=await start(v,z,m.code),variant=m.variants.find(x=>x.question.id===a.question.id);
  await installVariant(db,m.code,{...variant,question:{...variant.question,version:variant.question.version+10,title:'SENTETİK yeni sürüm'}});
  const r=await submit(v,z,a.attempt_id,answer(a));assert.equal(r.status,'verified_success');
  assert.equal(await scalar('select revision from private.learning_success_evidence where id=$1',[r.evidence_id]),a.question.version);
  await reject(()=>db.query('update private.learning_assessment_definitions set expected_answer=$1 where module_code=$2',[{},m.code]));
 });
 await check('forced transaction failure/rollback leaves no attempt result, evidence, source or XP half write',async()=>{
  const a=await start(v,z,modules[2].code);const before=await snapshot(db);
  await assert.rejects(()=>tx(async c=>{await submit(v,z,a.attempt_id,answer(a),c);throw Error('rollback fixture');}),/rollback fixture/);
  assert.deepEqual(await snapshot(db),before);
  assert.equal((await submit(v,z,a.attempt_id,answer(a))).status,'verified_success');
 });
 await check('legacy verified namespace collision fails closed; no second source, proof or accepted result remains',async()=>{
  const m=modules[3],a=await start(v,z,m.code);
  await scalar("select private.reserve_xp_source('verified_learning',private.xp_completion_source_id($1,$2,'starter'),$1,$3,$4)",[other,m.code,m.skill,'verified completion:'+m.code]);
  const before=await snapshot(db);await reject(()=>submit(v,z,a.attempt_id,answer(a)));assert.deepEqual(await snapshot(db),before);
 });
 await check('hidden question fields/null IDs and leaked rubric shapes cannot be registered; no API role can read keys',async()=>{
  const m=modules[0],v=m.variants[0];
  for(const changes of [{expected_answer:v.expected},{id:null},{options:[{id:null,label:'Null'},{id:'valid',label:'Valid'}]},{items:{expected:v.expected}}])await reject(()=>installVariant(db,m.code,{...v,question:{...v.question,...changes,version:100}}));
 });
 await check('audit digest independently reconciles canonical source, attempt, result, revision and server timestamp',async()=>{
  assert.equal(await scalar(`select bool_and(e.evidence_hash=sha256(convert_to(jsonb_build_object('evidence',e.id,'user',a.user_id,'actor',a.actor_id,'skill',a.skill_code,'module',a.module_code,'variant',a.variant_id,'revision',a.revision,'attempt',a.id,'session',r.verified_session,'claim',c.id,'source',c.source_id,'definition',encode(d.definition_hash,'hex'),'answer',encode(r.answer_hash,'hex'),'result','passed','verified_at',extract(epoch from r.evaluated_at))::text,'UTF8')))
   from private.learning_success_evidence e join private.learning_attempts a on a.id=e.attempt_id join private.learning_attempt_results r on r.attempt_id=a.id join private.xp_source_claims c on c.id=e.claim_id join private.learning_assessment_definitions d on(d.module_code,d.variant_id,d.revision)=(a.module_code,a.variant_id,a.revision)`),true);
 });
 await check('revoked unanswered assessment cannot grade; another permitted variant can replace it without a new source',async()=>{
  const a=await start(v,z,modules[9].code);
  await db.query("insert into private.learning_assessment_revocations(module_code,variant_id,revision,reason)values($1,$2,$3,'Disposable assessment withdrawal')",[a.module_code,a.question.id,a.question.version]);
  await reject(()=>submit(v,z,a.attempt_id,answer(a)));
  const replacement=await start(v,z,modules[9].code);assert.notEqual(replacement.question.id,a.question.id);
  assert.equal(await scalar('select count(*)::int from private.learning_success_evidence where actor_id=$1 and module_code=$2',[other,a.module_code]),0);
 });
 await check('technical attempt expiry gives no success/source; a new attempt opens without gameplay penalty',async()=>{
  const a=await scalar('select private.learning_start($1,$2,$3,$4)',[v,z,Math.floor(Date.now()/1000)+2,modules[6].code]);
  await db.query('select pg_sleep(2.05)');const before=await snapshot(db);
  await reject(()=>submit(v,z,a.attempt_id,answer(a)));assert.deepEqual(await snapshot(db),before);
  assert.notEqual((await start(v,z,modules[6].code)).attempt_id,a.attempt_id);
 });
 await check('runtime deactivation ordered before a waiting mutation denies it atomically',async()=>{
  const locker=await connect();await locker.query('begin');await locker.query('select * from private.xp_runtime for update');
  let pid;const pending=tx(async c=>{pid=await scalar('select pg_backend_pid()',[],c);return start(v,z,modules[6].code,c);}).then(value=>({value}),error=>({error}));
  let blocked=false;for(let i=0;i<100;i++){if(pid&&await scalar("select coalesce((select wait_event_type='Lock'from pg_stat_activity where pid=$1),false)",[pid])){blocked=true;break;}await new Promise(r=>setTimeout(r,20));}
  assert.equal(blocked,true);await locker.query('select private.learning_set_disposable(false)');await locker.query('commit');await locker.end();
  assert.equal((await pending).error?.code,'42501');await db.query('select private.learning_set_disposable(true)');
 });
 await check('immutable proof/revocation audit cannot be removed or reused; revoked proof blocks dependent access and replay',async()=>{
  await reject(()=>db.query('delete from private.learning_success_evidence where id=$1',[proof.evidence_id]));
  await reject(()=>db.query('truncate private.learning_attempt_results cascade'));
  await db.query("insert into private.learning_success_revocations(evidence_id,reason)values($1,'Disposable evidence cancellation')",[proof.evidence_id]);
  await reject(()=>submit(u,s,attempt.attempt_id,answer(attempt)));await reject(()=>start(u,s,modules[1].code));
 });
 await check('membership loss, account ban/closure, session revocation and sanctions are rechecked after contended locks',async()=>{
  // Rollback every access-state change so existing fixture records stay intact.
  for(const sql of ["delete from public.memberships where user_id=$1","update auth.users set banned_until=now()+interval '1 hour' where id=$1","update auth.users set deleted_at=now() where id=$1","delete from auth.sessions where user_id=$1"]){
   await db.query('begin');await db.query(sql,[v]);await db.query('savepoint denied');await reject(()=>start(v,z,modules[3].code));await db.query('rollback');
  }
  await db.query('begin');await insertTestBan(db,v,u);await db.query('savepoint denied');await reject(()=>start(v,z,modules[6].code));await db.query('rollback');
  const locker=await connect();await locker.query('begin');await locker.query('select * from private.xp_runtime for update');
  let waiterPid;const waiting=tx(async c=>{waiterPid=await scalar('select pg_backend_pid()',[],c);return start(v,z,modules[3].code,c);});
  let blocked=false;for(let i=0;i<100;i++){if(waiterPid&&await scalar("select coalesce((select wait_event_type='Lock'from pg_stat_activity where pid=$1),false)",[waiterPid])){blocked=true;break;}await new Promise(r=>setTimeout(r,20));}assert.equal(blocked,true,'waiter must actually reach the runtime lock');
  await locker.query('delete from auth.sessions where user_id=$1',[v]);await locker.query('commit');await locker.end();await reject(()=>waiting);
 });
 await check('all old game/XP/NPC/permission/cron state remains byte-equivalent; production and both XP runtimes stay OFF',async()=>{
  // Only the deliberate synthetic session revocation above changed an old Auth row.
  const after=await snapshot(db,"schemaname in('public','cron')or(schemaname='private'and tablename not like 'learning_%'and tablename<>'xp_source_claims')");
  for(const t in after)assert.deepEqual(after[t],stable[t],t);
  assert.equal(await scalar("select mode from private.xp_runtime"),'disabled');assert.equal(await scalar('select enabled from private.xp_c_runtime'),false);
  await db.query('select private.learning_set_disposable(false)');await reject(()=>start(u,s,modules[0].code));
 });
 console.log(`${groups} trusted-learning PostgreSQL groups passed. Auth rows are SYNTHETIC here; run test:learning-auth separately. No XP or live service.`);
}finally{await db.end();await admin.query('drop database '+dbName+' with(force)');await admin.end();}
