// Genuine local Auth HTTP, then SQL RPC context derived ONLY from verified claims.
// This is NOT a hosted/PostgREST/MFA/Realtime browser acceptance test.
import pg from'pg';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';import{randomBytes}from'node:crypto';import{AuthClient}from'@supabase/supabase-js';
import{join}from'./fixtures/trusted-learning/database.mjs';import{createAuthVerifier}from'../server/learning/service.mjs';import{advance}from'./fixtures/timed/helpers.mjs';
export async function runInventoryAuth({db,issuer,serviceKey,anonKey}){
 for(const file of['20261129120000_timed_learning_live_access.sql','20261129131500_timed_deferred_actor_commit_fix.sql','20261129204000_register_timed_completion_definitions.sql','20261129210000_character_apartment_inventory.sql','20261129214827_inventory_capacity_integrity.sql']){
  await db.query('begin');try{await db.query(await readFile('supabase/migrations/'+file,'utf8'));await db.query('commit');}catch(e){await db.query('rollback');throw e;}
 }
 const opts={url:issuer,persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},admin=new AuthClient({...opts,headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey}}),password=randomBytes(24).toString('base64url'),users=[];
 for(const n of['inventory_a','inventory_b']){
  const email=n+'@example.test',r=await admin.admin.createUser({email,password,role:'authenticated',email_confirm:true,user_metadata:{username:n}});assert.equal(r.error,null);
  const client=new AuthClient({...opts,headers:{apikey:anonKey}}),login=await client.signInWithPassword({email,password});assert.equal(login.error,null);const actor=await join(db,r.data.user.id);users.push({id:r.data.user.id,actor,email,client,token:login.data.session.access_token});
 }
 const[a,b]=users,verify=createAuthVerifier({authUrl:issuer,issuer,publishableKey:anonKey});
 const names={inventory_v1_snapshot:0,inventory_v1_move:3,inventory_v2_move:4,timed_v1_snapshot:1,timed_v1_command:3};
 async function call(token,name,args=[]){
  assert.equal(names[name],args.length);const identity=await verify('Bearer '+token),c=new pg.Client({connectionString:'postgresql://postgres:local-test-only@127.0.0.1:55434/apartman_a22d_learning',application_name:'apartman-inventory-auth'});await c.connect();
  try{await c.query("begin;set local role authenticated;set local lock_timeout='5s';set local statement_timeout='8s'");await c.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[identity.subject,JSON.stringify({sub:identity.subject,role:'authenticated',session_id:identity.session,exp:identity.expires})]);
   const r=await c.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')r',args);await c.query('commit');return r.rows[0].r;
  }catch(e){await c.query('rollback');throw e;}finally{await c.end();}
 }
 let groups=0;const check=async(n,fn)=>{await fn();groups++;console.log('PASS inventory Auth:',n);};
 let book;
 await check('real Auth A buys once; B sees only own inventory and cannot transfer A item',async()=>{
  const req=crypto.randomUUID();for(let i=0;i<2;i++)assert.equal((await call(a.token,'timed_v1_command',['buy_book',req,null])).state.walletBalance,270);
  const own=await call(a.token,'inventory_v1_snapshot');book=own.character[0];assert.equal(book.quantity,1);assert.equal((await call(b.token,'inventory_v1_snapshot')).character.length,0);
  await assert.rejects(()=>call(b.token,'inventory_v1_move',[crypto.randomUUID(),book.id,'home']));
 });
 await check('capacity rejects purchase under a genuine B session without charging B wallet',async()=>{
  await db.query("insert into private.inventory_items(actor_id,item_code,container_id,location,quantity)select $1,'tool.small',id,'carried',5 from private.inventory_containers where actor_id=$1 and kind='carried'",[b.actor]);
  await assert.rejects(()=>call(b.token,'timed_v1_command',['buy_book',crypto.randomUUID(),null]));assert.equal((await call(b.token,'timed_v1_snapshot',[null])).walletBalance,300);
 });
 await check('two real A devices replay one partial transfer once, preserving quantity and OP',async()=>{
  const device=new AuthClient({...opts,headers:{apikey:anonKey}}),login=await device.signInWithPassword({email:a.email,password});assert.equal(login.error,null);
  const id=(await db.query("insert into private.inventory_items(actor_id,item_code,container_id,location,quantity)select $1,'tool.small',id,'carried',3 from private.inventory_containers where actor_id=$1 and kind='carried'returning id",[a.actor])).rows[0].id;
  const request=crypto.randomUUID(),out=await Promise.all([call(a.token,'inventory_v2_move',[request,id,'home',1]),call(login.data.session.access_token,'inventory_v2_move',[request,id,'home',1])]);assert.deepEqual(out[0],out[1]);assert.equal(out[0].capacities.carried.used,5);assert.equal(out[0].capacities.home.used,2);
 });
 await check('real session starts a home book; active transfer is rejected without consuming or duplicating it',async()=>{
  await call(a.token,'inventory_v1_move',[crypto.randomUUID(),book.id,'home']);await call(a.token,'timed_v1_command',['start',crypto.randomUUID(),'book']);
  await assert.rejects(()=>call(a.token,'inventory_v1_move',[crypto.randomUUID(),book.id,'carried']));assert.equal((await call(a.token,'inventory_v1_snapshot')).home.find(i=>i.id===book.id).reading,true);
 });
 await check('real Auth logout while SQL waits denies overdue completion; a fresh session retains item and settles one XP receipt',async()=>{
  await advance(db,2);await db.query('begin;select * from private.xp_runtime for update');
  const pending=call(a.token,'inventory_v1_snapshot').then(value=>({value}),error=>({error}));let blocked=false;
  for(let i=0;i<150;i++){await db.query('select pg_stat_clear_snapshot()');if((await db.query("select exists(select 1 from pg_stat_activity where application_name='apartman-inventory-auth'and wait_event_type='Lock')x")).rows[0].x){blocked=true;break;}await new Promise(r=>setTimeout(r,20));}
  if(!blocked){await db.query('rollback');await pending;throw Error('SQL inventory lock not reached');}
  const logout=await admin.admin.signOut(a.token,'global');await db.query('commit');assert.equal(logout.error,null);assert.ok((await pending).error);await assert.rejects(()=>call(a.token,'inventory_v1_snapshot'));
  const login=await a.client.signInWithPassword({email:a.email,password});assert.equal(login.error,null);a.token=login.data.session.access_token;
  const r=await call(a.token,'inventory_v1_snapshot');assert.equal(r.home.find(i=>i.id===book.id).readCount,1);const skill=(await call(a.token,'timed_v1_snapshot',[null])).skill;assert.equal(skill.xp,8);assert.equal(skill.learned,true);assert.equal(skill.level,0);
 });
 console.log(groups+' genuine local Auth HTTP + inventory SQL RPC groups passed; no hosted/PostgREST/MFA/Realtime claim.');
}
