// Isolated UI/content review server; NOT the A2-2d/2 authenticated evaluator.
import {createServer} from 'vite';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {evaluatePreview} from './learning-review-evaluator.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const keys=JSON.parse(readFileSync(path.join(root,'tests/fixtures/learning-preview/evaluation-private.json'),'utf8')).keys;
const base='/apartman-online/',origin='http://127.0.0.1:5179';
const fixtureFiles=new Set(['/tests/fixtures/learning-preview/index.html','/tests/fixtures/learning-preview/entry.tsx','/tests/fixtures/learning-preview/progress.ts','/tests/fixtures/navigation/api.ts','/tests/fixtures/navigation/staff.ts']);
const server=await createServer({root,base,cacheDir:path.join(root,'work/learning-preview-vite-cache'),plugins:[{
 name:'isolated-learning-review',enforce:'pre',resolveId(source,importer){if(importer?.startsWith(path.join(root,'src'))&&['./api','../api','../../api'].includes(source))return path.join(root,'tests/fixtures/navigation/api.ts');},
 configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
  let pathname;try{pathname=path.posix.normalize(decodeURIComponent(new URL(req.url,origin).pathname));}catch{res.statusCode=400;res.end();return;}
  if(pathname.startsWith(base))pathname='/'+pathname.slice(base.length);
  if(pathname==='/__learning-preview__/review'){
   res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
   if(req.method!=='POST'||(req.headers.origin&&req.headers.origin!==origin)){res.statusCode=403;res.end('{}');return;}
   try{let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>4096)throw Error('size');}
    const result=evaluatePreview(JSON.parse(text),keys);res.statusCode=result?200:400;res.end(JSON.stringify(result||{error:'Invalid review draft'}));
   }catch{res.statusCode=400;res.end('{}');}return;
  }
  if(pathname==='/'){req.url=base+'tests/fixtures/learning-preview/index.html'+(req.url.includes('?')?req.url.slice(req.url.indexOf('?')):'');next();return;}
  // Never expose answer fixtures through Vite's filesystem/raw-module endpoints.
  if(pathname.startsWith('/@fs/')||pathname.includes('private')||pathname.includes('..')||
    !(fixtureFiles.has(pathname)||pathname.startsWith('/src/')||pathname.startsWith('/art/')||pathname.startsWith('/node_modules/')||pathname.startsWith('/work/learning-preview-vite-cache/deps/')||pathname.startsWith('/@vite/')||pathname.startsWith('/@id/')||pathname==='/favicon.svg'||pathname==='/favicon.ico'||pathname==='/@react-refresh')){
   res.statusCode=403;res.end('Not a public preview asset');return;
  }
  next();
 });},
 transform(code,id){if(id.split('?')[0]===path.join(root,'src/style.css'))return code.replace(/^@import[^\n]*\n/,'');},
}],server:{host:'127.0.0.1',port:5179,strictPort:true,hmr:false}});
await server.listen();console.log(origin+base+'#/dairem/yetenekler/plumbing');
