-- A2-2c CLOSED disposable prototype. No player/content backfill, real worker or API.
set local lock_timeout='5s';
create table private.xp_c_runtime(
 singleton boolean primary key check(singleton),enabled boolean not null default false,
 installed_at timestamptz not null default clock_timestamp()
);
insert into private.xp_c_runtime values(true,false,clock_timestamp());
create table private.xp_c_policies(
 policy_id text not null,version integer not null,target_level smallint not null check(target_level between 1 and 6),
 minimum_xp bigint not null,bank_limit bigint not null,starter_count integer not null,middle_courses integer not null,middle_practices integer not null,
 primary key(policy_id,version,target_level),foreign key(policy_id,version)references private.xp_policies(policy_id,version),
 check(minimum_xp=(array[20,60,140,260,440,700]::bigint[])[target_level]),
 check(bank_limit=case when target_level<=3 then 260 when target_level=4 then 440 else 700 end),
 check(starter_count=case when target_level>=3 then 3 else 0 end),
 check(middle_courses=greatest(target_level-3,0)),
 check(middle_practices=(array[0,0,0,3,6,10]::integer[])[target_level])
);
insert into private.xp_c_policies
 select 'a22b_approved_20261128',1,l,(array[20,60,140,260,440,700])[l],
 case when l<=3 then 260 when l=4 then 440 else 700 end,case when l>=3 then 3 else 0 end,greatest(l-3,0),(array[0,0,0,3,6,10])[l]
 from generate_series(1,6)l;
-- Finite trusted content authorization, not a second per-player source journal.
create table private.xp_content_authorizations(
 definition_code text primary key references private.xp_completion_definitions(code),logical_content_id uuid not null unique,
 stage text not null check(stage in('orientation','starter','study','basic_practice','middle_course','middle_practice')),
 approval_ref text not null check(length(btrim(approval_ref))between 5 and 500)
);
create table private.xp_activity_usage(
 claim_id uuid primary key references private.xp_verified_completions(claim_id),
 actor_id uuid not null,skill_code text not null,activity_at timestamptz not null,activity_day date not null,week_start date not null,
 foreign key(actor_id,skill_code)references private.actor_skills(actor_id,skill),
 check(activity_day=(activity_at at time zone 'Europe/Istanbul')::date),check(week_start=date_trunc('week',activity_at at time zone 'Europe/Istanbul')::date)
);
create index xp_activity_day on private.xp_activity_usage(actor_id,skill_code,activity_day);
create index xp_activity_week on private.xp_activity_usage(actor_id,skill_code,week_start);
create table private.xp_legacy_reward_approvals(
 claim_id uuid primary key references private.xp_verified_completions(claim_id),policy_id text not null,policy_version integer not null,
 approval_ref text not null check(length(btrim(approval_ref))between 5 and 500),approved_at timestamptz not null default clock_timestamp(),
 foreign key(policy_id,policy_version)references private.xp_policies(policy_id,version)
);
create table private.xp_reward_entitlements(
 claim_id uuid primary key references private.xp_verified_completions(claim_id),
 actor_id uuid not null,skill_code text not null,policy_id text not null,policy_version integer not null,
 amount integer not null check(amount in(8,12,18,24,32)),created_at timestamptz not null,
 foreign key(actor_id,skill_code)references private.actor_skills(actor_id,skill),
 foreign key(policy_id,policy_version)references private.xp_policies(policy_id,version)
);
create index xp_entitlement_actor on private.xp_reward_entitlements(actor_id,skill_code);
create index xp_entitlement_policy on private.xp_reward_entitlements(policy_id,policy_version);
-- New suffix of the SAME audit chronology. XP events reference ONE existing receipt;
-- level events grant no XP. Snapshots are immutable facts, not a second balance.
create table private.xp_progress_events(
 id uuid primary key default gen_random_uuid(),actor_id uuid not null,skill_code text not null,step bigint not null check(step>0),
 kind text not null check(kind in('xp','level')),receipt_claim uuid unique references private.xp_award_receipts(claim_id),
 previous_xp bigint not null,next_xp bigint not null,previous_level smallint not null,next_level smallint not null,
 policy_id text not null,policy_version integer not null,proof_ids uuid[] not null default '{}',occurred_at timestamptz not null,
 foreign key(actor_id,skill_code)references private.actor_skills(actor_id,skill),
 foreign key(policy_id,policy_version)references private.xp_policies(policy_id,version),unique(actor_id,skill_code,step),
 check(previous_xp between 0 and 700 and next_xp between previous_xp and 700),
 check(previous_level between 0 and 6 and next_level between previous_level and 6),
 check((kind='xp'and receipt_claim is not null and next_xp>previous_xp and next_level=previous_level and cardinality(proof_ids)=0)
    or(kind='level'and receipt_claim is null and next_xp=previous_xp and next_level=previous_level+1))
);
create index xp_progress_policy on private.xp_progress_events(policy_id,policy_version);
create table private.xp_progress_evidence(
 event_id uuid not null references private.xp_progress_events(id),claim_id uuid not null references private.xp_verified_completions(claim_id),
 primary key(event_id,claim_id)
);
create index xp_progress_evidence_claim on private.xp_progress_evidence(claim_id);

