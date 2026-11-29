-- Closed, disposable-only timed plumbing prototype. No live actor/content/NPC seed.
-- Reuses the sole source, completion, receipt, canonical skill and progress journals.
set local lock_timeout='5s';
do $$begin if exists(select 1 from private.xp_completion_definitions where code like 'timed.%')then raise exception using errcode='23514',message='Existing timed namespace collision requires explicit review';end if;end$$;
create table private.timed_runtime(singleton boolean primary key check(singleton),enabled boolean not null default false);
insert into private.timed_runtime values(true,false);
create table private.timed_activity_catalog(
 skill_code text not null references private.skill_catalog(code),kind text not null,
 title_tr text not null,provider_tr text not null,hours integer not null,base_xp integer not null,cost integer not null,
 min_level integer not null,max_level integer not null,primary key(skill_code,kind),
 check(skill_code='plumbing'),
 check((kind,hours,base_xp,cost,min_level,max_level)in(('book',2,8,0,0,2),('private_lesson',3,12,40,0,5),('university',4,20,60,3,10),('practice',5,30,0,3,10)))
);
-- Approved PROTOTYPE configuration, not an NPC/teacher/course or player seed.
insert into private.timed_activity_catalog values
 ('plumbing','book','Tesisatçılığa Giriş','Daire kütüphanesi',2,8,0,0,2),
 ('plumbing','private_lesson','Özel ders','Özel eğitmen · prototip',3,12,40,0,5),
 ('plumbing','university','Üniversite dersi','Üniversite atölyesi · prototip',4,20,60,3,10),
 ('plumbing','practice','Atölyede bağlantı bakımı','Örnek tesisat işi · gerçek konut hizmeti değil',5,30,0,3,10);

-- New versioned policy in the SAME policy registry. NULL means no daily/practice cap.
alter table private.xp_policies alter column general_daily drop not null,alter column skill_daily drop not null,
 alter column practice_daily drop not null,alter column practice_weekly drop not null;
alter table private.xp_policies drop constraint xp_policies_rewards_check,drop constraint xp_policies_general_daily_check,
 drop constraint xp_policies_skill_daily_check,drop constraint xp_policies_practice_daily_check,drop constraint xp_policies_practice_weekly_check;
alter table private.xp_policies add constraint xp_rewards_by_model check(
 (policy_id='timed_learning_v1'and version=1 and rewards='{"book":8,"private_lesson":12,"university":20,"practice":30}')or
 (policy_id<>'timed_learning_v1'and rewards='{"orientation":12,"starter":32,"course":24,"book":8,"practice":18}')),
 add constraint xp_limits_by_model check(
 (policy_id='timed_learning_v1'and general_daily is null and skill_daily is null and practice_daily is null and practice_weekly is null)or
 (policy_id<>'timed_learning_v1'and general_daily is not null and skill_daily is not null and practice_daily is not null and practice_weekly is not null
  and general_daily=110 and skill_daily=70 and practice_daily=2 and practice_weekly=7));
insert into private.xp_policies values('timed_learning_v1',1,array[0,20,60,140,260,440,700,1080,1640,2440,3540],
 '{"book":8,"private_lesson":12,"university":20,"practice":30}',null,null,null,null,'User-approved closed timed learning PROTOTYPE values; no production activation',clock_timestamp());
alter table private.xp_completion_definitions drop constraint xp_completion_definitions_verification_adapter_check;
alter table private.xp_completion_definitions add constraint xp_completion_adapter_check check(verification_adapter in('synthetic_disposable','timed_activity_v1'));
-- Timed definitions are repeatable activities; all legacy content remains once-only.
alter table private.xp_verified_completions drop constraint xp_verified_completions_actor_id_definition_code_key;
create unique index xp_legacy_content_once on private.xp_verified_completions(actor_id,definition_code)where definition_code not like 'timed.%';
alter table private.xp_award_receipts drop constraint xp_award_receipts_next_xp_check,drop constraint xp_award_receipts_previous_level_check,drop constraint xp_award_receipts_next_level_check;
alter table private.xp_award_receipts add constraint xp_receipt_next_by_model check(next_xp=previous_xp+awarded_xp and(next_xp<=700 or policy_id='timed_learning_v1')),
 add constraint xp_receipt_levels_by_model check(previous_level>=0 and next_level>=previous_level and next_level<=case when policy_id='timed_learning_v1'then 10 else 6 end);
alter table private.xp_progress_events drop constraint xp_progress_events_check,drop constraint xp_progress_events_check1;
alter table private.xp_progress_events add constraint xp_progress_bounds_by_model check(previous_xp>=0 and next_xp>=previous_xp and(next_xp<=700 or policy_id='timed_learning_v1')),
 add constraint xp_progress_levels_by_model check(previous_level>=0 and next_level>=previous_level and next_level<=case when policy_id='timed_learning_v1'then 10 else 6 end);
alter table public.wallet_transactions drop constraint wallet_transactions_kind_check;
alter table public.wallet_transactions add constraint wallet_transactions_kind_check check(kind in('starting','salary','side_job','dues','admin_adjustment','learning'));
alter table public.wallet_transactions add constraint learning_fee_negative check(kind<>'learning'or amount<0);

create table private.timed_enrollments(
 actor_id uuid not null,skill_code text not null,model text not null default 'timed_learning_v1'check(model='timed_learning_v1'),
 legacy_prefix_hash bytea not null check(octet_length(legacy_prefix_hash)=32),enrolled_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,skill_code),foreign key(actor_id,skill_code)references private.actor_skills(actor_id,skill)
);
create table private.timed_library(
 actor_id uuid not null,skill_code text not null,purchase_request uuid not null,
 wallet_transaction uuid not null unique references public.wallet_transactions(id),purchased_at timestamptz not null default clock_timestamp(),
 primary key(actor_id,skill_code),unique(actor_id,purchase_request),foreign key(actor_id,skill_code)references private.timed_enrollments
);
create table private.timed_activities(
 id uuid primary key default gen_random_uuid(),actor_id uuid not null,skill_code text not null,kind text not null,
 request_id uuid not null,book_step smallint,started_at timestamptz not null,due_at timestamptz not null,
 finished boolean not null default false,fee_transaction uuid unique references public.wallet_transactions(id),
 foreign key(actor_id,skill_code)references private.timed_enrollments,
 foreign key(skill_code,kind)references private.timed_activity_catalog,
 unique(actor_id,request_id),check((kind='book'and book_step is not null and book_step between 1 and 3)or(kind<>'book'and book_step is null)),
 check(due_at>started_at)
);
create unique index timed_one_active_actor on private.timed_activities(actor_id)where not finished;
create unique index timed_one_book_step on private.timed_activities(actor_id,skill_code,book_step)where kind='book';
create index timed_activity_history on private.timed_activities(actor_id,skill_code,kind);
create table private.character_journal(
 id uuid primary key default gen_random_uuid(),activity_id uuid not null unique references private.timed_activities(id),
 claim_id uuid not null unique references private.xp_award_receipts(claim_id),actor_id uuid not null references private.actors(id),
 kind text not null,text_tr text not null,occurred_at timestamptz not null
);
create index character_journal_actor_date on private.character_journal(actor_id,occurred_at desc);

create function private.timed_now()returns timestamptz language sql volatile security invoker set search_path=''as $$select clock_timestamp()$$;
create function private.timed_level(total bigint)returns smallint language sql immutable strict security invoker set search_path=''as $$
 select count(*)::smallint from unnest(array[20,60,140,260,440,700,1080,1640,2440,3540]::bigint[])x where total>=x
