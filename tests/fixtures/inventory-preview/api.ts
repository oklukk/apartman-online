// Synthetic App/Auth fixture around REAL disposable inventory/learning SQL.
// No production Supabase client/config and no claim of browser Auth acceptance.
import {supabase as base}from'../navigation/api';
export * from '../navigation/api';
export const supabase={...base,rpc:(name:string,args?:Record<string,unknown>)=>{
 if(!['inventory_v1_snapshot','inventory_v1_move','inventory_v2_move','timed_v1_snapshot','timed_v1_command'].includes(name))return base.rpc(name,args);
 return fetch(import.meta.env.BASE_URL+'__inventory-preview__/rpc',{method:'POST',headers:{'Content-Type':'application/json','X-Apartman-Preview':'inventory'},body:JSON.stringify({name,args:args||{}})}).then(r=>r.json());
}};