-- Widen validated future bounds, never rewrite old receipts or their level values.
alter table private.xp_award_receipts drop constraint xp_award_receipts_check;
alter table private.xp_award_receipts add constraint xp_award_receipts_next_xp_check check(next_xp=previous_xp+awarded_xp and next_xp<=700);
alter table private.xp_award_receipts drop constraint xp_award_receipts_previous_level_check;
alter table private.xp_award_receipts add constraint xp_award_receipts_previous_level_check check(previous_level between 0 and 6);
alter table private.xp_award_receipts drop constraint xp_award_receipts_check1;
alter table private.xp_award_receipts add constraint xp_award_receipts_next_level_check check(next_level between previous_level and 6);

create function private.xp_c_gate()returns private.xp_runtime language plpgsql volatile security invoker set search_path=''as $$
declare r private.xp_runtime;
begin
 r:=private.xp_require_disposable();
 if not(select enabled from private.xp_c_runtime where singleton)
   or(select count(*)from private.xp_c_policies where policy_id=r.policy_id and version=r.policy_version)<>6 then
   raise exception using errcode='42501',message='A2-2c kapalı veya ilerleme politikası onaylı değil.';end if;
 return r;
end$$;
create function private.xp_c_runtime_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();perform private.xp_lock_runtime();
 if TG_OP<>'UPDATE' or new.singleton is distinct from old.singleton or new.installed_at is distinct from old.installed_at then
   raise exception using errcode='23514',message='Kurulum sınırı ve runtime kimliği değişmez.';end if;
 if new.enabled and current_database()<>'apartman_a22b_xp' then raise exception using errcode='42501',message='Yalnız disposable adaptör.';end if;
 return new;
end$$;
create trigger xp_c_runtime_change before insert or update or delete on private.xp_c_runtime for each row execute function private.xp_c_runtime_guard();
create function private.xp_c_authorization_guard()returns trigger language plpgsql security invoker set search_path=''as $$
declare k text;
begin
 perform private.xp_c_gate();select activity_kind into strict k from private.xp_completion_definitions where code=new.definition_code;
 if not((new.stage='orientation'and k='orientation')or(new.stage='starter'and k='starter')or(new.stage='study'and k in('book','course'))
  or(new.stage in('basic_practice','middle_practice')and k='practice')or(new.stage='middle_course'and k='course'))then
   raise exception using errcode='23514',message='İçerik aşaması gerçek faaliyet türüyle eşleşmeli.';end if;
 return new;
end$$;
create trigger xp_c_content before insert on private.xp_content_authorizations for each row execute function private.xp_c_authorization_guard();

