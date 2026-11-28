// Additional disposable-only cases; the shared harness retains all original28 checks.
import assert from 'node:assert/strict';
export async function runLevelTransitionCases(ctx){
 const {db,check,isolated,clock,day,earn,completion,award,state,extra,modules,rejects,scalar,tx,as,bot,raceBeforeAward}=ctx;
 const starters=modules.filter(m=>m.skill==='business');
 const reconcile=(actor,c=db)=>scalar("select private.xp_reconcile_level($1,'business')",[actor],c);
 const history=async actor=>(await db.query('select * from private.xp_award_receipts where actor_id=$1 order by sequence',[actor])).rows;
 const transitions=async actor=>(await db.query("select * from private.xp_level_transitions where actor_id=$1 and skill_code='business'",[actor])).rows;
 async function xpFirst(actor,books=16){
  await clock(day(1));await earn(actor,'business.orientation');
  for(let i=1;i<=books;i++){await clock(day(2+Math.floor((i-1)/8)));await earn(actor,'business.book.'+i);}
  assert.deepEqual(await state(actor,'business'),{level:2,xp:String(12+books*8)});
 }
 await check('REVISION: first140 XP then three successes promotes once; rewards remain32 and pending, history stays immutable',async()=>isolated(async()=>{
  const actor=extra[8].actor;await xpFirst(actor);const before=await history(actor);
  await clock(day(7));const claims=[];
  for(const m of starters){const claim=await completion(actor,m.code);claims.push(claim);await rejects(()=>award(claim));}
  assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});
  assert.deepEqual(await history(actor),before);
  const [event]=await transitions(actor);assert.ok(event);assert.equal((await transitions(actor)).length,1);
  assert.equal(event.basis_claim,before.at(-1).claim_id);assert.equal(before.at(-1).next_level,2);
  assert.deepEqual([event.first_starter_claim,event.second_starter_claim,event.third_starter_claim],claims);
  assert.deepEqual([event.previous_level,event.next_level,event.at_xp],[2,3,'140']);
  assert.equal(await scalar('select sum(awarded_xp)::int from private.xp_award_receipts where actor_id=$1',[actor]),140);
  for(const claim of claims)assert.equal(await scalar('select count(*)::int from private.xp_award_receipts where claim_id=$1',[claim]),0);
  assert.equal(await scalar("select rewards->>'starter' from private.xp_policies where version=1"),'32');
  assert.equal((await award(event.basis_claim)).next_level,2); // original receipt is historical, never rewritten
  assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});
 }));
 await check('REVISION: three successes before140 are reflected by the XP receipt without an extra level event',async()=>isolated(async()=>{
  const actor=extra[8].actor;for(const m of starters)await completion(actor,m.code);
  assert.deepEqual(await state(actor,'business'),{level:0,xp:'0'});assert.equal(await reconcile(actor),null);
  await xpFirst(actor,15);await clock(day(7));const last=await earn(actor,'business.book.16');
  assert.equal(last.next_level,3);assert.equal(last.starter_count,3);assert.equal((await transitions(actor)).length,0);
  assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});
 }));
 await check('REVISION: replay returns one event; no same-XP direct level write, receipt rewrite, API or NPC bypass',async()=>isolated(async()=>{
  const actor=extra[8].actor;await xpFirst(actor);
  await rejects(()=>db.query("update private.actor_skills set level=3 where actor_id=$1 and skill='business'",[actor]));
  await rejects(()=>db.query("insert into private.xp_level_transitions(actor_id,skill_code)values($1,'business')",[actor]));
  for(const m of starters)await completion(actor,m.code);
  const [event]=await transitions(actor);const before=await history(actor);
  assert.equal(await reconcile(actor),event.id);assert.equal(await reconcile(actor),event.id);
  assert.equal(await completion(actor,starters[2].code),event.third_starter_claim);
  assert.equal((await transitions(actor)).length,1);assert.deepEqual(await history(actor),before);
  assert.equal(await scalar('select private.ensure_player_actor($1)',[extra[8].u]),actor);
  assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});
  assert.equal(await scalar("select relrowsecurity from pg_class where oid='private.xp_level_transitions'::regclass"),true);
  assert.equal(await scalar("select count(*)::int from pg_policies where tablename='xp_level_transitions'"),0);
  assert.equal(await scalar("select to_regprocedure('public.xp_reconcile_level(uuid,text)')"),null);
  for(const role of['anon','authenticated','service_role']){
   assert.equal(await scalar("select has_table_privilege($1,'private.xp_level_transitions','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[role]),false);
   await rejects(()=>as(extra[8].u,"select private.xp_reconcile_level($1,'business')",[actor],role),['42501']);
  }
  await rejects(()=>db.query('delete from private.xp_level_transitions'));
  await db.query('set constraints all immediate');
  await rejects(()=>db.query('truncate private.xp_level_transitions'));
  await rejects(()=>db.query('update private.xp_level_transitions set next_level=2'));
  await rejects(()=>reconcile(bot),['42501']);await db.query('select private.a1_assert_actor($1)',[bot]);
  await db.query("update private.xp_runtime set mode='disabled'");await rejects(()=>reconcile(actor),['42501']);
 }));
 await check('REVISION: failed or draft proof never promotes; previously revoked starter is excluded',async()=>isolated(async()=>{
  const actor=extra[8].actor;await xpFirst(actor);const c1=await completion(actor,starters[0].code);await completion(actor,starters[1].code);
  await rejects(()=>db.query('select private.record_test_xp_completion($1,$2,$3,$4)',[actor,starters[2].code,crypto.randomUUID(),Buffer.alloc(32)]));
  for(const m of starters)await db.query('select private.stage_learning_evidence_draft($1,$2,$3,$4)',[actor,m.code,m.version,m.expectedAnswer]);
  for(const m of modules.filter(m=>m.skill==='plumbing'))await completion(actor,m.code);
  assert.equal(await reconcile(actor),null);assert.deepEqual(await state(actor,'business'),{level:2,xp:'140'});
  await db.query("insert into private.xp_completion_revocations(claim_id,reason)values($1,'Disposable invalid first starter')",[c1]);
  await completion(actor,starters[2].code);assert.equal(await reconcile(actor),null);
  assert.equal((await transitions(actor)).length,0);assert.deepEqual(await state(actor,'business'),{level:2,xp:'140'});
  await rejects(()=>db.query("insert into private.xp_level_transitions(actor_id,skill_code)values($1,'business')",[actor]));
 }));
 await check('REVISION: full110/70 daily quotas cannot block achievement-only promotion or consume pending rewards',async()=>isolated(async()=>{
  const actor=extra[8].actor;
  await clock(day(7));await earn(actor,'business.practice.1');await earn(actor,'business.book.1');await earn(actor,'business.book.2'); //34
  await clock(day(8));await earn(actor,'business.practice.2'); //52
  await clock(day(9));await earn(actor,'business.practice.3'); //70
  await clock(day(10));for(const code of['business.orientation',starters[0].code,'business.practice.4','business.book.3'])await earn(actor,code); //140, today70
  for(const code of['plumbing.course.1','plumbing.book.1','plumbing.book.2'])await earn(actor,code); //today total110
  const before=await history(actor);
  for(const m of starters.slice(1)){const claim=await completion(actor,m.code);await rejects(()=>award(claim));}
  assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});assert.deepEqual(await history(actor),before);
  assert.equal(await scalar("select sum(awarded_xp)::int from private.xp_award_receipts where actor_id=$1 and earned_on='2026-12-10'",[actor]),110);
  assert.equal(await scalar("select sum(awarded_xp)::int from private.xp_award_receipts where actor_id=$1 and earned_on='2026-12-10' and skill_code='business'",[actor]),70);
  assert.equal((await transitions(actor)).length,1);
 }));
 await check('REVISION: failure after level event rolls back success/source/event/level atomically; retry works',async()=>isolated(async()=>{
  const actor=extra[8].actor;await xpFirst(actor);for(const m of starters.slice(0,2))await completion(actor,m.code);
  const before=await history(actor);const claimCount=await scalar('select count(*)::int from private.xp_source_claims');
  await rejects(async()=>{
   await db.query("create function pg_temp.fail_level()returns trigger language plpgsql as $$begin raise exception using errcode='23514',message='Fixture level failure';end$$");
   await db.query('create trigger zz_level_failure after insert on private.xp_level_transitions for each row execute function pg_temp.fail_level()');
   await completion(actor,starters[2].code);
  });
  assert.equal(await scalar('select count(*)::int from private.xp_source_claims'),claimCount);
  assert.equal((await transitions(actor)).length,0);assert.deepEqual(await state(actor,'business'),{level:2,xp:'140'});
  await completion(actor,starters[2].code);assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});
  assert.deepEqual(await history(actor),before);
 }));
 await check('REVISION: historical accepted transition survives later revocation without silently demoting or changing XP',async()=>isolated(async()=>{
  const actor=extra[8].actor;await xpFirst(actor);for(const m of starters)await completion(actor,m.code);
  const [event]=await transitions(actor);const before=await history(actor);
  await db.query("insert into private.xp_completion_revocations(claim_id,reason)values($1,'Disposable later source revocation')",[event.third_starter_claim]);
  await db.query('select private.a1_assert_actor($1)',[actor]);assert.equal(await reconcile(actor),event.id);
  assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});assert.deepEqual(await history(actor),before);
 }));
 await check('REVISION: migration adds no catch-up; populated legacy140/three-proof data can reconcile explicitly without XP',async()=>isolated(async()=>{
  const actor=extra[8].actor;await xpFirst(actor);
  // Reproduce a committed pre-revision state using an isolated trigger fault fixture.
  await db.query('alter table private.xp_verified_completions disable trigger xp_level_after_completion');
  for(const m of starters)await completion(actor,m.code);
  await db.query('alter table private.xp_verified_completions enable trigger xp_level_after_completion');
  assert.deepEqual(await state(actor,'business'),{level:2,xp:'140'});assert.equal((await transitions(actor)).length,0);
  const before=await history(actor);assert.ok(await reconcile(actor));
  assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});assert.deepEqual(await history(actor),before);
 }));
 await check('REVISION: overlapping XP-first and last-success requests create one achievement-only transition',async()=>{
  const actor=extra[8].actor;await xpFirst(actor,15);await clock(day(7));for(const m of starters.slice(0,2))await completion(actor,m.code);
  const lastXP=await completion(actor,'business.book.16');
  await raceBeforeAward(lastXP,c=>award(lastXP,c),true,(_claim,c)=>completion(actor,starters[2].code,c));
  assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});assert.equal((await transitions(actor)).length,1);
  const id=await reconcile(actor);const again=await Promise.all([tx(c=>reconcile(actor,c)),tx(c=>reconcile(actor,c))]);assert.deepEqual(again,[id,id]);
  await db.query('select private.a1_assert_actor($1)',[actor]);
 });
 await check('REVISION: overlapping success-first and XP requests promote in the XP receipt with no duplicate event',async()=>{
  const actor=extra[7].actor;await xpFirst(actor,15);await clock(day(7));for(const m of starters.slice(0,2))await completion(actor,m.code);
  const lastXP=await completion(actor,'business.book.16');
  const receipt=await raceBeforeAward(lastXP,c=>completion(actor,starters[2].code,c),true);
  assert.equal(receipt.next_level,3);assert.equal((await transitions(actor)).length,0);
  assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});assert.equal(await reconcile(actor),null);
 });
 await check('REVISION: duplicate last-success sessions commit one completion and one transition',async()=>{
  const actor=extra[0].actor;await xpFirst(actor);await clock(day(7));for(const m of starters.slice(0,2))await completion(actor,m.code);
  const results=await Promise.all([tx(c=>completion(actor,starters[2].code,c)),tx(c=>completion(actor,starters[2].code,c))]);assert.equal(results[0],results[1]);
  assert.equal((await transitions(actor)).length,1);assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});
 });
}

