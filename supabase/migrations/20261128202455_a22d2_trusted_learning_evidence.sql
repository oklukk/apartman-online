-- CLOSED A2-2d/2. Empty assessment/attempt/evidence infrastructure. No content seed,
-- public API, XP completion/entitlement/receipt, actor write or production adapter.
set local lock_timeout='5s';
do $$begin
 if not exists(select 1 from pg_roles where rolname='apartman_learning_evaluator')then
  create role apartman_learning_evaluator nologin noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
 elsif exists(select 1 from pg_roles r where rolname='apartman_learning_evaluator'and(
  rolcanlogin or rolsuper or rolcreatedb or rolcreaterole or rolbypassrls or rolinherit or rolreplication
  or exists(select 1 from pg_auth_members m where m.member=r.oid or m.roleid=r.oid)
  or exists(select 1 from pg_database d where d.datdba=r.oid)
  or exists(select 1 from pg_class c where c.relowner=r.oid)
  or exists(select 1 from pg_proc p where p.proowner=r.oid)
  or exists(select 1 from pg_namespace n where n.nspowner=r.oid)))then
  raise exception 'Existing evaluator role has unexpected privileges';
 end if;
end $$;

create table private.learning_service_runtime(
 singleton boolean primary key default true check(singleton),
 mode text not null default 'disabled' check(mode in('disabled','disposable_only'))
);
insert into private.learning_service_runtime values(true,'disabled');
create table private.learning_assessment_definitions(
 module_code text not null references private.learning_modules(code),
 variant_id text not null check(length(variant_id)between 5 and 180),
 revision integer not null check(revision>0),
 provenance text not null check(provenance='synthetic_disposable'),
 approval_ref text not null check(length(btrim(approval_ref))between 5 and 500),
 question jsonb not null check(jsonb_typeof(question)='object'and octet_length(question::text)<=8192),
 expected_answer jsonb not null,
 pass_feedback text not null check(length(btrim(pass_feedback))between 1 and 2000),
 retry_feedback text not null check(length(btrim(retry_feedback))between 1 and 2000),
 definition_hash bytea not null check(octet_length(definition_hash)=32),
 created_at timestamptz not null default clock_timestamp(),
 primary key(module_code,variant_id,revision)
);
create table private.learning_assessment_revocations(
 module_code text not null,variant_id text not null,revision integer not null,
 reason text not null check(length(btrim(reason))between 5 and 500),
 revoked_at timestamptz not null default clock_timestamp(),
 primary key(module_code,variant_id,revision),
 foreign key(module_code,variant_id,revision)references private.learning_assessment_definitions
);
create table private.learning_attempts(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),actor_id uuid not null,
 actor_kind private.actor_kind not null default 'player'check(actor_kind='player'),
 skill_code text not null,module_code text not null,variant_id text not null,revision integer not null,
 issued_session uuid not null,token_exp bigint not null,
 issued_at timestamptz not null,expires_at timestamptz not null check(expires_at>issued_at),
 foreign key(actor_id,actor_kind)references private.actors(id,kind),
 foreign key(actor_id,skill_code)references private.actor_skills(actor_id,skill),
 foreign key(module_code,skill_code)references private.learning_modules(code,skill_code),
 foreign key(module_code,variant_id,revision)references private.learning_assessment_definitions,
 unique(id,actor_id,module_code)
);
create index learning_attempt_actor_module on private.learning_attempts(actor_id,module_code,issued_at desc);
create index learning_attempt_variant_usage on private.learning_attempts(actor_id,module_code,variant_id);
create table private.learning_attempt_results(
 attempt_id uuid primary key references private.learning_attempts(id),
 passed boolean not null,answer_hash bytea not null check(octet_length(answer_hash)=32),
 verified_session uuid not null,evaluated_at timestamptz not null default clock_timestamp()
);
-- Audit child of the ONE source journal; no XP amount/balance and no reward authority.
create table private.learning_success_evidence(
 id uuid primary key default gen_random_uuid(),claim_id uuid not null unique references private.xp_source_claims(id),
 user_id uuid not null references auth.users(id),actor_id uuid not null,
 actor_kind private.actor_kind not null default 'player'check(actor_kind='player'),
 skill_code text not null,module_code text not null,attempt_id uuid not null unique,
 variant_id text not null,revision integer not null,verified_session uuid not null,
 result text not null default 'passed'check(result='passed'),
 verified_at timestamptz not null,evidence_hash bytea not null check(octet_length(evidence_hash)=32),
 foreign key(actor_id,actor_kind)references private.actors(id,kind),
 foreign key(actor_id,skill_code)references private.actor_skills(actor_id,skill),
 foreign key(module_code,skill_code)references private.learning_modules(code,skill_code),
 foreign key(attempt_id,actor_id,module_code)references private.learning_attempts(id,actor_id,module_code),
 foreign key(attempt_id)references private.learning_attempt_results(attempt_id),
 foreign key(module_code,variant_id,revision)references private.learning_assessment_definitions,
 unique(actor_id,skill_code,module_code)
);
create table private.learning_success_revocations(
 evidence_id uuid primary key references private.learning_success_evidence(id),
 reason text not null check(length(btrim(reason))between 5 and 500),
 revoked_at timestamptz not null default clock_timestamp()
);

