-- Extend existing inventory22; preserve item IDs/location/acquisition and all game
-- ledgers. Generated with CLI; ordered after the repository's local-time versions.
set local lock_timeout='5s';
select private.xp_lock_runtime();
lock table private.inventory_catalog,private.inventory_items,private.inventory_moves,private.timed_library in share row exclusive mode;

create table private.inventory_types(code text primary key check(code~'^[a-z][a-z0-9_]{1,39}$'),title_tr text not null check(length(btrim(title_tr))between 2 and 80));
insert into private.inventory_types values('book','Kitap'),('small_tool','Küçük araç'),('repair_kit','Tamir takımı'),('object','Eşya');
alter table private.inventory_catalog drop constraint inventory_catalog_category_check,drop constraint inventory_catalog_carry_units_check;
alter table private.inventory_catalog alter column carry_units type integer;
alter table private.inventory_catalog add constraint inventory_positive_units check(carry_units>0),
 add constraint inventory_type_fk foreign key(category)references private.inventory_types(code),
 add column skill_code text references private.skill_catalog(code);
update private.inventory_catalog set skill_code='plumbing'where code='book.plumbing.intro';
alter table private.inventory_catalog add constraint inventory_book_skill check((category='book')=(skill_code is not null)and(category='book')=(code like 'book.%'));
create unique index inventory_one_book_type_per_skill on private.inventory_catalog(skill_code)where category='book';
-- Catalog/configuration only; no owned tools, actors, houses, OP or XP are seeded.
insert into private.inventory_catalog(code,title_tr,category,carry_units)values('tool.small','Küçük araç','small_tool',2),('tool.repair_kit','Tamir takımı','repair_kit',3);
create table private.inventory_capacity_settings(kind text primary key check(kind in('carried','home')),capacity integer not null check(capacity>0));
insert into private.inventory_capacity_settings values('carried',10),('home',50);
create table private.inventory_containers(
 id uuid primary key default gen_random_uuid(),actor_id uuid not null references private.actors(id),
 kind text not null references private.inventory_capacity_settings(kind),apartment_id uuid unique references public.apartments(id),
 created_at timestamptz not null default clock_timestamp(),unique(actor_id,kind),unique(id,actor_id,kind),
 check((kind='home')=(apartment_id is not null))
);
alter table private.inventory_items add column container_id uuid,add column quantity integer not null default 1 check(quantity>0),add column last_move_request uuid;
alter table private.inventory_moves add column from_container uuid references private.inventory_containers(id),
 add column to_container uuid references private.inventory_containers(id),add column requested_quantity integer,
 add column quantity integer,add column unit_units integer,add column source_before integer,add column source_after integer,
 add column result_item uuid references private.inventory_items(id)deferrable initially deferred,
 add constraint inventory_move_detail check(
 (num_nonnulls(from_container,to_container,quantity,unit_units,source_before,source_after,result_item)=0 and requested_quantity is null)or
 (num_nonnulls(from_container,to_container,quantity,unit_units,source_before,source_after,result_item)=7 and from_container<>to_container
  and quantity>0 and unit_units>0 and source_before>=quantity and source_after=source_before-quantity
  and(requested_quantity is null or requested_quantity=quantity)));
alter table private.inventory_items add constraint inventory_move_reference foreign key(last_move_request)references private.inventory_moves(request_id)deferrable initially deferred;

