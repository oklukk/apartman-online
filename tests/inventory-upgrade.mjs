// Data-preserving failure cases for legacy unlimited storage. Disposable DB only.
import pg from'pg';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{install,rootUrl,action,inventory}from'./fixtures/books/database.mjs';import{player,apply}from'./fixtures/timed/helpers.mjs';import{snapshot}from'./fixtures/trusted-learning/database.mjs';
const readSql=await readFile('supabase/migrations/20261129214827_inventory_capacity_integrity.sql','utf8');
const name='apartman_timed_preview',admin=new pg.Client({connectionString:rootUrl+'postgres'});await admin.connect();let groups=0;
try{
 for(const scenario of['overflow','former_member','unverified_purchase']){
  await admin.query('create database '+name);const db=new pg.Client({connectionString:rootUrl+name});await db.connect();
  try{
   await install(db);const p=await player(db,'upgrade_fixture');await action(db,p,'buy_book');const item=(await inventory(db,p)).character[0];
   if(scenario==='overflow'){
    await db.query("insert into private.inventory_catalog values('fixture.legacy','Legacy import fixture','object',10)");
    // Only a disposable historical import fixture bypasses the old book-only
    // insert trigger. Restore it before migration; never do this on hosted data.
    await db.query('alter table private.inventory_items disable trigger inventory_item_write');
    await db.query("insert into private.inventory_items(actor_id,item_code,location)select $1,'fixture.legacy','home'from generate_series(1,6)",[p.actor]);
    await db.query('alter table private.inventory_items enable trigger inventory_item_write');
   }else if(scenario==='former_member')await db.query('delete from public.memberships where user_id=$1',[p.user]);
   else{
    await db.query('alter table private.timed_library disable trigger timed_immutable');
    await db.query("update private.timed_library set wallet_transaction=(select id from public.wallet_transactions where user_id=$1 and kind='starting')where actor_id=$2",[p.user,p.actor]);
    await db.query('alter table private.timed_library enable trigger timed_immutable');
   }
   const before=await snapshot(db),body=(await db.query("select pg_get_functiondef('private.inventory_state(uuid)'::regprocedure)b")).rows[0].b;
   await assert.rejects(()=>apply(db,readSql),e=>['23514','42501'].includes(e.code));assert.deepEqual(await snapshot(db),before);
   assert.equal((await db.query("select to_regclass('private.inventory_capacity_settings')x")).rows[0].x,null);
   assert.equal((await db.query("select pg_get_functiondef('private.inventory_state(uuid)'::regprocedure)b")).rows[0].b,body);
   assert.equal((await db.query('select count(*)::int n from private.inventory_items where id=$1',[item.id])).rows[0].n,1);
   groups++;console.log('PASS inventory migration refuses '+scenario+' atomically; old data/schema intact, manual review required.');
  }finally{await db.end();await admin.query('drop database '+name+' with(force)');}
 }
 console.log(groups+' inventory migration failure/rollback groups passed. No hosted data touched.');
}finally{await admin.end();}
