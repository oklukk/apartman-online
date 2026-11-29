-- Character + apartment inventories. The existing timed_library stays canonical
-- for book ownership; the inventory holds a physical item and its location only.
-- No XP, salary, existing purchase, journal or economy balance is rewritten.
set local lock_timeout='5s';

create table private.inventory_catalog (
 code text primary key check(code ~ '^[a-z][a-z0-9_.]{2,119}$'),
 title_tr text not null check(length(title_tr) between 2 and 120),
 category text not null check(category in('book','object')),
 carry_units smallint not null check(carry_units between 1 and 10)
);
insert into private.inventory_catalog(code,title_tr,category,carry_units)
values('book.plumbing.intro','Tesisatçılığa Giriş','book',1);

create table private.inventory_items (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null references private.actors(id),
 item_code text not null references private.inventory_catalog(code),
 location text not null check(location in('carried','home')),
 acquired_at timestamptz not null default clock_timestamp()
);
create unique index inventory_one_plumbing_book
 on private.inventory_items(actor_id,item_code) where item_code='book.plumbing.intro';
create index inventory_actor_location
 on private.inventory_items(actor_id,location,acquired_at);
create table private.inventory_moves (
 request_id uuid primary key,
 actor_id uuid not null references private.actors(id),
 item_id uuid not null references private.inventory_items(id),
 destination text not null check(destination in('carried','home')),
 moved_at timestamptz not null default clock_timestamp()
);
create index inventory_moves_actor on private.inventory_moves(actor_id,moved_at desc);
alter table private.inventory_catalog enable row level security;
alter table private.inventory_items enable row level security;
alter table private.inventory_moves enable row level security;
revoke all on private.inventory_catalog,private.inventory_items,private.inventory_moves from public,anon,authenticated,service_role;

create function private.inventory_item_guard() returns trigger language plpgsql security invoker set search_path='' as $$
declare used_slots integer;item_units integer;exclude_id uuid;
begin
 perform private.a2_owner_check();
 if TG_OP='DELETE' then raise exception using errcode='42501',message='Eşyalar silinemez';end if;
 if TG_OP='UPDATE' then
  if (to_jsonb(new)-'location')<>(to_jsonb(old)-'location') then
   raise exception using errcode='42501',message='Eşyanın kimliği ve sahibi değiştirilemez';
  end if;
  exclude_id:=old.id;
 else
  if new.item_code<>'book.plumbing.intro'
   or not exists(select 1 from private.timed_library l
      where l.actor_id=new.actor_id and l.skill_code='plumbing') then
   raise exception using errcode='23514',message='İlk sürümde yalnızca satın alınmış kitap envantere eklenebilir';
  end if;
 end if;
 perform 1 from private.actors where id=new.actor_id and kind='player' for update;
 if not found then raise exception using errcode='42501',message='Gerçek oyuncu envanteri gerekli';end if;
 if new.location='carried' then
  select carry_units into strict item_units from private.inventory_catalog where code=new.item_code;
  select coalesce(sum(c.carry_units),0)::integer into used_slots
  from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code
  where i.actor_id=new.actor_id and i.location='carried'
    and (exclude_id is null or i.id<>exclude_id);
  if used_slots+item_units>10 then raise exception using errcode='23514',message='Karakter envanteri dolu (10/10)';end if;
 end if;
 return new;
end$$;
create trigger inventory_item_write before insert or update or delete on private.inventory_items
 for each row execute function private.inventory_item_guard();

-- Inventory row is created atomically with the original paid book record.
create function private.inventory_book_purchase() returns trigger language plpgsql security invoker set search_path='' as $$
declare used_slots integer;
begin
 perform private.a2_owner_check();
 select coalesce(sum(c.carry_units),0)::integer into used_slots
 from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code
 where i.actor_id=new.actor_id and i.location='carried';
 insert into private.inventory_items(actor_id,item_code,location)
 values(new.actor_id,'book.plumbing.intro',case when used_slots<10 then 'carried' else 'home' end);
 return null;
end$$;
create trigger inventory_book_purchased after insert on private.timed_library
 for each row execute function private.inventory_book_purchase();

-- One-time backfill for books already purchased; ownership remains in timed_library.
insert into private.inventory_items(actor_id,item_code,location,acquired_at)
select l.actor_id,'book.plumbing.intro','carried',l.purchased_at
from private.timed_library l where l.skill_code='plumbing'
on conflict do nothing;