$$;
create function private.timed_gate()returns void language plpgsql volatile security invoker set search_path=''as $$
declare x private.xp_runtime;on_flag boolean;old_learning text;
begin
 x:=private.xp_lock_runtime();select enabled into strict on_flag from private.timed_runtime where singleton for update;
 select mode into strict old_learning from private.learning_service_runtime where singleton for update;
 if current_database()not in('apartman_a22d_learning','apartman_a22b_xp','apartman_timed_preview')or not on_flag
  or x.mode<>'disabled'or(select enabled from private.xp_c_runtime)or old_learning<>'disabled'then
  raise exception using errcode='42501',message='Timed learning is closed; legacy writers cannot run concurrently';end if;
end$$;
create function private.timed_runtime_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();perform private.xp_lock_runtime();
 if TG_OP<>'UPDATE'or new.singleton is distinct from old.singleton or(new.enabled and current_database()not in('apartman_a22d_learning','apartman_a22b_xp','apartman_timed_preview'))then
  raise exception using errcode='42501',message='Only disposable timed runtime may be changed';end if;return new;
end$$;
create trigger timed_runtime_change before insert or update or delete on private.timed_runtime for each row execute function private.timed_runtime_guard();
create function private.timed_context(subject uuid,session uuid,expires bigint)returns uuid language plpgsql volatile security definer set search_path=''as $$
declare a uuid;b uuid;
begin
 if session_user<>'postgres'and not pg_has_role(session_user,'apartman_timed_learner','member')then raise exception using errcode='42501',message='Dedicated trusted server login required';end if;
 perform private.timed_gate();select id into a from private.actors where profile_id=subject and kind='player';
 if a is null then raise exception using errcode='42501',message='Existing resident player actor required';end if;
 select building_id into b from public.memberships where user_id=subject;
 if b is null then raise exception using errcode='42501',message='Membership required';end if;
 perform 1 from public.buildings where id=b for update;
 perform 1 from public.memberships where user_id=subject and building_id=b for share;
 if not found then raise exception using errcode='40001',message='Membership changed';end if;
 perform pg_advisory_xact_lock(hashtextextended(subject::text,741032));
 if private.player_blocked(subject,false)then raise exception using errcode='42501',message='Player banned';end if;
 perform 1 from public.wallets where user_id=subject and building_id=b for update;
 if not found then raise exception using errcode='42501',message='Existing wallet required';end if;
 perform 1 from private.actors where id=a and kind='player'and profile_id=subject for update;perform private.a1_assert_actor(a);
 perform 1 from auth.users u where id=subject and email_confirmed_at is not null and deleted_at is null and not coalesce(is_anonymous,false)
  and(banned_until is null or banned_until<=clock_timestamp())for share;
 if not found then raise exception using errcode='42501',message='Current confirmed account required';end if;
 perform 1 from auth.sessions where id=session and user_id=subject and(not_after is null or not_after>clock_timestamp())for share;
 if not found or expires is null or to_timestamp(expires)<=clock_timestamp()then raise exception using errcode='42501',message='Current Auth session required';end if;
 perform 1 from private.skill_catalog where code='plumbing'and is_active for share;
 if not found then raise exception using errcode='42501',message='Active prototype skill required';end if;
 return a;
end$$;

-- Prefix attestation is an immutable hash, NOT a second XP balance. It freezes
-- pre-existing, already-validated receipts/chronology while new policy is appended.
create function private.timed_prefix_hash(a uuid,s text)returns bytea language sql stable security invoker set search_path=''set timezone='UTC'set datestyle='ISO,YMD'as $$
 select sha256(convert_to(jsonb_build_object(
 'receipts',(select coalesce(jsonb_agg(to_jsonb(r)order by sequence),'[]')from private.xp_award_receipts r where actor_id=a and skill_code=s and policy_id<>'timed_learning_v1'),
 'history',(select coalesce(jsonb_agg(to_jsonb(h)order by era,position),'[]')from private.xp_progress_history h where actor_id=a and skill_code=s and
  (era=0 or fact_id in(select id from private.xp_progress_events where actor_id=a and skill_code=s and policy_id<>'timed_learning_v1')))
 )::text,'UTF8'))
$$;
create function private.timed_enrollment_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();perform private.timed_gate();
 if new.skill_code<>'plumbing'or not exists(select 1 from private.actors where id=new.actor_id and kind='player')then raise exception using errcode='42501',message='Prototype player skill required';end if;
 if exists(select 1 from private.xp_reward_entitlements e where actor_id=new.actor_id and skill_code=new.skill_code
  and not exists(select 1 from private.xp_award_receipts r where r.claim_id=e.claim_id)
  and not exists(select 1 from private.xp_completion_revocations v where v.claim_id=e.claim_id))then
  raise exception using errcode='23514',message='Resolve legacy pending rewards explicitly before changing model';end if;
 perform private.xp_assert_skill(new.actor_id,new.skill_code,(select xp from private.actor_skills where actor_id=new.actor_id and skill=new.skill_code),(select level from private.actor_skills where actor_id=new.actor_id and skill=new.skill_code));
 new.legacy_prefix_hash:=private.timed_prefix_hash(new.actor_id,new.skill_code);new.enrolled_at:=private.timed_now();return new;
end$$;
create trigger timed_enrollment_insert before insert on private.timed_enrollments for each row execute function private.timed_enrollment_guard();
create function private.timed_enroll(a uuid)returns void language plpgsql security invoker set search_path=''as $$
begin
 if not exists(select 1 from private.timed_enrollments where actor_id=a and skill_code='plumbing')then
  insert into private.timed_enrollments(actor_id,skill_code,legacy_prefix_hash)values(a,'plumbing',decode(repeat('00',32),'hex'));
 end if;
end$$;
create function private.timed_book_reads(a uuid,s text)returns integer language sql stable security invoker set search_path=''as $$
 select count(*)::integer from private.timed_activities t join private.xp_verified_completions c on c.verification_ref=t.id
 join private.xp_award_receipts r on r.claim_id=c.claim_id where t.actor_id=a and t.skill_code=s and t.kind='book'
$$;
create function private.timed_library_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();perform private.timed_gate();
 if not exists(select 1 from public.wallet_transactions w join private.actors a on a.profile_id=w.user_id and a.kind='player'
  where a.id=new.actor_id and new.skill_code='plumbing'and w.id=new.wallet_transaction and w.kind='learning'and w.amount=-30
   and w.period_key='timed-book:'||a.id::text||':plumbing')then raise exception using errcode='23514',message='Book ownership needs its own atomic30 OP purchase';end if;
 new.purchased_at:=private.timed_now();return new;
