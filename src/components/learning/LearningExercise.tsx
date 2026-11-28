import {useEffect,useRef,useState} from 'react';
import type {Lesson,LessonResponse,ReviewPort,ReviewResult} from '../../learning/model';
import {validReview} from '../../learning/model';
export function LearningExercise({moduleCode,lesson,port,onPass,onBack}:{moduleCode:string;lesson:Lesson;port:ReviewPort;onPass:()=>void;onBack:()=>void}){
 const [choice,setChoice]=useState(''),[steps,setSteps]=useState<string[]>([]),[pairs,setPairs]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false),[result,setResult]=useState<ReviewResult|null>(null),[error,setError]=useState('');
 const clearReview=()=>{setResult(null);setError('');};
 const request=useRef<AbortController|null>(null),inFlight=useRef(false),heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus({preventScroll:true});heading.current?.scrollIntoView({block:'start'});return()=>request.current?.abort();},[]);
 const valid=lesson.kind==='selection'?!!choice:lesson.kind==='ordering'?steps.length===lesson.options.length:lesson.items?.every(i=>pairs[i.id]);
 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();if(!valid||inFlight.current)return;
  const controller=new AbortController();request.current=controller;inFlight.current=true;setBusy(true);setError('');setResult(null);
  const response:LessonResponse=lesson.kind==='selection'?{choice}:lesson.kind==='ordering'?{steps}:{pairs};
  try{
   const value=await port.review(moduleCode,lesson,response,controller.signal);
   if(controller.signal.aborted)return;
   if(!validReview(value))throw new Error('invalid review');
   setResult(value);if(value.kind==='preview-pass')onPass();
  }catch{if(!controller.signal.aborted)setError('Denemen değerlendirilemedi. Yanıtların korundu; yeniden gönderebilirsin.');}
  finally{if(!controller.signal.aborted){setBusy(false);inFlight.current=false;}}
 };
 return <article className="card learning-exercise" aria-busy={busy}>
  <button className="text-button learning-back" type="button" onClick={()=>{request.current?.abort();onBack();}}>← Öğrenme yoluna dön</button>
  <div className="eyebrow">SENARYOYU DENE · ÜRETİMDE KAPALI</div>
  <h2 ref={heading} tabIndex={-1}>{lesson.title}</h2><p className="learning-scenario">{lesson.scenario}</p>
  <form onSubmit={submit}>
   <fieldset disabled={busy}>
    <legend>{lesson.kind==='selection'?'Nasıl ilerlersin?':lesson.kind==='ordering'?'Adımları seçerek sıraya koy':'Her bulguyu uygun seçenekle eşleştir'}</legend>
    {lesson.kind==='selection'&&<div className="learning-options">{lesson.options.map(o=><label className={'learning-option'+(choice===o.id?' selected':'')} key={o.id}><input type="radio" name={'choice-'+lesson.id} value={o.id} checked={choice===o.id} onChange={()=>{clearReview();setChoice(o.id);}}/><span>{o.label}</span></label>)}</div>}
    {lesson.kind==='ordering'&&<>
     <div className="learning-step-pool">{lesson.options.filter(o=>!steps.includes(o.id)).map(o=><button className="secondary" key={o.id} type="button" onClick={()=>{clearReview();setSteps([...steps,o.id]);}}>{o.label}</button>)}</div>
     <ol className="learning-ordered" aria-label="Seçtiğin sıra">{steps.map((id,i)=><li key={id}><span>{lesson.options.find(o=>o.id===id)?.label}</span><div className="learning-step-actions"><button className="secondary" type="button" disabled={i===0} aria-label={`${i+1}. adımı yukarı taşı`} onClick={()=>{clearReview();const next=[...steps];[next[i-1],next[i]]=[next[i],next[i-1]];setSteps(next);}}>↑</button><button className="secondary" type="button" aria-label={`${i+1}. adımı çıkar`} onClick={()=>{clearReview();setSteps(steps.filter(x=>x!==id));}}>Çıkar</button></div></li>)}</ol>
     {!steps.length&&<p className="subtle">İlk adımı yukarıdaki kartlardan seç. Sürüklemek zorunda değilsin.</p>}
    </>}
    {lesson.kind==='matching'&&<div className="learning-matches">{lesson.items?.map(i=><label key={i.id}><span id={lesson.id+'-'+i.id}>{i.label}</span><select aria-labelledby={lesson.id+'-'+i.id} value={pairs[i.id]||''} onChange={e=>{clearReview();setPairs({...pairs,[i.id]:e.target.value});}}><option value="">Bir karşılık seç</option>{lesson.options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>)}</div>}
   </fieldset>
   <div className="learning-submit"><button type="submit" disabled={!valid||busy}>{busy?'Deneme değerlendiriliyor…':'Yanıtımı değerlendir'}</button><small>Bu önizleme gerçek başarı veya XP kaydı oluşturmaz.</small></div>
  </form>
  {error&&<p className="learning-feedback error" role="alert">{error}</p>}
  <div role="status" aria-live="polite" aria-atomic="true">{result&&<div className={'learning-feedback '+(result.kind==='preview-pass'?'success':'retry')}><strong>{result.kind==='preview-pass'?'Deneme başarılı':'Bir kez daha düşün'}</strong><p>{result.feedback}</p>{result.kind==='preview-pass'&&<p>Yalnız bu önizlemedeki sonraki modül açıldı. Gerçek faaliyet, ödül hakkı veya XP oluşturulmadı.</p>}</div>}</div>
 </article>;
}
