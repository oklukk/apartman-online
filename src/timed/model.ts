// Closed preview contract. Never imported by the production App/navigation.
export type ActivityKind='book'|'private_lesson'|'university'|'practice';
export interface JournalEntry {id:string;kind:ActivityKind;text:string;occurredAt:string}
export interface PublicJournal {profileId?:string;username?:string;unavailable?:boolean;journal:JournalEntry[]}
export interface TimedState extends PublicJournal {
 serverNow:string;profileId:string;username:string;walletBalance:number;
 skill:{code:string;name:string;level:number;xp:number;learned:boolean;nextXp:number|null};
 book:{owned:boolean;title:string;price:number;readCount:number;closed:boolean;location?:'carried'|'home'|null;status?:'not_owned'|'owned'|'reading'|'read';purchaseAvailable?:boolean};
 activities:{kind:ActivityKind;title:string;provider:string;hours:number;baseXp:number;cost:number;minLevel:number;maxLevel:number;todayCompletions:number;available:boolean}[];
 active:{id:string;kind:ActivityKind;title:string;startedAt:string;dueAt:string}|null;
}
export type TimedCommand={operation:'buy_book';requestId:string}|{operation:'start';requestId:string;kind:ActivityKind};
export interface TimedResult {accepted:boolean;message?:string;replayed?:boolean;state:TimedState}
export function remainingText(dueAt:string,serverNow:string,elapsedMs=0):string{
 const minutes=Math.max(0,Math.ceil((Date.parse(dueAt)-Date.parse(serverNow)-elapsedMs)/60000));
 if(!minutes)return 'Süre doldu · sunucudan kontrol ediliyor';
 return `${Math.floor(minutes/60)} sa ${minutes%60} dk kaldı`;
}
export function efficiency(completions:number){return completions===0?100:completions===1?35:15;}
