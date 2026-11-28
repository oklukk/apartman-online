// SERVER ONLY / DISPOSABLE ONLY. No HTTP listener, production default or frontend import.
// Auth is real Supabase AuthClient; the DB capability is separate from service_role.
import {AuthClient} from '@supabase/supabase-js';
import pg from 'pg';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export class LearningDenied extends Error {
 constructor(code='learning_denied'){super('Öğrenme isteği doğrulanamadı.');this.code=code;}
}
export function assertDisposableConfig({authUrl,issuer,databaseUrl}){
 const a=new URL(authUrl),db=new URL(databaseUrl);
 if(a.origin!=='http://127.0.0.1:59991'||a.pathname!=='/'||a.search||a.hash||a.username||a.password
   ||issuer!=='http://127.0.0.1:59991'||db.protocol!=='postgresql:'||db.hostname!=='127.0.0.1'||db.port!=='55434'
   ||db.pathname!=='/apartman_a22d_learning'||db.search||db.hash||db.username!=='learning_test_server')throw new LearningDenied('disposable_only');
}
function bodyKeys(body,keys){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join(',')!==keys.sort().join(','))throw new LearningDenied('invalid_request');
}
// Exported independently for real Auth integration tests; no unverified decoding fallback.
export function createAuthVerifier({authUrl,issuer,publishableKey,fetchImpl=fetch}){
 const root=new URL(authUrl);
 if(root.origin!=='http://127.0.0.1:59991'||root.pathname!=='/'||root.search||root.hash||root.username||root.password||issuer!=='http://127.0.0.1:59991')throw new LearningDenied('disposable_only');
 const auth=new AuthClient({url:authUrl,headers:{apikey:publishableKey},persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,
  fetch:(url,options)=>fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(5000)})});
 return async function verify(authorization){
  if(typeof authorization!=='string'||authorization.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization))throw new LearningDenied('invalid_token');
  const token=authorization.slice(7);
  try{
   // Asymmetric: verified JWKS/cache. Legacy HS256: Auth server verification.
   // Neither signature validity nor getUser() alone is session-revocation proof.
   const {data,error}=await auth.getClaims(token);
   const c=data?.claims;
   if(error||!c||c.iss!==issuer||c.role!=='authenticated'||typeof c.sub!=='string'||typeof c.session_id!=='string'||!uuid.test(c.sub)||!uuid.test(c.session_id)
    ||!(c.aud==='authenticated'||(Array.isArray(c.aud)&&c.aud.length===1&&c.aud[0]==='authenticated'))
    ||c.is_anonymous===true||!Number.isSafeInteger(c.exp)||c.exp*1000<=Date.now()
    ||(c.nbf!==undefined&&(!Number.isSafeInteger(c.nbf)||c.nbf*1000>Date.now())))throw new LearningDenied('invalid_token');
   const result=await auth.getUser(token); // always obtain current account state from Auth HTTP
   const u=result.data?.user;
   if(result.error||!u||u.id!==c.sub||!u.email_confirmed_at||u.is_anonymous||c.exp*1000<=Date.now())throw new LearningDenied('invalid_account');
   // Never use metadata or caller-supplied target IDs. Auth sessions are rechecked
   // under SQL locks at the mutation; logout may leave this JWT cryptographically valid.
   return Object.freeze({subject:c.sub,session:c.session_id,expires:c.exp});
  }catch(e){if(e instanceof LearningDenied)throw e;throw new LearningDenied('auth_unavailable');}
 };
}
export function createDisposableLearningService(config){
 assertDisposableConfig(config);
 const verify=createAuthVerifier(config);
 const pool=new pg.Pool({connectionString:config.databaseUrl,max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:5000,application_name:'apartman-learning-disposable-server'});
 let waiting=0;
 async function execute(authorization,sql,args){
  if(waiting>=16)throw new LearningDenied('technical_busy'); // bounded server work, not a gameplay attempt quota
  waiting++;
  let db;
  try{
   const identity=await verify(authorization);
   db=await pool.connect();await db.query('begin');
   await db.query("set local role apartman_learning_evaluator;set local statement_timeout='8s';set local lock_timeout='5s'");
   const result=await db.query(sql,[identity.subject,identity.session,identity.expires,...args]);
   await db.query('commit');return result.rows[0].result;
  }catch(e){if(db)await db.query('rollback').catch(()=>{});if(e instanceof LearningDenied)throw e;throw new LearningDenied('assessment_denied');}
  finally{db?.release();waiting--;}
 }
 return Object.freeze({
  async start(authorization,body){bodyKeys(body,['moduleCode']);if(typeof body.moduleCode!=='string'||body.moduleCode.length>120)throw new LearningDenied('invalid_request');
   return execute(authorization,'select private.learning_start($1,$2,$3,$4) result',[body.moduleCode]);},
  async submit(authorization,body){bodyKeys(body,['attemptId','response']);
   if(typeof body.attemptId!=='string'||!uuid.test(body.attemptId)||!body.response||typeof body.response!=='object'||Array.isArray(body.response)
    ||Buffer.byteLength(JSON.stringify(body.response))>4096)throw new LearningDenied('invalid_request');
   return execute(authorization,'select private.learning_submit($1,$2,$3,$4,$5::jsonb) result',[body.attemptId,JSON.stringify(body.response)]);},
  close:()=>pool.end(),
 });
}