create function private.inventory_state(a uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare carried jsonb;home_items jsonb;used_slots integer;own jsonb;
begin
 own:=private.timed_own_state(a);
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',i.id,'code',i.item_code,'title',c.title_tr,'category',c.category,
   'units',c.carry_units,'readCount',(own->'book'->>'readCount')::integer,
   'maxReads',3,'canRead',not ((own->'book'->>'closed')::boolean),
   'acquiredAt',i.acquired_at
 ) order by i.acquired_at,i.id)filter(where i.location='carried'),'[]'::jsonb),
 coalesce(jsonb_agg(jsonb_build_object(
   'id',i.id,'code',i.item_code,'title',c.title_tr,'category',c.category,
   'units',c.carry_units,'readCount',(own->'book'->>'readCount')::integer,
   'maxReads',3,'canRead',not ((own->'book'->>'closed')::boolean),
   'acquiredAt',i.acquired_at
 ) order by i.acquired_at,i.id)filter(where i.location='home'),'[]'::jsonb),
 coalesce(sum(c.carry_units)filter(where i.location='carried'),0)::integer
 into carried,home_items,used_slots
 from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code
 where i.actor_id=a;
 return jsonb_build_object(
  'character',carried,'home',home_items,
  'capacity',jsonb_build_object('used',used_slots,'max',10),
  'active',own->'active'
 );
end$$;

-- Trusted boundary: client cannot supply subject, actor, wallet or skill XP.
create function private.inventory_actor() returns uuid language plpgsql volatile
security definer set search_path='' as $$
declare u uuid;jwt jsonb;sid uuid;exp bigint;
begin
 u:=auth.uid();jwt:=auth.jwt();
 if u is null or jwt->>'role' is distinct from 'authenticated'
  or nullif(jwt->>'session_id','') is null or nullif(jwt->>'exp','') is null then
  raise exception using errcode='42501',message='Geçerli oturum gerekli';
 end if;
 sid:=(jwt->>'session_id')::uuid; exp:=(jwt->>'exp')::bigint;
 perform private.ensure_player_actor(u);
 return private.timed_context(u,sid,exp);
end$$;

create function private.inventory_v1_snapshot() returns jsonb language plpgsql volatile
security definer set search_path='' as $$
declare a uuid;
begin
 a:=private.inventory_actor();
 perform private.timed_finalize(a);
 return private.inventory_state(a);
end$$;
create function private.inventory_v1_move(request_id uuid,item_id uuid,to_location text)
 returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a uuid;old_row private.inventory_items;prior private.inventory_moves;
begin
 a:=private.inventory_actor();
 if request_id is null or item_id is null or to_location not in('carried','home')
    or to_location is null then
   raise exception using errcode='22023',message='Geçerli eşya ve hedef envanter gerekli';
 end if;
 select * into prior from private.inventory_moves where inventory_moves.request_id=inventory_v1_move.request_id;
 if found then
  if prior.actor_id<>a or prior.item_id<>item_id or prior.destination<>to_location then
   raise exception using errcode='23514',message='Bu işlem kimliği başka işlem için kullanılmış';
  end if;
  return private.inventory_state(a);
 end if;
 select * into old_row from private.inventory_items
 where id=item_id and actor_id=a for update;
 if not found then raise exception using errcode='42501',message='Eşya bu karaktere ait değil';end if;
 if old_row.location<>to_location then
  update private.inventory_items set location=to_location where id=old_row.id and actor_id=a;
 end if;
 insert into private.inventory_moves(request_id,actor_id,item_id,destination)
 values(request_id,a,item_id,to_location);
 return private.inventory_state(a);
end$$;

create function public.inventory_v1_snapshot() returns jsonb language sql volatile
security invoker set search_path='' as $$ select private.inventory_v1_snapshot() $$;
create function public.inventory_v1_move(request_id uuid,item_id uuid,to_location text)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select private.inventory_v1_move(request_id,item_id,to_location)
$$;

revoke all on function private.inventory_actor(),
 private.inventory_v1_snapshot(),private.inventory_v1_move(uuid,uuid,text),
 private.inventory_state(uuid),private.inventory_item_guard(),
 private.inventory_book_purchase() from public,anon,authenticated,service_role;
grant execute on function private.inventory_v1_snapshot(),
 private.inventory_v1_move(uuid,uuid,text) to authenticated;
revoke all on function public.inventory_v1_snapshot(),
 public.inventory_v1_move(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.inventory_v1_snapshot(),
 public.inventory_v1_move(uuid,uuid,text) to authenticated;