-- All writes, including owner configuration statements, take the same existing
-- runtime lock BEFORE row locks. Capacity/weight changes cannot race transfers.
create function private.inventory_write_lock()returns trigger language plpgsql security invoker set search_path=''as $$
begin perform private.a2_owner_check();perform private.xp_lock_runtime();return null;end$$;
create function private.inventory_ensure_containers(a uuid)returns void language plpgsql security invoker set search_path=''as $$
declare apt uuid;
begin
 perform private.a2_owner_check();perform private.xp_lock_runtime();
 select m.apartment_id into apt from private.actors x join public.memberships m on m.user_id=x.profile_id where x.id=a and x.kind='player';
 if apt is null then raise exception using errcode='42501',message='Envanter için geçerli oyuncu ve daire üyeliği gerekli.';end if;
 if exists(select 1 from private.inventory_containers where actor_id=a and kind='home'and apartment_id<>apt)
  or exists(select 1 from private.inventory_containers where apartment_id=apt and actor_id<>a)then
  raise exception using errcode='23514',message='Daire envanteri üyelik değişikliği nedeniyle yetkili incelemesi gerektiriyor.';end if;
 insert into private.inventory_containers(actor_id,kind)values(a,'carried')on conflict(actor_id,kind)do nothing;
 insert into private.inventory_containers(actor_id,kind,apartment_id)values(a,'home',apt)on conflict(actor_id,kind)do nothing;
end$$;
create function private.inventory_assert_capacity()returns void language plpgsql security invoker set search_path=''as $$
begin
 if exists(select 1 from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code
  join private.inventory_containers b on b.id=i.container_id join private.inventory_capacity_settings s on s.kind=b.kind
  group by b.id,s.capacity having sum(c.carry_units::bigint*i.quantity)>s.capacity)then
  raise exception using errcode='23514',message='Envanter kapasitesi aşılamaz; işlem tamamen geri alındı.';end if;
end$$;
create function private.inventory_config_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();
 if TG_OP='DELETE'then raise exception using errcode='23514',message='Katalog ve kapasite kimlikleri silinemez.';end if;
 if TG_OP='UPDATE'then
  if TG_TABLE_NAME='inventory_catalog'then if(new.code,new.category,new.skill_code)is distinct from(old.code,old.category,old.skill_code)then raise exception using errcode='23514',message='Eşya türü ve yetenek ilişkisi değişmez.';end if;end if;
  if TG_TABLE_NAME='inventory_capacity_settings'then if new.kind<>old.kind then raise exception using errcode='23514',message='Envanter türü değişmez.';end if;end if;
  if TG_TABLE_NAME='inventory_types'then if new.code<>old.code then raise exception using errcode='23514',message='Tür kodu değişmez.';end if;end if;
 end if;return new;
end$$;
create function private.inventory_capacity_after()returns trigger language plpgsql security invoker set search_path=''as $$
begin perform private.inventory_assert_capacity();return null;end$$;

-- Fail closed on ambiguous/orphaned legacy data. Never invent ownership/OP/XP.
do $$begin
 if exists(select 1 from private.timed_library l left join private.actors a on a.id=l.actor_id
  left join public.wallet_transactions w on w.id=l.wallet_transaction
  where a.kind is distinct from 'player'or w.user_id is distinct from a.profile_id or w.kind is distinct from 'learning'or w.amount is distinct from -30
   or w.period_key is distinct from 'timed-book:'||a.id::text||':'||l.skill_code)then
   raise exception using errcode='23514',message='Eski kitap satın alma kanıtı tutarsız; manuel inceleme gerekli.';end if;
 if exists(select 1 from private.inventory_items i left join private.timed_library l on l.actor_id=i.actor_id and l.skill_code='plumbing'
  where i.item_code='book.plumbing.intro'and l.actor_id is null)then raise exception using errcode='23514',message='Sahipliği doğrulanamayan eski kitap var; geçiş için manuel inceleme gerekli.';end if;
end$$;
drop trigger inventory_item_write on private.inventory_items;
do $$declare a uuid;begin
 for a in select actor_id from private.inventory_items union select actor_id from private.timed_library loop perform private.inventory_ensure_containers(a);end loop;
end$$;
update private.inventory_items i set container_id=b.id from private.inventory_containers b where b.actor_id=i.actor_id and b.kind=i.location;
alter table private.inventory_items alter column container_id set not null;
alter table private.inventory_items add constraint inventory_owner_container foreign key(container_id,actor_id,location)references private.inventory_containers(id,actor_id,kind);
drop index private.inventory_one_plumbing_book;
create unique index inventory_one_book_per_actor on private.inventory_items(actor_id,item_code)where item_code like 'book.%';

