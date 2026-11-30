-- READ ONLY. Target to verify manually: rmoytuncahutqurttknt.
-- PRE-migration23 only: legacy22 inventory rows each represent one unit.
-- Do not use these implied quantities to audit the post23 quantity model.
begin transaction read only; set local statement_timeout='10s';
with loads as(select i.actor_id,i.location,sum(c.carry_units::bigint)used from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code group by i.actor_id,i.location)
select transaction_timestamp()inspected_at,
(select count(*)from loads where used>case location when 'carried'then 10 else 50 end)over_capacity,
(select count(*)from private.timed_library l left join private.actors a on a.id=l.actor_id left join public.wallet_transactions w on w.id=l.wallet_transaction where a.kind is distinct from 'player'or w.user_id is distinct from a.profile_id or w.kind is distinct from 'learning'or w.amount is distinct from -30 or w.period_key is distinct from 'timed-book:'||a.id::text||':'||l.skill_code)bad_purchase_proof,
(select count(*)from private.timed_library l where not exists(select 1 from private.inventory_items i where i.actor_id=l.actor_id and i.item_code='book.plumbing.intro'))paid_book_missing_item,
(select count(*)from private.inventory_items i where i.item_code='book.plumbing.intro'and not exists(select 1 from private.timed_library l where l.actor_id=i.actor_id and l.skill_code='plumbing'))item_missing_paid_book,
(select count(*)from(select actor_id,item_code from private.inventory_items where item_code like 'book.%'group by actor_id,item_code having count(*)>1)x)duplicate_books,
(select count(*)from(select actor_id from private.inventory_items union select actor_id from private.timed_library)x left join private.actors a on a.id=x.actor_id left join public.memberships m on m.user_id=a.profile_id where a.kind is distinct from 'player'or m.user_id is null)inventory_missing_membership,
(select count(*)from private.inventory_items i join private.inventory_catalog c on c.code=i.item_code where c.carry_units<=0)invalid_weights,
(select count(*)from private.timed_activities t where t.kind='book'and not t.finished and not exists(select 1 from private.inventory_items i where i.actor_id=t.actor_id and i.item_code='book.plumbing.intro'))active_read_missing_item,
(select count(*)from public.profiles)profiles,(select count(*)from public.memberships)memberships,(select count(*)from private.timed_library)books,(select count(*)from private.inventory_items)items,
(select coalesce(max(used),0)from loads where location='carried')max_carried,(select coalesce(max(used),0)from loads where location='home')max_home,
to_regclass('private.inventory_capacity_settings')new_schema_already_exists;
commit;
