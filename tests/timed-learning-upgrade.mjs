// Appended AFTER all existing deferred-XP and trusted-evidence tests.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {snapshot} from './fixtures/trusted-learning/database.mjs';
import {migrationFile,activate,advance,view,command} from './fixtures/timed/helpers.mjs';
export async function runTimedUpgrade({db,check}){
 // One additional owner-only OLD-model fixture creates an explicit pending reward.
 const pendingActor=(await db.query("select a.id from private.actors a join public.memberships m on m.user_id=a.profile_id where a.kind='player'and not private.player_blocked(a.profile_id,false)limit 1")).rows[0].id;
 await db.query('select private.record_test_xp_completion($1,$2,$3,$4)',[pendingActor,'plumbing.book.110',crypto.randomUUID(),Buffer.alloc(32,17)]);
 const sql=await readFile(migrationFile,'utf8'),before=await snapshot(db);
 const policies=(await db.query('select to_jsonb(p) p from private.xp_policies p order by policy_id,version')).rows;
 await check('timed additive migration preserves populated17-migration old records, NPCs, pending rewards,140 transitions and XP receipts byte-for-byte',async()=>{
  await db.query('begin');await db.query(sql);await db.query('rollback');assert.deepEqual(await snapshot(db),before);
  await db.query('begin');await db.query(sql);await db.query('commit');const after=await snapshot(db);
  for(const t in before)if(t!=='private.xp_policies')assert.deepEqual(after[t],before[t],t);
  assert.deepEqual((await db.query("select to_jsonb(p) p from private.xp_policies p where policy_id<>'timed_learning_v1'order by policy_id,version")).rows,policies);
  assert.equal((await db.query('select enabled from private.timed_runtime')).rows[0].enabled,false);
 });
 await db.query("update private.xp_c_runtime set enabled=false;update private.xp_runtime set mode='disabled'");await activate(db);
 // Auth fixture schema only, not an alteration of real Auth/migration schema.
 await db.query(`alter table auth.users add column if not exists email_confirmed_at timestamptz,add column if not exists banned_until timestamptz,add column if not exists deleted_at timestamptz,add column if not exists is_anonymous boolean default false;
 create table if not exists auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);`);
 await check('legacy pending rewards fail closed, without deleting, converting or paying them',async()=>{
  const row=(await db.query(`select distinct e.actor_id from private.xp_reward_entitlements e where skill_code='plumbing'and not exists(select 1 from private.xp_award_receipts r where r.claim_id=e.claim_id)and not exists(select 1 from private.xp_completion_revocations v where v.claim_id=e.claim_id)limit 1`)).rows[0];
  assert.ok(row);const stable=await snapshot(db);await assert.rejects(()=>db.query('select private.timed_enroll($1)',[row.actor_id]),e=>e.code==='23514');assert.deepEqual(await snapshot(db),stable);
 });
 await check('new timed XP appends to a progressed legacy player without resetting or rewriting the old audit prefix; NPCs stay fixed',async()=>{
  const r=(await db.query(`select a.id actor,a.profile_id as "user" from private.actors a join private.actor_skills s on s.actor_id=a.id and s.skill='plumbing'
   join public.memberships m on m.user_id=a.profile_id where a.kind='player'and s.xp>0 and s.level<=5
   and not exists(select 1 from private.xp_reward_entitlements e where e.actor_id=a.id and e.skill_code=s.skill and not exists(select 1 from private.xp_award_receipts x where x.claim_id=e.claim_id)and not exists(select 1 from private.xp_completion_revocations v where v.claim_id=e.claim_id))limit 1`)).rows[0];assert.ok(r);
  r.session=crypto.randomUUID();await db.query('update auth.users set email_confirmed_at=now()where id=$1',[r.user]);await db.query('insert into auth.sessions(id,user_id)values($1,$2)',[r.session,r.user]);
  const old=(await db.query('select to_jsonb(r) r from private.xp_award_receipts r order by sequence')).rows;
  const x=(await view(db,r)).skill.xp;assert.equal((await command(db,r,'start','private_lesson')).accepted,true);await advance(db,3);assert.equal((await view(db,r)).skill.xp,x+12);
  await db.query("begin;set local timezone='Europe/Istanbul'");assert.equal((await view(db,r)).skill.xp,x+12);await db.query('rollback');
  assert.deepEqual((await db.query("select to_jsonb(r) r from private.xp_award_receipts r where policy_id<>'timed_learning_v1'order by sequence")).rows,old);
  for(const{id}of(await db.query('select id from private.actors')).rows)await db.query('select private.a1_assert_actor($1)',[id]);
 });
}
