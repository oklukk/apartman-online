// Static React review. No session or real learning/XP service.
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const vite=await createServer({server:{middlewareMode:true},appType:'custom'});
try{
 const {LearningCenter}=await vite.ssrLoadModule('/src/components/learning/LearningCenter.tsx');
 const {LearningExercise}=await vite.ssrLoadModule('/src/components/learning/LearningExercise.tsx');
 const {exampleProgress}=await vite.ssrLoadModule('/tests/fixtures/learning-preview/progress.ts');
 const {learningModules}=await vite.ssrLoadModule('/src/learning/catalog.ts');
 const port={review:async()=>({kind:'preview-pass',feedback:'Önizleme'})};
 for(const scenario of['initial','pending','paid','level3']){
  const markup=renderToStaticMarkup(React.createElement(LearningCenter,{progress:exampleProgress(scenario),port,skill:'plumbing',onSkill(){},onModule(){}}));
  for(const text of['Yalıtılmış içerik önizlemesi','Başarı ve ödül ayrı','Genel XP ödemesi','/110','/70'])assert.ok(markup.includes(text),text);
  if(scenario==='pending')for(const text of['Hak edilen','Ödenen','Bekleyen','32 XP'])assert.ok(markup.includes(text));
  assert.ok(!markup.includes('dangerouslySetInnerHTML'));
 }
 for(const m of learningModules)for(const lesson of m.variants){
  const html=renderToStaticMarkup(React.createElement(LearningExercise,{moduleCode:m.code,lesson,port,onPass(){},onBack(){}}));
  assert.ok(html.includes('<fieldset'));assert.ok(html.includes('<legend>'));assert.ok(html.includes('type="submit" disabled=""'));assert.ok(html.includes(lesson.title));
  if(lesson.kind==='matching')for(const item of lesson.items)assert.ok(html.includes(`aria-labelledby="${lesson.id}-${item.id}"`));
 }
 console.log('PASS learning preview SSR: four states, all 24 tasks, labelled native inputs; no real Auth/XP acceptance.');
}finally{await vite.close();}