create or replace function private.inventory_item_guard()returns trigger language plpgsql security invoker set search_path=''as $$
declare c private.inventory_catalog;m private.inventory_moves;used numeric;cap integer;
begin
 perform private.a2_owner_check();perform private.xp_lock_runtime();
 if TG_OP='DELETE'then raise exception using errcode='23514',message='Eşyalar silinemez.';end if;
 select * into strict c from private.inventory_catalog where code=new.item_code for share;
 if not exists(select 1 from private.inventory_containers b join private.actors a on a.id=b.actor_id
  join public.memberships mem on mem.user_id=a.profile_id
  where b.id=new.container_id and b.actor_id=new.actor_id and b.kind=new.location and a.kind='player'
   and(b.kind='carried'or b.apartment_id=mem.apartment_id))then raise exception using errcode='42501',message='Envanter ve daire sahipliği doğrulanamadı.';end if;
 if c.category='book'and(new.quantity<>1 or not exists(select 1 from private.timed_library l join private.actors a on a.id=l.actor_id
  join public.wallet_transactions w on w.id=l.wallet_transaction and w.user_id=a.profile_id
  where l.actor_id=new.actor_id and l.skill_code=c.skill_code and w.kind='learning'and w.amount=-30
   and w.period_key='timed-book:'||a.id::text||':'||l.skill_code))then raise exception using errcode='23514',message='Kitap için doğrulanmış tekil satın alma gerekli.';end if;
 if TG_OP='UPDATE'then
  if(new.id,new.actor_id,new.item_code,new.acquired_at)is distinct from(old.id,old.actor_id,old.item_code,old.acquired_at)
   or new.last_move_request is null or new.last_move_request is not distinct from old.last_move_request then raise exception using errcode='23514',message='Eşya sahibi/kimliği değişmez; aktarım kaydı gerekli.';end if;
  if c.category='book'and exists(select 1 from private.timed_activities where actor_id=old.actor_id and kind='book'and skill_code=c.skill_code and not finished)then
   raise exception using errcode='23514',message='Aktif okunan kitap taşınamaz; önce okuma tamamlanmalı.';end if;
 end if;
 if new.last_move_request is not null then
  select * into strict m from private.inventory_moves where request_id=new.last_move_request;
  if m.actor_id<>new.actor_id or m.result_item is null then raise exception using errcode='23514',message='Aktarım kaydı aynı sahibine ait olmalı.';end if;
  if TG_OP='UPDATE'then
   if old.id<>m.item_id or old.container_id<>m.from_container or old.quantity<>m.source_before
    or(new.quantity,new.container_id)is distinct from(case when m.source_after=0 then old.quantity else m.source_after end,
     case when m.source_after=0 then m.to_container else m.from_container end)then raise exception using errcode='23514',message='Aktarım miktarı ve kaynak eşleşmiyor.';end if;
  elsif new.id<>m.result_item or new.id=m.item_id or new.container_id<>m.to_container or new.quantity<>m.quantity
   or new.item_code is distinct from(select item_code from private.inventory_items where id=m.item_id)
   or new.acquired_at is distinct from(select acquired_at from private.inventory_items where id=m.item_id)then
   raise exception using errcode='23514',message='Kısmi aktarım sonucu eşleşmiyor.';end if;
 end if;
 select s.capacity into strict cap from private.inventory_capacity_settings s where s.kind=new.location;
 select coalesce(sum(cat.carry_units::bigint*i.quantity),0)into used from private.inventory_items i join private.inventory_catalog cat on cat.code=i.item_code
  where i.container_id=new.container_id and i.id<>new.id;
 if used+c.carry_units::bigint*new.quantity>cap then raise exception using errcode='23514',message='Hedef envanter kapasitesi yetersiz.';end if;
 return new;
