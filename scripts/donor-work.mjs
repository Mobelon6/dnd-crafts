import {alchemyTools} from './alchemy-engine.mjs';
import {hasJackOfAllTrades} from './cooking-proficiency.mjs';
import {donorHarvestRule} from './harvest-rules.mjs';
import {sharedCulinaryLink} from './shared-ingredients.mjs';
export function donorTool(actor){return Object.values(alchemyTools(actor)).filter(t=>t.available&&['alch','alc','alchemist','alchemy','pois','poisoner'].includes(t.key)).sort((a,b)=>b.proficiency-a.proficiency)[0]??null;}
export function donorTimeMultiplier(actor,alchemyOnly=false){
 if(alchemyOnly)return donorTool(actor)?.half?2:1;
 const s=actor?.system?.skills?.sur,p=Number(s?.prof?.multiplier??s?.value??0);return (p===0.5||p<0.5&&hasJackOfAllTrades(actor))?2:1;
}
// One selected component per acquisition pool; a shared component is one work.
export function donorWorks(index,creature,sources,actor,{optionId,strict=false}={}){
 const rule=donorHarvestRule(creature),out=[],food=sources.hunt&&creature.pools.includes('hunt');
 if(food)out.push({pool:'hunt',cookeryId:creature.cookeryId,materialId:creature.sharedCulinary?.material_id??null,shared:creature.sharedCulinary??null});
 if(sources.alchemy){
  const choices=creature.options.filter(o=>o.pool==='alchemy'),option=choices.find(o=>o.id===optionId)??choices[0];
  if(option){const shared=sharedCulinaryLink(index,{materialId:option.alchemyMaterialId,donorId:creature.id}),existing=out.find(w=>w.materialId===option.alchemyMaterialId);
   if(existing)existing.pool='shared';
   else if(shared||donorTool(actor))out.push({pool:shared?'shared':'alchemy',cookeryId:shared?.cookery_id??null,materialId:option.alchemyMaterialId,shared:shared??null,option:{...option}});
   else if(strict&&!food)throw Error('Для этого компонента нужны владение и набор алхимика либо отравителя; половина мастерства допускается.');
  }
 }
 return out.map(w=>({...w,donorId:creature.id,dc:rule.dc,yield:rule.yield,minutes:rule.minutes*donorTimeMultiplier(actor,w.pool==='alchemy'),timeMultiplier:donorTimeMultiplier(actor,w.pool==='alchemy')}));
}
export const donorAttempted=job=>!!job?.harvestMessage;