-- Legacy prefix is determined by absence of an entitlement: an already-paid claim
-- can NEVER acquire one later. New receipts require one, and must have one event.
create view private.xp_progress_history with(security_invoker=true)as
 select r.actor_id,r.skill_code,0 era,r.sequence*2 position,'legacy_xp'::text kind,r.claim_id fact_id,
 r.previous_xp,r.next_xp,r.previous_level,r.next_level,r.earned_at occurred_at
 from private.xp_award_receipts r where not exists(select 1 from private.xp_reward_entitlements e where e.claim_id=r.claim_id)
 union all
 select t.actor_id,t.skill_code,0,r.sequence*2+1,'legacy_level',t.id,t.at_xp,t.at_xp,t.previous_level,t.next_level,t.transitioned_at
 from private.xp_level_transitions t join private.xp_award_receipts r on r.claim_id=t.basis_claim
 union all
 select actor_id,skill_code,1,step,kind,id,previous_xp,next_xp,previous_level,next_level,occurred_at from private.xp_progress_events;
revoke all on private.xp_progress_history from public,anon,authenticated,service_role;

create function private.xp_c_proofs(actor uuid,code text)returns uuid[] language sql volatile security invoker set search_path=''as $$
 select coalesce(array_agg(c.claim_id order by c.claim_id),'{}'::uuid[])from private.xp_verified_completions c
 left join private.xp_content_authorizations a on a.definition_code=c.definition_code
 where c.actor_id=$1 and c.skill_code=$2 and(c.activity_kind='starter'or a.stage in('middle_course','middle_practice'))
 and not exists(select 1 from private.xp_completion_revocations v where v.claim_id=c.claim_id)
$$;
create function private.xp_c_qualifies(target smallint,ids uuid[],p_id text,p_version integer,total bigint)returns boolean
language sql volatile security invoker set search_path=''as $$
 select coalesce(bool_and(total>=p.minimum_xp and
  (select count(*)from private.xp_verified_completions c where c.claim_id=any(ids)and c.activity_kind='starter')>=p.starter_count and
  (select count(*)from private.xp_verified_completions c join private.xp_content_authorizations a on a.definition_code=c.definition_code where c.claim_id=any(ids)and a.stage='middle_course')>=p.middle_courses and
  (select count(*)from private.xp_verified_completions c join private.xp_content_authorizations a on a.definition_code=c.definition_code where c.claim_id=any(ids)and a.stage='middle_practice')>=p.middle_practices),false)
 from private.xp_c_policies p where p.policy_id=p_id and p.version=p_version and p.target_level=target
$$;

create or replace function private.xp_assert_skill(actor uuid,code text,candidate_xp bigint,candidate_level smallint)returns void
language plpgsql volatile security invoker set search_path=''as $$
declare last_fact record;t private.xp_level_transitions;
begin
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

create function private.xp_c_event_guard()returns trigger language plpgsql volatile security invoker set search_path=''as $$
declare r private.xp_runtime;s private.actor_skills;receipt private.xp_award_receipts;
begin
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
create function private.xp_c_evidence_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.xp_c_gate();
 if not exists(select 1 from private.xp_progress_events e join private.xp_verified_completions c on c.claim_id=new.claim_id
  where e.id=new.event_id and e.kind='level'and new.claim_id=any(e.proof_ids)and c.actor_id=e.actor_id and c.skill_code=e.skill_code)then
  raise exception using errcode='23514',message='Olayın değişmez başarı kümesi gerekli.';end if;return new;
end$$;
create trigger xp_c_evidence before insert on private.xp_progress_evidence for each row execute function private.xp_c_evidence_guard();
create function private.xp_c_event_apply()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 insert into private.xp_progress_evidence(event_id,claim_id)select new.id,unnest(new.proof_ids);
 update private.actor_skills set xp=new.next_xp,level=new.next_level where actor_id=new.actor_id and skill=new.skill_code;
 return null;
end$$;
create trigger xp_c_event_insert before insert on private.xp_progress_events for each row execute function private.xp_c_event_guard();
create trigger xp_c_event_apply after insert on private.xp_progress_events for each row execute function private.xp_c_event_apply();
create constraint trigger xp_c_event_complete after insert on private.xp_progress_events deferrable initially deferred for each row execute function private.xp_receipt_complete();