end$$;
create trigger inventory_item_write before insert or update or delete on private.inventory_items for each row execute function private.inventory_item_guard();

create or replace function private.inventory_book_purchase()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();perform private.inventory_ensure_containers(new.actor_id);
 insert into private.inventory_items(actor_id,item_code,container_id,location,acquired_at)
 select new.actor_id,c.code,b.id,'carried',new.purchased_at from private.inventory_catalog c join private.inventory_containers b on b.actor_id=new.actor_id and b.kind='carried'
 where c.category='book'and c.skill_code=new.skill_code;
 if not found then raise exception using errcode='23514',message='Satın alınan kitabın eşya kataloğu eksik.';end if;return null;
end$$;
create function private.inventory_reconcile_books()returns integer language plpgsql security invoker set search_path=''as $$
declare l private.timed_library;n integer:=0;
begin
 perform private.a2_owner_check();perform private.xp_lock_runtime();
 for l in select * from private.timed_library loop
  if not exists(select 1 from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code where i.actor_id=l.actor_id and c.skill_code=l.skill_code and c.category='book')then
   perform private.inventory_ensure_containers(l.actor_id);
   insert into private.inventory_items(actor_id,item_code,container_id,location,acquired_at)
   select l.actor_id,c.code,b.id,'carried',l.purchased_at from private.inventory_catalog c join private.inventory_containers b on b.actor_id=l.actor_id and b.kind='carried'
   where c.category='book'and c.skill_code=l.skill_code;
   if not found then raise exception using errcode='23514',message='Doğrulanabilir kitap kataloğu eksik.';end if;n:=n+1;
  end if;
 end loop;return n;
end$$;
select private.inventory_reconcile_books();
select private.inventory_assert_capacity();

-- A direct reading RPC must still have its physical owned book and current
-- apartment access; a purchase license alone is not an inventory bypass.
create function private.inventory_read_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();
 if new.kind='book'then
  perform private.inventory_ensure_containers(new.actor_id);
  if not exists(select 1 from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code where i.actor_id=new.actor_id and c.category='book'and c.skill_code=new.skill_code and i.quantity=1)then
   raise exception using errcode='23514',message='Okumak için sahip olduğun kitap envanterde bulunmalı.';end if;
 end if;return new;
end$$;
create trigger inventory_read_owned before insert on private.timed_activities for each row execute function private.inventory_read_guard();

create function private.inventory_move_guard()returns trigger language plpgsql security invoker set search_path=''as $$
declare src private.inventory_items;cfg private.inventory_catalog;dest private.inventory_containers;used numeric;cap integer;
begin
 perform private.a2_owner_check();perform private.xp_lock_runtime();
 select * into strict src from private.inventory_items where id=new.item_id for update;
 if src.actor_id<>new.actor_id then raise exception using errcode='42501',message='Eşya sahibi doğrulanamadı.';end if;
 select * into strict cfg from private.inventory_catalog where code=src.item_code;
 if cfg.category='book'and exists(select 1 from private.timed_activities where actor_id=src.actor_id and kind='book'and skill_code=cfg.skill_code and not finished)then
  raise exception using errcode='23514',message='Aktif okunan kitap taşınamaz; önce okuma tamamlanmalı.';end if;
 select * into strict dest from private.inventory_containers where actor_id=new.actor_id and kind=new.destination;
 if dest.id=src.container_id then raise exception using errcode='23514',message='Eşya zaten hedef envanterde.';end if;
 new.quantity:=coalesce(new.requested_quantity,src.quantity);
 if new.quantity<=0 or new.quantity>src.quantity then raise exception using errcode='22023',message='Geçerli bir eşya adedi gerekli.';end if;
 select capacity into strict cap from private.inventory_capacity_settings where kind=dest.kind;
 select coalesce(sum(c.carry_units::bigint*i.quantity),0)into used from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code where i.container_id=dest.id;
 if used+cfg.carry_units::bigint*new.quantity>cap then raise exception using errcode='23514',message='Hedef envanter kapasitesi yetersiz.';end if;
 new.from_container:=src.container_id;new.to_container:=dest.id;new.unit_units:=cfg.carry_units;new.source_before:=src.quantity;new.source_after:=src.quantity-new.quantity;
 if new.source_after=0 then new.result_item:=src.id;
 elsif new.result_item is null or exists(select 1 from private.inventory_items where id=new.result_item)then raise exception using errcode='23514',message='Kısmi aktarım için yeni sonuç kimliği gerekli.';end if;
 new.moved_at:=clock_timestamp();return new;