create function private.learning_runtime_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();perform private.xp_lock_runtime();
 if TG_OP<>'UPDATE'or new.singleton is distinct from old.singleton then raise exception using errcode='23514',message='Runtime singleton is fixed';end if;
 if new.mode<>'disabled'and current_database()<>'apartman_a22d_learning'then raise exception using errcode='42501',message='Production learning adapter is absent';end if;
 return new;
end $$;
create trigger learning_runtime_change before insert or update or delete on private.learning_service_runtime for each row execute function private.learning_runtime_guard();
create function private.learning_set_disposable(enabled boolean)returns void language plpgsql volatile security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();perform private.xp_lock_runtime();
 if current_database()<>'apartman_a22d_learning'then raise exception using errcode='42501',message='Only disposable learning runtime exists';end if;
 update private.learning_service_runtime set mode=case when enabled then 'disposable_only'else 'disabled'end where singleton;
end $$;
create function private.learning_gate()returns void language plpgsql volatile security invoker set search_path=''as $$
declare x private.xp_runtime;r private.learning_service_runtime;
begin
 x:=private.xp_lock_runtime(); -- shared lock order with the existing XP subsystem
 select * into strict r from private.learning_service_runtime where singleton for update;
 if current_database()<>'apartman_a22d_learning'or r.mode<>'disposable_only'
    or x.mode<>'disabled'or(select enabled from private.xp_c_runtime where singleton)then
  raise exception using errcode='42501',message='Learning is closed; XP must remain disabled';
 end if;
end $$;

-- Identity is supplied ONLY by the separately authenticated trusted server capability.
-- This function does NOT verify JWT signatures. No API role can call it.
create function private.learning_actor_context(subject uuid,session uuid,expires bigint)returns uuid
language plpgsql volatile security definer set search_path=''as $$
declare actor uuid;building uuid;t timestamptz;
begin
 perform private.learning_gate();
 select id into actor from private.actors where profile_id=subject and kind='player';
 if actor is null then raise exception using errcode='42501',message='Resident player actor required';end if;
 -- Pin even a non-key reassignment BEFORE the existing sanction/actor lock path.
 select building_id into building from public.memberships where user_id=subject;
 if building is null then raise exception using errcode='42501',message='Current membership required';end if;
 perform 1 from public.buildings where id=building for update;
 perform 1 from public.memberships where user_id=subject and building_id=building for share;
 if not found then raise exception using errcode='40001',message='Membership changed; retry with current state';end if;
 perform private.a22_lock_player(actor); -- same pinned building -> membership -> sanction -> actor
 -- Lock live Auth rows, not JWT metadata. Logout/delete and account closure serialize here.
 perform 1 from auth.users u where u.id=subject and u.email_confirmed_at is not null
  and u.deleted_at is null and not coalesce(u.is_anonymous,false)
  and(u.banned_until is null or u.banned_until<=clock_timestamp())for share;
 if not found then raise exception using errcode='42501',message='Current confirmed account required';end if;
 perform 1 from auth.sessions s where s.id=session and s.user_id=subject
  and(s.not_after is null or s.not_after>clock_timestamp())for share;
 if not found then raise exception using errcode='42501',message='Live Auth session required';end if;
 t:=clock_timestamp();
 if expires is null or to_timestamp(expires)<=t or private.player_blocked(subject,false)
  or not exists(select 1 from public.memberships where user_id=subject)then
  raise exception using errcode='42501',message='Authentication or player access changed';
 end if;
 return actor;
end $$;

