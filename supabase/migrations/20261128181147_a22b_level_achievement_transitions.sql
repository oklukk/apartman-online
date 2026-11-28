-- Achievement-only level reconciliation. NO XP, cap, reward, policy or activation change.
-- Previous14 migrations immutable. Empty table, no catch-up/backfill on installation.
set local lock_timeout='5s';

create table private.xp_level_transitions (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 actor_kind private.actor_kind not null default 'player' check(actor_kind='player'),
 skill_code text not null,
 basis_claim uuid not null references private.xp_award_receipts(claim_id) on delete restrict,
 previous_level smallint not null check(previous_level=2),
 next_level smallint not null check(next_level=3),
 at_xp bigint not null check(at_xp=140),
 first_starter_claim uuid not null references private.xp_verified_completions(claim_id) on delete restrict,
 second_starter_claim uuid not null references private.xp_verified_completions(claim_id) on delete restrict,
 third_starter_claim uuid not null references private.xp_verified_completions(claim_id) on delete restrict,
 policy_id text not null,
 policy_version integer not null,
 transitioned_at timestamptz not null,
 foreign key(actor_id,actor_kind) references private.actors(id,kind) on delete restrict,
 foreign key(actor_id,skill_code) references private.actor_skills(actor_id,skill) on delete restrict,
 foreign key(policy_id,policy_version) references private.xp_policies(policy_id,version) on delete restrict,
 unique(actor_id,skill_code,next_level),
 check(first_starter_claim<>second_starter_claim and first_starter_claim<>third_starter_claim and second_starter_claim<>third_starter_claim)
);
create index xp_level_basis on private.xp_level_transitions(basis_claim);
create index xp_level_first on private.xp_level_transitions(first_starter_claim);
create index xp_level_second on private.xp_level_transitions(second_starter_claim);
create index xp_level_third on private.xp_level_transitions(third_starter_claim);
create index xp_level_policy on private.xp_level_transitions(policy_id,policy_version);
alter table private.xp_level_transitions enable row level security;
revoke all on private.xp_level_transitions from public,anon,authenticated,service_role;
create trigger xp_level_immutable before update or delete on private.xp_level_transitions for each row execute function private.a2_immutable_guard();
create trigger xp_level_no_truncate before truncate on private.xp_level_transitions for each statement execute function private.a2_immutable_guard();

-- Current successful proof set. Draft answers never join this projection.
create function private.xp_current_starter_claims(actor uuid,code text) returns uuid[]
language sql volatile security invoker set search_path='' as $$
 select coalesce(array_agg(c.claim_id order by m.ordinal),'{}'::uuid[])
 from private.xp_verified_completions c
 join private.xp_completion_definitions d on d.code=c.definition_code and d.activity_kind='starter'
 join private.learning_modules m on m.code=d.starter_module and m.code=d.code and m.skill_code=c.skill_code
 where c.actor_id=$1 and c.skill_code=$2 and c.activity_kind='starter'
   and not exists(select 1 from private.xp_completion_revocations v where v.claim_id=c.claim_id)
$$;

-- Historical proof identity is immutable. Later revocation does not rewrite past
-- accepted progression; compensation/demotion remains a separate unapproved policy.
create or replace function private.xp_assert_skill(actor uuid,code text,candidate_xp bigint,candidate_level smallint) returns void
language plpgsql volatile security invoker set search_path='' as $$
declare total bigint;basis private.xp_award_receipts;t private.xp_level_transitions;canonical_level smallint;
begin
 select coalesce(sum(awarded_xp),0) into total from private.xp_award_receipts where actor_id=actor and skill_code=code;
 select * into basis from private.xp_award_receipts where actor_id=actor and skill_code=code order by sequence desc limit 1;
 canonical_level:=coalesce(basis.next_level,0);
 select * into t from private.xp_level_transitions where actor_id=actor and skill_code=code and next_level=3;
 if found then
   if t.basis_claim is distinct from basis.claim_id or basis.next_xp<>140 or basis.next_level<>2
     or exists(select 1 from (values(t.first_starter_claim,1),(t.second_starter_claim,2),(t.third_starter_claim,3)) p(claim,ordinal)
       left join private.xp_verified_completions c on c.claim_id=p.claim
       left join private.xp_completion_definitions d on d.code=c.definition_code
       left join private.learning_modules m on m.code=d.starter_module
       where c.actor_id is distinct from xp_assert_skill.actor or c.skill_code is distinct from xp_assert_skill.code or c.activity_kind is distinct from 'starter'
         or d.activity_kind is distinct from 'starter' or d.code is distinct from m.code
         or m.skill_code is distinct from xp_assert_skill.code or m.ordinal is distinct from p.ordinal) then
     raise exception using errcode='23514',message='Seviye geçişi son XP makbuzu ve aynı alandaki üç ayrı başarıyla uzlaşmalı.';end if;
   canonical_level:=3;
 end if;
 if candidate_xp is null or candidate_level is null or candidate_xp<>total
   or candidate_xp<>coalesce(basis.next_xp,0) or candidate_level<>canonical_level
   or exists(select 1 from (
     select r.*,lag(next_xp,1,0::bigint)over(order by sequence) expected_xp,
       lag(next_level,1,0::smallint)over(order by sequence) expected_level
     from private.xp_award_receipts r where actor_id=actor and skill_code=code
   ) s where previous_xp<>expected_xp or previous_level<>expected_level
     or next_level<>private.xp_initial_level(next_xp,starter_count)) then
   raise exception using errcode='23514',message='Kanonik yetenek XP makbuzları ve başarı geçişiyle uyuşmuyor.';end if;
end $$;

