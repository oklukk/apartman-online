// Genuine disposable GoTrue HTTP + narrow SQL capability. No hosted project.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {AuthClient} from '@supabase/supabase-js';
import {readFile} from 'node:fs/promises';
import {join,insertTestBan} from './fixtures/trusted-learning/database.mjs';
import {activate,advance,migrationFile} from './fixtures/timed/helpers.mjs';
import {createTimedService} from '../server/timed/service.mjs';
import {LearningDenied} from '../server/learning/service.mjs';
export async function runTimedAuthAcceptance({db,issuer,serviceKey,anonKey,sign}){
 const opts={url:issuer,persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
 const admin=new AuthClient({...opts,headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey}});
 const password=randomBytes(24).toString('base64url'),users=[];
 for(const name of['gamma','delta']){
  const email='timed-'+name+'@example.test',created=await admin.admin.createUser({email,password,role:'authenticated',email_confirm:true,user_metadata:{username:'timed_auth_'+name}});
  assert.equal(created.error,null);const client=new AuthClient({...opts,headers:{apikey:anonKey}}),login=await client.signInWithPassword({email,password});assert.equal(login.error,null);
  await join(db,created.data.user.id);users.push({id:created.data.user.id,client,email,token:login.data.session.access_token});
 }
 const[a,b]=users;await db.query('begin');await db.query(await readFile(migrationFile,'utf8'));await db.query('commit');await activate(db);
 const serverPassword=randomBytes(24).toString('base64url');await db.query(`create role timed_test_server login noinherit password '${serverPassword}';grant apartman_timed_learner to timed_test_server`);
 const service=createTimedService({authUrl:issuer,issuer,publishableKey:anonKey,databaseUrl:`postgresql://timed_test_server:${serverPassword}@127.0.0.1:55434/apartman_a22d_learning`});
 const bearer=u=>'Bearer '+u.token,denied=fn=>assert.rejects(fn,e=>e instanceof LearningDenied),buy=()=>({operation:'buy_book',requestId:crypto.randomUUID()}),start=kind=>({operation:'start',kind,requestId:crypto.randomUUID()});
 let groups=0;const check=async(name,fn)=>{await fn();groups++;console.log('PASS Timed real Auth:',name);};
 try{
  await check('two real accounts; A buys own book using existing wallet, B cannot submit a target actor/user/XP/time',async()=>{
   assert.equal((await service.command(bearer(a),buy())).state.walletBalance,270);
   for(const key of['user_id','actor_id','role','xp','date'])await denied(()=>service.command(bearer(a),{...start('book'),[key]:b.id}));
   assert.equal((await service.snapshot(bearer(b))).walletBalance,300);
  });
  await check('two genuine sessions cannot start two activities or charge twice; offline completion replay awards once',async()=>{
   const device=new AuthClient({...opts,headers:{apikey:anonKey}}),login=await device.signInWithPassword({email:a.email,password});assert.equal(login.error,null);
   const request=start('book'),r=await Promise.all([service.command(bearer(a),request),service.command('Bearer '+login.data.session.access_token,request)]);assert.equal(r[0].state.active.id,r[1].state.active.id);
   assert.equal((await service.command(bearer(a),start('private_lesson'))).accepted,false);await advance(db,2);
   const results=await Promise.all([service.snapshot(bearer(a)),service.snapshot('Bearer '+login.data.session.access_token)]);assert.deepEqual(results[0],results[1]);assert.equal(results[0].skill.xp,8);assert.equal(results[0].journal.length,1);
  });
  await check('invalid signature, expired genuine-session token and foreign issuer are rejected',async()=>{
   const claims=(await a.client.getClaims(a.token)).data.claims;
   await denied(()=>service.snapshot('Bearer '+a.token.slice(0,-8)+'xxxxxxxx'));
   for(const change of[{exp:1},{iss:'https://wrong.example/auth/v1'}])await denied(()=>service.snapshot('Bearer '+sign({...claims,...change})));
  });
  await check('public character journal contains no wallet, Auth or XP bookkeeping information',async()=>{
   const r=await service.snapshot(bearer(b),{profileId:a.id});assert.equal(r.journal.length,1);assert.ok(!/wallet|email|session|receipt|claim|balance/i.test(JSON.stringify(r)));
  });
  await check('live membership loss and game ban prevent overdue settlement, preserve pending activity',async()=>{
   await service.command(bearer(b),start('private_lesson'));await advance(db,3);
   const ban=await insertTestBan(db,b.id,a.id);await denied(()=>service.snapshot(bearer(b)));await db.query('update private.player_sanctions set revoked_at=clock_timestamp()where id=$1',[ban]);
   await db.query('create temp table timed_saved_membership as select * from public.memberships where user_id=$1',[b.id]);await db.query('delete from public.memberships where user_id=$1',[b.id]);await denied(()=>service.snapshot(bearer(b)));await db.query('insert into public.memberships select * from timed_saved_membership');
   assert.equal((await service.snapshot(bearer(b))).skill.xp,12);
  });
  await check('actual logout while SQL waits blocks settlement despite a still-signed old JWT; new session restores own state',async()=>{
   await service.command(bearer(b),start('private_lesson'));await advance(db,3);await db.query('begin;select * from private.xp_runtime for update');
   const pending=service.snapshot(bearer(b)).then(value=>({value}),error=>({error}));let blocked=false;
   for(let i=0;i<100;i++){if((await db.query("select exists(select 1 from pg_stat_activity where application_name='apartman-timed-disposable'and wait_event_type='Lock')blocked")).rows[0].blocked){blocked=true;break;}await new Promise(r=>setTimeout(r,20));}
   if(!blocked){await db.query('rollback');await pending;throw Error('SQL lock not reached');}
   const logout=await admin.admin.signOut(b.token,'global');await db.query('commit');assert.equal(logout.error,null);assert.ok((await pending).error instanceof LearningDenied);await denied(()=>service.snapshot(bearer(b)));
   const login=await b.client.signInWithPassword({email:b.email,password});assert.equal(login.error,null);b.token=login.data.session.access_token;
   const state=await service.snapshot(bearer(b));assert.equal(state.skill.xp,16);assert.equal(state.journal.length,2);
  });
  console.log(`${groups} timed REAL disposable Auth HTTP groups passed. No hosted MFA/Realtime/Edge acceptance.`);
 }finally{await service.close();}
}
