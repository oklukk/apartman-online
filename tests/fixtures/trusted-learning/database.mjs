import pg from 'pg';
import {readFile,readdir} from 'node:fs/promises';
export const dbName='apartman_a22d_learning';
export async function bootstrap(db,{realAuth=false}={}){
 for(const role of ['anon','authenticated','service_role'])await db.query(`do $$begin if not exists(select 1 from pg_roles where rolname='${role}')then create role ${role} nologin;end if;end $$;`);
 if(!realAuth)await db.query(`create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb,email_confirmed_at timestamptz,banned_until timestamptz,deleted_at timestamptz,is_anonymous boolean default false);
 create table auth.mfa_factors(user_id uuid references auth.users,status text);
 create table auth.sessions(id uuid primary key,user_id uuid references auth.users,not_after timestamptz);`);
 await db.query(`create schema if not exists extensions;
 create or replace function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create or replace function auth.jwt()returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 grant usage on schema auth to anon,authenticated;grant execute on function auth.uid(),auth.jwt()to anon,authenticated;
 create publication supabase_realtime;
 create schema cron;create table cron.job(id bigint generated always as identity,jobname text unique,schedule text,command text);
 create function cron.schedule(n text,s text,c text)returns bigint language sql as $$insert into cron.job(jobname,schedule,command)values(n,s,c)returning id$$;`);
 const files=(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort();
 if(files.length!==17||!files[16].endsWith('_a22d2_trusted_learning_evidence.sql'))throw Error('Review migration list before testing');
 for(const f of files.slice(0,16)){
  await db.query('begin');await db.query((await readFile('supabase/migrations/'+f,'utf8')).replace(/create extension if not exists pg_cron with schema pg_catalog;/g,''));await db.query('commit');
 }
 return await readFile('supabase/migrations/'+files[16],'utf8');
}
export async function asPlayer(db,user,sql,args=[]){
 await db.query('begin');try{
 await db.query('set local role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[user,JSON.stringify({sub:user,aal:'aal1'})]);
 const r=await db.query(sql,args);await db.query('commit');return r;
 }catch(e){await db.query('rollback');throw e;}
}
export async function join(db,user){
 const building=(await db.query("select id from public.buildings where slug='cinar'")).rows[0].id;
 await db.query("insert into private.invitations(building_id,code_hash,expires_at,uses_remaining)values($1,sha256(convert_to($2,'UTF8')),now()+interval '1 day',1)",[building,user]);
 await asPlayer(db,user,'select public.join_building($1)',[user]);
 return (await db.query('select private.ensure_player_actor($1) actor',[user])).rows[0].actor;
}
export async function insertTestBan(db,user,actor){
 const request=crypto.randomUUID();
 await db.query("insert into private.staff_requests(id,actor_id,action,payload)values($1,$2,'synthetic_ban','{}')",[request,actor]);
 return(await db.query("insert into private.player_sanctions(user_id,kind,reason,actor_id,operation_id)values($1,'ban','Disposable game ban',$2,$3)returning id",[user,actor,request])).rows[0].id;
}
export async function snapshot(db,where="schemaname in('public','private','auth','cron')"){
 const tables=(await db.query('select schemaname,tablename from pg_tables where '+where+' order by 1,2')).rows;
 const out={};for(const{s,t}of tables.map(x=>({s:x.schemaname,t:x.tablename}))){
  const table='"'+s+'"."'+t+'"';out[s+'.'+t]=(await db.query(`select count(*)::int n,md5(coalesce(string_agg(to_jsonb(r)::text,E'\n'order by to_jsonb(r)::text),''))hash from ${table} r`)).rows[0];
 }return out;
}
export async function connect(port=55432){const db=new pg.Client({connectionString:`postgresql://postgres:local-test-only@127.0.0.1:${port}/${dbName}`});await db.connect();return db;}