create function private.learning_definition_guard()returns trigger language plpgsql security invoker set search_path=''as $$
declare k text;o jsonb;ids text[];item_ids text[];expected_ids text[];kind text;
begin
 perform private.a2_owner_check();
 if current_database()<>'apartman_a22d_learning'then raise exception using errcode='42501',message='Only disposable assessment fixtures are implemented';end if;
 kind:=new.question->>'kind';
 if kind<>'matching'and new.question ? 'items'then raise exception using errcode='23514',message='Only matching questions may contain prompts';end if;
 if new.variant_id not like new.module_code||'/%'or new.question->>'id' is distinct from new.variant_id
  or new.question->'version' is distinct from to_jsonb(new.revision)or kind not in('selection','ordering','matching')
  or not(new.question ?& array['id','version','title','scenario','kind','options'])then
  raise exception using errcode='23514',message='Assessment identity or question shape invalid';end if;
 for k in select jsonb_object_keys(new.question)loop
  if not(k=any(array['id','version','title','scenario','kind','options','items']))then raise exception using errcode='23514',message='Private fields cannot enter a public question';end if;
 end loop;
 if jsonb_typeof(new.question->'title')<>'string'or length(new.question->>'title')not between 1 and 100
  or jsonb_typeof(new.question->'scenario')<>'string'or length(new.question->>'scenario')not between 1 and 2000
  or jsonb_typeof(new.question->'options')<>'array'or jsonb_array_length(new.question->'options')not between 2 and 8
  or not private.a22_answer_matches(kind,new.expected_answer,new.expected_answer)then
  raise exception using errcode='23514',message='Assessment rubric invalid';end if;
 for o in select value from jsonb_array_elements(new.question->'options')loop
  if jsonb_typeof(o)<>'object'or(select count(*)from jsonb_object_keys(o))<>2
    or not(o ?& array['id','label'])or jsonb_typeof(o->'id')<>'string'or not((o->>'id')~'^[a-z][a-z0-9_]{0,79}$')
    or jsonb_typeof(o->'label')<>'string'or length(o->>'label')not between 1 and 500 then
   raise exception using errcode='23514',message='Invalid public option';end if;
 end loop;
 select array_agg(value->>'id')into ids from jsonb_array_elements(new.question->'options');
 if cardinality(ids)<>(select count(distinct x)from unnest(ids)x)then raise exception using errcode='23514',message='Duplicate option';end if;
 if kind='selection'then expected_ids:=array[new.expected_answer->>'choice'];
 elsif kind='ordering'then
  select array_agg(value)into expected_ids from jsonb_array_elements_text(new.expected_answer->'steps');
  if cardinality(expected_ids)<>cardinality(ids)then raise exception using errcode='23514',message='Every step is required';end if;
 else
  if jsonb_typeof(new.question->'items')<>'array'or jsonb_array_length(new.question->'items')not between 2 and 8 then raise exception using errcode='23514',message='Matching prompts required';end if;
  for o in select value from jsonb_array_elements(new.question->'items')loop
   if jsonb_typeof(o)<>'object'or(select count(*)from jsonb_object_keys(o))<>2 or not(o ?& array['id','label'])
    or jsonb_typeof(o->'id')<>'string'or not((o->>'id')~'^[a-z][a-z0-9_]{0,79}$')or jsonb_typeof(o->'label')<>'string'or length(o->>'label')not between 1 and 500 then raise exception using errcode='23514',message='Invalid matching prompt';end if;
  end loop;
  select array_agg(value->>'id')into item_ids from jsonb_array_elements(new.question->'items');
  if cardinality(item_ids)<>(select count(distinct x)from unnest(item_ids)x)
   or cardinality(item_ids)<>(select count(*)from jsonb_object_keys(new.expected_answer->'pairs'))
   or exists(select 1 from jsonb_object_keys(new.expected_answer->'pairs')as j(key) where not(j.key=any(item_ids)))then
   raise exception using errcode='23514',message='Matching rubric must cover each prompt';end if;
  select array_agg(value)into expected_ids from jsonb_each_text(new.expected_answer->'pairs');
 end if;
 if exists(select 1 from unnest(expected_ids)x where not(x=any(ids)))then raise exception using errcode='23514',message='Rubric refers to unknown option';end if;
 new.created_at:=clock_timestamp();
 new.definition_hash:=sha256(convert_to((to_jsonb(new)-'created_at'-'definition_hash')::text,'UTF8'));
 return new;