end$$;
create trigger timed_library_insert before insert on private.timed_library for each row execute function private.timed_library_guard();
create function private.timed_activity_guard()returns trigger language plpgsql security invoker set search_path=''as $$
declare c private.timed_activity_catalog;l integer;t timestamptz;u uuid;
begin
 perform private.a2_owner_check();perform private.timed_gate();
 if TG_OP='UPDATE'then
  if(to_jsonb(new)-'finished')<>(to_jsonb(old)-'finished')or old.finished or not new.finished
   or not exists(select 1 from private.xp_verified_completions v join private.xp_award_receipts r on r.claim_id=v.claim_id
     join private.character_journal j on j.claim_id=r.claim_id where v.verification_ref=old.id)then raise exception using errcode='23514',message='Activity closes only with atomic receipt and journal';end if;
  return new;
 end if;
 select * into strict c from private.timed_activity_catalog where skill_code=new.skill_code and kind=new.kind;
 select level into strict l from private.actor_skills where actor_id=new.actor_id and skill=new.skill_code;
 if l not between c.min_level and c.max_level then raise exception using errcode='23514',message='Activity level unavailable';end if;
 if new.kind='book'then
  if not exists(select 1 from private.timed_library where actor_id=new.actor_id and skill_code=new.skill_code)then raise exception using errcode='23514',message='Owned book required';end if;
  new.book_step:=private.timed_book_reads(new.actor_id,new.skill_code)+1;
 end if;
 select profile_id into strict u from private.actors where id=new.actor_id and kind='player';
 if c.cost>0 and not exists(select 1 from public.wallet_transactions w where id=new.fee_transaction and user_id=u and kind='learning'
  and amount=-c.cost and period_key='timed-activity:'||new.request_id::text)then raise exception using errcode='23514',message='Atomic lesson fee required';end if;
 if c.cost=0 and new.fee_transaction is not null then raise exception using errcode='23514',message='No extra activity fee';end if;
 t:=private.timed_now();new.started_at:=t;new.due_at:=t+make_interval(hours=>c.hours);new.finished:=false;return new;
end$$;
create trigger timed_activity_write before insert or update on private.timed_activities for each row execute function private.timed_activity_guard();

create function private.timed_completion_validate(n private.xp_verified_completions)returns private.xp_verified_completions language plpgsql security invoker set search_path=''set timezone='UTC'set datestyle='ISO,YMD'as $$
declare a private.timed_activities;c private.xp_source_claims;
begin
 perform private.timed_gate();select * into strict a from private.timed_activities where id=n.verification_ref;
 select * into strict c from private.xp_source_claims where id=n.claim_id;
 if a.finished or a.due_at>private.timed_now()or(c.actor_id,c.skill_code,c.source_type,c.source_id,c.reason)
  is distinct from(a.actor_id,a.skill_code,'timed_learning'::text,a.id,'timed activity:'||a.id::text)
  or(n.actor_id,n.skill_code,n.definition_code,n.activity_kind)is distinct from(a.actor_id,a.skill_code,'timed.'||a.skill_code||'.'||a.kind,case when a.kind='book'then 'book'when a.kind='practice'then 'practice'else 'course'end)then
  raise exception using errcode='23514',message='Server-issued due activity and unique source required';end if;
 n.verified_at:=private.timed_now();n.evidence_hash:=sha256(convert_to((to_jsonb(a)-'finished')::text||n.verified_at::text,'UTF8'));return n;
end$$;
create function private.timed_receipt_validate(n private.xp_award_receipts)returns private.xp_award_receipts language plpgsql security invoker set search_path=''as $$
declare a private.timed_activities;c private.xp_verified_completions;s private.actor_skills;cfg private.timed_activity_catalog;prior integer;
begin
 perform private.timed_gate();select * into strict c from private.xp_verified_completions where claim_id=n.claim_id;
 select * into strict a from private.timed_activities where id=c.verification_ref;
 select * into strict cfg from private.timed_activity_catalog where skill_code=a.skill_code and kind=a.kind;
 select * into strict s from private.actor_skills where actor_id=a.actor_id and skill=a.skill_code for update;
 select count(*)into prior from private.xp_award_receipts r join private.timed_activities t on t.id=r.verification_ref
  where t.actor_id=a.actor_id and t.skill_code=a.skill_code and t.kind=a.kind and r.earned_on=(c.verified_at at time zone 'Europe/Istanbul')::date;
 n.actor_id:=a.actor_id;n.skill_code:=a.skill_code;n.verification_ref:=a.id;n.evidence_hash:=c.evidence_hash;n.policy_id:='timed_learning_v1';n.policy_version:=1;
 n.activity_kind:=c.activity_kind;n.definition_code:=c.definition_code;n.awarded_xp:=floor(cfg.base_xp*case when prior=0 then 1.0 when prior=1 then 0.35 else 0.15 end);
 n.previous_xp:=s.xp;n.next_xp:=s.xp+n.awarded_xp;n.previous_level:=s.level;n.next_level:=s.level;n.starter_count:=0;
 n.earned_at:=c.verified_at;n.earned_on:=(c.verified_at at time zone 'Europe/Istanbul')::date;n.week_start:=date_trunc('week',c.verified_at at time zone 'Europe/Istanbul')::date;
 return n;
end$$;
create function private.timed_event_validate(n private.xp_progress_events)returns private.xp_progress_events language plpgsql security invoker set search_path=''as $$
declare s private.actor_skills;r private.xp_award_receipts;
begin
 perform private.timed_gate();select * into strict s from private.actor_skills where actor_id=n.actor_id and skill=n.skill_code for update;
 if not exists(select 1 from private.timed_enrollments where actor_id=n.actor_id and skill_code=n.skill_code)then raise exception using errcode='23514',message='Timed enrollment required';end if;
 n.step:=coalesce((select max(step)from private.xp_progress_events where actor_id=n.actor_id and skill_code=n.skill_code),0)+1;
 n.previous_xp:=s.xp;n.previous_level:=s.level;n.policy_id:='timed_learning_v1';n.policy_version:=1;
 if n.kind='xp'then
  select * into strict r from private.xp_award_receipts where claim_id=n.receipt_claim and policy_id='timed_learning_v1';
  if r.actor_id<>n.actor_id or r.skill_code<>n.skill_code or r.previous_xp<>s.xp or r.previous_level<>s.level then raise exception using errcode='23514',message='Canonical XP event mismatch';end if;
  n.next_xp:=r.next_xp;n.next_level:=s.level;n.proof_ids:='{}';n.occurred_at:=r.earned_at;
 else
  select * into strict r from private.xp_award_receipts where actor_id=n.actor_id and skill_code=n.skill_code and policy_id='timed_learning_v1'order by sequence desc limit 1;
  if r.next_xp<>s.xp or s.level>=private.timed_level(s.xp)then raise exception using errcode='23514',message='XP threshold and current timed receipt required';end if;
  n.next_xp:=s.xp;n.next_level:=s.level+1;n.receipt_claim:=null;n.proof_ids:=array[r.claim_id];n.occurred_at:=r.earned_at;
 end if;return n;
end$$;
create function private.timed_reconcile(a uuid,s text)returns void language plpgsql security invoker set search_path=''as $$
begin
 while(select level from private.actor_skills where actor_id=a and skill=s)<private.timed_level((select xp from private.actor_skills where actor_id=a and skill=s))loop
  insert into private.xp_progress_events(actor_id,skill_code,kind,policy_id,policy_version)values(a,s,'level','timed_learning_v1',1);
 end loop;
