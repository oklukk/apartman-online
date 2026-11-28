// Closed prototype. Uses the same genuine Auth verifier; never exposes XP writers.
import pg from 'pg';
import {createAuthVerifier,LearningDenied} from '../learning/service.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function createTimedService(config){
 const dbUrl=new URL(config.databaseUrl);
 if(dbUrl.protocol!=='postgresql:'||dbUrl.hostname!=='127.0.0.1'||dbUrl.port!=='55434'||dbUrl.pathname!=='/apartman_a22d_learning'||dbUrl.username!=='timed_test_server'||dbUrl.search||dbUrl.hash)throw new LearningDenied('disposable_only');
 const verify=createAuthVerifier(config),pool=new pg.Pool({connectionString:config.databaseUrl,max:2,connectionTimeoutMillis:5000,application_name:'apartman-timed-disposable'});
 let waiting=0;
 async function call(auth,sql,params){
  if(waiting>=16)throw new LearningDenied('technical_busy');waiting++;let db;
  try{
   const p=await verify(auth);db=await pool.connect();await db.query("begin;set local role apartman_timed_learner;set local statement_timeout='8s';set local lock_timeout='5s'");
   const r=await db.query(sql,[p.subject,p.session,p.expires,...params]);await db.query('commit');return r.rows[0].result;
  }catch(e){if(db)await db.query('rollback').catch(()=>{});if(e instanceof LearningDenied)throw e;throw new LearningDenied('timed_denied');}
  finally{db?.release();waiting--;}
 }
 return Object.freeze({
  async snapshot(auth,body={}){
   if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>k!=='profileId')||(body.profileId!==undefined&&(typeof body.profileId!=='string'||!uuid.test(body.profileId))))throw new LearningDenied('invalid_request');
   return call(auth,'select private.timed_snapshot($1,$2,$3,$4) result',[body.profileId||null]);
  },
  async command(auth,body){
   if(!body||typeof body!=='object'||Array.isArray(body)||!['buy_book','start'].includes(body.operation)||typeof body.requestId!=='string'||!uuid.test(body.requestId)
    ||Object.keys(body).sort().join(',')!==(body.operation==='start'?'kind,operation,requestId':'operation,requestId')
    ||(body.operation==='start'&&!['book','private_lesson','university','practice'].includes(body.kind)))throw new LearningDenied('invalid_request');
   return call(auth,'select private.timed_command($1,$2,$3,$4,$5,$6) result',[body.operation,body.requestId,body.kind||null]);
  },close:()=>pool.end(),
 });
}
