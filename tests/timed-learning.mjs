import pg from'pg';import assert from'node:assert/strict';
import{initialize,activate,advance,setClock,player,view,command,migrationFile}from'./fixtures/timed/helpers.mjs';
import{snapshot,connect,dbName,insertTestBan}from'./fixtures/trusted-learning/database.mjs';
const admin=new pg.Client({connectionString:'postgresql://postgres:local-test-only@127.0.0.1:55432/postgres'});await admin.connect();await admin.query('create database '+dbName);const db=await connect();
let groups=0;const check=async(name,fn)=>{await fn();groups++;console.log('PASS',name);};
const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
function firstPerson(entry){
 assert.ok(!/timed_fixture_[ab]/.test(entry.text),'journal text must not contain the character name');
 assert.match(entry.text,/(?:okudum|tamamladım|bitirdim|çalıştım|pekiştirdim|derinleştirdim|öğrendim|kullandım|yaptım)/u);
 assert.doesNotMatch(entry.text,/öğretmenim|hocam|üniversitede|müşterim|komşumun/iu);
}

try{
 const sql=await initialize(db),a=await player(db,'timed_fixture_a'),b=await player(db,'timed_fixture_b',5000);
 const before=await snapshot(db);const preservedGame=await snapshot(db,"schemaname in('public','cron')and tablename not in('wallets','wallet_transactions')");const oldJobs=(await db.query('select user_id,job,job_changed_at,side_job_started_at from public.wallets order by user_id')).rows;await check('migration commit preserves every old row; new model starts OFF',async()=>{
  await db.query('begin');await db.query(sql);await db.query('rollback');assert.deepEqual(await snapshot(db),before);
  await db.query('begin');await db.query(sql);await db.query('commit');const after=await snapshot(db);for(const t in before)if(t!=='private.xp_policies')assert.deepEqual(after[t],before[t],t);assert.equal((await db.query("select count(*)::int n from private.xp_policies where policy_id<>'timed_learning_v1'")).rows[0].n,1);
  assert.equal(await scalar('select enabled from private.timed_runtime'),false);
 });
 await activate(db);
 await check('one book type costs30 once; second copy/retry cannot buy extra reading rights',async()=>{
  const id=crypto.randomUUID(),one=await command(db,a,'buy_book',null,id);assert.equal(one.state.walletBalance,1970);assert.equal(one.state.book.readCount,0);
  assert.equal((await command(db,a,'buy_book',null,id)).state.walletBalance,1970);
  assert.equal((await command(db,a,'buy_book')).state.walletBalance,1970);
 });
 await check('one active activity across commands; time is server-assigned and offline progress settles on return',async()=>{
  let r=await command(db,a,'start','book');assert.equal(r.accepted,true);const id=r.state.active.id;
  assert.equal((await command(db,a,'start','private_lesson')).accepted,false);
  await advance(db,1.99);assert.equal((await view(db,a)).active.id,id);assert.equal((await view(db,a)).skill.xp,0);
  await advance(db,.01);r=await view(db,a);assert.equal(r.active,null);assert.equal(r.skill.xp,8);assert.equal(r.skill.learned,true);assert.equal(r.book.readCount,1);assert.equal(r.journal.length,1);firstPerson(r.journal[0]);assert.match(r.journal[0].text,/ilk/u);assert.doesNotMatch(r.journal[0].text,/ikinci|son bölüm|yoruld|az verim|dinlen/u);
 });
 await check('same-day book100/35/15 gives8/2/1; exactly3 reads, no second XP/journal on repeated finalization',async()=>{
  for(const expected of[10,11]){await command(db,a,'start','book');await advance(db,2);assert.equal((await view(db,a)).skill.xp,expected);}
  const r=await view(db,a);assert.equal(r.book.readCount,3);assert.equal(r.journal.length,3);assert.equal((await command(db,a,'start','book')).accepted,false);
  const readings=[...r.journal].reverse();for(const[index,entry]of readings.entries()){firstPerson(entry);assert.match(entry.text,[/ilk/u,/ikinci|İkinci/u,/son|Son|üçüncü|Üçüncü/u][index]);}
  for(const entry of readings.slice(1))assert.match(entry.text,/yoruld|az verim|dinlen/u);

  const hashes=await snapshot(db);await view(db,a);assert.deepEqual(await snapshot(db),hashes);
 });
 await check('public diary projection excludes wallet/Auth/XP ledgers and is visible to another resident',async()=>{
  const r=await view(db,b,a.user);assert.equal(r.journal.length,3);assert.equal(r.username,'timed_fixture_a');assert.equal('walletBalance'in r,false);assert.equal('skill'in r,false);assert.ok(!/session|claim|email|receipt|balance/i.test(JSON.stringify(r)));
 });
 await check('fees are atomic, request identity cannot be changed, rollback leaves neither fee nor activity',async()=>{
  await assert.rejects(()=>db.query("select private.wallet_post($1,5,'learning',$2,'Forbidden prototype income')",[b.user,crypto.randomUUID()]));
  const prior=await snapshot(db);await db.query('begin');await command(db,b,'start','private_lesson');await db.query('rollback');assert.deepEqual(await snapshot(db),prior);
  const r=await command(db,b,'start','private_lesson'),id=r.state.active.id;assert.equal(r.state.walletBalance,4960);
  await advance(db,3);assert.equal((await view(db,b)).skill.xp,12);assert.equal((await view(db,b)).active,null);
 });
 await check('completion day, not start/due day, determines Istanbul fatigue reset including midnight/Monday',async()=>{
  await setClock(db,'2026-12-06T17:00:00Z');await command(db,a,'start','private_lesson');await advance(db,3);let r=await view(db,a);const first=r.skill.xp;
  await command(db,a,'start','private_lesson');await advance(db,3);r=await view(db,a);assert.equal(r.skill.xp-first,12); //00:00 new Turkey Monday
  const receipt=(await db.query("select earned_on::text,week_start::text from private.xp_award_receipts where actor_id=$1 order by sequence desc limit 1",[a.actor])).rows[0];assert.equal(receipt.earned_on,'2026-12-07');assert.equal(receipt.week_start,'2026-12-07');
  await command(db,a,'start','private_lesson');await advance(db,3);const x=(await view(db,a)).skill.xp;assert.equal(x-r.skill.xp,4);
  await command(db,a,'start','private_lesson');await advance(db,3);assert.equal((await view(db,a)).skill.xp-x,1);
 });
 await check('two devices concurrently start only one activity, charge once and settle only one receipt/journal',async()=>{
  const other=await connect();try{
   const request=crypto.randomUUID();const values=await Promise.all([command(db,b,'start','book',request),command(other,b,'start','book',request)]); // no book yet: both safely denied
   assert.equal(values[0].accepted,false);await command(db,b,'buy_book');
   const req=crypto.randomUUID(),started=await Promise.all([command(db,b,'start','book',req),command(other,b,'start','book',req)]);assert.equal(started[0].state.active.id,started[1].state.active.id);
   await assert.rejects(()=>command(db,b,'start','private_lesson',req));
   await advance(db,2);const done=await Promise.all([view(db,b),view(other,b)]);assert.deepEqual(done[0],done[1]);assert.equal(done[0].book.readCount,1);
   const clash=await Promise.all([command(db,b,'start','private_lesson'),command(other,b,'start','private_lesson')]);assert.equal(clash.filter(x=>x.accepted).length,1);
   await advance(db,3);await view(db,b);
  }finally{await other.end();}
 });
 await check('XP alone opens level3 and closes an unfinished book; no old modules/exam or practice rights required',async()=>{
  for(let day=0;(await view(db,b)).skill.level<3;day++){await setClock(db,new Date(Date.UTC(2026,11,8+day,6)).toISOString());await command(db,b,'start','private_lesson');await advance(db,3);await view(db,b);}
  const r=await view(db,b);assert.equal(r.book.readCount,1);assert.equal(r.book.closed,true);assert.equal((await command(db,b,'start','book')).accepted,false);assert.match(r.journal[0].text,/kita[bp]/i);
  assert.equal(await scalar("select count(*)::int from private.xp_verified_completions where actor_id=$1 and activity_kind='starter'",[b.actor]),0);
 });
 await check('practice30/10/4 and independent lesson fatigue replace old70 XP and2/day practice quotas',async()=>{
  await setClock(db,'2027-01-01T21:00:00Z');const before=(await view(db,b)).skill.xp;
  for(const [kind,hours]of[['practice',5],['practice',5],['practice',5],['university',4],['private_lesson',3]]){assert.equal((await command(db,b,'start',kind)).accepted,true);await advance(db,hours);await view(db,b);}
  const r=await view(db,b);assert.equal(r.skill.xp-before,76);assert.equal(await scalar('select count(*)::int from private.xp_activity_usage'),0);
  assert.equal(await scalar("select skill_daily is null and general_daily is null and practice_daily is null from private.xp_policies where policy_id='timed_learning_v1'"),true);
 });
 await check('server checks active ban/membership/session; invalid access cannot settle or delete an overdue reward',async()=>{
  await command(db,a,'start','private_lesson');await advance(db,100);
  const ban=await insertTestBan(db,a.user,b.user);await assert.rejects(()=>view(db,a));await db.query('update private.player_sanctions set revoked_at=clock_timestamp()where id=$1',[ban]);
  await db.query('begin');await db.query('delete from public.memberships where user_id=$1',[a.user]);await assert.rejects(()=>view(db,a));await db.query('rollback');
  await assert.rejects(()=>view(db,{...a,session:b.session}));await assert.rejects(()=>db.query('select private.timed_snapshot($1,$2,1,null)',[a.user,a.session]));
  const r=await view(db,a);assert.equal(r.active,null);assert.ok(r.skill.xp>0);assert.equal((await view(db,a)).journal.length,r.journal.length);
 });
 await check('ordinary API/service_role/capability cannot write XP, wallets, activities, diary or activate runtime',async()=>{
  for(const role of['anon','authenticated','service_role','apartman_timed_learner']){
   for(const sql of["update private.actor_skills set xp=999","insert into private.timed_runtime values(false,true)","delete from private.character_journal","select private.timed_enable_disposable(true)","select private.timed_finalize('"+a.actor+"')"]){await db.query('begin');await db.query('set local role '+role);await assert.rejects(()=>db.query(sql));await db.query('rollback');}
  }
  await assert.rejects(()=>db.query("update private.actor_skills set xp=xp+1 where actor_id=$1 and skill='plumbing'",[a.actor]));
  await assert.rejects(()=>db.query('delete from private.character_journal where actor_id=$1',[a.actor]));
  for(const row of(await db.query("select relname,relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private'and(relname like 'timed_%'or relname='character_journal')and relkind='r'")).rows)assert.equal(row.relrowsecurity,true,row.relname);
 });
 await check('diary is resident-visible only; unknown/foreign/former resident leaks no private profile data',async()=>{
  const unknown=await view(db,a,crypto.randomUUID());assert.equal(unknown.unavailable,true);
  await db.query('begin');const foreignBuilding=(await db.query("insert into public.buildings(slug,name)values('timed_foreign_fixture','Other test building')returning id")).rows[0].id;
  const foreignHome=(await db.query('insert into public.apartments(building_id,number)values($1,1)returning id',[foreignBuilding])).rows[0].id;
  await db.query('update public.memberships set building_id=$1,apartment_id=$2 where user_id=$3',[foreignBuilding,foreignHome,b.user]);assert.equal((await view(db,a,b.user)).unavailable,true);await db.query('rollback');
  await db.query('begin');await db.query('delete from public.memberships where user_id=$1',[b.user]);assert.equal((await view(db,a,b.user)).unavailable,true);await db.query('rollback');
 });
 await check('progress extends through levels4–10 using exact old thresholds, one canonical history and no mandatory exams',async()=>{
  let day=0;while((await view(db,b)).skill.level<10){await setClock(db,new Date(Date.UTC(2027,1,1+day++,6)).toISOString());await command(db,b,'start','practice');await advance(db,5);await view(db,b);if(day>150)throw Error('level10 inaccessible');}
  const r=await view(db,b);assert.equal(r.skill.level,10);assert.ok(r.skill.xp>=3540);assert.equal(r.skill.nextXp,null);
  assert.equal(r.skill.xp,Number(await scalar("select sum(awarded_xp)from private.xp_award_receipts where actor_id=$1 and skill_code='plumbing'",[b.actor])));
  await db.query('select private.ensure_player_actor($1)',[b.user]);assert.equal((await view(db,b)).skill.xp,r.skill.xp);
  for(const{id}of(await db.query('select id from private.actors')).rows)await db.query('select private.a1_assert_actor($1)',[id]);
  const entries=(await db.query(`select j.text_tr text,r.previous_level,(select max(e.next_level)from private.xp_progress_events e where e.actor_id=r.actor_id and e.skill_code=r.skill_code and e.kind='level'and e.proof_ids=array[r.claim_id]) level
   from private.character_journal j join private.xp_award_receipts r on r.claim_id=j.claim_id`)).rows;
  for(const entry of entries){firstPerson(entry);if(entry.level!==null){assert.ok(entry.level>entry.previous_level);assert.ok(entry.text.includes(entry.level+'. seviye'),entry.text);}}

 });
 await check('multiple sequential settlements in one owner transaction remain atomic; rollback restores XP, fee and journal',async()=>{const before=await snapshot(db);await db.query('begin');await command(db,b,'start','practice');await advance(db,5);await view(db,b);await command(db,b,'start','practice');await advance(db,5);await view(db,b);await db.query('rollback');assert.deepEqual(await snapshot(db),before);});
 await check('text revisions affect new entries only; completed journals stay immutable and a retry cannot rewrite them',async()=>{
  const current=sql.match(/create function private\.timed_journal_guard\(\)[\s\S]*?end\$\$;/)[0].replace('create function','create or replace function');
  await db.query('begin');
  // Disposable historical-copy fixture: old narration is stored once, never migrated.
  await db.query(`create or replace function private.timed_choose(options text[])returns text language sql volatile security invoker set search_path=''as $$select options[1]$$`);
  await db.query(current.replace('Özel ders çalışmamı tamamladım. Tesisat konusunda yeni bilgiler öğrendim.','timed_fixture_a, özel ders çalışmasını tamamladı.'));
  const request=crypto.randomUUID();await command(db,a,'start','private_lesson',request);await advance(db,3);
  const previous=(await view(db,a)).journal[0];assert.match(previous.text,/^timed_fixture_a,/);
  const stored=(await db.query('select to_jsonb(j)row from private.character_journal j order by id')).rows;
  await db.query(current);await view(db,a);await command(db,a,'start','private_lesson',request);
  assert.deepEqual((await db.query('select to_jsonb(j)row from private.character_journal j order by id')).rows,stored);
  await db.query('savepoint immutable_copy');await assert.rejects(()=>db.query("update private.character_journal set text_tr='Yeniden yazdım.'where id=$1",[previous.id]),e=>e.code==='23514');await db.query('rollback to savepoint immutable_copy');
  await command(db,a,'start','private_lesson');await advance(db,3);firstPerson((await view(db,a)).journal[0]);
  assert.equal(await scalar('select text_tr from private.character_journal where id=$1',[previous.id]),previous.text);
  await db.query('rollback');
 });
 await check('all old non-wallet game rows, cron definitions and job/side-job settings stay byte-identical',async()=>{assert.deepEqual(await snapshot(db,"schemaname in('public','cron')and tablename not in('wallets','wallet_transactions')"),preservedGame);assert.deepEqual((await db.query('select user_id,job,job_changed_at,side_job_started_at from public.wallets order by user_id')).rows,oldJobs);});
 await check('production mode is still OFF; runtime shutdown denies every write and snapshot settlement',async()=>{
  await db.query('select private.timed_enable_disposable(false)');const before=await snapshot(db);await assert.rejects(()=>command(db,a,'start','book'));await assert.rejects(()=>view(db,a));assert.deepEqual(await snapshot(db),before);
  assert.equal(await scalar('select mode from private.xp_runtime'),'disabled');assert.equal(await scalar('select enabled from private.xp_c_runtime'),false);
 });
 console.log(`${groups} timed learning PostgreSQL groups passed.`);
}finally{await db.end();await admin.query('drop database '+dbName+' with(force)');await admin.end();}