end$$;
create trigger inventory_move_insert before insert on private.inventory_moves for each row execute function private.inventory_move_guard();
create function private.inventory_move_complete()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 if not exists(select 1 from private.inventory_items target where target.id=new.result_item and target.actor_id=new.actor_id and target.container_id=new.to_container
  and target.last_move_request=new.request_id and target.quantity=new.quantity)
  or(new.source_after>0 and not exists(select 1 from private.inventory_items src where src.id=new.item_id and src.container_id=new.from_container and src.quantity=new.source_after and src.last_move_request=new.request_id))then
   raise exception using errcode='23514',message='Aktarım defteri ve eşya adetleri atomik olarak tamamlanmalı.';end if;return null;
end$$;
create constraint trigger inventory_move_atomic after insert on private.inventory_moves deferrable initially deferred for each row execute function private.inventory_move_complete();

create function private.inventory_transfer(request uuid,target_item uuid,destination text,amount integer)returns jsonb language plpgsql volatile security invoker set search_path=''as $$
declare a uuid;prior private.inventory_moves;src private.inventory_items;mv private.inventory_moves;
begin
 a:=private.inventory_actor();perform private.inventory_ensure_containers(a);
 if request is null or target_item is null or destination is null or destination not in('carried','home')or(amount is not null and amount<=0)then raise exception using errcode='22023',message='Geçerli eşya, hedef ve adet gerekli.';end if;
 perform private.timed_finalize(a);
 select * into prior from private.inventory_moves where request_id=request;
 if found then
  if prior.actor_id<>a or prior.item_id<>target_item or prior.destination<>destination or prior.requested_quantity is distinct from amount then raise exception using errcode='23514',message='Bu işlem kimliği başka bir aktarım için kullanılmış.';end if;
  return private.inventory_state(a);
 end if;
 select * into src from private.inventory_items where id=target_item and actor_id=a for update;
 if not found then raise exception using errcode='42501',message='Eşya bu karaktere ait değil.';end if;
 insert into private.inventory_moves(request_id,actor_id,item_id,destination,requested_quantity,result_item)
 values(request,a,target_item,destination,amount,gen_random_uuid())returning * into mv;
 if mv.source_after=0 then
  update private.inventory_items set container_id=mv.to_container,location=destination,last_move_request=request where id=src.id;
 else
  update private.inventory_items set quantity=mv.source_after,last_move_request=request where id=src.id;
  insert into private.inventory_items(id,actor_id,item_code,container_id,location,quantity,acquired_at,last_move_request)
  values(mv.result_item,a,src.item_code,mv.to_container,destination,mv.quantity,src.acquired_at,request);
 end if;
 set constraints private.inventory_move_atomic immediate;
 set constraints private.inventory_move_atomic deferred;
 perform private.inventory_actor();return private.inventory_state(a);
end$$;
create or replace function private.inventory_v1_move(move_request uuid,item_id uuid,to_location text)returns jsonb language sql volatile security definer set search_path=''as $$select private.inventory_transfer(move_request,item_id,to_location,null)$$;
create function private.inventory_v2_move(request_id uuid,item_id uuid,to_location text,quantity integer)returns jsonb language sql volatile security definer set search_path=''as $$select private.inventory_transfer(request_id,item_id,to_location,quantity)$$;
create function public.inventory_v2_move(request_id uuid,item_id uuid,to_location text,quantity integer)returns jsonb language sql volatile security invoker set search_path=''as $$select private.inventory_v2_move(request_id,item_id,to_location,quantity)$$;

