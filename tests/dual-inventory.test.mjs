import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read=p=>readFileSync(p,'utf8');

test('two separate inventories have a durable item table and an audit of transfers',()=>{
 const sql=read('supabase/migrations/20261129210000_character_apartment_inventory.sql');
 assert.match(sql,/create table private\.inventory_items/i);
 assert.match(sql,/create table private\.inventory_moves/i);
 assert.match(sql,/unique index inventory_one_plumbing_book/i);
 assert.match(sql,/private\.timed_library l where l\.skill_code='plumbing'/i);
 assert.match(sql,/inventory_book_purchased after insert on private\.timed_library/i);
 assert.match(sql,/used_slots\+item_units>10/i);
 assert.match(sql,/location in\('carried','home'\)/i);
 assert.match(sql,/private\.inventory_actor\(\)/);
 assert.match(sql,/private\.timed_context\(u,sid,exp\)/);
 assert.match(sql,/private\.timed_finalize\(a\)/);
 assert.match(sql,/security invoker set search_path='' as/);
 assert.match(sql,/revoke all on private\.inventory_catalog,private\.inventory_items,private\.inventory_moves/);
 assert.doesNotMatch(sql,/grant (?:select|insert|update|delete) on private\.inventory_items/i);
});
test('inventory pages, shop and book ownership have separate navigation',()=>{
 const nav=read('src/navigation.ts');
 const app=read('src/App.tsx');
 const inventory=read('src/components/inventory/LiveInventory.tsx');
 const shop=read('src/components/timed/TimedSkills.tsx');
 assert.match(nav,/profile: \[\{key:'profil',label:'Profil'\},\{key:'envanter',label:'Karakter Envanteri'\}\]/);
 assert.match(nav,/key: 'envanter', label: 'Daire Envanteri'/);
 assert.match(app,/location="carried"/);
 assert.match(app,/location="home"/);
 assert.match(inventory,/rpc\('inventory_v1_move'/);
 assert.match(inventory,/rpc\('inventory_v1_snapshot'/);
 assert.match(inventory,/rpc\('timed_v1_command'/);
 assert.match(shop,/data\.book\.status==='reading'/);
 assert.match(shop,/Satın alındı/);
 assert.match(shop,/href="#\/profilim\/envanter"/);
});
