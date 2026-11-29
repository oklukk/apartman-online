-- A small production adapter for the already-tested timed learning prototype.
-- Depends on all 18 existing, ordered migrations. No existing data is deleted.
-- Signed PostgREST request context supplies subject/session/expiry, never client input.
set lock_timeout='5s';

create or replace function private.timed_gate()returns void language plpgsql volatile security invoker set search_path=''as $$
declare x private.xp_runtime;on_flag boolean;old_learning text;
begin
 x:=private.xp_lock_runtime();select enabled into strict on_flag from private.timed_runtime where singleton for update;
 select mode into strict old_learning from private.learning_service_runtime where singleton for update;
 if current_database()not in('apartman_a22d_learning','apartman_a22b_xp','apartman_timed_preview','postgres')or not on_flag
  or x.mode<>'disabled'or(select enabled from private.xp_c_runtime)or old_learning<>'disabled'then
  raise exception using errcode='42501',message='Timed learning is closed; legacy writers cannot run concurrently';end if;
end$$;

create or replace function private.timed_runtime_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();perform private.xp_lock_runtime();
 if TG_OP<>'UPDATE'or new.singleton is distinct from old.singleton or(new.enabled and current_database()not in('apartman_a22d_learning','apartman_a22b_xp','apartman_timed_preview','postgres'))then
  raise exception using errcode='42501',message='Only disposable timed runtime may be changed';end if;return new;
end$$;

create or replace function private.timed_context(subject uuid,session uuid,expires bigint)returns uuid language plpgsql volatile security definer set search_path=''as $$
declare a uuid;b uuid;
begin
 if session_user<>'postgres'and session_user<>'authenticator'and not pg_has_role(session_user,'apartman_timed_learner','member')then raise exception using errcode='42501',message='Dedicated trusted server login required';end if;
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

-- Public entrypoints are narrow; privileged tables/functions stay private.
create or replace function private.timed_v1_snapshot(target_profile uuid default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid;claims jsonb;sid uuid;expiry bigint;
begin
 u:=auth.uid();claims:=auth.jwt();
 if u is null or claims->>'role' is distinct from 'authenticated' or nullif(claims->>'session_id','') is null
  or nullif(claims->>'exp','') is null then
  raise exception using errcode='42501',message='Geçerli oturum gerekli.';
 end if;
 sid:=(claims->>'session_id')::uuid;expiry:=(claims->>'exp')::bigint;
 perform private.ensure_player_actor(u);
 return private.timed_snapshot(u,sid,expiry,target_profile);
end$$;

create or replace function private.timed_v1_command(operation text,request_id uuid,activity_kind text default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare u uuid;claims jsonb;sid uuid;expiry bigint;
begin
 u:=auth.uid();claims:=auth.jwt();
 if u is null or claims->>'role' is distinct from 'authenticated' or nullif(claims->>'session_id','') is null
  or nullif(claims->>'exp','') is null then
  raise exception using errcode='42501',message='Geçerli oturum gerekli.';
 end if;
 sid:=(claims->>'session_id')::uuid;expiry:=(claims->>'exp')::bigint;
 perform private.ensure_player_actor(u);
 return private.timed_command(u,sid,expiry,operation,request_id,activity_kind);
end$$;

-- Invoker-only public facades follow the repository's existing security rule.
create or replace function public.timed_v1_snapshot(target_profile uuid default null)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select private.timed_v1_snapshot(target_profile)
$$;
create or replace function public.timed_v1_command(operation text,request_id uuid,activity_kind text default null)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select private.timed_v1_command(operation,request_id,activity_kind)
$$;

revoke all on function private.timed_v1_snapshot(uuid),private.timed_v1_command(text,uuid,text)
 from public,anon,authenticated,service_role;
grant execute on function private.timed_v1_snapshot(uuid),private.timed_v1_command(text,uuid,text)
 to authenticated;
revoke all on function public.timed_v1_snapshot(uuid),public.timed_v1_command(text,uuid,text)
 from public,anon,authenticated,service_role;
grant execute on function public.timed_v1_snapshot(uuid),public.timed_v1_command(text,uuid,text)
 to authenticated;

-- Activation applies ONLY in the named hosted production database.
-- All older XP and learning runtimes must remain disabled, avoiding mixed writers.
do $$begin
 if current_database()='postgres' then
  if (select mode from private.xp_runtime where singleton)<>'disabled'
   or (select enabled from private.xp_c_runtime where singleton)
   or (select mode from private.learning_service_runtime where singleton)<>'disabled' then
   raise exception using errcode='42501',message='Eski XP veya öğrenme sistemi açıkken yeni sistem etkinleştirilemez.';
  end if;
  update private.timed_runtime set enabled=true where singleton;
  perform private.timed_gate();
 end if;
end$$;
