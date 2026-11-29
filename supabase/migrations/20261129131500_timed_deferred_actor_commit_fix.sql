-- At commit the deferred A1 integrity trigger runs with the PostgREST caller role.
-- The integrity assertion itself is intentionally NOT executable by authenticated.
-- Run only the existing deferred constraint trigger as its owner, not the public RPC.
-- No privilege is granted to anon/authenticated and no actor/game data is modified.
do $$
begin
 if (select pg_get_userbyid(proowner) from pg_proc
     where oid='private.a1_actor_constraint()'::regprocedure) <> 'postgres' then
  raise exception 'Unexpected owner of the A1 deferred trigger';
 end if;
end $$;
alter function private.a1_actor_constraint() security definer;
revoke all on function private.a1_actor_constraint() from public,anon,authenticated,service_role;
