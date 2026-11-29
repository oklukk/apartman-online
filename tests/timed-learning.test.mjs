import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createTimedService} from '../server/timed/service.mjs';
import {LearningDenied} from '../server/learning/service.mjs';
test('all17 historical migrations stay byte-identical',async()=>{
 const files=JSON.parse(await readFile('tests/fixtures/timed/legacy-migrations.json','utf8'));
 assert.equal(Object.keys(files).length,17);for(const[file,hash]of Object.entries(files))assert.equal(createHash('sha256').update(await readFile('supabase/migrations/'+file)).digest('hex'),hash,file);
});
test('closed timed adapter refuses hosted/arbitrary database and Auth configurations before creating an API',()=>{
 const config={authUrl:'http://127.0.0.1:59991',issuer:'http://127.0.0.1:59991',publishableKey:'fixture',databaseUrl:'postgresql://timed_test_server:fixture@127.0.0.1:55434/apartman_a22d_learning'};
 for(const databaseUrl of['postgresql://postgres:fixture@127.0.0.1:55434/apartman_a22d_learning',config.databaseUrl+'?options=test',config.databaseUrl.replace('127.0.0.1','hosted.example'),config.databaseUrl.replace('55434','5432')])assert.throws(()=>createTimedService({...config,databaseUrl}),LearningDenied);
 assert.throws(()=>createTimedService({...config,authUrl:'https://example.supabase.co/auth/v1'}),LearningDenied);
});
test('client identity/XP/time and unknown actions are rejected without contacting Auth or PostgreSQL',async()=>{
 let calls=0;const service=createTimedService({authUrl:'http://127.0.0.1:59991',issuer:'http://127.0.0.1:59991',publishableKey:'fixture',databaseUrl:'postgresql://timed_test_server:fixture@127.0.0.1:55434/apartman_a22d_learning',fetchImpl:()=>{calls++;throw Error('must not call');}});
 try{
  const requestId=crypto.randomUUID();for(const key of['user_id','actor_id','xp','completed','date','dueAt','teacher'])await assert.rejects(()=>service.command('Bearer ignored',{operation:'start',requestId,kind:'book',[key]:'forged'}),LearningDenied);
  for(const body of[null,[],{operation:'award',requestId},{operation:'start',kind:'book'},{operation:'start',kind:'fake',requestId}])await assert.rejects(()=>service.command('',body),LearningDenied);
  await assert.rejects(()=>service.snapshot('',{actor_id:crypto.randomUUID()}),LearningDenied);assert.equal(calls,0);
 }finally{await service.close();}
});
test('all33 journal alternatives use first-person narration without author prefixes or invented relationships',async()=>{
 const sql=await readFile('supabase/migrations/20261128232432_simple_timed_learning_prototype.sql','utf8');
 const guard=sql.match(/create function private\.timed_journal_guard\(\)[\s\S]*?end\$\$;/)[0];
 assert.ok(!/\bname\b|username/.test(guard),'the narrator must not depend on a character name');
 const groups=[...guard.matchAll(/timed_choose\(array\[([\s\S]*?)\]\)/g)];
 assert.equal(groups.length,11); // Three reading stages + eight other event groups.
 for(const[,choices]of groups){
  const alternatives=choices.split(/,(?=(?:[^']*'[^']*')*[^']*$)/);
  assert.equal(alternatives.length,3,'keep three distinct random alternatives per event');
  const rendered=alternatives.map(expression=>[...expression.matchAll(/'(?:''|[^'])*'|\bn\b/g)].map(([token])=>token==='n'?'3':token.slice(1,-1).replaceAll("''","'")).join(''));
  assert.equal(new Set(rendered).size,3);
  for(const text of rendered){
   assert.match(text,/\p{L}+(?:dım|dim|dum|düm|tım|tim|tum|tüm|yorum|yim|yım|bilirim|meliyim|emem)(?=[.!:;\s])/u,text);
   assert.doesNotMatch(text,/(?:tamamladı|öğrendi|aldı|çalıştı|yaptı|ulaştı|geliştirdi)[.!;]/u,text);
   assert.doesNotMatch(text,/öğretmenim|eğitmenim|hocam|üniversitede|üniversiteye|müşterim|komşum|evinde/iu,text);
  }
 }
});
