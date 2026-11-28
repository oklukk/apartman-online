import type {ProgressView} from '../../../src/learning/model';
import {learningModules} from '../../../src/learning/catalog';
export function exampleProgress(scenario:string):ProgressView {
 const skillCodes=['plumbing','business','basic_teaching','advanced_teaching'] as const;
 return {source:'preview-fixture',generalXp:scenario==='pending'?60:scenario==='paid'?32:0,
  skills:skillCodes.map(skill=>{
   const level=skill==='plumbing'?(scenario==='level3'?3:scenario==='pending'?2:scenario==='paid'?1:0):0;
   const starterCount=level===3?3:level>0?1:0;
   return {skill,level,xp:skill==='plumbing'?(scenario==='level3'?142:scenario==='pending'?60:scenario==='paid'?32:0):0,
    nextXp:[20,60,140,260][level],starterCount,completedModules:learningModules.filter(m=>m.skill===skill&&m.ordinal<=starterCount).map(m=>m.code),
    practicesToday:scenario==='pending'&&skill==='plumbing'?1:0,practicesWeek:scenario==='pending'&&skill==='plumbing'?1:0,unlockedWeek:2,
    dailyXp:skill==='plumbing'?(scenario==='pending'?60:scenario==='paid'?32:0):0,
    missing:level===3?['Seviye 4 için 260 XP','Bir orta eğitim ve üç başarılı orta uygulama']:[`Seviye ${level+1} için ${[20,60,140][level]} birikimli XP`,'Seviye 3 için üç farklı başlangıç modülünün başarısı']};
  }),
  rewards:scenario==='pending'?[{title:'Güvenli vanayı seç',earned:32,paid:0,pending:32,reason:'Örnek faaliyet başarılı. Alanın günlük 70 XP sınırına tam 32 XP sığmadığı için ödül bekliyor; kısmi ödeme yapılmadı.'}]:scenario==='paid'?[{title:'Güvenli vanayı seç',earned:32,paid:32,pending:0,reason:'Örnek hak daha sonraki uygun ödeme döneminde tam ödendi. Bu önizleme gerçek ödeme yapmadı.'}]:[]};
}