end $$;
create trigger learning_definition_insert before insert on private.learning_assessment_definitions for each row execute function private.learning_definition_guard();

create function private.learning_module_access(actor uuid,module text)returns void language plpgsql volatile security invoker set search_path=''as $$
declare m private.learning_modules;
begin
 select * into m from private.learning_modules where code=module;
 if m.code is null then raise exception using errcode='42501',message='Known starter module required';end if;
 perform 1 from private.skill_catalog where code=m.skill_code and is_active and is_initial for share;
 if not found or not exists(select 1 from private.actor_skills s where s.actor_id=actor and s.skill=m.skill_code)then
  raise exception using errcode='42501',message='Available owned starter skill required';end if;
 if m.prerequisite_code is not null and not exists(select 1 from private.learning_success_evidence e
  where e.actor_id=actor and e.skill_code=m.skill_code and e.module_code=m.prerequisite_code
   and not exists(select 1 from private.learning_success_revocations v where v.evidence_id=e.id))then
  raise exception using errcode='42501',message='Previous verified module required; drafts do not count';end if;
end $$;
create function private.learning_attempt_guard()returns trigger language plpgsql volatile security invoker set search_path=''as $$
declare t timestamptz;a uuid;
begin
 perform private.a2_owner_check();a:=private.learning_actor_context(new.user_id,new.issued_session,new.token_exp);
 if a<>new.actor_id then raise exception using errcode='23514',message='Attempt identity mismatch';end if;
 perform private.learning_module_access(a,new.module_code);
 if exists(select 1 from private.learning_assessment_revocations where module_code=new.module_code and variant_id=new.variant_id and revision=new.revision)then raise exception using errcode='42501',message='Assessment revoked';end if;
 t:=clock_timestamp();
 if exists(select 1 from private.learning_attempts pending where pending.actor_id=new.actor_id and pending.module_code=new.module_code and pending.expires_at>t
  and not exists(select 1 from private.learning_attempt_results r where r.attempt_id=pending.id)
  and not exists(select 1 from private.learning_assessment_revocations v where(v.module_code,v.variant_id,v.revision)=(pending.module_code,pending.variant_id,pending.revision)))then raise exception using errcode='23514',message='One outstanding attempt per module';end if;
 new.id:=gen_random_uuid();new.issued_at:=t;new.expires_at:=least(to_timestamp(new.token_exp),t+interval '1 hour');
 return new;
end $$;
create trigger learning_attempt_insert before insert on private.learning_attempts for each row execute function private.learning_attempt_guard();

create function private.learning_proof_guard()returns trigger language plpgsql volatile security invoker set search_path=''as $$
declare a private.learning_attempts;r private.learning_attempt_results;c private.xp_source_claims;d private.learning_assessment_definitions;
begin
 perform private.a2_owner_check();perform private.learning_gate();
 select * into strict a from private.learning_attempts where id=new.attempt_id;
 select * into strict r from private.learning_attempt_results where attempt_id=a.id;
 select * into strict c from private.xp_source_claims where id=new.claim_id;
 select * into strict d from private.learning_assessment_definitions where module_code=a.module_code and variant_id=a.variant_id and revision=a.revision;
 if not r.passed or(new.user_id,new.actor_id,new.skill_code,new.module_code,new.variant_id,new.revision,new.verified_session)
   is distinct from(a.user_id,a.actor_id,a.skill_code,a.module_code,a.variant_id,a.revision,r.verified_session)
  or(c.actor_id,c.skill_code,c.source_type,c.source_id,c.reason)is distinct from(a.actor_id,a.skill_code,'starter_learning'::text,private.learning_source_id(a.actor_id,a.module_code),'starter module:'||a.module_code)then
  raise exception using errcode='23514',message='Proof must bind accepted attempt and canonical source';end if;
 new.verified_at:=r.evaluated_at;
 new.evidence_hash:=sha256(convert_to(jsonb_build_object('evidence',new.id,'user',a.user_id,'actor',a.actor_id,'skill',a.skill_code,'module',a.module_code,'variant',a.variant_id,'revision',a.revision,'attempt',a.id,'session',r.verified_session,'claim',c.id,'source',c.source_id,'definition',encode(d.definition_hash,'hex'),'answer',encode(r.answer_hash,'hex'),'result','passed','verified_at',extract(epoch from r.evaluated_at))::text,'UTF8'));
 return new;
