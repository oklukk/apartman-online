import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import ts from 'typescript';
import {evaluatePreview} from '../tools/learning-review-evaluator.mjs';
async function load(file){const js=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));}
const {learningModules}=await load('src/learning/content.ts');
const {validReview,canOpen,skillNames}=await load('src/learning/model.ts');
const {keys}=JSON.parse(readFileSync('tests/fixtures/learning-preview/evaluation-private.json','utf8'));
const {modules:old}=JSON.parse(readFileSync('tests/fixtures/learning/starter-modules.json','utf8'));
test('all12 original logical modules survive, four zero-entry sequential paths and24 public scenarios',()=>{
 assert.deepEqual(learningModules.map(m=>m.code),old.map(m=>m.code));assert.equal(Object.keys(keys).length,24);
 for(const skill of Object.keys(skillNames)){
  const path=learningModules.filter(m=>m.skill===skill);assert.deepEqual(path.map(m=>m.ordinal),[1,2,3]);const completed=new Set();
  for(const m of path){assert.equal(canOpen(m,completed),true);assert.equal(m.prerequisite,path[m.ordinal-2]?.code||null);completed.add(m.code);}
  assert.equal(canOpen(path[1],new Set()),false);
 }
 for(const m of learningModules){assert.equal(m.variants.length,2);assert.notEqual(m.variants[0].scenario,m.variants[1].scenario);assert.equal(m.title,old.find(x=>x.code===m.code).titleTr);}
});
test('public content contains no answer key, secret criterion or evaluation feedback',()=>{
 const forbidden=['expected','expectedAnswer','correct','correctAnswer','successCriterionTr','successFeedbackTr','failureFeedbackTr','passFeedback','retryFeedback'];
 function scan(v){if(v&&typeof v==='object')for(const[k,val]of Object.entries(v)){assert.ok(!forbidden.includes(k),k);scan(val);}}
 scan(learningModules);const publicText=JSON.stringify(learningModules);
 for(const key of Object.values(keys)){assert.equal(publicText.includes(key.passFeedback),false);assert.equal(publicText.includes(key.retryFeedback),false);}
});
test('each task has real readable options/items and a private matching key; local evaluator never returns real proof/XP',()=>{
 for(const m of learningModules)for(const v of m.variants){
  assert.ok(v.scenario.length>40&&v.options.length>=3);assert.equal(new Set(v.options.map(o=>o.id)).size,v.options.length);
  const key=keys[v.id];assert.equal(key.moduleCode,m.code);assert.equal(key.version,v.version);assert.equal(key.kind,v.kind);
  assert.ok(v.options.every(o=>/^choice_[a-f0-9]{8}$/.test(o.id)), 'public option IDs must not encode the correct sequence');
  const body={moduleCode:m.code,variantId:v.id,version:v.version,response:key.expected};
  const result=evaluatePreview(body,keys);assert.equal(result.kind,'preview-pass');assert.equal(validReview(result),true);assert.equal('xp'in result,false);
  assert.equal(evaluatePreview({...body,response:{completed:true}},keys).kind,'preview-retry');
  for(const field of['xp','user_id','actor_id','completed'])assert.equal(evaluatePreview({...body,[field]:field==='xp'?999:'fake'},keys),null);
  assert.equal(evaluatePreview({...body,version:99},keys),null);assert.equal(evaluatePreview({...body,moduleCode:'another'},keys),null);
 }
});
test('variants cannot create a second logical module completion and alternate field cannot unlock path',()=>{
 const m=learningModules[0],done=new Set();for(const v of m.variants){assert.equal(evaluatePreview({moduleCode:m.code,variantId:v.id,version:v.version,response:keys[v.id].expected},keys).kind,'preview-pass');done.add(m.code);}
 assert.equal(done.size,1);assert.equal(canOpen(learningModules[1],done),true);assert.equal(canOpen(learningModules.find(m=>m.skill==='business'&&m.ordinal===2),done),false);
});
test('malformed response and fake production success fail closed at presentation boundary',()=>{
 for(const v of[null,true,[],{}, {kind:'success',feedback:'ok'},{kind:'preview-pass',feedback:''},{kind:'preview-pass',feedback:12},{kind:'preview-pass',feedback:'ok',xp:32}])assert.equal(validReview(v),false);
 assert.equal(validReview({kind:'preview-retry',feedback:'Yeniden incele.'}),true);
 assert.equal(evaluatePreview(null,keys),null);assert.equal(evaluatePreview({completed:true},keys),null);
 assert.equal(evaluatePreview({moduleCode:null,variantId:'__proto__',version:null,response:{}},keys),null);
});
test('learning tree has no production entrypoint/transport/assessment or XP activation import',()=>{
 const protectedFiles=['src/App.tsx','src/main.tsx','src/navigation.ts','vite.config.ts'];
 for(const f of protectedFiles)assert.doesNotMatch(readFileSync(f,'utf8'),/learning-preview|LearningCenter|domain\/learning|learning\/catalog/);
 function scan(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=dir+'/'+e.name;if(e.isDirectory())scan(p);else if(/\.tsx?$/.test(p))assert.doesNotMatch(readFileSync(p,'utf8'),/evaluatePreview|evaluation-private|expectedAnswer|createClient|localStorage|xp_c_process_rewards|record_test_xp_completion|fetch\(/);}}
 scan('src/learning');scan('src/components/learning');
 const server=readFileSync('tools/serve-learning-preview.mjs','utf8');assert.match(server,/host:'127\.0\.0\.1'/);assert.match(server,/pathname\.includes\('private'\)/);assert.match(server,/pathname\.startsWith\('\/@fs\/'\)/);
});