end$$;
create function private.timed_assert_skill(a uuid,s text,x bigint,l smallint)returns void language plpgsql volatile security invoker set search_path=''as $$
declare last_fact record;
begin
 select * into last_fact from private.xp_progress_history where actor_id=a and skill_code=s order by era desc,position desc limit 1;
 if (select legacy_prefix_hash from private.timed_enrollments where actor_id=a and skill_code=s)is distinct from private.timed_prefix_hash(a,s)
  or x<>(select coalesce(sum(awarded_xp),0)from private.xp_award_receipts where actor_id=a and skill_code=s)
  or(x,l)is distinct from(coalesce(last_fact.next_xp,0),coalesce(last_fact.next_level,0))
  or exists(select 1 from(select h.*,lag(next_xp,1,0::bigint)over(order by era,position)px,lag(next_level,1,0::smallint)over(order by era,position)pl
    from private.xp_progress_history h where actor_id=a and skill_code=s)z where previous_xp<>px or previous_level<>pl)
  or exists(select 1 from private.xp_award_receipts r left join private.timed_activities t on t.id=r.verification_ref
    left join private.xp_verified_completions c on c.claim_id=r.claim_id
    where r.actor_id=a and r.skill_code=s and r.policy_id='timed_learning_v1'and(t.actor_id is distinct from a or t.skill_code is distinct from s
      or c.verification_ref is distinct from t.id or r.previous_level<>r.next_level or r.next_xp<>r.previous_xp+r.awarded_xp or r.earned_at is distinct from c.verified_at
      or r.evidence_hash is distinct from c.evidence_hash or r.policy_version<>1
      or r.awarded_xp<>(select floor(cfg.base_xp*case when count(prior.claim_id)=0 then 1.0 when count(prior.claim_id)=1 then 0.35 else 0.15 end)
       from private.timed_activity_catalog cfg left join(private.xp_award_receipts prior join private.timed_activities pt on pt.id=prior.verification_ref)
        on prior.actor_id=a and prior.skill_code=s and pt.kind=t.kind and prior.earned_on=r.earned_on and prior.sequence<r.sequence
       where cfg.skill_code=s and cfg.kind=t.kind group by cfg.base_xp)
      or not exists(select 1 from private.xp_progress_events e where e.receipt_claim=r.claim_id)))
  or exists(select 1 from private.xp_progress_events e left join private.xp_award_receipts r on r.claim_id=e.receipt_claim
    where e.actor_id=a and e.skill_code=s and e.policy_id='timed_learning_v1'and(
     (e.kind='xp'and(r.policy_id is distinct from e.policy_id or(r.previous_xp,r.next_xp,r.previous_level,r.next_level,r.earned_at)is distinct from(e.previous_xp,e.next_xp,e.previous_level,e.next_level,e.occurred_at)))
     or(e.kind='level'and(e.next_level>private.timed_level(e.next_xp)or cardinality(e.proof_ids)<>1
       or not exists(select 1 from private.xp_award_receipts p where p.claim_id=e.proof_ids[1]and p.actor_id=a and p.skill_code=s and p.policy_id='timed_learning_v1'and p.next_xp=e.next_xp)
       or not exists(select 1 from private.xp_progress_evidence pe where pe.event_id=e.id and pe.claim_id=e.proof_ids[1])))))then
  raise exception using errcode='23514',message='Timed canonical XP, immutable prefix, receipts and progress do not reconcile';end if;
end$$;

-- Exclude timed receipts from the old legacy-receipt leg: they already have ONE
-- normal xp_progress_events suffix. No second history or balance is introduced.
create or replace view private.xp_progress_history with(security_invoker=true)as
 select r.actor_id,r.skill_code,0 era,r.sequence*2 position,'legacy_xp'::text kind,r.claim_id fact_id,
 r.previous_xp,r.next_xp,r.previous_level,r.next_level,r.earned_at occurred_at
 from private.xp_award_receipts r where r.policy_id<>'timed_learning_v1'and not exists(select 1 from private.xp_reward_entitlements e where e.claim_id=r.claim_id)
 union all
 select t.actor_id,t.skill_code,0,r.sequence*2+1,'legacy_level',t.id,t.at_xp,t.at_xp,t.previous_level,t.next_level,t.transitioned_at
 from private.xp_level_transitions t join private.xp_award_receipts r on r.claim_id=t.basis_claim
 union all select actor_id,skill_code,1,step,kind,id,previous_xp,next_xp,previous_level,next_level,occurred_at from private.xp_progress_events;

-- Compatibility dispatch: only opted-in timed skills take the new branches.
create or replace function private.xp_definition_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.verification_adapter='timed_activity_v1'then
  perform private.timed_gate();
  if not exists(select 1 from private.timed_activity_catalog c where new.code='timed.'||c.skill_code||'.'||c.kind and new.skill_code=c.skill_code
   and new.activity_kind=case when c.kind='book'then 'book'when c.kind='practice'then 'practice'else 'course'end and new.starter_module is null)then
   raise exception using errcode='23514',message='Fixed timed catalog definition required';end if;return new;
 end if;

 if new.code like 'timed.%'then raise exception using errcode='23514',message='Timed namespace reserved for due activities';end if;
 perform private.xp_require_disposable();
 if not exists(select 1 from private.skill_catalog where code=new.skill_code and is_active) then
   raise exception using errcode='23514',message='Etkin katalog alanı gerekli.';end if;
 if new.activity_kind='starter' and not exists(select 1 from private.learning_modules where code=new.starter_module
     and code=new.code and skill_code=new.skill_code and ordinal between 1 and 3) then
   raise exception using errcode='23514',message='Başlangıç içeriği aynı alandaki üç sabit modülden biri olmalı.';end if;
 return new;
end $$;

create or replace function private.xp_completion_guard() returns trigger
language plpgsql volatile security invoker set search_path='' as $$
declare c private.xp_source_claims;d private.xp_completion_definitions;m private.learning_modules;
begin
 if exists(select 1 from private.xp_completion_definitions where code=new.definition_code and verification_adapter='timed_activity_v1')then return private.timed_completion_validate(new);end if;
 if exists(select 1 from private.timed_enrollments where actor_id=new.actor_id and skill_code=new.skill_code)then raise exception using errcode='23514',message='Selected skill uses timed learning, not legacy modules';end if;

 perform private.xp_require_disposable();
 perform private.a22_lock_player(new.actor_id);
 select * into strict d from private.xp_completion_definitions where code=new.definition_code;
 select * into strict c from private.xp_source_claims where id=new.claim_id for update;
 if c.actor_id<>new.actor_id or c.skill_code<>new.skill_code or d.skill_code<>new.skill_code
   or new.activity_kind<>d.activity_kind or c.source_type<>'verified_learning'
   or c.source_id<>private.xp_completion_source_id(new.actor_id,d.code,d.activity_kind)
   or c.reason<>'verified completion:'||d.code
   or c.reserved_at<(select created_at from private.xp_policies where policy_id='a22b_approved_20261128' and version=1)
   or exists(select 1 from private.learning_evidence_drafts where claim_id=c.id) then
   raise exception using errcode='23514',message='Kaynak, gerçek alan/aktör ve bağımsız tamamlanma kimliğiyle eşleşmeli.';end if;
 if d.activity_kind='starter' then
   select * into strict m from private.learning_modules where code=d.starter_module;
   if m.prerequisite_code is not null and not exists(select 1 from private.xp_verified_completions e
       where e.actor_id=new.actor_id and e.definition_code=m.prerequisite_code
       and not exists(select 1 from private.xp_completion_revocations v where v.claim_id=e.claim_id)) then
     raise exception using errcode='23514',message='Önceki modülün gerçek doğrulanmış tamamlanması gerekli.';end if;
 end if;
 new.verified_at:=private.xp_server_now();return new;
end $$;

