export type InventoryLocation='carried'|'home';
export interface InventoryItem {id:string;code:string;title:string;category:string;typeTitle:string;units:number;quantity:number;totalUnits:number;location:InventoryLocation;readCount:number|null;maxReads:number|null;canRead:boolean;reading:boolean;acquiredAt:string}
export interface InventoryState {version:2;serverNow:string;character:InventoryItem[];home:InventoryItem[];capacities:Record<InventoryLocation,{used:number;max:number}>;active:{id:string;kind:string;title:string;startedAt:string;dueAt:string}|null}
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const integer=(x:unknown,min=0):x is number=>Number.isSafeInteger(x)&&Number(x)>=min;
// Presentation validation is not authorization; the server owns all quantities,
// capacities, weights and identities. Reject an unavailable/older RPC contract.
export function parseInventoryState(value:unknown):InventoryState{
 if(!object(value)||value.version!==2||typeof value.serverNow!=='string'||!Number.isFinite(Date.parse(value.serverNow))||!object(value.capacities))throw Error('Envanter güncellemesi henüz hazır değil. Durumu yeniden kontrol edin.');
 for(const kind of['carried','home']as const){
  const cap=value.capacities[kind],items=value[kind==='carried'?'character':'home'];
  if(!object(cap)||!integer(cap.used)||!integer(cap.max,1)||cap.used>cap.max||!Array.isArray(items))throw Error('Envanter kapasitesi doğrulanamadı.');
  let total=0;
  for(const item of items){
   if(!object(item)||!['id','code','title','category','typeTitle','acquiredAt'].every(k=>typeof item[k]==='string')||item.location!==kind||!integer(item.quantity,1)||!integer(item.units,1)||!integer(item.totalUnits,1)||item.totalUnits!==item.units*item.quantity||typeof item.reading!=='boolean'||typeof item.canRead!=='boolean')throw Error('Eşya bilgisi doğrulanamadı.');
   if(item.category==='book'&&(!integer(item.readCount)||item.maxReads!==3||item.readCount>3))throw Error('Kitap ilerlemesi doğrulanamadı.');
   total+=item.totalUnits;
  }
  if(total!==cap.used)throw Error('Envanter toplamı doğrulanamadı.');
 }
 if(value.active!==null&&(!object(value.active)||!['id','kind','title','startedAt','dueAt'].every(k=>typeof(value.active as Record<string,unknown>)[k]==='string')||!Number.isFinite(Date.parse(String(value.active.dueAt)))))throw Error('Faaliyet bilgisi doğrulanamadı.');
 return value as unknown as InventoryState;
}