create or replace function private.a1_fixed_row_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 if TG_OP='UPDATE'and TG_TABLE_NAME='actor_skills'then
   perform private.a2_owner_check();
   if new.actor_id=old.actor_id and new.skill=old.skill and exists(select 1 from private.actors where id=new.actor_id and kind='player')
     and exists(select 1 from private.xp_progress_events where actor_id=new.actor_id and skill_code=new.skill
       and previous_xp=old.xp and previous_level=old.level and next_xp=new.xp and next_level=new.level)then
     perform private.xp_assert_skill(new.actor_id,new.skill,new.xp,new.level);return new;
   end if;raise exception using errcode='23514',message='Kanonik değişiklik tek denetlenebilir geçmişe bağlı olmalı.';
 end if;
 if TG_OP='UPDATE'and TG_TABLE_NAME in('actors','npc_population_plans')then
  if(to_jsonb(new)-'guard_revision')=(to_jsonb(old)-'guard_revision')and new.guard_revision=old.guard_revision+1 then return new;end if;
 end if;raise exception using errcode='23514',message='A1 kimliği ve NPC sabitleri değişmez.';
end$$;
create function private.xp_c_reconcile(actor uuid,code text)returns uuid language plpgsql volatile security invoker set search_path=''as $$
declare s private.actor_skills;r private.xp_runtime;result uuid;
begin
 r:=private.xp_c_gate();perform private.a22_lock_player(actor);
 perform 1 from private.skill_catalog where skill_catalog.code=xp_c_reconcile.code and is_active for share;
 if not found then return null;end if;
 loop
  select * into strict s from private.actor_skills where actor_id=actor and skill=code;
  exit when s.level>=6 or not private.xp_c_qualifies((s.level+1)::smallint,private.xp_c_proofs(actor,code),r.policy_id,r.policy_version,s.xp);
  insert into private.xp_progress_events(actor_id,skill_code,kind)values(actor,code,'level')returning id into result;
 end loop;return result;
end$$;

create function private.xp_c_usage_guard()returns trigger language plpgsql volatile security invoker set search_path=''as $$
declare c private.xp_verified_completions;n_day integer;n_week integer;rights integer;
begin
 perform private.xp_c_gate();select * into strict c from private.xp_verified_completions where claim_id=new.claim_id;
 perform private.a22_lock_player(c.actor_id);
 if c.activity_kind<>'practice' or exists(select 1 from private.xp_completion_revocations where claim_id=c.claim_id)
   or(select reserved_at from private.xp_source_claims where id=c.claim_id)<(select installed_at from private.xp_c_runtime where singleton)then
   raise exception using errcode='23514',message='Yeni ve doğrulanmış uygulama gerekli; eski haklar sessizce dönüştürülemez.';end if;
 new.actor_id:=c.actor_id;new.skill_code:=c.skill_code;new.activity_at:=c.verified_at;
 select day,week_start,unlocked into new.activity_day,new.week_start,rights from private.xp_periods(c.verified_at);
 -- Legacy paid practices keep their historical payment-day usage semantics; no retroactive rewrite.
 select count(*)into n_day from(
  select claim_id from private.xp_activity_usage where actor_id=c.actor_id and skill_code=c.skill_code and activity_day=new.activity_day
  union all select r.claim_id from private.xp_award_receipts r where r.actor_id=c.actor_id and r.skill_code=c.skill_code and r.activity_kind='practice'
   and r.earned_on=new.activity_day and not exists(select 1 from private.xp_reward_entitlements q where q.claim_id=r.claim_id)
 )v;
 select count(*)into n_week from(
  select claim_id from private.xp_activity_usage where actor_id=c.actor_id and skill_code=c.skill_code and week_start=new.week_start
  union all select r.claim_id from private.xp_award_receipts r where r.actor_id=c.actor_id and r.skill_code=c.skill_code and r.activity_kind='practice'
   and r.week_start=new.week_start and not exists(select 1 from private.xp_reward_entitlements q where q.claim_id=r.claim_id)
 )v;
 if n_day>=2 or n_week>=least(7,rights)then raise exception using errcode='23514',message='Uygulama gününün2/gün ve açılmış7/hafta hakkı gerekli.';end if;
 return new;