create or replace function private.xp_receipt_guard()returns trigger language plpgsql volatile security invoker set search_path=''as $$
declare q private.xp_reward_entitlements;c private.xp_verified_completions;s private.actor_skills;t timestamptz;
begin
 if exists(select 1 from private.xp_verified_completions vc join private.xp_completion_definitions d on d.code=vc.definition_code where vc.claim_id=new.claim_id and d.verification_adapter='timed_activity_v1')then return private.timed_receipt_validate(new);end if;
 if exists(select 1 from private.xp_verified_completions vc join private.timed_enrollments t on t.actor_id=vc.actor_id and t.skill_code=vc.skill_code where vc.claim_id=new.claim_id)then raise exception using errcode='23514',message='Legacy rewards cannot mix with the selected timed model';end if;

 perform private.xp_c_gate();select * into strict q from private.xp_reward_entitlements where claim_id=new.claim_id;
 perform private.xp_c_prepare(q.actor_id);
 if private.xp_c_oldest_payable(q.actor_id)is distinct from new.claim_id then
  raise exception using errcode='23514',message='Yalnız en eski ödenebilir alan başı tam miktarla ödenebilir.';end if;
 select * into strict c from private.xp_verified_completions where claim_id=q.claim_id;
 perform 1 from private.skill_catalog where code=q.skill_code and is_active for share;
 if not found or exists(select 1 from private.xp_completion_revocations where claim_id=q.claim_id)
   or private.player_blocked((select profile_id from private.actors where id=q.actor_id),false)then
  raise exception using errcode='42501',message='Kaynak/katalog/yaptırım geçersiz.';end if;
 select * into strict s from private.actor_skills where actor_id=q.actor_id and skill=q.skill_code for update;
 -- Re-evaluate with server time AFTER all locks; no supplied/backdated award day.
 if private.xp_c_blocker(q.claim_id)is not null then raise exception using errcode='23514',message='Ödeme koşulu değişti; tam ödül beklemeli.';end if;
 t:=private.xp_server_now();
 if q.amount+(select coalesce(sum(awarded_xp),0)from private.xp_award_receipts where actor_id=q.actor_id and earned_on=(t at time zone 'Europe/Istanbul')::date)>110
  or q.amount+(select coalesce(sum(awarded_xp),0)from private.xp_award_receipts where actor_id=q.actor_id and skill_code=q.skill_code and earned_on=(t at time zone 'Europe/Istanbul')::date)>70 then
  raise exception using errcode='23514',message='Sunucu ödeme günü değişti; limitler yeniden değerlendirilmeli.';end if;
 new.actor_id:=q.actor_id;new.skill_code:=q.skill_code;new.policy_id:=q.policy_id;new.policy_version:=q.policy_version;
 new.verification_ref:=c.verification_ref;new.evidence_hash:=c.evidence_hash;new.activity_kind:=c.activity_kind;new.definition_code:=c.definition_code;
 new.awarded_xp:=q.amount;new.previous_xp:=s.xp;new.next_xp:=s.xp+q.amount;new.previous_level:=s.level;new.next_level:=s.level;
 new.starter_count:=cardinality(private.xp_current_starter_claims(q.actor_id,q.skill_code));new.earned_at:=t;
 select day,week_start into new.earned_on,new.week_start from private.xp_periods(t);
 return new;
end$$;

create or replace function private.xp_c_event_guard()returns trigger language plpgsql volatile security invoker set search_path=''as $$
declare r private.xp_runtime;s private.actor_skills;receipt private.xp_award_receipts;
begin
 if new.policy_id='timed_learning_v1'or(new.kind='xp'and exists(select 1 from private.xp_award_receipts where claim_id=new.receipt_claim and policy_id='timed_learning_v1'))then return private.timed_event_validate(new);end if;
 if exists(select 1 from private.timed_enrollments where actor_id=new.actor_id and skill_code=new.skill_code)then raise exception using errcode='23514',message='Legacy progress cannot mix with timed policy';end if;

 r:=private.xp_c_gate();perform 1 from private.actors where id=new.actor_id and kind='player'for update;
 if not found then raise exception using errcode='42501',message='Gerçek oyuncu gerekli.';end if;
 perform 1 from private.skill_catalog where code=new.skill_code and is_active for share;
 if not found then raise exception using errcode='23514',message='Etkin katalog alanı gerekli.';end if;
 select * into strict s from private.actor_skills where actor_id=new.actor_id and skill=new.skill_code for update;
 new.step:=coalesce((select max(step)from private.xp_progress_events where actor_id=new.actor_id and skill_code=new.skill_code),0)+1;
 new.previous_xp:=s.xp;new.previous_level:=s.level;
 if new.kind='xp' then
   select * into strict receipt from private.xp_award_receipts where claim_id=new.receipt_claim;
   if receipt.actor_id<>new.actor_id or receipt.skill_code<>new.skill_code or receipt.previous_xp<>s.xp or receipt.previous_level<>s.level
     or not exists(select 1 from private.xp_reward_entitlements where claim_id=receipt.claim_id)then
     raise exception using errcode='23514',message='Makbuz olayı aynı aktör/alan ve önceki değerlerle eşleşmeli.';end if;
   new.next_xp:=receipt.next_xp;new.next_level:=receipt.next_level;new.proof_ids:='{}';
   new.policy_id:=receipt.policy_id;new.policy_version:=receipt.policy_version;new.occurred_at:=receipt.earned_at;
 else
   perform private.a22_lock_player(new.actor_id);
   new.next_xp:=s.xp;new.next_level:=s.level+1;new.receipt_claim:=null;
   new.policy_id:=r.policy_id;new.policy_version:=r.policy_version;new.proof_ids:=private.xp_c_proofs(new.actor_id,new.skill_code);
   if not private.xp_c_qualifies(new.next_level,new.proof_ids,r.policy_id,r.policy_version,s.xp)then
     raise exception using errcode='23514',message='Sıralı seviye için yeterli XP ve aşamaya uygun başarılar gerekli.';end if;
   new.occurred_at:=private.xp_server_now();
 end if;return new;
end$$;

create or replace function private.xp_c_evidence_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 if exists(select 1 from private.xp_progress_events where id=new.event_id and policy_id='timed_learning_v1')then
  perform private.timed_gate();
  if not exists(select 1 from private.xp_progress_events e join private.xp_award_receipts r on r.claim_id=new.claim_id where e.id=new.event_id and e.kind='level'
   and e.proof_ids=array[r.claim_id]and(e.actor_id,e.skill_code,e.next_xp)=(r.actor_id,r.skill_code,r.next_xp)and r.policy_id='timed_learning_v1')then
   raise exception using errcode='23514',message='Automatic XP-level event needs its own timed receipt';end if;return new;
 end if;

 perform private.xp_c_gate();
 if not exists(select 1 from private.xp_progress_events e join private.xp_verified_completions c on c.claim_id=new.claim_id
  where e.id=new.event_id and e.kind='level'and new.claim_id=any(e.proof_ids)and c.actor_id=e.actor_id and c.skill_code=e.skill_code)then
  raise exception using errcode='23514',message='Olayın değişmez başarı kümesi gerekli.';end if;return new;
end$$;

create or replace function private.xp_level_after_fact()returns trigger language plpgsql volatile security invoker set search_path=''as $$
begin
 if TG_TABLE_NAME='xp_verified_completions'then
  if exists(select 1 from private.xp_completion_definitions where code=new.definition_code and verification_adapter='timed_activity_v1')then return null;end if;
 elsif new.policy_id='timed_learning_v1'then perform private.timed_reconcile(new.actor_id,new.skill_code);return null;
 end if;

 if TG_TABLE_NAME='xp_verified_completions'then perform private.xp_c_accept_completion(new.claim_id);
 else perform private.xp_c_reconcile(new.actor_id,new.skill_code);end if;return null;
end$$;