create function private.xp_level_transition_guard() returns trigger
language plpgsql volatile security invoker set search_path='' as $$
declare runtime private.xp_runtime;s private.actor_skills;r private.xp_award_receipts;proofs uuid[];
begin
 runtime:=private.xp_require_disposable();perform private.a22_lock_player(new.actor_id);
 perform 1 from auth.users where id=(select profile_id from private.actors where id=new.actor_id) for key share;
 perform 1 from private.skill_catalog where code=new.skill_code and is_active for share;
 if not found then raise exception using errcode='23514',message='Geçerli etkin alan gerekli.';end if;
 select * into strict s from private.actor_skills where actor_id=new.actor_id and skill=new.skill_code for update;
 select * into r from private.xp_award_receipts where actor_id=new.actor_id and skill_code=new.skill_code order by sequence desc limit 1;
 proofs:=private.xp_current_starter_claims(new.actor_id,new.skill_code);
 if s.level<>2 or s.xp<>140 or r.claim_id is null or r.next_level<>2 or r.next_xp<>140 or cardinality(proofs)<>3 then
   raise exception using errcode='23514',message='Seviye3 için140 XP ve üç ayrı iptal edilmemiş başlangıç başarısı gerekli.';end if;
 new.basis_claim:=r.claim_id;new.previous_level:=2;new.next_level:=3;new.at_xp:=140;
 new.first_starter_claim:=proofs[1];new.second_starter_claim:=proofs[2];new.third_starter_claim:=proofs[3];
 new.policy_id:=runtime.policy_id;new.policy_version:=runtime.policy_version;
 new.transitioned_at:=private.xp_server_now();return new;
end $$;
create function private.xp_level_transition_apply() returns trigger
language plpgsql volatile security invoker set search_path='' as $$
begin
 update private.actor_skills set level=new.next_level where actor_id=new.actor_id and skill=new.skill_code;
 return null;
end $$;
create trigger xp_level_insert before insert on private.xp_level_transitions for each row execute function private.xp_level_transition_guard();
create trigger xp_level_apply after insert on private.xp_level_transitions for each row execute function private.xp_level_transition_apply();
create constraint trigger xp_level_complete after insert on private.xp_level_transitions
 deferrable initially deferred for each row execute function private.xp_receipt_complete();

-- Returns the existing transition id or NULL if not ready; no XP reward/claim write.
create function private.xp_reconcile_level(actor uuid,code text) returns uuid
language plpgsql volatile security invoker set search_path='' as $$
declare result uuid;s private.actor_skills;
begin
 perform private.xp_require_disposable();perform private.a22_lock_player(actor);
 select id into result from private.xp_level_transitions where actor_id=actor and skill_code=code and next_level=3;
 if found then return result;end if;
 select * into s from private.actor_skills where actor_id=actor and skill=code;
 if not found then raise exception using errcode='23514',message='Oyuncunun kanonik alanı gerekli.';end if;
 if s.xp<>140 or s.level<>2 or cardinality(private.xp_current_starter_claims(actor,code))<>3 then return null;end if;
 insert into private.xp_level_transitions(actor_id,skill_code)values(actor,code)returning id into result;
 return result;
end $$;
create function private.xp_level_after_fact() returns trigger
language plpgsql volatile security invoker set search_path='' as $$
begin perform private.xp_reconcile_level(new.actor_id,new.skill_code);return null;end $$;
create trigger xp_level_after_completion after insert on private.xp_verified_completions for each row execute function private.xp_level_after_fact();
-- Alphabetically after xp_receipt_apply: canonical XP is already reconciled.
create trigger xp_z_level_after_receipt after insert on private.xp_award_receipts for each row execute function private.xp_level_after_fact();

create or replace function private.a1_fixed_row_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if TG_OP='UPDATE' and TG_TABLE_NAME='actor_skills' then
   perform private.a2_owner_check();
   if new.actor_id=old.actor_id and new.skill=old.skill
     and exists(select 1 from private.actors where id=new.actor_id and kind='player') then
     if (new.xp>old.xp and exists(select 1 from private.xp_award_receipts where actor_id=new.actor_id and skill_code=new.skill
          and previous_xp=old.xp and previous_level=old.level and next_xp=new.xp and next_level=new.level))
       or (new.xp=old.xp and old.xp=140 and old.level=2 and new.level=3
         and exists(select 1 from private.xp_level_transitions where actor_id=new.actor_id and skill_code=new.skill
           and at_xp=old.xp and previous_level=old.level and next_level=new.level)) then
       perform private.xp_assert_skill(new.actor_id,new.skill,new.xp,new.level);return new;
     end if;
   end if;
   raise exception using errcode='23514',message='Kanonik değer yalnız XP makbuzu veya doğrulanmış başarı geçişiyle değişebilir.';
 end if;
 if TG_OP='UPDATE' and TG_TABLE_NAME in ('actors','npc_population_plans') then
   if (to_jsonb(new)-'guard_revision')=(to_jsonb(old)-'guard_revision')
      and new.guard_revision=old.guard_revision+1 then return new;end if;
 end if;
 raise exception using errcode='23514',message='A1 kimliği, planı ve sabit değerleri değiştirilemez.';
end $$;

revoke all on function private.xp_current_starter_claims(uuid,text),private.xp_assert_skill(uuid,text,bigint,smallint),
 private.xp_level_transition_guard(),private.xp_level_transition_apply(),private.xp_reconcile_level(uuid,text),private.xp_level_after_fact()
 from public,anon,authenticated,service_role;
comment on table private.xp_level_transitions is 'Immutable achievement-only level2->3 event anchored to the LAST140-XP receipt and three successful starter claims. Grants0 XP and consumes no source/reward/limit; NOT an XP balance or substitute zero-XP reward receipt. Production disabled.';