// Actual upgrade over populated d97f557 schema/data, not a mocked new-schema state.
export async function runLevelUpgradeCase(ctx,migration){
 const {db,check,isolated,clock,day,earn,completion,award,state,extra,modules,rejects,scalar,hashes,oldSchema}=ctx;
 await check('REVISION UPGRADE: old14 schema reproduces lock; additive15 preserves populated history then reconciles safely',async()=>isolated(async()=>{
  const actor=extra[8].actor;await clock(day(1));await earn(actor,'business.orientation');
  for(let i=1;i<=16;i++){await clock(day(2+Math.floor((i-1)/8)));await earn(actor,'business.book.'+i);}
  await clock(day(7));for(const m of modules.filter(m=>m.skill==='business')){const claim=await completion(actor,m.code);await rejects(()=>award(claim));}
  assert.deepEqual(await state(actor,'business'),{level:2,xp:'140'});
  assert.equal(await scalar("select to_regclass('private.xp_level_transitions')"),null);
  const tables=(await db.query("select schemaname,tablename from pg_tables where schemaname in('public','private','auth','cron')order by 1,2")).rows;
  const before=await hashes(tables),schema=await oldSchema();
  await db.query(migration);
  assert.deepEqual(await hashes(tables),before);assert.deepEqual(await state(actor,'business'),{level:2,xp:'140'});
  assert.equal(await scalar('select count(*)::int from private.xp_level_transitions'),0);
  const after=await oldSchema();const allowed=(await db.query("select oid::text from pg_proc where oid in('private.xp_assert_skill(uuid,text,bigint,smallint)'::regprocedure,'private.a1_fixed_row_guard()'::regprocedure)")).rows.map(r=>r.oid);
  for(const row of schema)if(!(row.kind==='function'&&allowed.includes(row.key)))assert.deepEqual(after.find(v=>v.kind===row.kind&&v.key===row.key),row);
  const event=await scalar("select private.xp_reconcile_level($1,'business')",[actor]);assert.ok(event);
  assert.deepEqual(await state(actor,'business'),{level:3,xp:'140'});
  const unchanged=tables.filter(t=>t.tablename!=='actor_skills');
  assert.deepEqual(await hashes(unchanged),Object.fromEntries(unchanged.map(t=>[t.schemaname+'.'+t.tablename,before[t.schemaname+'.'+t.tablename]])));
  await db.query('select private.a1_assert_actor($1)',[actor]);
 }));
}