end $$;
create trigger learning_proof_insert before insert on private.learning_success_evidence for each row execute function private.learning_proof_guard();
create function private.learning_audit_insert_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();perform private.learning_gate();
 if TG_TABLE_NAME='learning_attempt_results'then new.evaluated_at:=clock_timestamp();
 else new.revoked_at:=clock_timestamp();end if;
 return new;
end $$;
create trigger learning_result_insert before insert on private.learning_attempt_results for each row execute function private.learning_audit_insert_guard();
create trigger learning_success_revoke before insert on private.learning_success_revocations for each row execute function private.learning_audit_insert_guard();
create trigger learning_assessment_revoke before insert on private.learning_assessment_revocations for each row execute function private.learning_audit_insert_guard();

-- Only deliberately restricted projections leave the transaction. No hash/rubric/raw answer.
create function private.learning_proof_public(e private.learning_success_evidence)returns jsonb language sql stable security invoker set search_path=''as $$
 select jsonb_build_object('status','verified_success','evidence_id',e.id,'module_code',e.module_code,'skill_code',e.skill_code,'verified_at',e.verified_at,'xp_awarded',false)
$$;
create function private.learning_start(subject uuid,session uuid,expires bigint,module text)returns jsonb
language plpgsql volatile security definer set search_path=''as $$
declare actor uuid;e private.learning_success_evidence;a private.learning_attempts;d private.learning_assessment_definitions;
begin
 actor:=private.learning_actor_context(subject,session,expires);perform private.learning_module_access(actor,module);
 select * into e from private.learning_success_evidence where actor_id=actor and module_code=module;
 if found then
  if exists(select 1 from private.learning_success_revocations where evidence_id=e.id)then raise exception using errcode='42501',message='Success revoked; manual review required';end if;
  return private.learning_proof_public(e);
 end if;
 select * into a from private.learning_attempts t where t.actor_id=actor and t.module_code=module and t.expires_at>clock_timestamp()
  and not exists(select 1 from private.learning_attempt_results r where r.attempt_id=t.id)
  and not exists(select 1 from private.learning_assessment_revocations v where(v.module_code,v.variant_id,v.revision)=(t.module_code,t.variant_id,t.revision))order by issued_at desc limit 1;
 if not found then
  select * into d from private.learning_assessment_definitions t where t.module_code=module
   and not exists(select 1 from private.learning_assessment_revocations v where(v.module_code,v.variant_id,v.revision)=(t.module_code,t.variant_id,t.revision))
   and t.revision=(select max(x.revision)from private.learning_assessment_definitions x where x.module_code=t.module_code and x.variant_id=t.variant_id)
   -- Prefer the least-issued variant; no client variant selector or new reward identity.
   order by(select count(*)from private.learning_attempts used where used.actor_id=actor and used.module_code=module and used.variant_id=t.variant_id),t.variant_id limit 1;
  if not found then raise exception using errcode='42501',message='No approved assessment available';end if;
  insert into private.learning_attempts(user_id,actor_id,skill_code,module_code,variant_id,revision,issued_session,token_exp,issued_at,expires_at)
   values(subject,actor,(select skill_code from private.learning_modules where code=module),module,d.variant_id,d.revision,session,expires,clock_timestamp(),clock_timestamp()+interval '1 hour')returning * into a;
 end if;
 select * into strict d from private.learning_assessment_definitions where module_code=a.module_code and variant_id=a.variant_id and revision=a.revision;
 return jsonb_build_object('status','attempt_ready','attempt_id',a.id,'module_code',a.module_code,'skill_code',a.skill_code,'question',d.question,'expires_at',a.expires_at);
