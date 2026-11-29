// Loopback-only laboratory. Synthetic Auth identity; real disposable SQL state.
// No .env, Supabase URL/key, hosted connection, worker or production entrypoint.
import {createServer} from 'vite';
import pg from 'pg';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {initialize,activate,advance,player,view,command} from '../tests/fixtures/timed/helpers.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),base='/apartman-online/',origin='http://127.0.0.1:5181',dbName='apartman_timed_preview';
const admin=new pg.Client({connectionString:'postgresql://postgres:local-test-only@127.0.0.1:55432/postgres'});let db,server,created=false,ending=false;
async function cleanup(){if(ending)return;ending=true;await server?.close();await db?.end().catch(()=>{});if(created)await admin.query('drop database '+dbName+' with(force)');await admin.end().catch(()=>{});}
try{
 await admin.connect();await admin.query('create database '+dbName);created=true;
 db=new pg.Client({connectionString:'postgresql://postgres:local-test-only@127.0.0.1:55432/'+dbName});await db.connect();const sql=await initialize(db);await db.query('begin');await db.query(sql);await db.query('commit');await activate(db);
 const users={a:await player(db,'Deniz'),b:await player(db,'Ece')};let queue=Promise.resolve();
 const fixtureFiles=new Set(['/tests/fixtures/timed-preview/index.html','/tests/fixtures/timed-preview/entry.tsx']);
 server=await createServer({root,base,cacheDir:path.join(root,'work/timed-preview-vite-cache'),plugins:[{name:'closed-timed-preview',enforce:'pre',
 configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
  let pathname;try{pathname=path.posix.normalize(decodeURIComponent(new URL(req.url,origin).pathname));}catch{res.statusCode=400;res.end();return;}
  if(pathname.startsWith(base))pathname='/'+pathname.slice(base.length);
  if(pathname.startsWith('/__timed-preview__/')){
   res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
   if(req.method!=='POST'||req.headers['x-apartman-preview']!=='timed'||(req.headers.origin&&req.headers.origin!==origin)){res.statusCode=403;res.end('{}');return;}
   let body;try{let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>2048)throw Error();}body=JSON.parse(text);}catch{res.statusCode=400;res.end('{}');return;}
   const action=async()=>{try{
    let result;const selected=/timed_viewer=b(?:;|$)/.test(req.headers.cookie||'')?'b':'a',p=users[selected];
    if(pathname.endsWith('/state')&&Object.keys(body).length===0)result=await view(db,p);
    else if(pathname.endsWith('/journal')&&Object.keys(body).join(',')==='other'&&typeof body.other==='boolean')result=await view(db,p,body.other?users[selected==='a'?'b':'a'].user:null);
    else if(pathname.endsWith('/command')){
     const expected=body.operation==='start'?'kind,operation,requestId':'operation,requestId';
     if(Object.keys(body).sort().join(',')!==expected||typeof body.requestId!=='string'||!/^[-0-9a-f]{36}$/i.test(body.requestId))throw Error();
     result=await command(db,p,body.operation,body.kind||null,body.requestId);
    }else if(pathname.endsWith('/lab')){
     if(body.action==='advance'&&[2,3,4,5,24].includes(body.value))await advance(db,body.value);
     else if(body.action==='viewer'&&['a','b'].includes(body.value))res.setHeader('Set-Cookie','timed_viewer='+body.value+'; HttpOnly; SameSite=Strict; Path=/apartman-online/');
     else if(body.action!=='reconnect')throw Error();
     result={ok:true};
    }else throw Error();
    res.end(JSON.stringify(result));
   }catch{res.statusCode=400;res.end(JSON.stringify({error:'Disposable request rejected; no live fallback'}));}};
   queue=queue.then(action,action);await queue;return;
  }
  if(pathname==='/'){req.url=base+'tests/fixtures/timed-preview/index.html';next();return;}
  if(pathname.startsWith('/@fs/')||pathname.includes('private')||!(fixtureFiles.has(pathname)||pathname.startsWith('/src/')||pathname.startsWith('/art/')||pathname.startsWith('/node_modules/')||pathname.startsWith('/work/timed-preview-vite-cache/deps/')||pathname.startsWith('/@vite/')||pathname.startsWith('/@id/')||pathname==='/favicon.svg'||pathname==='/favicon.ico'||pathname==='/@react-refresh')){res.statusCode=403;res.end('Not a public preview asset');return;}
  next();
 });},transform(code,id){if(id.split('?')[0]===path.join(root,'src/style.css'))return code.replace(/^@import[^\n]*\n/,'');},
 }],server:{host:'127.0.0.1',port:5181,strictPort:true,hmr:false}});
 await server.listen();console.log(origin+base+'#/dairem/yetenekler · synthetic Auth / disposable PG');
 for(const signal of['SIGTERM','SIGINT']){process.removeAllListeners(signal);process.once(signal,()=>{void cleanup().then(()=>process.exit(0));});}
}catch(error){await cleanup();throw error;}
