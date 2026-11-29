// Real component SSR/model checks; browser acceptance is separate.
import assert from'node:assert/strict';import React from'react';import{renderToStaticMarkup}from'react-dom/server';import{createServer}from'vite';
const vite=await createServer({server:{middlewareMode:true},appType:'custom'});
try{
 const{InventoryPanel}=await vite.ssrLoadModule('/src/components/inventory/LiveInventory.tsx'),{parseInventoryState}=await vite.ssrLoadModule('/src/inventory/model.ts');
 const item={id:'book',code:'book.plumbing.intro',title:'Tesisatçılığa Giriş',category:'book',typeTitle:'Kitap',units:1,quantity:1,totalUnits:1,location:'carried',readCount:1,maxReads:3,canRead:true,reading:false,acquiredAt:'2026-11-30T06:00:00Z'};
 const tool={...item,id:'tools',code:'tool.small',title:'Küçük araç',category:'small_tool',typeTitle:'Küçük araç',units:2,quantity:3,totalUnits:6,readCount:null,maxReads:null,canRead:false};
 const data={version:2,serverNow:item.acquiredAt,character:[item,tool],home:[],capacities:{carried:{used:7,max:10},home:{used:0,max:50}},active:null};
 assert.deepEqual(parseInventoryState(data),data);
 for(const mutate of[d=>{d.capacities.carried.used=8;},d=>{d.character[0].totalUnits=10;},d=>{d.character[1].quantity=-1;},d=>{d.capacities.home.max=0;},d=>{d.version=1;}]){const bad=structuredClone(data);mutate(bad);assert.throws(()=>parseInventoryState(bad));}
 const props={data,location:'carried',busy:false,error:'',notice:'',onMove(){},onRead(){},onRefresh(){}};
 const render=p=>renderToStaticMarkup(React.createElement(InventoryPanel,p));
 const char=render(props);assert.match(char,/7 \/ 10 birim/);assert.match(char,/3 adet/);assert.match(char,/Toplam: 6 birim/);assert.match(char,/Taşınacak adet/);assert.equal((char.match(/>Kitabı oku</g)||[]).length,1);assert.ok(!char.includes('>Kullan<'));
 const home=render({...props,location:'home'});assert.match(home,/0 \/ 50 birim/);assert.match(home,/Dairende eşya bulunmuyor/);assert.match(home,/Daire kapasitesi/);
 const active=render({...props,data:{...data,active:{id:'read',kind:'book',title:'Kitap okuma',startedAt:data.serverNow,dueAt:'2026-11-30T08:00:00Z'},character:[{...item,reading:true},tool]}});
 assert.match(active,/2 sa 0 dk kaldı/);assert.match(active,/Okuma sürerken bu kitabı taşıyamazsın/);
 assert.match(render({...props,error:'Belirsiz işlem'}),/role="alert"/);assert.match(render({...props,data:null}),/Envanter yükleniyor/);
 console.log('PASS inventory UI/model:10/50 capacities, weighted quantities, empty/error/loading states, active reading and no fake use action.');
}finally{await vite.close();}