create or replace function private.xp_assert_skill(actor uuid,code text,candidate_xp bigint,candidate_level smallint)returns void
language plpgsql volatile security invoker set search_path=''as $$
declare last_fact record;t private.xp_level_transitions;
begin
 if exists(select 1 from private.timed_enrollments where actor_id=actor and skill_code=code)then perform private.timed_assert_skill(actor,code,candidate_xp,candidate_level);return;end if;

 select * into last_fact from private.xp_progress_history h where h.actor_id=actor and h.skill_code=code order by era desc,position desc limit 1;
 if candidate_xp is null or candidate_level is null
   or candidate_xp<>(select coalesce(sum(awarded_xp),0)from private.xp_award_receipts where actor_id=actor and skill_code=code)
   or candidate_xp<>coalesce(last_fact.next_xp,0)or candidate_level<>coalesce(last_fact.next_level,0)
   or exists(select 1 from(select h.*,lag(next_xp,1,0::bigint)over(order by era,position)px,lag(next_level,1,0::smallint)over(order by era,position)pl
     from private.xp_progress_history h where h.actor_id=actor and h.skill_code=code)s where previous_xp<>px or previous_level<>pl)
   or exists(select 1 from private.xp_award_receipts r where r.actor_id=actor and r.skill_code=code and
     ((not exists(select 1 from private.xp_reward_entitlements q where q.claim_id=r.claim_id)and r.next_level<>private.xp_initial_level(r.next_xp,r.starter_count))
      or(exists(select 1 from private.xp_reward_entitlements q where q.claim_id=r.claim_id)and(
       not exists(select 1 from private.xp_progress_events e where e.receipt_claim=r.claim_id)
       or not exists(select 1 from private.xp_reward_entitlements q where q.claim_id=r.claim_id and q.actor_id=r.actor_id and q.skill_code=r.skill_code and q.amount=r.awarded_xp and q.policy_id=r.policy_id and q.policy_version=r.policy_version)))))
   or exists(select 1 from private.xp_progress_events e left join private.xp_award_receipts r on r.claim_id=e.receipt_claim
     where e.actor_id=actor and e.skill_code=code and(
       (e.kind='xp'and(r.actor_id is distinct from e.actor_id or r.skill_code is distinct from e.skill_code
         or r.previous_xp<>e.previous_xp or r.next_xp<>e.next_xp or r.previous_level<>e.previous_level or r.next_level<>e.next_level
         or r.policy_id<>e.policy_id or r.policy_version<>e.policy_version or r.earned_at<>e.occurred_at
         or not exists(select 1 from private.xp_reward_entitlements q where q.claim_id=r.claim_id)))
       or(e.kind='level'and(not private.xp_c_qualifies(e.next_level,e.proof_ids,e.policy_id,e.policy_version,e.next_xp)
         or cardinality(e.proof_ids)<>(select count(*)from private.xp_progress_evidence l where l.event_id=e.id)
         or exists(select 1 from private.xp_progress_evidence l join private.xp_verified_completions c on c.claim_id=l.claim_id
           where l.event_id=e.id and(c.actor_id<>e.actor_id or c.skill_code<>e.skill_code or not(l.claim_id=any(e.proof_ids))))))
     )) then raise exception using errcode='23514',message='XP makbuzları, sıralı başarı geçmişi ve kanonik değerler uyuşmuyor.';end if;
 for t in select * from private.xp_level_transitions where actor_id=actor and skill_code=code loop
   if not exists(select 1 from private.xp_award_receipts r where r.claim_id=t.basis_claim and r.actor_id=actor and r.skill_code=code and r.next_xp=140 and r.next_level=2)
     or exists(select 1 from(values(t.first_starter_claim,1),(t.second_starter_claim,2),(t.third_starter_claim,3))v(id,ord)
       left join private.xp_verified_completions c on c.claim_id=v.id left join private.learning_modules m on m.code=c.definition_code
       where c.actor_id is distinct from xp_assert_skill.actor or c.skill_code is distinct from xp_assert_skill.code or c.activity_kind is distinct from 'starter' or m.ordinal is distinct from v.ord)then
     raise exception using errcode='23514',message='Eski seviye3 geçişinin kanıtı korunmalı.';end if;
 end loop;
end$$;

create function private.timed_enable_disposable(on_flag boolean)returns void language plpgsql security invoker set search_path=''as $$
declare c private.timed_activity_catalog;
begin
 perform private.a2_owner_check();perform private.xp_lock_runtime();
 if current_database()not in('apartman_a22d_learning','apartman_a22b_xp','apartman_timed_preview')then raise exception using errcode='42501',message='Disposable mode only';end if;
 update private.timed_runtime set enabled=on_flag where singleton;
 if on_flag then
  perform private.timed_gate();
  for c in select * from private.timed_activity_catalog loop
   insert into private.xp_completion_definitions(code,skill_code,activity_kind,verification_adapter)
   values('timed.'||c.skill_code||'.'||c.kind,c.skill_code,case when c.kind='book'then 'book'when c.kind='practice'then 'practice'else 'course'end,'timed_activity_v1')on conflict do nothing;
   if not exists(select 1 from private.xp_completion_definitions where code='timed.'||c.skill_code||'.'||c.kind and skill_code=c.skill_code and verification_adapter='timed_activity_v1')then raise exception using errcode='23514',message='Timed definition collision';end if;
  end loop;
 end if;
end$$;
create function private.timed_choose(options text[])returns text language sql volatile security invoker set search_path=''as $$
 select options[1+floor(random()*cardinality(options))::integer]
