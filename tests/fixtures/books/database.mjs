// Existing disposable PostgreSQL infrastructure; no hosted config or identity.
import {readFile,readdir} from 'node:fs/promises';
import {initialize,apply,exp} from '../timed/helpers.mjs';
export const rootUrl='postgresql://postgres:local-test-only@127.0.0.1:55432/';
export const dbName='apartman_a22d_learning'; // Existing timed runtime test allowlist.
export async function install(db,{through=22,missingDefinitions=false}={}){
 await apply(db,await initialize(db)); // Existing17 + timed18.
 const files=(await readdir('supabase/migrations')).filter(x=>x.endsWith('.sql')).sort();
 if(!files[21]?.endsWith('_character_apartment_inventory.sql'))throw Error('Review the historical22 migration window');
 for(const file of files.slice(18,20))await apply(db,await readFile('supabase/migrations/'+file,'utf8'));
 await db.query(`update private.timed_runtime set enabled=true;
 create table private.book_test_clock(singleton boolean primary key,t timestamptz not null);
 alter table private.book_test_clock enable row level security;
 revoke all on private.book_test_clock from public,anon,authenticated,service_role;
 insert into private.book_test_clock values(true,'2026-11-30T06:00:00Z');
 create or replace function private.timed_now()returns timestamptz language sql volatile security invoker set search_path=''as $$select t from private.book_test_clock where singleton$$;`);
 if(!missingDefinitions)for(const file of files.slice(20,through))await apply(db,await readFile('supabase/migrations/'+file,'utf8'));
 return files;
}
export async function rpc(db,p,name,args=[]){
 const allowed={timed_v1_snapshot:1,timed_v1_command:3,inventory_v1_snapshot:0,inventory_v1_move:3,inventory_v2_move:4};
 if(allowed[name]!==args.length)throw Error('Unknown test RPC signature');
 await db.query('begin');try{
  await db.query('set local role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[p.user,JSON.stringify({sub:p.user,role:'authenticated',session_id:p.session,exp:exp(),aal:'aal1'})]);
  const r=await db.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')result',args);
  await db.query('commit');return r.rows[0].result;
 }catch(e){await db.query('rollback');throw e;}
}
export const state=(db,p)=>rpc(db,p,'timed_v1_snapshot',[null]);
export const inventory=(db,p)=>rpc(db,p,'inventory_v1_snapshot');
export const action=(db,p,operation,kind=null,request=crypto.randomUUID())=>rpc(db,p,'timed_v1_command',[operation,request,kind]);
export async function advance(db,hours){await db.query("update private.book_test_clock set t=t+make_interval(secs=>$1)",[hours*3600]);}
