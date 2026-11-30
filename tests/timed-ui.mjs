// Actual component rendering plus pure time/fatigue helpers. No claimed Auth E2E.
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const vite=await createServer({server:{middlewareMode:true},appType:'custom'});
try{
 const{TimedSkills}=await vite.ssrLoadModule('/src/components/timed/TimedSkills.tsx');
 const{CharacterJournal}=await vite.ssrLoadModule('/src/components/timed/CharacterJournal.tsx');
 const{remainingText,efficiency}=await vite.ssrLoadModule('/src/timed/model.ts');
 assert.deepEqual([0,1,2,7].map(efficiency),[100,35,15,15]);
 assert.equal(remainingText('2026-11-30T08:00:00Z','2026-11-30T06:00:00Z'),'2 sa 0 dk kaldı');
 assert.match(remainingText('2026-11-30T08:00:00Z','2026-11-30T09:00:00Z'),/Süre doldu/);
 const data={profileId:'own',username:'Deniz',serverNow:'2026-11-30T06:00:00Z',walletBalance:300,skill:{code:'plumbing',name:'Tesisatçılık',level:0,xp:8,learned:true,nextXp:20},book:{owned:true,title:'Tesisatçılığa Giriş',price:30,readCount:1,closed:false},activities:[{kind:'book',title:'Tesisatçılığa Giriş',provider:'Daire kütüphanesi',hours:2,baseXp:8,cost:0,minLevel:0,maxLevel:2,todayCompletions:1,available:true}],active:null,journal:[]};
 const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));
 const common={data,busy:false,onCommand:()=>{},onRefresh:()=>{}};
 const skill=render(TimedSkills,{...common,section:'skills'});assert.match(skill,/Öğrenildi/);assert.match(skill,/8 XP/);assert.match(skill,/%35/);assert.match(skill,/→ 2 XP/);assert.ok(!/Sınavı başlat|70 XP|110 XP|haftalık 7/.test(skill));
 const unknown=render(TimedSkills,{...common,section:'skills',data:{...data,skill:{...data.skill,xp:0,level:0,learned:false}}});
 assert.match(unknown,/Henüz öğrenilmiş bir yeteneğin bulunmuyor/);assert.ok(!unknown.includes('timed-skill'));assert.ok(!unknown.includes('Tesisatçılık'));assert.ok(!unknown.includes('Özel ders'));
 assert.match(render(TimedSkills,{...common,section:'library'}),/1\/3 okundu/);
 const closed=render(TimedSkills,{...common,section:'library',data:{...data,book:{...data.book,closed:true}}});assert.match(closed,/Bu kitap artık gelişimine katkı sağlamıyor/);assert.match(closed,/href="#\/profilim\/envanter"/);
 assert.match(render(CharacterJournal,{data}),/Hikâyen yeni başlıyor/);
 const journal=render(CharacterJournal,{data:{...data,journal:[{id:'entry',kind:'book',occurredAt:data.serverNow,text:'Bugün <güvenli> bir kitap okudum.'}]}});assert.match(journal,/&lt;güvenli&gt;/);assert.ok(!journal.includes('walletBalance'));
 assert.match(render(CharacterJournal,{data:{unavailable:true,journal:[]}}),/erişilemiyor/);
 console.log('PASS timed UI: learned level0, countdown, fatigue rounding, bookstore3-stage closure and inventory navigation, empty/private journal and safe text rendering.');
}finally{await vite.close();}