create or replace function private.inventory_state(a uuid)returns jsonb language plpgsql volatile security invoker set search_path=''as $$
declare own jsonb;items jsonb;caps jsonb;
begin
 own:=private.timed_own_state(a);
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'code',i.item_code,'title',c.title_tr,'category',c.category,'typeTitle',t.title_tr,
 'units',c.carry_units,'quantity',i.quantity,'totalUnits',c.carry_units::bigint*i.quantity,'location',i.location,
 'readCount',case when c.category='book'then private.timed_book_reads(a,c.skill_code)else null end,'maxReads',case when c.category='book'then 3 else null end,
 'canRead',c.code='book.plumbing.intro'and private.timed_book_reads(a,c.skill_code)<3 and(select level from private.actor_skills where actor_id=a and skill=c.skill_code)<3,
 'reading',c.category='book'and exists(select 1 from private.timed_activities where actor_id=a and skill_code=c.skill_code and kind='book'and not finished),
 'acquiredAt',i.acquired_at)order by i.acquired_at,i.id),'[]')into items
 from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code join private.inventory_types t on t.code=c.category where i.actor_id=a;
 select jsonb_object_agg(s.kind,jsonb_build_object('used',(select coalesce(sum(c.carry_units::bigint*i.quantity),0)from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code where i.actor_id=a and i.location=s.kind),'max',s.capacity))into caps from private.inventory_capacity_settings s;
 return jsonb_build_object('version',2,'serverNow',own->'serverNow','character',coalesce((select jsonb_agg(x)from jsonb_array_elements(items)x where x->>'location'='carried'),'[]'),
 'home',coalesce((select jsonb_agg(x)from jsonb_array_elements(items)x where x->>'location'='home'),'[]'),'capacities',caps,'capacity',caps->'carried','active',own->'active');
end$$;
create or replace function private.inventory_v1_snapshot()returns jsonb language plpgsql volatile security definer set search_path=''as $$
declare a uuid;
begin
 a:=private.inventory_actor();perform private.inventory_ensure_containers(a);perform private.timed_finalize(a);perform private.inventory_actor();return private.inventory_state(a);
end$$;

create function private.inventory_container_guard()returns trigger language plpgsql security invoker set search_path=''as $$
begin
 perform private.a2_owner_check();
 if not exists(select 1 from private.actors a join public.memberships m on m.user_id=a.profile_id where a.id=new.actor_id and a.kind='player'and(new.kind='carried'or new.apartment_id=m.apartment_id))then raise exception using errcode='42501',message='Daire ve karakter envanteri aynı yetkili sakine ait olmalı.';end if;return new;
end$$;
create trigger inventory_container_insert before insert on private.inventory_containers for each row execute function private.inventory_container_guard();
create trigger inventory_container_fixed before update or delete on private.inventory_containers for each row execute function private.a2_immutable_guard();
create trigger inventory_moves_fixed before update or delete on private.inventory_moves for each row execute function private.a2_immutable_guard();

-- Reconciliation may queue deferred FK checks; flush before table DDL.
set constraints all immediate;
do $$declare t text;f regprocedure;begin
 foreach t in array array['inventory_types','inventory_catalog','inventory_capacity_settings','inventory_containers','inventory_items','inventory_moves']loop
  execute format('alter table private.%I enable row level security',t);
  execute format('revoke all on private.%I from public,anon,authenticated,service_role,apartman_timed_learner',t);
  execute format('create trigger inventory_write_serial before insert or update or delete on private.%I for each statement execute function private.inventory_write_lock()',t);
  execute format('create trigger inventory_no_truncate before truncate on private.%I for each statement execute function private.a2_immutable_guard()',t);
 end loop;
 foreach t in array array['inventory_catalog','inventory_capacity_settings','inventory_types']loop
  execute format('create trigger inventory_config_identity before update or delete on private.%I for each row execute function private.inventory_config_guard()',t);
  execute format('create trigger inventory_capacity_valid after update on private.%I for each statement execute function private.inventory_capacity_after()',t);
 end loop;
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private'and p.proname like 'inventory_%'loop execute format('revoke all on function %s from public,anon,authenticated,service_role,apartman_timed_learner',f);end loop;
end$$;
grant execute on function private.inventory_v1_snapshot(),private.inventory_v1_move(uuid,uuid,text),private.inventory_v2_move(uuid,uuid,text,integer)to authenticated;
revoke all on function public.inventory_v2_move(uuid,uuid,text,integer)from public,anon,authenticated,service_role;
grant execute on function public.inventory_v2_move(uuid,uuid,text,integer)to authenticated;
set constraints all deferred;

