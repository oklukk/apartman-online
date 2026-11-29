import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase,errorText} from '../../api';
import {TimedSkills} from './TimedSkills';
import {CharacterJournal} from './CharacterJournal';
import type {TimedCommand,TimedResult,TimedState,PublicJournal} from '../../timed/model';
import './timed.css';

const unavailable='Yetenek hizmetine şu anda ulaşılamıyor. İşlem tekrarı yapmadan önce durumu yenileyin.';

// These RPCs derive identity and session from the verified Supabase JWT on the server.
// Never send actor_id, user_id, XP, completion timestamps, or wallet amounts from the client.
export function LiveTimedScreen({section}:{section:'skills'|'library'}){
 const [data,setData]=useState<TimedState|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const sending=useRef(false);
 const refresh=useCallback(async()=>{
  if(!supabase||sending.current)return;
  sending.current=true;setBusy(true);
  try{
   const result=await supabase.rpc('timed_v1_snapshot',{target_profile:null});
   if(result.error)throw result.error;
   setData(result.data as TimedState);setError('');
  }catch(e){setError(errorText(e)||unavailable);}
  finally{sending.current=false;setBusy(false);}
 },[]);
 useEffect(()=>{
  void refresh();
  const focus=()=>{void refresh();};
  window.addEventListener('focus',focus);
  return()=>window.removeEventListener('focus',focus);
 },[refresh]);
 const command=useCallback(async(cmd:TimedCommand)=>{
  if(!supabase||sending.current)return;
  sending.current=true;setBusy(true);setError('');setMessage('');
  try{
   const result=await supabase.rpc('timed_v1_command',{
    operation:cmd.operation,request_id:cmd.requestId,
    activity_kind:cmd.operation==='start'?cmd.kind:null,
   });
   if(result.error)throw result.error;
   const value=result.data as TimedResult;
   setData(value.state);setMessage(value.message||'Durum güncellendi.');
  }catch(e){
   setError(errorText(e)||unavailable);
   setMessage('İşlem sonucu belirsizse önce durumu kontrol edin; aynı işlemi arka arkaya başlatmayın.');
  }finally{sending.current=false;setBusy(false);}
 },[]);
 return <section className="timed-prototype" aria-label={section==='skills'?'Yetenekler':'Kitapçı ve Kütüphane'}>
  <header className="timed-heading">
   <span className="eyebrow">Dairem</span>
   <h2>{section==='skills'?'Yetenekler':'Kitapçı / Kütüphane'}</h2>
   <p>{section==='skills'?'Öğrendikçe yeteneklerin burada görünür.':'Kitap satın al ve okumaya başla.'}</p>
  </header>
  {error&&<p role="alert">{error} <button type="button" className="secondary" onClick={()=>{void refresh();}}>Durumu yeniden kontrol et</button></p>}
  {message&&<p role="status">{message}</p>}
  {!data?(error?<p role="status">Yetenek bilgileri yüklenemedi. Durumu yeniden kontrol edin.</p>:<p role="status">Yetenek bilgileri yükleniyor…</p>):
   <TimedSkills data={data} section={section} busy={busy||!!error} onCommand={cmd=>{void command(cmd);}} onRefresh={refresh}/>}
 </section>;
}

export function LiveCharacterJournal({profileId,enabled}:{profileId:string;enabled:boolean}){
 const [data,setData]=useState<PublicJournal|null>(null);
 const [error,setError]=useState('');
 useEffect(()=>{
  if(!enabled||!profileId||!supabase)return;
  let cancelled=false;
  const refresh=async()=>{
   try{
    const result=await supabase!.rpc('timed_v1_snapshot',{target_profile:profileId});
    if(result.error)throw result.error;
    if(!cancelled){setData(result.data as PublicJournal);setError('');}
   }catch(e){if(!cancelled)setError(errorText(e));}
  };
  void refresh();
  const focus=()=>{void refresh();};
  window.addEventListener('focus',focus);
  return()=>{cancelled=true;window.removeEventListener('focus',focus);};
 },[enabled,profileId]);
 if(!enabled||!profileId)return null;
 return <section className="timed-prototype" aria-label="Karakter günlüğü">
  {error&&<p role="status">Günlük şu anda görüntülenemiyor. {error}</p>}
  {data?<CharacterJournal data={data}/>:!error?<p role="status">Karakter günlüğü yükleniyor…</p>:null}
 </section>;
}