end$$;
create trigger xp_c_usage before insert on private.xp_activity_usage for each row execute function private.xp_c_usage_guard();
create function private.xp_c_legacy_approval_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.xp_c_gate();
 if not exists(select 1 from private.xp_verified_completions where claim_id=new.claim_id and activity_kind='starter')
   or exists(select 1 from private.xp_award_receipts where claim_id=new.claim_id)then
  raise exception using errcode='23514',message='Yalnız ödenmemiş gerçek başlangıç başarısı uyumluluk onayı alabilir.';end if;
 new.approved_at:=private.xp_server_now();return new;
end$$;
create trigger xp_c_legacy_approval before insert on private.xp_legacy_reward_approvals for each row execute function private.xp_c_legacy_approval_guard();
create function private.xp_c_entitlement_guard()returns trigger language plpgsql volatile security invoker set search_path=''as $$
declare c private.xp_verified_completions;r private.xp_runtime;legacy private.xp_legacy_reward_approvals;
begin
 r:=private.xp_c_gate();select * into strict c from private.xp_verified_completions where claim_id=new.claim_id;
 perform private.a22_lock_player(c.actor_id);
 if not exists(select 1 from private.xp_content_authorizations where definition_code=c.definition_code)
   or exists(select 1 from private.xp_award_receipts where claim_id=c.claim_id)
   or exists(select 1 from private.xp_completion_revocations where claim_id=c.claim_id)then
   raise exception using errcode='23514',message='Sonlu onaylı içerik ve ödenmemiş geçerli başarı gerekli.';end if;
 new.policy_id:=r.policy_id;new.policy_version:=r.policy_version;
 if(select reserved_at from private.xp_source_claims where id=c.claim_id)<(select installed_at from private.xp_c_runtime where singleton)then
  select * into legacy from private.xp_legacy_reward_approvals where claim_id=c.claim_id;
  if not found or c.activity_kind<>'starter'then raise exception using errcode='23514',message='Eski ödülün politika kökeni için açık uyumluluk onayı gerekli.';end if;
  new.policy_id:=legacy.policy_id;new.policy_version:=legacy.policy_version;
 end if;
 if c.activity_kind='practice'and not exists(select 1 from private.xp_activity_usage where claim_id=c.claim_id)then
  raise exception using errcode='23514',message='Uygulama hakkı başarı gününde tüketilmiş olmalı.';end if;
 new.actor_id:=c.actor_id;new.skill_code:=c.skill_code;
 select(rewards->>c.activity_kind)::integer into strict new.amount from private.xp_policies where policy_id=new.policy_id and version=new.policy_version;
 new.created_at:=private.xp_server_now();return new;
end$$;
create trigger xp_c_entitlement before insert on private.xp_reward_entitlements for each row execute function private.xp_c_entitlement_guard();
create function private.xp_c_accept_completion(claim uuid)returns void language plpgsql volatile security invoker set search_path=''as $$
declare c private.xp_verified_completions;
begin
 perform private.xp_c_gate();select * into strict c from private.xp_verified_completions where claim_id=claim;
 perform private.a22_lock_player(c.actor_id);
 if not exists(select 1 from private.xp_content_authorizations where definition_code=c.definition_code)then
  raise exception using errcode='23514',message='Önceden onaylanmış sonlu gerçek içerik kimliği gerekli.';end if;
 if c.activity_kind='practice'then insert into private.xp_activity_usage(claim_id)values(claim)on conflict do nothing;end if;
 insert into private.xp_reward_entitlements(claim_id)values(claim)on conflict do nothing;
 perform private.xp_c_reconcile(c.actor_id,c.skill_code);
end$$;
create or replace function private.xp_level_after_fact()returns trigger language plpgsql volatile security invoker set search_path=''as $$
begin
 if TG_TABLE_NAME='xp_verified_completions'then perform private.xp_c_accept_completion(new.claim_id);
 else perform private.xp_c_reconcile(new.actor_id,new.skill_code);end if;return null;
end$$;
create or replace function private.xp_reconcile_level(actor uuid,code text)returns uuid language plpgsql volatile security invoker set search_path=''as $$
declare result uuid;
begin
 result:=private.xp_c_reconcile(actor,code);
 if result is null then select id into result from private.xp_progress_events where actor_id=actor and skill_code=code and kind='level'order by step desc limit 1;end if;
 if result is null then select id into result from private.xp_level_transitions where actor_id=actor and skill_code=code;end if;
 return result;
