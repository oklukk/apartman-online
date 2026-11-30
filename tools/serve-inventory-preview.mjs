// Loopback-only App review: synthetic Auth/core game, real disposable inventory SQL.
import{createServer}from'vite';import pg from'pg';import path from'node:path';import{fileURLToPath}from'node:url';import{readFile}from'node:fs/promises';
import{install,rootUrl,rpc,action,inventory,advance}from'../tests/fixtures/books/database.mjs';import{apply,player}from'../tests/fixtures/timed/helpers.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),base='/apartman-online/',origin='http://127.0.0.1:5182',name='apartman_timed_preview';
const admin=new pg.Client({connectionString:rootUrl+'postgres'});let db,server,created=false,ending=false;
async function cleanup(){if(ending)return;ending=true;await server?.close();await db?.end().catch(()=>{});if(created)await admin.query('drop database '+name+' with(force)');await admin.end().catch(()=>{});}
try{
 await admin.connect();await admin.query('create database '+name);created=true;db=new pg.Client({connectionString:rootUrl+name});await db.connect();await install(db);await apply(db,await readFile('supabase/migrations/20261129214827_inventory_capacity_integrity.sql','utf8'));
 const p=await player(db,'Deniz',300);await action(db,p,'buy_book');await inventory(db,p);
 const grant=async(code,where,qty)=>db.query('insert into private.inventory_items(actor_id,item_code,container_id,location,quantity)select $1,$2,id,$3,$4 from private.inventory_containers where actor_id=$1 and kind=$3',[p.actor,code,where,qty]);
 await grant('tool.small','carried',2);await grant('tool.repair_kit','carried',1);await grant('tool.small','home',4);await grant('tool.repair_kit','home',3);
 let queue=Promise.resolve();
 const publicFiles=new Set(['/tests/fixtures/inventory-preview/index.html','/tests/fixtures/inventory-preview/entry.tsx','/tests/fixtures/inventory-preview/api.ts','/tests/fixtures/navigation/api.ts','/tests/fixtures/navigation/staff.ts']);
 const signatures={inventory_v1_snapshot:[],inventory_v1_move:['request_id','item_id','to_location'],inventory_v2_move:['request_id','item_id','to_location','quantity'],timed_v1_snapshot:['target_profile'],timed_v1_command:['operation','request_id','activity_kind']};
 server=await createServer({root,base,cacheDir:path.join(root,'work/inventory-preview-vite-cache'),plugins:[{name:'isolated-inventory-preview',enforce:'pre',
 resolveId(source,importer){if(importer?.startsWith(path.join(root,'src'))&&['./api','../api','../../api'].includes(source))return path.join(root,'tests/fixtures/inventory-preview/api.ts');},
 configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
  let pathname;try{pathname=path.posix.normalize(decodeURIComponent(new URL(req.url,origin).pathname));}catch{res.statusCode=400;res.end();return;}if(pathname.startsWith(base))pathname='/'+pathname.slice(base.length);
  if(pathname.startsWith('/__inventory-preview__/')){
   res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
   if(req.method!=='POST'||req.headers['x-apartman-preview']!=='inventory'||(req.headers.origin&&req.headers.origin!==origin)){res.statusCode=403;res.end('{}');return;}
   let body;try{let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>2048)throw Error();}body=JSON.parse(text);}catch{res.statusCode=400;res.end('{}');return;}
   const run=async()=>{try{
    if(pathname.endsWith('/lab')){if(body.action!=='advance'||![2,24].includes(body.hours))throw Error('Unknown lab action');await advance(db,body.hours);res.end('{"ok":true}');return;}
    const keys=signatures[body.name];if(!keys||!body.args||Object.keys(body.args).sort().join(',')!==[...keys].sort().join(','))throw Error('Unexpected RPC fields');
    if(body.name==='timed_v1_snapshot'&&body.args.target_profile!==null){res.end(JSON.stringify({data:{unavailable:true,journal:[]},error:null}));return;}
    const result=await rpc(db,p,body.name,keys.map(k=>body.args[k]));res.end(JSON.stringify({data:result,error:null}));
   }catch(e){res.end(JSON.stringify({data:null,error:{message:e.message||'Disposable request rejected'}}));}};
   queue=queue.then(run,run);await queue;return;
  }
  if(pathname==='/'){req.url=base+'tests/fixtures/inventory-preview/index.html';next();return;}
  if(pathname.startsWith('/@fs/')||pathname.includes('..')||!(publicFiles.has(pathname)||pathname.startsWith('/src/')||pathname.startsWith('/art/')||pathname.startsWith('/node_modules/')||pathname.startsWith('/work/inventory-preview-vite-cache/deps/')||pathname.startsWith('/@vite/')||pathname.startsWith('/@id/')||pathname==='/favicon.svg'||pathname==='/favicon.ico'||pathname==='/@react-refresh')){res.statusCode=403;res.end('Not a preview asset');return;}next();
 });},transform(code,id){if(id.split('?')[0]===path.join(root,'src/style.css'))return code.replace(/^@import[^\n]*\n/,'');}
 }],server:{host:'127.0.0.1',port:5182,strictPort:true,hmr:false}});
 await server.listen();console.log(origin+base+'#/profilim/envanter · synthetic shell/Auth, real disposable inventory SQL');
 for(const signal of['SIGTERM','SIGINT']){process.removeAllListeners(signal);process.once(signal,()=>{void cleanup().then(()=>process.exit(0));});}
}catch(e){await cleanup();throw e;}
