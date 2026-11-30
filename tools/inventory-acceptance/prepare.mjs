// Optional cloud/CI fixture preparation. No user-machine installation, hosted
// Supabase configuration, production API credentials, or registry publication.
import{execFile as exec,spawn}from'node:child_process';import{promisify}from'node:util';import{mkdir,readFile,writeFile,copyFile,access}from'node:fs/promises';import{createHash}from'node:crypto';import path from'node:path';
const file=promisify(exec),dir=path.resolve('work/inventory-acceptance/build'),craneDir=path.resolve('work/crane');await mkdir(dir,{recursive:true});await mkdir(craneDir,{recursive:true});
async function download(url,target,hash){try{if(createHash('sha256').update(await readFile(target)).digest('hex')===hash)return;}catch{}await file('curl',['--fail','--silent','--show-error','--location',url,'--output',target]);if(createHash('sha256').update(await readFile(target)).digest('hex')!==hash)throw Error('Pinned fixture checksum mismatch');}
await download('https://codeload.github.com/citusdata/pg_cron/tar.gz/refs/tags/v1.6.7',dir+'/pg_cron.tar.gz','d950bc29155f31017567e23a31d268ff672e98276c0e9d062512fb7870351f03');
await download('https://codeload.github.com/eulerto/wal2json/tar.gz/refs/tags/wal2json_2_6',dir+'/wal2json.tar.gz','18b4bdec28c74a8fc98a11c72de38378a760327ef8e5e42e975b0029eb96ba0d');
await copyFile('tools/inventory-acceptance/Postgres.Dockerfile',dir+'/Dockerfile');
const run=(cmd,args,options={})=>new Promise((resolve,reject)=>{const p=spawn(cmd,args,{stdio:'inherit',...options});p.once('error',reject);p.once('exit',n=>n===0?resolve():reject(Error('Fixture preparation failed: '+cmd)));});
await run('docker',['build','--secret','id=proxy_ca,src=/etc/ssl/certs/ca-certificates.crt','-t','apartman/inventory-accept-postgres:17-cron',dir]);
await download('https://github.com/google/go-containerregistry/releases/download/v0.22.1/go-containerregistry_Linux_x86_64.tar.gz',craneDir+'/archive.tar.gz','0ab7a1d6932a213aed964ce97666c3077fe691c8606413674a8b3e0b9ec4cda0');
await file('tar',['-xzf',craneDir+'/archive.tar.gz','-C',craneDir,'--no-same-owner','crane']);
const digest='sha256:43521b653402e3d418059c6930a0ccaa4690eeb631a7590b7df923767a150543',release='work/realtime-release/app/bin/server';
let present=false;try{await access(release);present=true;}catch{}
if(!present){
 const fetch=spawn(craneDir+'/crane',['export','public.ecr.aws/supabase/realtime@'+digest,'-'],{stdio:['ignore','pipe','inherit']}),extract=spawn('python3',['tools/inventory-acceptance/extract-release.py'],{stdio:['pipe','inherit','inherit']});fetch.stdout.pipe(extract.stdin);
 await Promise.all([fetch,extract].map(p=>new Promise((resolve,reject)=>{p.once('error',reject);p.once('exit',n=>n===0?resolve():reject(Error('Realtime fixture extraction failed')));})));await writeFile('work/realtime-release/source-digest.txt',digest+'\n');
}else if((await readFile('work/realtime-release/source-digest.txt','utf8')).trim()!==digest)throw Error('Existing release provenance mismatch; inspect manually');
console.log('Prepared pinned test-only plugins and official Realtime release; no hosted access or secret output.');