$$;
create function private.timed_journal_guard()returns trigger language plpgsql security invoker set search_path=''as $$
declare a private.timed_activities;r private.xp_award_receipts;parts text[];n integer;
begin
 perform private.a2_owner_check();perform private.timed_gate();
 select * into strict a from private.timed_activities where id=new.activity_id;
 select * into strict r from private.xp_award_receipts where claim_id=new.claim_id and verification_ref=a.id and policy_id='timed_learning_v1';
 new.actor_id:=a.actor_id;new.kind:=a.kind;new.occurred_at:=r.earned_at;
 if a.kind='book'then
  case a.book_step
   when 1 then parts:=array[private.timed_choose(array[
    'Bugün tesisatçılık kitabımın ilk bölümünü okudum. Yeni şeyler öğrenmeye başladım.',
    'Kitabımın ilk bölümünü tamamladım. Temel tesisat bilgileri üzerinde çalıştım.',
    'Tesisat kitabımı ilk kez okudum. Temel kavramları inceledim.'])];
   when 2 then parts:=array[private.timed_choose(array[
    'Kitabımın ikinci bölümünü tamamladım. Tesisat sistemlerini daha iyi anlıyorum.',
    'Bugün tesisat kitabımın ikinci bölümünü okudum. Bilgilerimi pekiştirdim.',
    'İkinci okumamı da tamamladım. Tesisat konusunda öğrendiklerimi geliştirdim.'])];
   else parts:=array[private.timed_choose(array[
    'Kitabımın son bölümünü de bitirdim. Okuduklarımı pekiştirdim.',
    'Tesisat kitabımın üçüncü bölümünü tamamladım. Temel bilgilerimi gözden geçirdim.',
    'Son okumamı da tamamladım. Kitabın üç aşamasını bitirdim.'])];
  end case;
 elsif a.kind='private_lesson'then parts:=array[private.timed_choose(array[
  'Özel ders çalışmamı tamamladım. Tesisat konusunda yeni bilgiler öğrendim.',
  'Bugünkü özel derste tesisat bilgimi pekiştirdim.',
  'Özel dersimde tesisat üzerine çalıştım. Bilgilerimi geliştirdim.'])];
 elsif a.kind='university'then parts:=array[private.timed_choose(array[
  'Tesisat dersimi tamamladım. Konuyu daha ayrıntılı inceledim.',
  'Kapsamlı tesisat çalışmamı bitirdim. Yeni bilgiler öğrendim.',
  'Bugünkü tesisat dersinde bilgilerimi derinleştirdim.'])];
 else parts:=array[private.timed_choose(array[
  'Örnek atölye çalışmasında sızdıran bir bağlantının bakımını yaptım.',
  'Bugün atölyede bir tesisat uygulamasını tamamladım.',
  'Örnek bağlantı bakımında tesisat bilgimi kullandım.'])];end if;
 if r.previous_xp=0 then parts:=array_append(parts,private.timed_choose(array[
  'Tesisatçılıkta ilk bilgilerimi edindim. Yeni bir başlangıç yaptım.',
  'Tesisatçılığı öğrenmeye başladım. Artık bu yeteneğimi geliştirebilirim.',
  'Tesisatçılıkta ilk adımımı attım. Öğrenmeye devam etmek istiyorum.']));end if;
 select count(*)into n from private.xp_award_receipts rr join private.timed_activities t on t.id=rr.verification_ref where t.actor_id=a.actor_id and t.skill_code=a.skill_code and t.kind=a.kind and rr.earned_on=r.earned_on;
 if n>=2 then parts:=array_append(parts,private.timed_choose(array[
  'Bugün aynı çalışmayı tekrarladım ama yorulduğumu hissediyorum.',
  'Aynı gün yeniden çalıştım. Bu kez daha az verim aldım.',
  'Tekrar çalışırken yoruldum. Biraz dinlenmeye ihtiyacım var.']));end if;
 select level into n from private.actor_skills where actor_id=a.actor_id and skill=a.skill_code;
 if n>r.previous_level then parts:=array_append(parts,private.timed_choose(array[
  'Tesisatçılıkta '||n||'. seviyeye ulaştım. Geliştiğimi hissediyorum.',
  'Çalışmalarımın karşılığını aldım: Tesisatçılıkta '||n||'. seviyedeyim.',
  'Tesisatçılıkta ilerledim ve '||n||'. seviyeye adım attım.']));end if;
 if a.kind='book'and a.book_step=3 then parts:=array_append(parts,private.timed_choose(array[
  'Bu kitabın üç aşamasını da tamamladım. Gelişmek için başka çalışmalara yönelebilirim.',
  'Bu kitabı bitirdim. Öğrenmeye başka faaliyetlerle devam edebilirim.',
  'Üçüncü okumamla bu kitaptan öğrenebileceklerimi öğrendim.']));end if;
 if n>=3 and r.previous_level<3 then parts:=array_append(parts,private.timed_choose(array[
  'Artık temel tesisat kitabından öğrenerek gelişemem. Kendimi başka yöntemlerle geliştirmeliyim.',
  'Temel kitapla gelişme dönemini geride bıraktım. Başka yöntemlere yönelmeliyim.',
  'Bu temel kitapla artık gelişemiyorum. Derslere ve uygulamalara yönelebilirim.']));end if;
 new.text_tr:=array_to_string(parts,' ');return new;
end$$;
create trigger timed_journal_insert before insert on private.character_journal for each row execute function private.timed_journal_guard();
create function private.timed_complete_assert()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 if exists(select 1 from private.xp_completion_definitions where code=new.definition_code and verification_adapter='timed_activity_v1')and not exists(
  select 1 from private.timed_activities a join private.xp_award_receipts r on r.verification_ref=a.id join private.character_journal j on j.claim_id=r.claim_id
  where a.id=new.verification_ref and a.finished and r.claim_id=new.claim_id and j.activity_id=a.id)then raise exception using errcode='23514',message='Timed completion, XP and journal must commit together';end if;return null;
end$$;
create constraint trigger timed_complete_atomic after insert on private.xp_verified_completions deferrable initially deferred for each row execute function private.timed_complete_assert();
create function private.timed_finalize(a uuid)returns void language plpgsql volatile security invoker set search_path=''as $$
declare t private.timed_activities;claim uuid;
begin
 perform private.timed_gate();select * into t from private.timed_activities where actor_id=a and not finished;
 if not found or t.due_at>private.timed_now()then return;end if;
 claim:=private.reserve_xp_source('timed_learning',t.id,t.actor_id,t.skill_code,'timed activity:'||t.id::text);
 insert into private.xp_verified_completions(claim_id,actor_id,skill_code,definition_code,activity_kind,verification_ref,evidence_hash)
 values(claim,t.actor_id,t.skill_code,'timed.'||t.skill_code||'.'||t.kind,case when t.kind='book'then 'book'when t.kind='practice'then 'practice'else 'course'end,t.id,decode(repeat('01',32),'hex'));
 insert into private.xp_award_receipts(claim_id)values(claim);
 insert into private.character_journal(activity_id,claim_id,actor_id,kind,text_tr,occurred_at)values(t.id,claim,t.actor_id,t.kind,'',private.timed_now());
 update private.timed_activities set finished=true where id=t.id;
 -- Flush deferred integrity checks while still inside the narrow owner shell.
 -- The API capability receives no private table/trigger permissions.
 set constraints private.timed_complete_atomic,private.xp_receipt_complete,private.xp_c_event_complete,private.a1_actor_complete immediate;
 set constraints private.timed_complete_atomic,private.xp_receipt_complete,private.xp_c_event_complete,private.a1_actor_complete deferred;
end$$;
create function private.timed_own_state(a uuid)returns jsonb language plpgsql volatile security invoker set search_path=''as $$
declare s private.actor_skills;lib private.timed_library;t private.timed_activities;u uuid;cfg jsonb;reads integer;
begin
 select * into strict s from private.actor_skills where actor_id=a and skill='plumbing';select profile_id into strict u from private.actors where id=a;
 select * into lib from private.timed_library where actor_id=a and skill_code='plumbing';select * into t from private.timed_activities where actor_id=a and not finished;reads:=private.timed_book_reads(a,'plumbing');
 select jsonb_agg(jsonb_build_object('kind',c.kind,'title',c.title_tr,'provider',c.provider_tr,'hours',c.hours,'baseXp',c.base_xp,'cost',c.cost,'minLevel',c.min_level,'maxLevel',c.max_level,
 'todayCompletions',(select count(*)from private.xp_award_receipts r join private.timed_activities x on x.id=r.verification_ref where x.actor_id=a and x.kind=c.kind and r.earned_on=(private.timed_now()at time zone 'Europe/Istanbul')::date),
 'available',s.level between c.min_level and c.max_level and(t.id is null)and(c.kind<>'book'or(lib.actor_id is not null and reads<3))))into cfg from private.timed_activity_catalog c where c.skill_code='plumbing';
 return jsonb_build_object('serverNow',private.timed_now(),'profileId',u,'username',(select username from public.profiles where id=u),'walletBalance',(select balance from public.wallets where user_id=u),
 'skill',jsonb_build_object('code','plumbing','name','Tesisatçılık','level',s.level,'xp',s.xp,'learned',s.xp>0,'nextXp',case when s.level<10 then(array[20,60,140,260,440,700,1080,1640,2440,3540])[s.level+1]else null end),
 'book',jsonb_build_object('owned',lib.actor_id is not null,'title','Tesisatçılığa Giriş','price',30,'readCount',reads,'closed',reads>=3 or s.level>=3),
 'activities',coalesce(cfg,'[]'),'active',case when t.id is not null then jsonb_build_object('id',t.id,'kind',t.kind,'title',(select title_tr from private.timed_activity_catalog where skill_code=t.skill_code and kind=t.kind),'startedAt',t.started_at,'dueAt',t.due_at)else null end,
 'journal',coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'text',text_tr,'occurredAt',occurred_at)order by occurred_at desc,id)from(select * from private.character_journal where actor_id=a order by occurred_at desc,id limit 50)j),'[]'));
