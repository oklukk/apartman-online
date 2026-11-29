// Historical production bug reproduction + all22 migration acceptance. SYNTHETIC
// SQL JWT context, not real Auth HTTP/PostgREST/MFA/Realtime acceptance.
import pg from 'pg';import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';
import{install,rootUrl,dbName,state,action,rpc,inventory,advance}from'./fixtures/books/database.mjs';
import{player,apply}from'./fixtures/timed/helpers.mjs';
import{snapshot}from'./fixtures/trusted-learning/database.mjs';
const admin=new pg.Client({connectionString:rootUrl+'postgres'});await admin.connect();await admin.query('create database '+dbName);const db=new pg.Client({connectionString:rootUrl+dbName});await db.connect();
const groups=[],check=async(name,fn)=>{await fn();groups.push(name);console.log('PASS books:',name);};
try{
 const files=await install(db,{missingDefinitions:true}),a=await player(db,'books_alpha',300),b=await player(db,'books_beta',20);
 const before=(await state(db,a));assert.equal(before.book.owned,false);assert.equal(before.skill.learned,false);
 let request=crypto.randomUUID();
 await check('purchase is permanent and atomic; buying alone never learns the skill; retries charge30 only once',async()=>{
  const r=await action(db,a,'buy_book',null,request);assert.equal(r.state.walletBalance,270);assert.equal(r.state.book.owned,true);assert.equal(r.state.skill.xp,0);assert.equal(r.state.skill.learned,false);
  for(const req of[request,crypto.randomUUID()]){const again=await action(db,a,'buy_book',null,req);assert.equal(again.state.walletBalance,270);assert.equal(again.state.book.owned,true);}
  const reconnect=new pg.Client({connectionString:rootUrl+dbName});await reconnect.connect();try{assert.equal((await state(reconnect,a)).book.owned,true);}finally{await reconnect.end();}
 });
 await check('insufficient balance has no purchase, wallet, claim or skill side effect; unowned books cannot be read',async()=>{
  const before=await snapshot(db);assert.equal((await action(db,b,'buy_book')).accepted,false);assert.deepEqual(await snapshot(db),before);
  assert.equal((await action(db,b,'start','book')).accepted,false);assert.equal((await state(db,b)).walletBalance,20);
 });
 let start;
 await check('reading is distinct from buying, server-timed and survives a new request/session; it cannot finish early',async()=>{
  start=await action(db,a,'start','book');assert.equal(start.accepted,true);assert.equal(Date.parse(start.state.active.dueAt)-Date.parse(start.state.active.startedAt),2*3600000);
  await advance(db,1.99);const early=await state(db,a);assert.equal(early.book.readCount,0);assert.equal(early.skill.xp,0);assert.equal(early.active.id,start.state.active.id);
 });
 await check('old missing-definitions bug is reproduced; failed finalization loses neither ownership nor payment and creates no partial XP',async()=>{
  await advance(db,.01);const before=await snapshot(db);await assert.rejects(()=>state(db,a),e=>e.code==='23514'&&/legacy modules/.test(e.message));assert.deepEqual(await snapshot(db),before);
  assert.equal((await db.query('select count(*)::int n from private.timed_library')).rows[0].n,1);
 });
 await check('existing PR33 catalog migration resolves the defect, preserving all old game and purchased-book rows',async()=>{
  const before=await snapshot(db);await apply(db,await readFile('supabase/migrations/'+files[20],'utf8'));const after=await snapshot(db);
  for(const t in before)if(t!=='private.xp_completion_definitions')assert.deepEqual(after[t],before[t],t);
  assert.equal((await db.query("select count(*)::int n from private.xp_completion_definitions where verification_adapter='timed_activity_v1'")).rows[0].n,4);
  const r=await state(db,a);assert.equal(r.skill.learned,true);assert.equal(r.skill.level,0);assert.equal(r.skill.xp,8);assert.equal(r.book.owned,true);assert.equal(r.book.readCount,1);assert.equal(r.journal.length,1);
 });
 await check('existing inventory migration preserves owned/read books and every wallet, XP receipt and journal',async()=>{
  const before=await snapshot(db);await apply(db,await readFile('supabase/migrations/'+files[21],'utf8'));const after=await snapshot(db);for(const t in before)assert.deepEqual(after[t],before[t],t);
  assert.equal((await inventory(db,a)).character.length,1);assert.equal((await state(db,a)).book.readCount,1);
 });
 await check('two devices settle/replay one reading exactly once; a fresh valid SQL session preserves the learned skill',async()=>{
  const other=new pg.Client({connectionString:rootUrl+dbName});await other.connect();try{
   const r=await Promise.all([state(db,a),state(other,a)]);assert.deepEqual(r[0],r[1]);assert.equal(r[0].skill.xp,8);assert.equal(r[0].journal.length,1);
   const newSession=crypto.randomUUID();await db.query('insert into auth.sessions(id,user_id)values($1,$2)',[newSession,a.user]);assert.equal((await state(other,{...a,session:newSession})).skill.learned,true);
  }finally{await other.end();}
 });
 await check('another user cannot read private book/wallet/skill data or use the owner session; social journal remains limited',async()=>{
  const own=await state(db,b);assert.equal(own.book.owned,false);assert.equal(own.skill.learned,false);assert.equal((await inventory(db,b)).character.length,0);
  await assert.rejects(()=>state(db,{...b,session:a.session}),e=>e.code==='42501');
  await db.query('begin;set local role authenticated');await assert.rejects(()=>db.query('select * from private.timed_library'),e=>e.code==='42501');await db.query('rollback');
  const publicView=await rpc(db,b,'timed_v1_snapshot',[a.user]);assert.equal('book'in publicView,false);assert.equal('skill'in publicView,false);assert.equal('walletBalance'in publicView,false);
 });
 console.log(`${groups.length} current-book PostgreSQL acceptance groups passed. Old data preserved; no hosted writes. SQL identities are SYNTHETIC.`);
}finally{await db.end();await admin.query('drop database '+dbName+' with(force)');await admin.end();}
