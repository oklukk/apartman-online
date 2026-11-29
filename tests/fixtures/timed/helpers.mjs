import {readFile}from'node:fs/promises';
import {bootstrap,join}from'../trusted-learning/database.mjs';
export const migrationFile='supabase/migrations/20261128232432_simple_timed_learning_prototype.sql';
export async function apply(db,sql){await db.query('begin');try{await db.query(sql);await db.query('commit');}catch(e){await db.query('rollback');throw e;}}
export async function initialize(db,{realAuth=false}={}){
 const old=await bootstrap(db,{realAuth});await apply(db,old);
 return readFile(migrationFile,'utf8');
}
export async function activate(db){
 if((await db.query('select mode from private.learning_service_runtime')).rows[0].mode!=='disabled')await db.query('select private.learning_set_disposable(false)');
 await db.query('select private.timed_enable_disposable(true)');
 // Owner-only virtual clock confined to this disposable DB, never GUC/client time.
 await db.query(`create table private.timed_test_clock(singleton boolean primary key,t timestamptz not null);alter table private.timed_test_clock enable row level security;revoke all on private.timed_test_clock from public,anon,authenticated,service_role;
 insert into private.timed_test_clock values(true,'2026-11-30T06:00:00Z');
 create or replace function private.timed_now()returns timestamptz language sql volatile security invoker set search_path=''as $$select t from private.timed_test_clock where singleton$$;`);
}
export async function advance(db,hours){await db.query("update private.timed_test_clock set t=t+make_interval(secs=>$1)",[hours*3600]);}
export async function setClock(db,t){await db.query('update private.timed_test_clock set t=$1',[t]);}
export async function player(db,name,budget=2000){
 const user=crypto.randomUUID(),session=crypto.randomUUID();
 await db.query('insert into auth.users(id,raw_user_meta_data,email_confirmed_at)values($1,$2,now())',[user,{username:name}]);
 await db.query('insert into auth.sessions(id,user_id)values($1,$2)',[session,user]);
 const actor=await join(db,user);
 if(budget!==300)await db.query("select private.wallet_post($1,$2,'admin_adjustment',$3,'Disposable prototype budget, not production starting OP')",[user,budget-300,crypto.randomUUID()]);
 return{user,session,actor};
}
export const exp=()=>Math.floor(Date.now()/1000)+3600;
export async function view(db,p,target=null){return(await db.query('select private.timed_snapshot($1,$2,$3,$4) result',[p.user,p.session,exp(),target])).rows[0].result;}
export async function command(db,p,operation,kind=null,request=crypto.randomUUID()){
 return(await db.query('select private.timed_command($1,$2,$3,$4,$5,$6) result',[p.user,p.session,exp(),operation,request,kind])).rows[0].result;
}
