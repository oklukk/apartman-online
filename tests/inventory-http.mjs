// Actual Supabase Auth HTTP + PostgREST JWT verification + checked public RPC.
// Not a SQL identity bridge. Only loopback work/local-status.json, created by
// tools/inventory-acceptance/stack.mjs; fresh disposable test identities only.
import assert from'node:assert/strict';import{readFile,writeFile}from'node:fs/promises';import{randomBytes,createHmac}from'node:crypto';import{createClient}from'@supabase/supabase-js';import pg from'pg';
const cfg=JSON.parse(await readFile('work/local-status.json','utf8'));assert.equal(cfg.DISPOSABLE_STACK,'inventory-http-v1');assert.equal(cfg.API_URL,'http://127.0.0.1:54321');assert.match(cfg.DB_URL,/@127\.0\.0\.1:54322\/postgres$/);
const db=new pg.Client({connectionString:cfg.DB_URL});await db.connect();const clients=[],checks=[];
const client=(key=cfg.ANON_KEY)=>{const c=createClient(cfg.API_URL,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});clients.push(c);return c;},admin=client(cfg.SERVICE_ROLE_KEY),a=client(),b=client(),guest=client(),device=client();
const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS HTTP inventory:',name);};
const rpc=async(c,name,args)=>{const r=await c.rpc(name,args);assert.ifError(r.error);return r.data;};
const command=(c,operation,activity_kind=null,request_id=crypto.randomUUID())=>rpc(c,'timed_v1_command',{operation,request_id,activity_kind});
const inv=c=>rpc(c,'inventory_v1_snapshot'),state=c=>rpc(c,'timed_v1_snapshot',{target_profile:null});
const move=(c,item_id,to_location,request_id=crypto.randomUUID(),quantity)=>rpc(c,quantity===undefined?'inventory_v1_move':'inventory_v2_move',quantity===undefined?{request_id,item_id,to_location}:{request_id,item_id,to_location,quantity});
let identities,actorA,actorB,book,password,clock,loginA,loginB;
try{
 await check('real Auth login and own snapshots; anonymous and non-resident denied',async()=>{
  const list=await admin.auth.admin.listUsers();assert.ifError(list.error);
  const residentIds=(await db.query('select user_id from public.memberships order by joined_at,user_id limit 2')).rows.map(r=>r.user_id);identities=residentIds.map(id=>list.data.users.find(u=>u.id===id));assert.ok(identities.every(Boolean),'Run test:db against a fresh stack first');
  password=randomBytes(24).toString('base64url');
  for(const u of identities)assert.ifError((await admin.auth.admin.updateUserById(u.id,{password})).error);
  loginA=await a.auth.signInWithPassword({email:identities[0].email,password});loginB=await b.auth.signInWithPassword({email:identities[1].email,password});assert.ifError(loginA.error);assert.ifError(loginB.error);
  assert.equal((await a.auth.getUser()).data.user.id,identities[0].id);assert.equal((await inv(a)).character.length,0);assert.equal((await inv(b)).character.length,0);
  assert.ok((await guest.rpc('inventory_v1_snapshot')).error);
  actorA=(await db.query('select id from private.actors where profile_id=$1',[identities[0].id])).rows[0].id;actorB=(await db.query('select id from private.actors where profile_id=$1',[identities[1].id])).rows[0].id;
  const nonres=(await db.query('select id,email from auth.users where id not in(select user_id from public.memberships)limit 1')).rows[0];assert.ok(nonres);
  assert.ifError((await admin.auth.admin.updateUserById(nonres.id,{password})).error);const c=client();assert.ifError((await c.auth.signInWithPassword({email:nonres.email,password})).error);assert.ok((await c.rpc('inventory_v1_snapshot')).error);
 });
 await check('one paid purchase persists through reconnect; request retry charges30 OP once',async()=>{
  const before=(await state(a)).walletBalance,id=crypto.randomUUID();assert.equal((await command(a,'buy_book',null,id)).state.walletBalance,before-30);assert.equal((await command(a,'buy_book',null,id)).state.walletBalance,before-30);
  assert.ifError((await device.auth.signInWithPassword({email:identities[0].email,password})).error);book=(await inv(device)).character.find(i=>i.category==='book');assert.ok(book);assert.equal(book.quantity,1);assert.equal((await state(device)).book.owned,true);
  assert.equal((await db.query("select count(*)::int n from public.wallet_transactions where user_id=$1 and kind='learning'",[identities[0].id])).rows[0].n,1);
 });
 await check('real RPC starts reading, refuses early completion and active transfer; server clock survives reconnect',async()=>{
  // ONLY disposable owner controls time; request/JWT carries no clock override.
  await db.query("create table private.inventory_accept_clock(t timestamptz not null);alter table private.inventory_accept_clock enable row level security;revoke all on private.inventory_accept_clock from public,anon,authenticated,service_role;insert into private.inventory_accept_clock values(clock_timestamp());create or replace function private.timed_now()returns timestamptz language sql volatile security invoker set search_path=''as $$select t from private.inventory_accept_clock$$");
  assert.equal((await state(a)).skill.learned,false);clock=(await state(a)).serverNow;
  assert.equal((await command(a,'start','book')).accepted,true);const active=(await inv(device)).active;assert.equal(new Date(active.dueAt)-new Date(active.startedAt),7200000);assert.equal((await state(a)).skill.xp,0);assert.ok((await a.rpc('inventory_v1_move',{request_id:crypto.randomUUID(),item_id:book.id,to_location:'home'})).error);
  await db.query("update private.inventory_accept_clock set t=t+interval '2 hours'");
  const result=await inv(device);assert.equal(result.active,null);assert.equal(result.character.find(i=>i.id===book.id).readCount,1);
  assert.equal((await state(a)).skill.level,0);assert.equal((await state(a)).skill.xp,8);assert.equal((await state(a)).skill.learned,true);
  await inv(a);assert.equal((await db.query('select count(*)::int n from private.xp_award_receipts where actor_id=$1',[actorA])).rows[0].n,1);
 });
 await check('learned level0 is visible and unlearned skills hidden in the actual skill component',async()=>{
  const{createServer}=await import('vite'),React=await import('react'),{renderToStaticMarkup}=await import('react-dom/server');const v=await createServer({server:{middlewareMode:true},appType:'custom',optimizeDeps:{noDiscovery:true,entries:[]},cacheDir:'work/inventory-http-ssr-cache'});
  try{const{TimedSkills}=await v.ssrLoadModule('/src/components/timed/TimedSkills.tsx');const props={section:'skills',busy:false,onCommand(){},onRefresh(){}};
   const learned=renderToStaticMarkup(React.createElement(TimedSkills,{...props,data:await state(a)}));assert.match(learned,/Tesisatçılık/);assert.match(learned,/Seviye <b>0/);assert.match(learned,/8 XP/);
   const unknown=renderToStaticMarkup(React.createElement(TimedSkills,{...props,data:await state(b)}));assert.match(unknown,/Henüz öğrenilmiş bir yeteneğin bulunmuyor/);assert.doesNotMatch(unknown,/timed-skill|timed-activity/);
  }finally{await v.close();}
 });
 await check('HTTP full/partial moves, two-device idempotency and cross-user/RLS denial',async()=>{
  await move(a,book.id,'home');assert.equal((await inv(a)).home.find(i=>i.id===book.id).readCount,1);
  const id=(await db.query("insert into private.inventory_items(actor_id,item_code,container_id,location,quantity)select $1,'tool.small',id,'carried',3 from private.inventory_containers where actor_id=$1 and kind='carried'returning id",[actorA])).rows[0].id,request=crypto.randomUUID();
  await Promise.all([move(a,id,'home',request,1),move(device,id,'home',request,1)]);const r=await inv(a);assert.equal(r.capacities.carried.used,4);assert.equal(r.capacities.home.used,3);assert.equal((await db.query('select count(*)::int n from private.inventory_moves where request_id=$1',[request])).rows[0].n,1);
  assert.ok((await b.rpc('inventory_v1_move',{request_id:crypto.randomUUID(),item_id:book.id,to_location:'carried'})).error);assert.equal((await inv(b)).home.length,0);
  assert.ok((await a.schema('private').from('inventory_items').select('*')).error);assert.ok((await a.from('actor_skills').update({xp:999})).error);assert.ok((await a.rpc('inventory_v2_move',{request_id:crypto.randomUUID(),item_id:id,to_location:'home',quantity:1,capacity:999})).error);
 });
 await check('HTTP concurrent capacity checks and a full character purchase leave no extra OP or items',async()=>{
  await db.query("insert into private.inventory_items(actor_id,item_code,container_id,location,quantity)select $1,'tool.small',id,'carried',5 from private.inventory_containers where actor_id=$1 and kind='carried'",[actorB]);const balance=(await state(b)).walletBalance;
  assert.ok((await b.rpc('timed_v1_command',{operation:'buy_book',request_id:crypto.randomUUID(),activity_kind:null})).error);assert.equal((await state(b)).walletBalance,balance);assert.equal((await state(b)).book.owned,false);
  await db.query("insert into private.inventory_items(actor_id,item_code,container_id,location,quantity)select $1,'tool.repair_kit',id,'carried',1 from private.inventory_containers where actor_id=$1 and kind='carried'",[actorA]);
  const ids=(await db.query("insert into private.inventory_items(actor_id,item_code,container_id,location,quantity)select $1,'tool.small',id,'home',1 from private.inventory_containers cross join generate_series(1,2)where actor_id=$1 and kind='home'returning id",[actorA])).rows.map(i=>i.id);
  const outcomes=await Promise.allSettled([move(a,ids[0],'carried'),move(device,ids[1],'carried')]);assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);assert.equal((await inv(a)).capacities.carried.used,9);
 });
 await check('real TOTP MFA, AAL2 inventory access and existing staff AAL1 rejection',async()=>{
  const oldToken=(await b.auth.getSession()).data.session.access_token;const enrolled=await b.auth.mfa.enroll({factorType:'totp',friendlyName:'Disposable inventory acceptance'});assert.ifError(enrolled.error);
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='';for(const c of enrolled.data.totp.secret)bits+=alphabet.indexOf(c).toString(2).padStart(5,'0');const bytes=[];for(let i=0;i+8<=bits.length;i+=8)bytes.push(parseInt(bits.slice(i,i+8),2));
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const mac=createHmac('sha1',Buffer.from(bytes)).update(counter).digest(),offset=mac.at(-1)&15,code=String((mac.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
  const verification=await b.auth.mfa.challengeAndVerify({factorId:enrolled.data.id,code});assert.ifError(verification.error);assert.equal((await b.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel,'aal2');assert.equal((await inv(b)).capacities.carried.used,10);
  // Bootstrap ONLY this fresh disposable account to exercise existing MFA guard.
  await db.query('select private.staff_bootstrap($1,$2)',[identities[1].id,'Disposable MFA acceptance fixture']);const building=(await db.query('select id,name from public.buildings')).rows[0];
  const rejected=await fetch(cfg.API_URL+'/rest/v1/rpc/staff_rename_building',{method:'POST',headers:{apikey:cfg.ANON_KEY,Authorization:'Bearer '+oldToken,'Content-Type':'application/json'},body:JSON.stringify({target_building:building.id,new_name:building.name,reason:'Disposable AAL1 rejection'})});assert.ok(!rejected.ok);assert.match((await rejected.json()).message,/faktörlü/);
  await rpc(b,'staff_rename_building',{target_building:building.id,new_name:building.name,reason:'Disposable AAL2 same-name acceptance'});
 });
 await check('real signout invalidates captured token at SQL session check; login keeps ownership and level0/XP8',async()=>{
  const captured=(await a.auth.getSession()).data.session.access_token;assert.ifError((await a.auth.signOut({scope:'local'})).error);
  const denied=await fetch(cfg.API_URL+'/rest/v1/rpc/inventory_v1_snapshot',{method:'POST',headers:{apikey:cfg.ANON_KEY,Authorization:'Bearer '+captured,'Content-Type':'application/json'},body:'{}'});assert.ok(!denied.ok,'JWT signature alone must not preserve a revoked session');
  assert.ifError((await a.auth.signInWithPassword({email:identities[0].email,password})).error);assert.equal((await state(a)).book.owned,true);assert.equal((await state(a)).skill.xp,8);assert.equal((await state(a)).skill.level,0);
 });
 await writeFile('work/inventory-http-player.json',JSON.stringify({email:identities[0].email,password}),{mode:0o600});
 await writeFile('work/inventory-http-results.json',JSON.stringify({transport:'Actual GoTrue HTTP + PostgREST; no SQL JWT bridge',checks,passed:checks.length},null,2));console.log(checks.length+' real HTTP inventory acceptance groups passed. Local clock/fixtures only; no hosted traffic.');
}finally{for(const c of clients)await c.removeAllChannels();await db.end();}
