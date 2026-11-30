import test from'node:test';import assert from'node:assert/strict';import{readFileSync,readdirSync}from'node:fs';import{createHash}from'node:crypto';
const read=p=>readFileSync(p,'utf8');
test('inventory migration preserves every previous migration byte-for-byte',()=>{
 const original=JSON.parse(read('tests/fixtures/books/migration-prefix.json'));
 const names=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort();
 assert.deepEqual(names.slice(0,22),Object.keys(original));
 for(const[name,hash]of Object.entries(original))assert.equal(createHash('sha256').update(readFileSync('supabase/migrations/'+name)).digest('hex'),hash,name);
 assert.equal(names[22],'20261129214827_inventory_capacity_integrity.sql');
});
test('inventory public adapter accepts only server-checked movement inputs',()=>{
 const sql=read('supabase/migrations/20261129214827_inventory_capacity_integrity.sql');
 assert.match(sql,/public.inventory_v2_move\(request_id uuid,item_id uuid,to_location text,quantity integer\)/);
 assert.match(sql,/security invoker set search_path=''/);
 assert.match(sql,/revoke all on private\.%I from public,anon,authenticated,service_role/);
 assert.doesNotMatch(sql,/grant (?:insert|update|delete|all) on (?:table )?private\./i);
});
test('inventory preview has no hosted client or new deployment step',()=>{
 const server=read('tools/serve-inventory-preview.mjs');assert.match(server,/host:'127.0.0.1'/);assert.match(server,/create database/);
 assert.doesNotMatch(server,/SUPABASE_SERVICE|SUPABASE_URL|dotenv|\.env\.local/);
 assert.match(read('tools/check-inventory-preview.py'),/assert_image_content/);
});
