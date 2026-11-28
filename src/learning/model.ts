// Presentation contracts only. No Auth identity, award, persistence or XP authority.
export const skillNames = {plumbing:'Tesisatçılık',business:'İşletmecilik',basic_teaching:'Temel Öğreticilik',advanced_teaching:'İleri Öğreticilik'} as const;
export type SkillCode = keyof typeof skillNames;
export type Option = {id:string;label:string};
export type Lesson = {id:string;version:number;title:string;scenario:string;kind:'selection'|'ordering'|'matching';options:Option[];items?:Option[]};
export type LearningModule = {code:string;skill:SkillCode;ordinal:number;prerequisite:string|null;title:string;goal:string;variants:Lesson[]};
export type LessonResponse = {choice:string}|{steps:string[]}|{pairs:Record<string,string>};
export type ReviewResult = {kind:'preview-pass'|'preview-retry';feedback:string};
export type ReviewPort = {review:(moduleCode:string,lesson:Lesson,response:LessonResponse,signal:AbortSignal)=>Promise<unknown>};
export type SkillView = {skill:SkillCode;level:number;xp:number;nextXp:number;starterCount:number;completedModules:string[];practicesToday:number;practicesWeek:number;unlockedWeek:number;dailyXp:number;missing:string[]};
export type ProgressView = {source:'preview-fixture';generalXp:number;skills:SkillView[];rewards:{title:string;earned:number;paid:number;pending:number;reason:string}[]};
export function validReview(value:unknown):value is ReviewResult {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const v=value as Record<string,unknown>;
  return Object.keys(v).length===2&&(v.kind==='preview-pass'||v.kind==='preview-retry')&&typeof v.feedback==='string'&&v.feedback.trim().length>0&&v.feedback.length<=2000;
}
export function canOpen(module:LearningModule,completed:ReadonlySet<string>):boolean {return !module.prerequisite||completed.has(module.prerequisite);}