end$$;
create function private.xp_c_legacy_fence()returns trigger language plpgsql security invoker set search_path=''as $$
begin raise exception using errcode='23514',message='Eski140 geçişleri salt okunur; yeni birleşik geçmiş kullanılmalı.';end$$;
create trigger xp_c_legacy_closed before insert on private.xp_level_transitions for each row execute function private.xp_c_legacy_fence();

create function private.xp_c_import_starters(actor uuid,p_id text,p_version integer,approval text)returns integer
language plpgsql volatile security invoker set search_path=''as $$
declare c private.xp_verified_completions;n integer:=0;old private.xp_legacy_reward_approvals;
begin
 perform private.xp_c_gate();perform private.a22_lock_player(actor);
 for c in select * from private.xp_verified_completions v where v.actor_id=actor and v.activity_kind='starter'
   and not exists(select 1 from private.xp_award_receipts r where r.claim_id=v.claim_id)
   and not exists(select 1 from private.xp_completion_revocations x where x.claim_id=v.claim_id)order by v.verified_at,v.claim_id loop
  insert into private.xp_legacy_reward_approvals(claim_id,policy_id,policy_version,approval_ref)values(c.claim_id,p_id,p_version,approval)on conflict do nothing;
  select * into strict old from private.xp_legacy_reward_approvals where claim_id=c.claim_id;
  if old.policy_id<>p_id or old.policy_version<>p_version or old.approval_ref<>approval then
   raise exception using errcode='23514',message='Eski hakkın onayı değiştirilemez.';end if;
  insert into private.xp_reward_entitlements(claim_id)values(c.claim_id)on conflict do nothing;n:=n+1;
 end loop;return n;
end$$;

create function private.xp_c_blocker(claim uuid)returns text language plpgsql volatile security invoker set search_path=''as $$
declare q private.xp_reward_entitlements;c private.xp_verified_completions;r private.xp_runtime;s private.actor_skills;t timestamptz;dy date;cap bigint;
begin
 r:=private.xp_c_gate();select * into strict q from private.xp_reward_entitlements where claim_id=claim;
 select * into strict c from private.xp_verified_completions where claim_id=claim;
 if exists(select 1 from private.xp_award_receipts where claim_id=claim)then return 'already_paid';end if;
 if exists(select 1 from private.xp_completion_revocations where claim_id=claim)then return 'revoked';end if;
 if q.policy_id<>r.policy_id or q.policy_version<>r.policy_version then return 'policy_version';end if;
 if not exists(select 1 from private.skill_catalog where code=q.skill_code and is_active)then return 'inactive_skill';end if;
 select * into strict s from private.actor_skills where actor_id=q.actor_id and skill=q.skill_code;
 select bank_limit into cap from private.xp_c_policies where policy_id=r.policy_id and version=r.policy_version and target_level=least(s.level+1,6);
 if s.xp+q.amount>cap then return 'bank_cap';end if;
 t:=private.xp_server_now();dy:=(t at time zone 'Europe/Istanbul')::date;
 if q.amount+(select coalesce(sum(awarded_xp),0)from private.xp_award_receipts where actor_id=q.actor_id and earned_on=dy)>110 then return 'daily_general';end if;
 if q.amount+(select coalesce(sum(awarded_xp),0)from private.xp_award_receipts where actor_id=q.actor_id and skill_code=q.skill_code and earned_on=dy)>70 then return 'daily_skill';end if;
 return null;
end$$;
create function private.xp_c_oldest_payable(actor uuid)returns uuid language plpgsql volatile security invoker set search_path=''as $$
declare h record;
begin
 perform private.xp_c_gate();
 for h in select * from(
  select distinct on(q.skill_code)q.claim_id,q.skill_code,c.verified_at
  from private.xp_reward_entitlements q join private.xp_verified_completions c on c.claim_id=q.claim_id
  where q.actor_id=actor and not exists(select 1 from private.xp_award_receipts r where r.claim_id=q.claim_id)
   and not exists(select 1 from private.xp_completion_revocations v where v.claim_id=q.claim_id)
  order by q.skill_code,c.verified_at,q.claim_id
 )heads order by verified_at,claim_id loop
  if private.xp_c_blocker(h.claim_id)is null then return h.claim_id;end if;
 end loop;return null;
