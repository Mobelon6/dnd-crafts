import {donorWorks} from './donor-work.mjs';
export function availableGatherSources(index,spec,actor){
 return {hunt:!!spec?.pools?.includes('hunt'),alchemy:!!spec&&donorWorks(index,spec,{alchemy:true},actor).length>0,loot:!!spec?.pools?.includes('loot')&&spec.options.some(o=>o.pool==='loot')};
}
export function initialGatherSources(index,spec,actor,requested={}){
 const allowed=availableGatherSources(index,spec,actor),selected=Object.fromEntries(Object.entries(allowed).map(([k,v])=>[k,v&&requested[k]===true]));
 return Object.values(selected).some(Boolean)?selected:allowed;
}
