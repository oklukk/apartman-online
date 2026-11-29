// Real PostgreSQL23 upgrade and authenticated-role RPCs. SQL Auth fixtures only.
import pg from'pg';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{install,rootUrl,dbName,state,action,rpc,inventory,advance}from'./fixtures/books/database.mjs';
import{player,apply,exp}from'./fixtures/timed/helpers.mjs';import{snapshot}from'./fixtures/trusted-learning/database.mjs';
export const migration='supabase/migrations/20261129214827_inventory_capacity_integrity.sql';
const admin=new pg.Client({connectionString:rootUrl+'postgres'});await admin.connect();await admin.query('create database '+dbName);const db=new pg.Client({connectionString:rootUrl+dbName});await db.connect();
let groups=0;const check=async(n,fn)=>{await fn();groups++;console.log('PASS inventory:',n);};
const scalar=async(q,args=[])=>Object.values((await db.query(q,args)).rows[0])[0];
const move=(c,p,item,to,request=crypto.randomUUID(),qty)=>rpc(c,p,qty===undefined?'inventory_v1_move':'inventory_v2_move',qty===undefined?[request,item,to]:[request,item,to,qty]);
const grant=async(p,code,where,qty=1)=>{await inventory(db,p);return(await db.query('insert into private.inventory_items(actor_id,item_code,container_id,location,quantity)select $1,$2,id,$3,$4 from private.inventory_containers where actor_id=$1 and kind=$3 returning id',[p.actor,code,where,qty])).rows[0].id;};
try{
 await install(db);const a=await player(db,'inventory_a',300),b=await player(db,'inventory_b',300),c=await player(db,'inventory_c',300),d=await player(db,'inventory_d',300);
 await action(db,a,'buy_book');await action(db,a,'start','book');await advance(db,2);await state(db,a);
 const oldItem=(await inventory(db,a)).character[0],oldRequest=crypto.randomUUID();await move(db,a,oldItem.id,'home',oldRequest);await action(db,a,'start','book');
 // A trusted paid legacy purchase with a missing physical item; no guessed grant.
 await db.query('alter table private.timed_library disable trigger inventory_book_purchased');await action(db,d,'buy_book');await db.query('alter table private.timed_library enable trigger inventory_book_purchased');
 const before=await snapshot(db),oldRows=(await db.query('select to_jsonb(i)r from private.inventory_items i order by id')).rows;
 const oldMoves=(await db.query('select to_jsonb(m)r from private.inventory_moves m order by request_id')).rows;
 const oldCatalog=(await db.query('select to_jsonb(c)r from private.inventory_catalog c')).rows;
 await check('additive migration preserves paid ownership, reading, XP, wallet, journal and original item/move identity and location',async()=>{
  const sql=await readFile(migration,'utf8');await db.query('begin');await db.query(sql);await db.query('rollback');assert.deepEqual(await snapshot(db),before);
  await apply(db,sql);const after=await snapshot(db);for(const t in before)if(!['private.inventory_catalog','private.inventory_items','private.inventory_moves'].includes(t))assert.deepEqual(after[t],before[t],t);
  for(const{r}of oldRows)assert.deepEqual((await db.query("select to_jsonb(i)-array['container_id','quantity','last_move_request']r from private.inventory_items i where id=$1",[r.id])).rows[0].r,r);
  for(const{r}of oldMoves)assert.deepEqual((await db.query("select to_jsonb(m)-array['from_container','to_container','requested_quantity','quantity','unit_units','source_before','source_after','result_item']r from private.inventory_moves m where request_id=$1",[r.request_id])).rows[0].r,r);
  for(const{r}of oldCatalog)assert.deepEqual((await db.query("select to_jsonb(c)-'skill_code'r from private.inventory_catalog c where code=$1",[r.code])).rows[0].r,r);
  assert.equal((await inventory(db,a)).home[0].id,oldItem.id);assert.equal((await state(db,a)).skill.xp,8);assert.equal((await state(db,d)).walletBalance,270);assert.equal((await inventory(db,d)).character.length,1);
 });
 await check('reconciliation is idempotent; original22 migrations and old game data are not replayed',async()=>{
  const before=await snapshot(db);assert.equal(await scalar('select private.inventory_reconcile_books()'),0);assert.deepEqual(await snapshot(db),before);
  await assert.rejects(async()=>apply(db,await readFile(migration,'utf8')));assert.deepEqual(await snapshot(db),before);
 });
 await check('one character/home container per real resident; apartment FK and10/50 positive capacities are enforced',async()=>{
  const r=await inventory(db,b);assert.deepEqual(r.capacities,{carried:{used:0,max:10},home:{used:0,max:50}});
  await inventory(db,b);assert.equal(Number(await scalar('select count(*)from private.inventory_containers where actor_id=$1',[b.actor])),2);
  await assert.rejects(()=>db.query("update private.inventory_capacity_settings set capacity=0 where kind='home'"),e=>e.code==='23514');
  await assert.rejects(()=>db.query("update private.inventory_containers set apartment_id=(select apartment_id from public.memberships where user_id=$1)where actor_id=$2 and kind='home'",[a.user,b.actor]),e=>e.code==='23514');
 });
 let tools;
 await check('unit weight times quantity is authoritative; a full character rejects a book without charging OP or silently sending it home',async()=>{
  tools=await grant(b,'tool.small','carried',5);assert.equal((await inventory(db,b)).capacities.carried.used,10);
  const before=await snapshot(db);await assert.rejects(()=>action(db,b,'buy_book'),e=>e.code==='23514');assert.deepEqual(await snapshot(db),before);assert.equal((await state(db,b)).book.owned,false);assert.equal((await state(db,b)).walletBalance,300);
 });
 let partRequest=crypto.randomUUID();
 await check('partial stack transfer conserves total quantity and weighted capacity; replay never splits another stack',async()=>{
  const r=await move(db,b,tools,'home',partRequest,2);assert.equal(r.capacities.carried.used,6);assert.equal(r.capacities.home.used,4);assert.equal(r.character[0].quantity,3);assert.equal(r.home[0].quantity,2);
  const before=await snapshot(db);await move(db,b,tools,'home',partRequest,2);assert.deepEqual(await snapshot(db),before);
  await assert.rejects(()=>move(db,b,tools,'home',partRequest,1),e=>e.code==='23514');assert.deepEqual(await snapshot(db),before);
  await assert.rejects(()=>move(db,b,tools,'home',crypto.randomUUID(),0),e=>e.code==='22023');
 });
 await check('full moves preserve identity; character and home both enforce capacity; purchase uses one carried unit only',async()=>{
  await move(db,b,tools,'home');let r=await inventory(db,b);assert.equal(r.capacities.carried.used,0);assert.equal(r.capacities.home.used,10);assert.equal(r.home.find(i=>i.id===tools).quantity,3);
  const buy=await action(db,b,'buy_book');assert.equal(buy.state.walletBalance,270);assert.equal(buy.state.book.location,'carried');assert.equal((await inventory(db,b)).capacities.carried.used,1);
  await grant(b,'tool.repair_kit','home',13);const book=(await inventory(db,b)).character.find(i=>i.category==='book');await move(db,b,book.id,'home');assert.equal((await inventory(db,b)).capacities.home.used,50);
  const small=await grant(b,'tool.small','carried');const before=await snapshot(db);await assert.rejects(()=>move(db,b,small,'home'),e=>e.code==='23514');assert.deepEqual(await snapshot(db),before);
 });
 await check('reading at home does not consume an item; active book cannot move even through a direct RPC',async()=>{
  const inv=await inventory(db,a);assert.equal(inv.active.kind,'book');const before=await snapshot(db);await assert.rejects(()=>move(db,a,oldItem.id,'carried'),e=>e.code==='23514'&&/okunan/.test(e.message));assert.deepEqual(await snapshot(db),before);
  await advance(db,2);const settled=await inventory(db,a);assert.equal(settled.home[0].readCount,2);assert.equal(settled.active,null);
  const skill=(await state(db,a)).skill;await move(db,a,oldItem.id,'carried');assert.deepEqual((await state(db,a)).skill,skill);assert.equal((await inventory(db,a)).character[0].id,oldItem.id);
  assert.equal((await move(db,a,oldItem.id,'home',oldRequest)).character[0].id,oldItem.id,'legacy nonce replay must not repeat the old transfer');
 });
 await check('two concurrent transfers cannot exceed capacity; the losing transaction leaves its item and audit intact',async()=>{
  await action(db,c,'buy_book');await grant(c,'tool.repair_kit','carried',2);const x=await grant(c,'tool.small','home'),y=await grant(c,'tool.small','home');
  const other=new pg.Client({connectionString:rootUrl+dbName});await other.connect();try{
   const results=await Promise.allSettled([move(db,c,x,'carried'),move(other,c,y,'carried')]);assert.equal(results.filter(v=>v.status==='fulfilled').length,1);assert.equal(results.filter(v=>v.status==='rejected'&&v.reason.code==='23514').length,1);
   const r=await inventory(db,c);assert.equal(r.capacities.carried.used,9);assert.equal(r.capacities.home.used,2);
  }finally{await other.end();}
 });
 await check('two devices replay one nonce with one durable move; quantity and book ownership are stable across reconnect',async()=>{
  const book=(await inventory(db,d)).character[0],request=crypto.randomUUID(),other=new pg.Client({connectionString:rootUrl+dbName});await other.connect();try{
   const r=await Promise.all([move(db,d,book.id,'home',request),move(other,d,book.id,'home',request)]);assert.deepEqual(r[0],r[1]);assert.equal(Number(await scalar('select count(*)from private.inventory_moves where request_id=$1',[request])),1);
   const session=crypto.randomUUID();await db.query('insert into auth.sessions(id,user_id)values($1,$2)',[session,d.user]);assert.equal((await inventory(other,{...d,session})).home[0].id,book.id);assert.equal((await state(other,{...d,session})).book.owned,true);
  }finally{await other.end();}
 });
 await check('capacity and weight configuration changes cannot overfill any existing container',async()=>{
  for(const q of["update private.inventory_capacity_settings set capacity=8 where kind='carried'","update private.inventory_capacity_settings set capacity=49 where kind='home'","update private.inventory_catalog set carry_units=3 where code='tool.small'"]){const before=await snapshot(db);await assert.rejects(()=>db.query(q),e=>e.code==='23514');assert.deepEqual(await snapshot(db),before);}
  await db.query("begin;update private.inventory_capacity_settings set capacity=60 where kind='home';update private.inventory_catalog set carry_units=3 where code='tool.small'");const r=(await db.query('select private.inventory_state($1)r',[b.actor])).rows[0].r;assert.equal(r.capacities.home.max,60);assert.equal(r.capacities.home.used,55);await db.query('rollback');
  const other=new pg.Client({connectionString:rootUrl+dbName});await other.connect();
  try{
   const pid=(await other.query('select pg_backend_pid()p')).rows[0].p,waitingItem=(await inventory(db,c)).home[0].id,request=crypto.randomUUID();
   await db.query("begin;update private.inventory_capacity_settings set capacity=9 where kind='carried'");
   const pending=move(other,c,waitingItem,'carried',request).then(()=>({ok:true}),error=>({error}));
   let blocked=false;for(let i=0;i<100;i++){await db.query('select pg_stat_clear_snapshot()');blocked=(await db.query("select exists(select 1 from pg_stat_activity where pid=$1 and wait_event_type='Lock')b",[pid])).rows[0].b;if(blocked)break;await new Promise(resolve=>setTimeout(resolve,20));}
   assert.equal(blocked,true,'movement must wait behind owner configuration runtime lock');await db.query('commit');
   assert.equal((await pending).error?.code,'23514');assert.equal(Number(await scalar('select count(*)from private.inventory_moves where request_id=$1',[request])),0);
   assert.equal((await inventory(db,c)).capacities.carried.used,9);await db.query("update private.inventory_capacity_settings set capacity=10 where kind='carried'");
  }finally{await db.query('rollback');await other.end();}
 });
 await check('no API role reads/writes private inventory, supplies fake capacity or moves another player item; history cannot be removed',async()=>{
  for(const role of['anon','authenticated','service_role']){await db.query('begin;set local role '+role);await assert.rejects(()=>db.query('select * from private.inventory_items'),e=>e.code==='42501');await db.query('rollback');}
  for(const role of['anon','authenticated','service_role'])for(const q of["insert into private.inventory_capacity_settings values('fake',999)",'update private.inventory_items set quantity=999','delete from private.inventory_containers']){await db.query('begin;set local role '+role);await assert.rejects(()=>db.query(q),e=>e.code==='42501');await db.query('rollback');}
  await assert.rejects(()=>move(db,b,oldItem.id,'home'),e=>e.code==='42501');await assert.rejects(()=>inventory(db,{...a,session:b.session}),e=>e.code==='42501');
  await assert.rejects(()=>db.query('delete from private.inventory_moves'),e=>e.code==='23514');await assert.rejects(()=>db.query('truncate private.inventory_items,private.inventory_moves'),e=>e.code==='23514');
  await assert.rejects(()=>db.query('update private.inventory_items set quantity=quantity+1 where id=$1',[tools]),e=>e.code==='23514');
 });
 await check('apartment membership changes fail closed without granting the old home to another apartment or reading from a locked inventory',async()=>{
  const before=await snapshot(db);
  for(const operation of['snapshot','read']){
   await db.query('begin');await db.query("update public.memberships set apartment_id=(select id from public.apartments where building_id=memberships.building_id and number=12)where user_id=$1",[a.user]);
   await db.query('select set_config(\'request.jwt.claim.sub\',$1,true),set_config(\'request.jwt.claims\',$2,true)',[a.user,JSON.stringify({role:'authenticated',sub:a.user,session_id:a.session,exp:exp()})]);await db.query('set local role authenticated');
   await assert.rejects(()=>db.query(operation==='snapshot'?'select public.inventory_v1_snapshot()':"select public.timed_v1_command('start',$1,'book')",operation==='snapshot'?[]:[crypto.randomUUID()]),e=>e.code==='23514');await db.query('rollback');
  }
  assert.deepEqual(await snapshot(db),before);
  const rows=(await db.query("select c.relname,c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private'and c.relkind='r'and c.relname like 'inventory_%'")).rows;assert.equal(rows.length,6);for(const r of rows)assert.equal(r.relrowsecurity,true,r.relname);
  assert.equal(await scalar("select has_function_privilege('authenticated','private.inventory_transfer(uuid,uuid,text,integer)','execute')"),false);
  assert.equal(await scalar("select has_function_privilege('service_role','public.inventory_v2_move(uuid,uuid,text,integer)','execute')"),false);
 });
 await check('an incomplete or rolled-back transfer leaves zero item loss, duplicate quantity, audit or economic change',async()=>{
  const before=await snapshot(db),book=(await inventory(db,c)).character.find(i=>i.category==='book');
  await assert.rejects(()=>db.query("insert into private.inventory_moves(request_id,actor_id,item_id,destination)values($1,$2,$3,'home')",[crypto.randomUUID(),c.actor,book.id]),e=>e.code==='23514');assert.deepEqual(await snapshot(db),before);
  await db.query('begin');
  await db.query('select set_config(\'request.jwt.claim.sub\',$1,true),set_config(\'request.jwt.claims\',$2,true)',[c.user,JSON.stringify({role:'authenticated',sub:c.user,session_id:c.session,exp:exp()})]);
  await db.query("select public.inventory_v1_move($1,$2,'home')",[crypto.randomUUID(),(await db.query("select id from private.inventory_items where actor_id=$1 and location='carried'and item_code='book.plumbing.intro'",[c.actor])).rows[0].id]);await db.query('rollback');assert.deepEqual(await snapshot(db),before);
 });
 console.log(`${groups} inventory PostgreSQL groups passed. No hosted writes; SQL Auth context is SYNTHETIC.`);
}finally{await db.end();await admin.query('drop database '+dbName+' with(force)');await admin.end();}