-- Add only derived location/status/capacity to the existing bookstore projection.
create or replace function private.timed_own_state(a uuid)returns jsonb language plpgsql volatile security invoker set search_path=''as $$
declare s private.actor_skills;lib private.timed_library;t private.timed_activities;u uuid;cfg jsonb;reads integer;
begin
 select * into strict s from private.actor_skills where actor_id=a and skill='plumbing';select profile_id into strict u from private.actors where id=a;
 select * into lib from private.timed_library where actor_id=a and skill_code='plumbing';select * into t from private.timed_activities where actor_id=a and not finished;reads:=private.timed_book_reads(a,'plumbing');
 select jsonb_agg(jsonb_build_object('kind',c.kind,'title',c.title_tr,'provider',c.provider_tr,'hours',c.hours,'baseXp',c.base_xp,'cost',c.cost,'minLevel',c.min_level,'maxLevel',c.max_level,
 'todayCompletions',(select count(*)from private.xp_award_receipts r join private.timed_activities x on x.id=r.verification_ref where x.actor_id=a and x.kind=c.kind and r.earned_on=(private.timed_now()at time zone 'Europe/Istanbul')::date),
 'available',s.level between c.min_level and c.max_level and(t.id is null)and(c.kind<>'book'or(lib.actor_id is not null and reads<3))))into cfg from private.timed_activity_catalog c where c.skill_code='plumbing';
 return jsonb_build_object('serverNow',private.timed_now(),'profileId',u,'username',(select username from public.profiles where id=u),'walletBalance',(select balance from public.wallets where user_id=u),
 'skill',jsonb_build_object('code','plumbing','name','Tesisatçılık','level',s.level,'xp',s.xp,'learned',s.xp>0,'nextXp',case when s.level<10 then(array[20,60,140,260,440,700,1080,1640,2440,3540])[s.level+1]else null end),
 'book',jsonb_build_object('owned',lib.actor_id is not null,'title','Tesisatçılığa Giriş','price',30,'readCount',reads,'closed',reads>=3 or s.level>=3,
 'location',(select location from private.inventory_items where actor_id=a and item_code='book.plumbing.intro'),
 'status',case when lib.actor_id is null then 'not_owned'when t.kind='book'then 'reading'when reads>=3 then 'read'else 'owned'end,
 'purchaseAvailable',(select coalesce(sum(c.carry_units::bigint*i.quantity),0)from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code where i.actor_id=a and i.location='carried')+(select carry_units from private.inventory_catalog where code='book.plumbing.intro')<=(select capacity from private.inventory_capacity_settings where kind='carried')),
 'activities',coalesce(cfg,'[]'),'active',case when t.id is not null then jsonb_build_object('id',t.id,'kind',t.kind,'title',(select title_tr from private.timed_activity_catalog where skill_code=t.skill_code and kind=t.kind),'startedAt',t.started_at,'dueAt',t.due_at)else null end,
 'journal',coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'text',text_tr,'occurredAt',occurred_at)order by occurred_at desc,id)from(select * from private.character_journal where actor_id=a order by occurred_at desc,id limit 50)j),'[]'));
end$$;
