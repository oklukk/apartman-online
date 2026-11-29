import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase,errorText} from '../../api';
import {remainingText} from '../../timed/model';
import './inventory.css';

type Location='carried'|'home';
type Item={id:string;code:string;title:string;category:'book'|'object';units:number;readCount:number;maxReads:number;canRead:boolean;acquiredAt:string};
type State={character:Item[];home:Item[];capacity:{used:number;max:number};active:{id:string;kind:string;title:string;startedAt:string;dueAt:string}|null};
const failText='Envanter bilgileri yüklenemedi. Yeniden deneyin.';

export function LiveInventory({location}:{location:Location}){
 const [data,setData]=useState<State|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const acting=useRef(false);
 const refresh=useCallback(async()=>{
  if(!supabase||acting.current)return;
  acting.current=true;setBusy(true);
  try{
   const result=await supabase.rpc('inventory_v1_snapshot');
   if(result.error)throw result.error;
   setData(result.data as State);setError('');
  }catch(e){setError(errorText(e)||failText);}
  finally{acting.current=false;setBusy(false);}
 },[]);
 useEffect(()=>{
  void refresh();
  const focus=()=>{void refresh();};
  window.addEventListener('focus',focus);
  return()=>window.removeEventListener('focus',focus);
 },[refresh]);
 const move=useCallback(async(item:Item,target:Location)=>{
  if(!supabase||acting.current)return;
  acting.current=true;setBusy(true);setError('');setNotice('');
  try{
   const result=await supabase.rpc('inventory_v1_move',{
    request_id:crypto.randomUUID(),item_id:item.id,to_location:target
   });
   if(result.error)throw result.error;
   setData(result.data as State);
   setNotice(target==='home'?'Eşya daire envanterine bırakıldı.':'Eşya karakter envanterine alındı.');
  }catch(e){setError(errorText(e)||failText);}
  finally{acting.current=false;setBusy(false);}
 },[]);
 const read=useCallback(async()=>{
  if(!supabase||acting.current)return;
  acting.current=true;setBusy(true);setError('');setNotice('');
  try{
   const result=await supabase.rpc('timed_v1_command',{
    operation:'start',request_id:crypto.randomUUID(),activity_kind:'book'
   });
   if(result.error)throw result.error;
   const reply=result.data as {accepted:boolean;message?:string};
   setNotice(reply.message || (reply.accepted?'Okuma başladı.':'Okuma başlatılamadı.'));
  }catch(e){setError(errorText(e)||failText);}
  finally{acting.current=false;setBusy(false);}
  // Refresh after the lock is released; the next view always comes from server truth.
  void refresh();
 },[refresh]);
 const items=data?(location==='carried'?data.character:data.home):[];
 return <section className="inventory-screen" aria-label={location==='carried'?'Karakter envanteri':'Daire envanteri'}>
  <header className="inventory-header">
   <span className="eyebrow">{location==='carried'?'Profilim':'Dairem'}</span>
   <h2>{location==='carried'?'Karakter Envanteri':'Daire Envanteri'}</h2>
   <p>{location==='carried'?'Yanında taşıdığın eşyalar.':'Dairende bıraktığın eşyalar.'}</p>
  </header>
  {data&&<div className="inventory-summary card">
   <strong>{location==='carried'?data.capacity.used+' / '+data.capacity.max+' taşıma birimi':'Daire deposu'}</strong>
   <span>{location==='carried'?'Kitaplar 1 birim yer kaplar. Kapasite dolduğunda yeni eşya taşıyamazsın.':'Eşyalarını istediğin zaman karakterine geri alabilirsin.'}</span>
   {location==='carried'&&<progress aria-label="Taşıma kapasitesi" max={data.capacity.max} value={data.capacity.used}/>}
  </div>}
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {!data?<p role="status">{error?'Envanter açılamadı.':'Envanter yükleniyor…'}</p>:items.length===0?
   <article className="card inventory-empty"><h3>{location==='carried'?'Üzerinde eşya bulunmuyor':'Dairende eşya bulunmuyor'}</h3>
    <p>{location==='carried'?'Kitapçıdan kitap alabilir veya dairedeki eşyalarını üzerine taşıyabilirsin.':'Karakter envanterindeki eşyaları buraya bırakabilirsin.'}</p>
    <a className="route-link" href={location==='carried'?'#/dairem/kutuphane':'#/profilim/envanter'}>{location==='carried'?'Kitapçıya git':'Karakter envanterini aç'}</a>
   </article>:
   <div className="inventory-grid">{items.map(item=><article className="card inventory-item" key={item.id}>
    <div className="inventory-book-icon" aria-hidden="true">▣</div>
    <div className="inventory-details"><h3>{item.title}</h3><p>{item.category==='book'?'Kitap':'Eşya'} · {item.units} taşıma birimi</p>
    {item.category==='book'&&<><p><strong>{item.readCount} / {item.maxReads} okundu</strong></p>
     <progress aria-label={item.title+' okuma ilerlemesi'} max={item.maxReads} value={item.readCount}/></>}
    <div className="inventory-actions">
     {item.category==='book'&&<button type="button" disabled={busy||!item.canRead||!!data.active} onClick={()=>{void read();}}>
      {!item.canRead?'Kitap tamamlandı':data.active?'Faaliyet devam ediyor':'Kitabı oku'}</button>}
     <button type="button" className="secondary" disabled={busy||(location==='home'&&data.capacity.used+item.units>data.capacity.max)}
      onClick={()=>{void move(item,location==='carried'?'home':'carried');}}>
      {location==='carried'?'Daireye bırak':'Üzerine al'}</button>
    </div></div>
   </article>)}</div>}
  {data?.active&&<article className="card inventory-active"><h3>Devam eden faaliyet: {data.active.title}</h3>
   <p>{remainingText(data.active.dueAt,new Date().toISOString())}</p></article>}
  <div className="inventory-footer">
   <a className="route-link" href={location==='carried'?'#/dairem/envanter':'#/profilim/envanter'}>{location==='carried'?'Daire envanterini gör':'Karakter envanterini gör'}</a>
   <button type="button" className="secondary" disabled={busy} onClick={()=>{void refresh();}}>Yenile</button>
  </div>
 </section>;
}
