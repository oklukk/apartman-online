// LOCAL REVIEW FIXTURE ONLY. No sessions, completion proof, DB or XP authority.
import {isDeepStrictEqual} from 'node:util';
export function evaluatePreview(body,keys){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join(',')!=='moduleCode,response,variantId,version')return null;
 if(typeof body.moduleCode!=='string'||typeof body.variantId!=='string'||!Number.isSafeInteger(body.version)||!Object.hasOwn(keys,body.variantId))return null;
 const spec=keys[body.variantId];
 if(!spec||spec.moduleCode!==body.moduleCode||spec.version!==body.version)return null;
 const pass=isDeepStrictEqual(body.response,spec.expected);
 return {kind:pass?'preview-pass':'preview-retry',feedback:pass?spec.passFeedback:spec.retryFeedback};
}
