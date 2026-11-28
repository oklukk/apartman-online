// Disposable synthetic rubrics, NOT reviewed production curriculum/secrets.
// Never imports the old preview evaluation-private.json or draft answer fixture.
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
export async function assessmentFixtures(){
 const code=ts.transpileModule(await readFile('src/learning/content.ts','utf8'),{compilerOptions:{target:99,module:99}}).outputText;
 const {learningModules}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 return learningModules.map(m=>({...m,variants:m.variants.map(v=>{
  // Fresh opaque aliases per test run: DB-only synthetic assessment content.
  // The first displayed option / displayed order is the test oracle, deliberately
  // not a claim that these are the right educational answers to the public scenarios.
  const options=v.options.map(o=>({id:'test_'+crypto.randomUUID().replaceAll('-',''),label:o.label}));
  const items=v.items?.map(i=>({id:'test_'+crypto.randomUUID().replaceAll('-',''),label:i.label}));
  const question={...v,scenario:'SENTETİK TEST: '+v.scenario,options,...(items?{items}:{})};
  const expected=v.kind==='selection'?{choice:options[0].id}:v.kind==='ordering'?{steps:options.map(o=>o.id)}:{pairs:Object.fromEntries(items.map((i,n)=>[i.id,options[n%options.length].id]))};
  return {question,expected};
 })}));
}
export async function installAssessmentFixtures(db,modules){
 for(const m of modules){
  await db.query('insert into private.learning_modules(code,skill_code,ordinal,prerequisite_code)values($1,$2,$3,$4)',[m.code,m.skill,m.ordinal,m.prerequisite]);
  for(const v of m.variants)await installVariant(db,m.code,v);
 }
}
export async function installVariant(db,module,v){
 await db.query(`insert into private.learning_assessment_definitions(module_code,variant_id,revision,provenance,approval_ref,question,expected_answer,pass_feedback,retry_feedback,definition_hash)
 values($1,$2,$3,'synthetic_disposable','Disposable content approval; NOT production',$4,$5,'Deneme ölçütü sağlandı; XP verilmedi.','Deneme ölçütünü yeniden incele; başarı oluşmadı.',decode(repeat('00',32),'hex'))`,[module,v.question.id,v.question.version,v.question,v.expected]);
}