end$$;
create function private.timed_snapshot(subject uuid,session uuid,expires bigint,target_profile uuid default null)returns jsonb language plpgsql volatile security definer set search_path=''as $$
declare a uuid;other uuid;b uuid;
begin
 a:=private.timed_context(subject,session,expires);
 if target_profile is null or target_profile=subject then perform private.timed_finalize(a);perform private.timed_context(subject,session,expires);return private.timed_own_state(a);end if;
 select building_id into b from public.memberships where user_id=subject;
 perform 1 from public.memberships where user_id=target_profile and building_id=b for share;
 if not found then return jsonb_build_object('unavailable',true,'journal','[]'::jsonb);end if;
 select id into other from private.actors where profile_id=target_profile and kind='player';
 return jsonb_build_object('profileId',target_profile,'username',(select username from public.profiles where id=target_profile),
 'journal',coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'text',text_tr,'occurredAt',occurred_at)order by occurred_at desc,id)from(select * from private.character_journal where actor_id=other order by occurred_at desc,id limit 50)j),'[]'));
end$$;
create function private.timed_command(subject uuid,session uuid,expires bigint,operation text,request uuid,activity_kind text default null)returns jsonb language plpgsql volatile security definer set search_path=''as $$
declare a uuid;c private.timed_activity_catalog;l integer;v integer;tx uuid;old private.timed_activities;lib private.timed_library;accepted boolean:=true;message text:='';
begin
 a:=private.timed_context(subject,session,expires);
 if request is null or operation not in('buy_book','start')or(operation='start'and(activity_kind is null or activity_kind not in('book','private_lesson','university','practice')))or(operation='buy_book'and activity_kind is not null)then raise exception using errcode='22023',message='Known prototype command required';end if;
 perform private.timed_finalize(a);
 select * into old from private.timed_activities where actor_id=a and request_id=request;
 select * into lib from private.timed_library where actor_id=a and purchase_request=request;
 if old.id is not null then
  if operation<>'start'or old.kind<>activity_kind then raise exception using errcode='23514',message='Request cannot be reused for another action';end if;
  return jsonb_build_object('accepted',true,'replayed',true,'state',private.timed_own_state(a));
 elsif lib.actor_id is not null then
  if operation<>'buy_book'then raise exception using errcode='23514',message='Request belongs to book purchase';end if;
  return jsonb_build_object('accepted',true,'replayed',true,'state',private.timed_own_state(a));
 end if;
 select level into l from private.actor_skills where actor_id=a and skill='plumbing';select balance into v from public.wallets where user_id=subject;
 if operation='buy_book'then
  if exists(select 1 from private.timed_library where actor_id=a and skill_code='plumbing')then message:='Kitap zaten kütüphanende; ikinci ücret veya okuma hakkı oluşmadı.';
  elsif v<30 then accepted:=false;message:='Kitap için 30 OP gerekiyor; bakiyen yetersiz.';
  else
   perform private.timed_enroll(a);perform private.wallet_post(subject,-30,'learning','timed-book:'||a::text||':plumbing','Tesisatçılık kitabı · prototip');
   select id into tx from public.wallet_transactions where user_id=subject and kind='learning'and period_key='timed-book:'||a::text||':plumbing';
   insert into private.timed_library(actor_id,skill_code,purchase_request,wallet_transaction,purchased_at)values(a,'plumbing',request,tx,private.timed_now());message:='Kitap kütüphanene eklendi.';
  end if;
 else
  select * into strict c from private.timed_activity_catalog where skill_code='plumbing'and kind=activity_kind;
  if exists(select 1 from private.timed_activities where actor_id=a and not finished)then accepted:=false;message:='Önce aktif faaliyetinin bitmesini bekle.';
  elsif l not between c.min_level and c.max_level then accepted:=false;message:='Bu faaliyet şu anki seviyende kullanılamıyor.';
  elsif activity_kind='book'and(not exists(select 1 from private.timed_library where actor_id=a and skill_code='plumbing')or private.timed_book_reads(a,'plumbing')>=3)then accepted:=false;message:='Okunabilir bir kitap gerekiyor; bir kitabın en çok üç aşaması var.';
  elsif v<c.cost then accepted:=false;message:='Bu faaliyet için bakiyen yetersiz.';
  else
   perform private.timed_enroll(a);
   if c.cost>0 then
    perform private.wallet_post(subject,-c.cost,'learning','timed-activity:'||request::text,c.title_tr||' · prototip');
    select id into tx from public.wallet_transactions where user_id=subject and kind='learning'and period_key='timed-activity:'||request::text;
   end if;
   insert into private.timed_activities(actor_id,skill_code,kind,request_id,fee_transaction,started_at,due_at)values(a,'plumbing',activity_kind,request,tx,private.timed_now(),private.timed_now()+interval '1 hour');
   message:=c.title_tr||' başladı. Çevrimdışıyken de süresi ilerler.';
  end if;
 end if;
 perform private.timed_context(subject,session,expires);
 return jsonb_build_object('accepted',accepted,'message',message,'state',private.timed_own_state(a));
end$$;

-- Closed capability; no ordinary user/service_role/staff table or RPC access.
do $$begin
 if not exists(select 1 from pg_roles where rolname='apartman_timed_learner')then create role apartman_timed_learner nologin noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
 elsif exists(select 1 from pg_roles r where rolname='apartman_timed_learner'and(rolcanlogin or rolsuper or rolcreatedb or rolcreaterole or rolbypassrls or rolinherit or exists(select 1 from pg_auth_members where member=r.oid or roleid=r.oid)))then raise exception 'Unexpected timed capability role';end if;
end$$;
do $$declare t text;f regprocedure;begin
 foreach t in array array['timed_runtime','timed_activity_catalog','timed_enrollments','timed_library','timed_activities','character_journal']loop
  execute format('alter table private.%I enable row level security',t);
  execute format('revoke all on private.%I from public,anon,authenticated,service_role,apartman_timed_learner',t);
  if t<>'timed_runtime'and t<>'timed_activities'then execute format('create trigger timed_immutable before update or delete on private.%I for each row execute function private.a2_immutable_guard()',t);end if;
  if t='timed_activities'then execute 'create trigger timed_no_delete before delete on private.timed_activities for each row execute function private.a2_immutable_guard()';end if;
  execute format('create trigger timed_no_truncate before truncate on private.%I for each statement execute function private.a2_immutable_guard()',t);
 end loop;
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private'and p.proname like 'timed_%'loop execute format('revoke all on function %s from public,anon,authenticated,service_role,apartman_timed_learner',f);end loop;
end$$;
grant usage on schema private to apartman_timed_learner;
grant execute on function private.timed_snapshot(uuid,uuid,bigint,uuid),private.timed_command(uuid,uuid,bigint,text,uuid,text)to apartman_timed_learner;
