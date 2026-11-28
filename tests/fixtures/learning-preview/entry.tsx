// Review entry only: the production main.tsx never imports this tree.
import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {App} from '../../../src/App';
import {AppShell} from '../../../src/components/AppShell';
import {LearningCenter} from '../../../src/components/learning/LearningCenter';
import {skillNames,type SkillCode,type ReviewPort} from '../../../src/learning/model';
import {learningModules} from '../../../src/learning/catalog';
import {useAppearance} from '../../../src/useAppearance';
import {exampleProgress} from './progress';
import {supabase} from '../navigation/api';
const href=(skill:SkillCode,code?:string)=>'#/dairem/yetenekler/'+skill+(code?'/'+encodeURIComponent(code):'');
const port:ReviewPort={async review(moduleCode,lesson,response,signal){
 const res=await fetch(import.meta.env.BASE_URL+'__learning-preview__/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({moduleCode,variantId:lesson.id,version:lesson.version,response}),signal});
 if(!res.ok)throw new Error('Review unavailable');return res.json();
}};
function Preview({hash}:{hash:string}){
 const {theme,setTheme}=useAppearance();
 const scenario=new URLSearchParams(location.search).get('preview')||'initial';
 const [rawSkill,rawCode]=hash.slice('#/dairem/yetenekler/'.length).split('/');
 const skill:SkillCode=Object.hasOwn(skillNames,rawSkill)?rawSkill as SkillCode:'plumbing';
 let code:string|undefined;try{code=rawCode?decodeURIComponent(rawCode):undefined;}catch{code=undefined;}
 const validCode=!code||learningModules.some(m=>m.code===code&&m.skill===skill);
 const [state,setState]=useState<'ready'|'loading'|'error'>(scenario==='error'?'error':scenario==='loading'?'loading':'ready');
 return <AppShell route={{page:'home',section:'yetenekler'}} access={{authenticated:true,resident:true,staff:false}} name="Deniz" userId="fixture-player" building="Çınar Apartmanı" live="Yerel önizleme · canlı bağlantı yok" busy={false} theme={theme} onTheme={setTheme} onSignOut={()=>{void supabase.auth.signOut().then(()=>{location.hash='#/bugun';});}}>
  <details className="learning-review-tools"><summary>İnceleme seçenekleri</summary><div className="learning-review-toolbar" aria-label="İnceleme araçları"><label>Örnek durum<select value={scenario} onChange={e=>{const u=new URL(location.href);u.searchParams.set('preview',e.target.value);location.href=u.href;}}><option value="initial">İlk öğrenme</option><option value="pending">Başarılı faaliyet · bekleyen XP</option><option value="paid">Ödenmiş ödül</option><option value="level3">Seviye 3 örneği</option><option value="error">Yükleme hatası</option><option value="loading">Yükleniyor</option></select></label><label>Tema<select aria-label="Tema" value={theme} onChange={e=>setTheme(e.target.value as typeof theme)}><option value="system">Sistem</option><option value="light">Açık</option><option value="dark">Koyu</option></select></label><small>Örnek dönem: Salı · Gerçek zaman hesabı yapılmıyor.</small></div></details>
  <nav className="section-nav" aria-label="Alt bölümler">{[['daire','Daire'],['isler','İşler'],['cuzdan','Cüzdan'],['yetenekler','Yetenekler']].map(([key,label])=><a key={key} href={key==='yetenekler'?href(skill):'#/dairem/'+key} aria-current={key==='yetenekler'?'page':undefined}>{label}</a>)}</nav>
  {!validCode?<article className="card"><h1>Öğrenme içeriği bulunamadı</h1><p>Bu bağlantı önizlemedeki bir modüle ait değil.</p><a className="route-link" href={href(skill)}>Öğrenme yoluna dön</a></article>:state==='error'?<article className="card"><h1>Yetenekler</h1><p role="alert">Örnek ilerleme yüklenemedi. Gerçek hesabın etkilenmedi.</p><button type="button" onClick={()=>setState('ready')}>Yeniden dene</button></article>:state==='loading'?<article className="card" role="status"><h1>Yetenekler</h1><p>Örnek ilerleme hazırlanıyor…</p><button type="button" onClick={()=>setState('ready')}>İnceleme verisini göster</button></article>:<LearningCenter progress={exampleProgress(scenario)} port={port} skill={skill} moduleCode={code} onSkill={k=>{location.hash=href(k);}} onModule={m=>{location.hash=href(skill,m);}}/>}
 </AppShell>;
}
function Root(){
 const [hash,setHash]=useState(location.hash),[signedIn,setSignedIn]=useState(true);
 useEffect(()=>{const read=()=>{setHash(location.hash);void supabase.auth.getSession().then(value=>{const data=value.data;setSignedIn(!!data&&typeof data==='object'&&'session'in data&&!!data.session);});};window.addEventListener('hashchange',read);return()=>window.removeEventListener('hashchange',read);},[]);
 return signedIn&&hash.startsWith('#/dairem/yetenekler')?<Preview hash={hash}/>:<App/>;
}
if(!location.hash)location.hash=href('plumbing');
createRoot(document.getElementById('preview-root')!).render(<Root/>);
