// Complete genuine local HTTP acceptance on a fresh disposable stack.
// No .env, hosted keys, SQL JWT bridge, or production deployment.
import{spawn}from'node:child_process';import{startStack,stopStack}from'./stack.mjs';
const run=(cmd,args)=>new Promise((resolve,reject)=>{const p=spawn(cmd,args,{stdio:'inherit'});p.once('error',reject);p.once('exit',code=>code===0?resolve():reject(Error('Acceptance subprocess failed: '+args[0])));});
let preview;
try{
 await startStack();console.log('Real loopback Auth/PostgREST/Realtime ready. Credentials omitted.');
 await run(process.execPath,['tests/database.mjs']);await run(process.execPath,['tests/inventory-http.mjs']);
 if(process.argv.includes('--browser')){
  preview=spawn(process.execPath,['tools/inventory-acceptance/preview.mjs'],{stdio:'inherit'});
  let ready=false;for(let i=0;i<80;i++){try{ready=(await fetch('http://127.0.0.1:5183/apartman-online/')).ok;}catch{}if(ready)break;await new Promise(r=>setTimeout(r,100));}
  if(!ready)throw Error('Actual App preview unavailable');await run('python3',['tools/inventory-acceptance/browser.py']);
 }
}catch(e){console.error('Disposable acceptance failed:',e.message.split('\n')[0]);process.exitCode=1;}
finally{if(preview){await new Promise(resolve=>{preview.once('exit',resolve);preview.kill('SIGTERM');});}await stopStack();}