end $$;
create function private.learning_submit(subject uuid,session uuid,expires bigint,attempt uuid,answer jsonb)returns jsonb
language plpgsql volatile security definer set search_path=''as $$
declare actor uuid;a private.learning_attempts;d private.learning_assessment_definitions;r private.learning_attempt_results;e private.learning_success_evidence;passed boolean;claim uuid;h bytea;
begin
 actor:=private.learning_actor_context(subject,session,expires);
 select * into a from private.learning_attempts where id=attempt and actor_id=actor and user_id=subject;
 if not found then raise exception using errcode='42501',message='Own server-issued attempt required';end if;
 perform private.learning_module_access(actor,a.module_code);
 select * into strict d from private.learning_assessment_definitions where module_code=a.module_code and variant_id=a.variant_id and revision=a.revision;
 if exists(select 1 from private.learning_assessment_revocations where module_code=a.module_code and variant_id=a.variant_id and revision=a.revision)then raise exception using errcode='42501',message='Assessment revoked';end if;
 if answer is null or jsonb_typeof(answer)<>'object'or octet_length(answer::text)>4096 then raise exception using errcode='22023',message='Invalid answer size or shape';end if;
 h:=sha256(convert_to(answer::text,'UTF8'));
 select * into r from private.learning_attempt_results where attempt_id=a.id;
 if found then
  if r.answer_hash<>h then raise exception using errcode='22023',message='Attempt is terminal; begin a new attempt for a different answer';end if;
  passed:=r.passed;
 else
  if a.expires_at<=clock_timestamp()then raise exception using errcode='42501',message='Attempt expired; start again without penalty';end if;
  passed:=private.a22_answer_matches(d.question->>'kind',d.expected_answer,answer);
  perform private.learning_actor_context(subject,session,expires); -- resample after any catalog wait
  insert into private.learning_attempt_results(attempt_id,passed,answer_hash,verified_session)values(a.id,passed,h,session);
 end if;
 if not passed then return jsonb_build_object('status','retry','feedback',d.retry_feedback,'xp_awarded',false);end if;
 select * into e from private.learning_success_evidence where actor_id=actor and module_code=a.module_code;
 if found then
  if exists(select 1 from private.learning_success_revocations where evidence_id=e.id)then raise exception using errcode='42501',message='Success revoked';end if;
  return private.learning_proof_public(e);
 end if;
 -- Two historical namespaces already exist. Never create a second source if an
 -- old synthetic XP completion/source conflicts with the legacy logical module.
 if exists(select 1 from private.xp_source_claims where source_id=private.xp_completion_source_id(actor,a.module_code,'starter'))
  or exists(select 1 from private.xp_verified_completions where actor_id=actor and definition_code=a.module_code)then
  raise exception using errcode='23514',message='Legacy XP source needs explicit reconciliation before verified evidence';end if;
 claim:=private.reserve_xp_source('starter_learning',private.learning_source_id(actor,a.module_code),actor,a.skill_code,'starter module:'||a.module_code);
 if exists(select 1 from private.xp_verified_completions where claim_id=claim)or exists(select 1 from private.xp_award_receipts where claim_id=claim)then raise exception using errcode='23514',message='Existing reward source cannot be reused';end if;
 perform private.learning_actor_context(subject,session,expires); -- resample after a contended source reservation
 insert into private.learning_success_evidence(claim_id,user_id,actor_id,skill_code,module_code,attempt_id,variant_id,revision,verified_session,verified_at,evidence_hash)
 values(claim,subject,actor,a.skill_code,a.module_code,a.id,a.variant_id,a.revision,session,clock_timestamp(),decode(repeat('00',32),'hex'))returning * into e;
 return private.learning_proof_public(e);
end $$;

-- Capability closure: no table read/write for the server role, and no grants to
-- authenticated, anon, service_role or staff. Never grant existing owner XP APIs.
do $$declare t text;f regprocedure;begin
 foreach t in array array['learning_service_runtime','learning_assessment_definitions','learning_assessment_revocations','learning_attempts','learning_attempt_results','learning_success_evidence','learning_success_revocations']loop
  execute format('alter table private.%I enable row level security',t);
  execute format('revoke all on private.%I from public,anon,authenticated,service_role,apartman_learning_evaluator',t);
  if t<>'learning_service_runtime'then execute format('create trigger learning_immutable before update or delete on private.%I for each row execute function private.a2_immutable_guard()',t);end if;
  execute format('create trigger learning_no_truncate before truncate on private.%I for each statement execute function private.a2_immutable_guard()',t);
 end loop;
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private'and p.proname like 'learning_%'loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role,apartman_learning_evaluator',f);
 end loop;
end $$;
grant usage on schema private to apartman_learning_evaluator;
grant execute on function private.learning_actor_context(uuid,uuid,bigint),private.learning_start(uuid,uuid,bigint,text),private.learning_submit(uuid,uuid,bigint,uuid,jsonb)to apartman_learning_evaluator;
comment on table private.learning_success_evidence is 'Closed verified-assessment audit, child of existing logical source claim. No XP completion, entitlement, receipt or skill mutation. Disposable Auth tests are not hosted rollout approval.';
