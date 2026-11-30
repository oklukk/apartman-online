// Self-contained disposable Supabase Auth (GoTrue) + PostgreSQL. Never reads env,
// hosted project config, .temp/project-ref, work/local-status.json or production keys.
import {execFile as runFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes,createHmac} from 'node:crypto';
import pg from 'pg';
import {runInventoryAuth} from '../tests/inventory-auth.mjs';
import {runTimedAuthAcceptance} from '../tests/timed-learning-auth.mjs';
import {runAuthAcceptance} from '../tests/trusted-learning-auth.mjs';
const file=promisify(runFile),created=[];let network=false,admin,db;
const names={network:'apartman-a22d2-test',pg:'apartman-a22d2-auth-pg',auth:'apartman-a22d2-auth'};
const postgresImage='postgres:17-alpine@sha256:a77aa70e641402a21411b92b721c58d10f23b50ae5fdd2333efd22d166e1e5f7';
const authImage='public.ecr.aws/supabase/gotrue:v2.186.0@sha256:f2112b9289422f205df4ea15b8b550d425ae42528ea54521faa32cc7b62490de';
async function docker(args){try{return(await file('docker',args,{maxBuffer:1024*1024})).stdout;}catch{throw Error('Disposable Docker command failed: '+args[0]+' (credentials omitted)');}}
const sign=(payload,secret)=>{const h=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),p=Buffer.from(JSON.stringify(payload)).toString('base64url');return h+'.'+p+'.'+createHmac('sha256',secret).update(h+'.'+p).digest('base64url');};
async function until(fn,label){for(let i=0;i<80;i++){try{if(await fn())return;}catch{}await new Promise(r=>setTimeout(r,250));}throw Error(label+' was not ready; no hosted fallback');}
try{
 // Refuse to touch a pre-existing container/network. Cleanup only our resources.
 const existing=await docker(['ps','-a','--format','{{.Names}}']);
 if(existing.split('\n').some(n=>[names.pg,names.auth].includes(n)))throw Error('Existing named disposable container; inspect manually before retry');
 await docker(['network','create',names.network]);network=true;
 await docker(['create','--name',names.pg,'--label','apartman.disposable=a22d2','--network',names.network,'--network-alias','pg','-p','127.0.0.1:55434:5432','--tmpfs','/var/lib/postgresql/data:rw,nosuid,size=256m','-e','POSTGRES_PASSWORD=local-test-only',postgresImage,'-c','wal_level=logical']);created.push(names.pg);await docker(['start',names.pg]);
 await until(async()=>{const probe=new pg.Client({connectionString:'postgresql://postgres:local-test-only@127.0.0.1:55434/postgres',connectionTimeoutMillis:1000});try{await probe.connect();return true;}finally{await probe.end().catch(()=>{});}},'PostgreSQL host port');
 admin=new pg.Client({connectionString:'postgresql://postgres:local-test-only@127.0.0.1:55434/postgres'});await admin.connect();
 await admin.query('create database apartman_a22d_learning');
 db=new pg.Client({connectionString:'postgresql://postgres:local-test-only@127.0.0.1:55434/apartman_a22d_learning'});await db.connect();
 const authPassword=randomBytes(24).toString('base64url');
 await db.query(`create role supabase_auth_admin login password '${authPassword}' noinherit;create schema auth authorization supabase_auth_admin;grant create on database apartman_a22d_learning to supabase_auth_admin;alter role supabase_auth_admin set search_path=auth`);
 const secret=randomBytes(32).toString('base64url'),issuer='http://127.0.0.1:59991',now=Math.floor(Date.now()/1000);
 const serviceKey=sign({role:'service_role',aud:'authenticated',iss:issuer,iat:now,exp:now+3600},secret);
 const anonKey=sign({role:'anon',aud:'authenticated',iss:issuer,iat:now,exp:now+3600},secret);
 await docker(['create','--name',names.auth,'--label','apartman.disposable=a22d2','--network',names.network,'-p','127.0.0.1:59991:9999',
  '-e','GOTRUE_API_HOST=0.0.0.0','-e','GOTRUE_API_PORT=9999','-e','API_EXTERNAL_URL='+issuer,
  '-e','GOTRUE_SITE_URL='+issuer,'-e','GOTRUE_DB_DRIVER=postgres','-e',`GOTRUE_DB_DATABASE_URL=postgresql://supabase_auth_admin:${authPassword}@pg:5432/apartman_a22d_learning`,
  '-e','GOTRUE_DB_NAMESPACE=auth','-e','GOTRUE_JWT_SECRET='+secret,'-e','GOTRUE_JWT_ISSUER='+issuer,'-e','GOTRUE_JWT_EXP=3600','-e','GOTRUE_JWT_DEFAULT_GROUP=authenticated','-e','GOTRUE_JWT_AUD=authenticated','-e','GOTRUE_JWT_ADMIN_ROLES=service_role','-e','GOTRUE_EXTERNAL_EMAIL_ENABLED=true','-e','GOTRUE_MAILER_AUTOCONFIRM=true','-e','GOTRUE_LOG_LEVEL=error',authImage]);created.push(names.auth);await docker(['start',names.auth]);
 await until(async()=>(await fetch(issuer+'/health',{signal:AbortSignal.timeout(1000)})).ok,'Supabase Auth');
 console.log('Disposable GoTrue ready; ephemeral credentials are not logged. No hosted traffic.');
 const config={db,issuer,serviceKey,anonKey,sign:payload=>sign(payload,secret)};
 await runAuthAcceptance(config);
 if(process.argv.includes('--timed')||process.argv.includes('--inventory'))await runTimedAuthAcceptance(config);
 if(process.argv.includes('--inventory'))await runInventoryAuth(config);
}finally{
 await db?.end().catch(()=>{});
 await admin?.end().catch(()=>{});
 for(const name of created.reverse())await docker(['rm','-f','-v',name]).catch(()=>{});
 if(network)await docker(['network','rm',names.network]).catch(()=>{});
}
