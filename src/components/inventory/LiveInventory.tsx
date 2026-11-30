import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase,errorText} from '../../api';
import {remainingText} from '../../timed/model';
import {parseInventoryState,type InventoryLocation,type InventoryItem,type InventoryState} from '../../inventory/model';
import './inventory.css';
const failText='İşlem sonucu doğrulanamadı. Yeni işlem yapmadan önce durumu yenileyin.';
export function LiveInventory({location}:{location:InventoryLocation}){
 const[data,setData]=useState<InventoryState|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const acting=useRef(false),mounted=useRef(false);
 const refresh=useCallback(async()=>{
  if(!supabase||acting.current)return;acting.current=true;if(mounted.current)setBusy(true);
  try{const result=await supabase.rpc('inventory_v1_snapshot');if(result.error)throw result.error;const next=parseInventoryState(result.data);if(mounted.current){setData(next);setError('');}}
  catch(e){if(mounted.current)setError(errorText(e)||failText);}
  finally{acting.current=false;if(mounted.current)setBusy(false);}
 },[]);
 useEffect(()=>{
  mounted.current=true;void refresh();const focus=()=>{void refresh();},visible=()=>{if(document.visibilityState==='visible')void refresh();};
  window.addEventListener('focus',focus);document.addEventListener('visibilitychange',visible);
  return()=>{mounted.current=false;window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',visible);};
 },[refresh]);
 const move=useCallback(async(item:InventoryItem,target:InventoryLocation,quantity:number)=>{
  if(!supabase||acting.current)return;acting.current=true;setBusy(true);setError('');setNotice('');
  try{
   const request=crypto.randomUUID();
   const result=quantity===item.quantity?await supabase.rpc('inventory_v1_move',{request_id:request,item_id:item.id,to_location:target}):
    await supabase.rpc('inventory_v2_move',{request_id:request,item_id:item.id,to_location:target,quantity});
   if(result.error)throw result.error;const next=parseInventoryState(result.data);if(mounted.current){setData(next);setNotice(target==='home'?'Eşya daire envanterine bırakıldı.':'Eşya karakter envanterine alındı.');}
  }catch(e){if(mounted.current)setError(errorText(e)||failText);}
  finally{acting.current=false;if(mounted.current)setBusy(false);}
 },[]);
 const read=useCallback(async()=>{
  if(!supabase||acting.current)return;acting.current=true;setBusy(true);setError('');setNotice('');
  try{const result=await supabase.rpc('timed_v1_command',{operation:'start',request_id:crypto.randomUUID(),activity_kind:'book'});if(result.error)throw result.error;
   const reply=result.data as {accepted?:unknown;message?:unknown}|null;if(!reply||typeof reply.accepted!=='boolean')throw Error(failText);
   if(mounted.current)setNotice(typeof reply.message==='string'?reply.message:reply.accepted?'Okuma başladı.':'Okuma şu anda başlatılamıyor.');
  }catch(e){if(mounted.current)setError(errorText(e)||failText);}
  finally{acting.current=false;if(mounted.current)setBusy(false);}
  void refresh();
 },[refresh]);
 return <InventoryPanel data={data} location={location} busy={busy} error={error} notice={notice} onMove={(item,target,quantity)=>{void move(item,target,quantity);}} onRead={()=>{void read();}} onRefresh={()=>{void refresh();}}/>;
}
export function InventoryPanel({data,location,busy,error,notice,onMove,onRead,onRefresh}:{data:InventoryState|null;location:InventoryLocation;busy:boolean;error:string;notice:string;onMove:(item:InventoryItem,target:InventoryLocation,quantity:number)=>void;onRead:()=>void;onRefresh:()=>void}){
 const[elapsed,setElapsed]=useState(0),checked=useRef('');
 useEffect(()=>{setElapsed(0);const start=performance.now(),interval=setInterval(()=>setElapsed(performance.now()-start),1000);return()=>clearInterval(interval);},[data?.serverNow]);
 useEffect(()=>{if(!data?.active)checked.current='';else if(!busy&&!error&&checked.current!==data.active.id&&Date.parse(data.active.dueAt)<=Date.parse(data.serverNow)+elapsed){checked.current=data.active.id;onRefresh();}},[data,busy,error,elapsed,onRefresh]);
 const items=data?(location==='carried'?data.character:data.home):[],capacity=data?.capacities[location];
 return <section className="inventory-screen" aria-label={location==='carried'?'Karakter envanteri':'Daire envanteri'}>
  <header className="inventory-header"><span className="eyebrow">{location==='carried'?'Profilim':'Dairem'}</span><h2>{location==='carried'?'Karakter Envanteri':'Daire Envanteri'}</h2><p>{location==='carried'?'Yanında taşıdığın eşyalar.':'Kendi dairende sakladığın eşyalar.'}</p></header>
  {capacity&&<div className="inventory-summary card"><strong>{capacity.used} / {capacity.max} birim</strong><span>Toplam ağırlık, birim ağırlık × adet ile hesaplanır.</span><progress aria-label={location==='carried'?'Karakter kapasitesi':'Daire kapasitesi'} max={capacity.max} value={capacity.used}/></div>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!data?<p role="status">{error?'Envanter açılamadı.':'Envanter yükleniyor…'}</p>:items.length===0?<article className="card inventory-empty"><h3>{location==='carried'?'Üzerinde eşya bulunmuyor':'Dairende eşya bulunmuyor'}</h3><p>{location==='carried'?'Kitapçıdan kitap alabilir veya dairedeki eşyalarını üzerine taşıyabilirsin.':'Karakter envanterindeki eşyaları buraya bırakabilirsin.'}</p><a className="route-link" href={location==='carried'?'#/dairem/kutuphane':'#/profilim/envanter'}>{location==='carried'?'Kitapçıya git':'Karakter envanterini aç'}</a></article>:
   <div className="inventory-grid">{items.map(item=><ItemCard key={item.id} item={item} location={location} data={data} disabled={busy||!!error} onMove={onMove} onRead={onRead}/>)}</div>}
  {data?.active&&<article className="card inventory-active"><h3>Devam eden faaliyet: {data.active.title}</h3><p role="timer">{remainingText(data.active.dueAt,data.serverNow,elapsed)}</p><p>Çevrimdışıyken de ilerler. Süre dolduğunda veya döndüğünde sunucudan kontrol edilir.</p></article>}
  <div className="inventory-footer"><a className="route-link" href={location==='carried'?'#/dairem/envanter':'#/profilim/envanter'}>{location==='carried'?'Daire envanterini gör':'Karakter envanterini gör'}</a><button type="button" className="secondary" disabled={busy} onClick={onRefresh}>Yenile</button></div>
 </section>;
}
function ItemCard({item,location,data,disabled,onMove,onRead}:{item:InventoryItem;location:InventoryLocation;data:InventoryState;disabled:boolean;onMove:(item:InventoryItem,target:InventoryLocation,quantity:number)=>void;onRead:()=>void}){
 const[quantity,setQuantity]=useState(1);useEffect(()=>{setQuantity(q=>Math.min(q,item.quantity));},[item.quantity]);
 const target=location==='carried'?'home':'carried',capacity=data.capacities[target],valid=Number.isInteger(quantity)&&quantity>=1&&quantity<=item.quantity;
 const fits=valid&&capacity.used+item.units*quantity<=capacity.max;
 return <article className="card inventory-item"><div className="inventory-book-icon" aria-hidden="true">{item.category==='book'?'▣':'◇'}</div><div className="inventory-details"><h3>{item.title}</h3><p>{item.typeTitle} · {item.quantity} adet</p><p>Birim ağırlık: {item.units} · Toplam: {item.totalUnits} birim</p>
 {item.category==='book'&&<><p><strong>{item.reading?'Okunuyor':item.readCount===3?'Okundu':'Satın alındı'} · {item.readCount} / {item.maxReads} okundu</strong></p><progress aria-label={item.title+' okuma ilerlemesi'} max={item.maxReads||3} value={item.readCount||0}/></>}
 {item.quantity>1&&<label className="inventory-quantity">Taşınacak adet<input type="number" min={1} max={item.quantity} step={1} aria-invalid={!valid} value={Number.isNaN(quantity)?'':quantity} disabled={disabled} onChange={e=>setQuantity(e.currentTarget.valueAsNumber)}/></label>}
 <div className="inventory-actions">{item.category==='book'&&<button type="button" disabled={disabled||!item.canRead||!!data.active} onClick={onRead}>{item.reading?'Okunuyor':!item.canRead?'Okumaya kapalı':data.active?'Faaliyet devam ediyor':'Kitabı oku'}</button>}
 <button type="button" className="secondary" disabled={disabled||item.reading||!fits} onClick={()=>onMove(item,target,quantity)}>{location==='carried'?'Daireye bırak':'Üzerine al'}</button></div>
 {item.reading?<p className="inventory-help">Okuma sürerken bu kitabı taşıyamazsın.</p>:!fits&&valid?<p className="inventory-help">Hedef envanterde bu adet için yeterli yer yok.</p>:null}
 </div></article>;
}