end$$;
create function private.xp_c_prepare(actor uuid)returns void language plpgsql volatile security invoker set search_path=''as $$
declare s record;
begin
 perform private.xp_c_gate();perform private.a22_lock_player(actor);
 perform 1 from auth.users where id=(select profile_id from private.actors where id=actor)for key share;
 for s in select skill from private.actor_skills where actor_id=actor order by skill for update loop perform private.xp_c_reconcile(actor,s.skill);end loop;
end$$;
create or replace function private.xp_receipt_guard()returns trigger language plpgsql volatile security invoker set search_path=''as $$
declare q private.xp_reward_entitlements;c private.xp_verified_completions;s private.actor_skills;t timestamptz;
begin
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
create or replace function private.xp_receipt_apply()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 insert into private.xp_progress_events(actor_id,skill_code,kind,receipt_claim)values(new.actor_id,new.skill_code,'xp',new.claim_id);return null;
end$$;
create function private.xp_c_process_rewards(actor uuid)returns jsonb language plpgsql volatile security invoker set search_path=''as $$
declare claim uuid;paid uuid[]:='{}';
begin
 perform private.xp_c_prepare(actor);
 loop
  claim:=private.xp_c_oldest_payable(actor);exit when claim is null;
  insert into private.xp_award_receipts(claim_id)values(claim);paid:=array_append(paid,claim);
 end loop;
 return jsonb_build_object('paid',to_jsonb(paid),'pending',(select count(*)from private.xp_reward_entitlements q where q.actor_id=actor
  and not exists(select 1 from private.xp_award_receipts r where r.claim_id=q.claim_id)
  and not exists(select 1 from private.xp_completion_revocations v where v.claim_id=q.claim_id)));
end$$;
create or replace function private.award_verified_xp(claim uuid)returns private.xp_award_receipts language plpgsql volatile security invoker set search_path=''as $$
declare result private.xp_award_receipts;a uuid;
begin
 perform private.xp_c_gate();select actor_id into a from private.xp_verified_completions where claim_id=claim;
 if a is null then raise exception using errcode='23514',message='Doğrulanmış kaynak gerekli.';end if;
 perform private.a22_lock_player(a);
 select * into result from private.xp_award_receipts where claim_id=claim;if found then return result;end if;
 if not exists(select 1 from private.xp_reward_entitlements where claim_id=claim)then raise exception using errcode='23514',message='Korunmuş ödül hakkı gerekli.';end if;
 perform private.xp_c_process_rewards(a);select * into result from private.xp_award_receipts where claim_id=claim;return result; -- NULL means deferred, never success
end$$;

do $$declare t text;f regprocedure;begin
 foreach t in array array['xp_c_runtime','xp_c_policies','xp_content_authorizations','xp_activity_usage','xp_legacy_reward_approvals','xp_reward_entitlements','xp_progress_events','xp_progress_evidence']loop
  execute format('alter table private.%I enable row level security',t);
  execute format('revoke all on private.%I from public,anon,authenticated,service_role',t);
  if t<>'xp_c_runtime'then execute format('create trigger xp_c_immutable before update or delete on private.%I for each row execute function private.a2_immutable_guard()',t);end if;
  execute format('create trigger xp_c_no_truncate before truncate on private.%I for each statement execute function private.a2_immutable_guard()',t);
 end loop;
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private'and p.proname like 'xp_c_%'loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end$$;
comment on table private.xp_reward_entitlements is 'Immutable fixed full amount/policy right, not XP balance or second source ledger. Pending=entitlement minus immutable receipt/cancellation. No expiry, login condition, partial payment or live scheduler.';
comment on view private.xp_progress_history is 'Security-invoker unified legacy-prefix/new-suffix chronology. Legacy facts unchanged; new XP and evidence-only level steps reconcile canonically. Order uses era+position, not mutable client dates.';
