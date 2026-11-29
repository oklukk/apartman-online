-- Register the four canonical timed-learning completion definitions.
-- The closed prototype created a catalog and validators but had no production
-- definitions: due activities were rejected by xp_completion_guard.
-- Deliberately add only definitions in an already-enabled runtime.
-- Unmodified/disabled disposable test databases must remain closed.
set local lock_timeout = '5s';
do $$
declare expected_count integer;
begin
 if exists(select 1 from private.timed_runtime where singleton and enabled) then
  insert into private.xp_completion_definitions
   (code,skill_code,activity_kind,starter_module,verification_adapter)
  select 'timed.'||c.skill_code||'.'||c.kind,
   c.skill_code,
   case when c.kind='book' then 'book'
        when c.kind='practice' then 'practice' else 'course' end,
   null,'timed_activity_v1'
  from private.timed_activity_catalog c where c.skill_code='plumbing'
  on conflict(code) do nothing;

  select count(*) into expected_count
  from private.timed_activity_catalog c
  join private.xp_completion_definitions d
   on d.code='timed.'||c.skill_code||'.'||c.kind
   and d.skill_code=c.skill_code
   and d.activity_kind=case when c.kind='book' then 'book'
       when c.kind='practice' then 'practice' else 'course' end
   and d.verification_adapter='timed_activity_v1'
   and d.starter_module is null
  where c.skill_code='plumbing';
  if expected_count<>4 then
   raise exception using errcode='23514',
    message='Timed learning completion definitions are missing or inconsistent';
  end if;
 end if;
end $$;
