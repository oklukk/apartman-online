// Invoked after the entire original deferred-XP suite has built a populated
// historical prefix. No earlier test is skipped or weakened.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {snapshot} from './fixtures/trusted-learning/database.mjs';
export async function runTrustedLearningUpgrade({db,check}){
 const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
 const before=await snapshot(db);
 const funcs=(await db.query("select p.oid,pg_get_functiondef(p.oid)def,p.proacl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('private','public','auth','cron')")).rows;
 const sql=await readFile('supabase/migrations/20261128202455_a22d2_trusted_learning_evidence.sql','utf8');
 assert.ok(await scalar('select count(*)::int from private.xp_award_receipts')>0);
 assert.ok(await scalar('select count(*)::int from private.xp_level_transitions')>0);
 assert.ok(await scalar('select count(*)::int from private.xp_progress_events')>0);
 await check('d/2 migration rollback/commit preserves populated16-migration XP/source/evidence/receipt/transition prefix and all old function ACLs',async()=>{
  await db.query('begin');await db.query(sql);await db.query('rollback');assert.deepEqual(await snapshot(db),before);
  await db.query('begin');await db.query(sql);await db.query('commit');
  const after=await snapshot(db);for(const t in before)assert.deepEqual(after[t],before[t],t);
  for(const f of funcs)assert.deepEqual((await db.query('select pg_get_functiondef($1::oid)def,proacl from pg_proc where oid=$1',[f.oid])).rows[0],{def:f.def,proacl:f.proacl});
 });
 await check('progressed players and fixed NPCs still pass A1 reconciliation; no old record becomes learning proof, and learning stays closed',async()=>{
  for(const{id}of(await db.query('select id from private.actors')).rows)await db.query('select private.a1_assert_actor($1)',[id]);
  assert.equal(await scalar('select count(*)::int from private.learning_success_evidence'),0);
  assert.equal(await scalar('select count(*)::int from private.learning_assessment_definitions'),0);
  assert.equal(await scalar('select mode from private.learning_service_runtime'),'disabled');
  await assert.rejects(()=>db.query('select private.learning_set_disposable(true)'),e=>e.code==='42501');
  const {profile_id}= (await db.query("select profile_id from private.actors where kind='player'limit 1")).rows[0];
  await assert.rejects(()=>db.query('select private.learning_start($1,$2,$3,$4)',[profile_id,crypto.randomUUID(),Math.floor(Date.now()/1000)+3600,'plumbing.starter.safe_valve']),e=>e.code==='42501');
  const after=await snapshot(db);for(const t in before)assert.deepEqual(after[t],before[t],t);
 });
}
