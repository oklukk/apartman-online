// REAL local GoTrue HTTP sessions + real SQL capability. Not hosted Auth/MFA/Realtime.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {AuthClient} from '@supabase/supabase-js';
import {bootstrap,join,snapshot,insertTestBan} from './fixtures/trusted-learning/database.mjs';
import {assessmentFixtures,installAssessmentFixtures} from './fixtures/trusted-learning/definitions.mjs';
import {createDisposableLearningService,createAuthVerifier,LearningDenied} from '../server/learning/service.mjs';
export async function runAuthAcceptance({db,issuer,serviceKey,anonKey,sign}){
 const opts={url:issuer,persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
 const authAdmin=new AuthClient({...opts,headers:{Authorization:'Bearer '+serviceKey,apikey:serviceKey}});
 const migration=await bootstrap(db,{realAuth:true});const password=randomBytes(24).toString('base64url');
 const users=[];
 for(const name of ['alpha','beta']){
  const email='learning-'+name+'@example.test';
  const created=await authAdmin.admin.createUser({email,password,role:'authenticated',email_confirm:true,user_metadata:{username:'a22d_auth_'+name,role:'postgres',actor_id:crypto.randomUUID(),xp:999999}});
  if(created.error)throw Error('Local Auth account creation failed (credentials omitted)');
  const client=new AuthClient({...opts,headers:{apikey:anonKey}});
  const login=await client.signInWithPassword({email,password});if(login.error)throw Error('Local Auth sign-in failed (credentials omitted)');
  users.push({id:created.data.user.id,client,token:login.data.session.access_token});
 }
 const[a,b]=users;
 const inspected=(await a.client.getClaims(a.token)).data?.claims;
 console.log('Local Auth signing configuration:',JSON.stringify({issuer:inspected?.iss,audience:inspected?.aud,role:inspected?.role,sessionPresent:!!inspected?.session_id,expiryIsInteger:Number.isSafeInteger(inspected?.exp)}));
 await join(db,a.id);await join(db,b.id);
 const gameBan=await insertTestBan(db,b.id,a.id);await db.query('update private.player_sanctions set revoked_at=clock_timestamp()where id=$1',[gameBan]);
 await db.query('create temp table saved_sanction as select * from private.player_sanctions where id=$1',[gameBan]);
 const before=await snapshot(db,"schemaname in('public','private','cron')");
 await db.query('begin');await db.query(migration);await db.query('commit');
 const migrated=await snapshot(db,"schemaname in('public','private','cron')");for(const t in before)assert.deepEqual(migrated[t],before[t],t);
 await db.query('select private.learning_set_disposable(true)');
 const modules=await assessmentFixtures();await installAssessmentFixtures(db,modules);
 const serverPassword=randomBytes(24).toString('base64url');
 await db.query(`create role learning_test_server login noinherit password '${serverPassword}';grant apartman_learning_evaluator to learning_test_server`);
 const calls=[];
 const service=createDisposableLearningService({authUrl:issuer,issuer,publishableKey:anonKey,databaseUrl:`postgresql://learning_test_server:${serverPassword}@127.0.0.1:55434/apartman_a22d_learning`,
  fetchImpl:(url,options)=>{assert.equal(new URL(url).origin,issuer);calls.push(new URL(url).pathname);return fetch(url,options);}});
 const bearer=u=>'Bearer '+u.token;
 const expected=q=>modules.flatMap(m=>m.variants).find(v=>v.question.id===q.question.id&&v.question.version===q.question.version).expected;
 const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
 let groups=0;const check=async(name,fn)=>{await fn();groups++;console.log('PASS Auth HTTP:',name);};
 const denied=fn=>assert.rejects(fn,e=>e instanceof LearningDenied);
 const gameBefore=await snapshot(db,"schemaname in('public','private','cron')and tablename not like 'learning_%'and tablename<>'xp_source_claims'");
 try{
  let q,proof;
  await check('two genuine local Auth accounts log in; verified A can start an own DB-issued module',async()=>{
   q=await service.start(bearer(a),{moduleCode:modules[0].code});assert.equal(q.status,'attempt_ready');
   assert.ok(calls.filter(p=>p==='/user').length>=2,'getClaims HS256 and getUser both hit real Auth');
  });
  await check('client target IDs/roles/XP/dates/metadata cannot authorize B or alter the request contract',async()=>{
   for(const key of ['user_id','actor_id','role','building_id','xp','date'])await denied(()=>service.start(bearer(a),{moduleCode:modules[0].code,[key]:b.id}));
   await denied(()=>service.submit(bearer(b),{attemptId:q.attempt_id,response:expected(q)}));
   await denied(()=>service.start(bearer(a),{moduleCode:modules[1].code}));
  });
  await check('bad signature, missing token, wrong issuer/audience and expired signed test tokens are rejected',async()=>{
   const parts=a.token.split('.');parts[2]=(parts[2][0]==='a'?'b':'a')+parts[2].slice(1);
   await denied(()=>service.start('Bearer '+parts.join('.'),{moduleCode:modules[0].code}));
   await denied(()=>service.start('',{moduleCode:modules[0].code}));
   const claims=(await a.client.getClaims(a.token)).data.claims;
   for(const changes of [{exp:1},{iss:'https://wrong-project.example/auth/v1'},{aud:'other'}])await denied(()=>service.start('Bearer '+sign({...claims,...changes}),{moduleCode:modules[0].code}));
  });
  await check('incorrect response creates no success/source; retry requires another server attempt, not a completed flag',async()=>{
   const wrong=await service.submit(bearer(a),{attemptId:q.attempt_id,response:{completed:true}});assert.equal(wrong.status,'retry');
   assert.equal(await scalar('select count(*)::int from private.learning_success_evidence'),0);assert.equal(await scalar('select count(*)::int from private.xp_source_claims'),0);
   q=await service.start(bearer(a),{moduleCode:modules[0].code});
  });
  await check('two different genuine sessions submit in parallel; replay produces one canonical success without any XP',async()=>{
   const req={attemptId:q.attempt_id,response:expected(q)};
   const secondDevice=new AuthClient({...opts,headers:{apikey:anonKey}});
   const login=await secondDevice.signInWithPassword({email:'learning-alpha@example.test',password});assert.equal(login.error,null);
   const secondClaims=(await secondDevice.getClaims(login.data.session.access_token)).data.claims;
   assert.notEqual(secondClaims.session_id,(await a.client.getClaims(a.token)).data.claims.session_id);
   const outcomes=await Promise.all([service.submit(bearer(a),req),service.submit('Bearer '+login.data.session.access_token,req)]);
   assert.deepEqual(outcomes[0],outcomes[1]);proof=outcomes[0];assert.equal(proof.status,'verified_success');assert.equal(proof.xp_awarded,false);
   assert.deepEqual(await service.submit(bearer(a),req),proof);assert.deepEqual(await service.start(bearer(a),{moduleCode:modules[0].code}),proof);
   assert.equal(await scalar('select count(*)::int from private.learning_success_evidence'),1);
  });
  await check('three sequential modules accept real A; B cannot reuse A evidence or prerequisite in another skill',async()=>{
   for(const m of modules.slice(1,3)){
    const own=await service.start(bearer(a),{moduleCode:m.code});assert.equal((await service.submit(bearer(a),{attemptId:own.attempt_id,response:expected(own)})).status,'verified_success');
   }
   await denied(()=>service.start(bearer(b),{moduleCode:modules[1].code}));await denied(()=>service.start(bearer(a),{moduleCode:modules[4].code}));
  });
  const bq=await service.start(bearer(b),{moduleCode:modules[0].code});
  await check('Auth account ban denies even an outstanding attempt; unban does not mint progress',async()=>{
   const result=await authAdmin.admin.updateUserById(b.id,{ban_duration:'1h'});assert.equal(result.error,null);
   await denied(()=>service.submit(bearer(b),{attemptId:bq.attempt_id,response:expected(bq)}));
   assert.equal((await authAdmin.admin.updateUserById(b.id,{ban_duration:'none'})).error,null);
  });
  await check('current membership loss rejects an outstanding answer, without consuming source or success',async()=>{
   await db.query('create temp table saved_membership as select * from public.memberships where user_id=$1',[b.id]);
   await db.query('delete from public.memberships where user_id=$1',[b.id]);
   await denied(()=>service.submit(bearer(b),{attemptId:bq.attempt_id,response:expected(bq)}));
   await db.query('insert into public.memberships select * from saved_membership;drop table saved_membership');
  });
  await check('active game ban denies a real logged-in user independently of Auth account ban',async()=>{
   await db.query('update private.player_sanctions set revoked_at=null where id=$1',[gameBan]);
   await denied(()=>service.submit(bearer(b),{attemptId:bq.attempt_id,response:expected(bq)}));
   await db.query('update private.player_sanctions s set revoked_at=old.revoked_at from saved_sanction old where s.id=old.id');
  });
  await check('actual Auth HTTP logout while SQL waits revokes the session before mutation; existing token cannot produce success',async()=>{
   await db.query('begin;select * from private.xp_runtime for update');
   const waiting=service.submit(bearer(b),{attemptId:bq.attempt_id,response:expected(bq)}).then(value=>({value}),error=>({error}));
   let blocked=false;for(let i=0;i<100;i++){if(await scalar("select exists(select 1 from pg_stat_activity where application_name='apartman-learning-disposable-server'and wait_event_type='Lock')")){blocked=true;break;}await new Promise(r=>setTimeout(r,20));}
   if(!blocked){await db.query('rollback');await waiting;throw Error('Authenticated request did not reach SQL lock');}
   const result=await authAdmin.admin.signOut(b.token,'global');await db.query('commit');assert.equal(result.error,null);assert.ok((await waiting).error instanceof LearningDenied);
   assert.equal(await scalar('select count(*)::int from auth.sessions where user_id=$1',[b.id]),0);
   const afterLogout=await b.client.getUser(b.token);
   console.log('  Observation: GoTrue getUser(old JWT) after logout:',afterLogout.error?'rejected':'still authenticates; SQL live-session check is essential');
   await denied(()=>service.submit(bearer(b),{attemptId:bq.attempt_id,response:expected(bq)}));
   assert.equal(await scalar('select count(*)::int from private.learning_success_evidence where user_id=$1',[b.id]),0);
  });
  await check('a fresh genuine session is denied after Auth HTTP soft-deletes the account',async()=>{
   const login=await b.client.signInWithPassword({email:'learning-beta@example.test',password});assert.equal(login.error,null);b.token=login.data.session.access_token;
   assert.equal((await service.start(bearer(b),{moduleCode:modules[0].code})).status,'attempt_ready');
   assert.equal((await authAdmin.admin.deleteUser(b.id,true)).error,null);
   await denied(()=>service.submit(bearer(b),{attemptId:bq.attempt_id,response:expected(bq)}));
  });
  await check('proof audit/hash and source bindings exist; no raw response or key escapes; all game/XP state unchanged',async()=>{
   const evidence=(await db.query('select * from private.learning_success_evidence where id=$1',[proof.evidence_id])).rows[0];
   assert.equal(evidence.evidence_hash.length,32);assert.equal(evidence.user_id,a.id);assert.ok(evidence.claim_id);
   assert.ok(!/expected|hash|answer|claim|role/.test(JSON.stringify(proof)));
   for(const t of ['xp_verified_completions','xp_reward_entitlements','xp_award_receipts','xp_activity_usage'])assert.equal(await scalar('select count(*)::int from private.'+t),0);
   assert.equal(await scalar('select sum(xp)::int from private.actor_skills'),0);
   assert.deepEqual(await snapshot(db,"schemaname in('public','private','cron')and tablename not like 'learning_%'and tablename<>'xp_source_claims'"),gameBefore);
  });
  console.log(`${groups} REAL disposable GoTrue Auth HTTP groups passed. No hosted Supabase, MFA/Realtime/UI/Edge deployment or real XP acceptance.`);
 }finally{await service.close();}
}
