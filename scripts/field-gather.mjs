export const FIELD_GATHER_VERSION=1;
export const FIELD_DCS={common:11,uncommon:13,rare:15,veryRare:17,legendary:19};
export function fieldGatherRule(rarity,total){
 const dc=FIELD_DCS[rarity];if(!dc)throw Error('Для полевого ингредиента не указана поддерживаемая редкость.');
 const rule={rarity,dc};if(total==null)return rule;
 if(!Number.isFinite(total))throw Error('Результат проверки сбора не определён.');
 const success=total>=dc,faces=success?(rarity==='legendary'?1:Math.max(1,Math.floor(total-dc))):0;
 return {...rule,success,faces,formula:!success?null:faces===1?'1':`1d${faces}`};
}
export const fieldEntries=job=>job?.check?.entries?.filter(e=>e.kind==='field')??[];
export const fieldResult=(job,optionId)=>fieldEntries(job).find(e=>e.optionId===optionId);
export function fieldCheckEntries(job,index,minutes){
 const out=[],seen=new Set();
 for(const o of job.options??[]){
  if(o.pool!=='alchemy'||o.bodySource||!o.alchemyMaterialId)continue;
  const key=o.originName+'|'+o.pool,chosen=job.chosenOptionIds?.[key];if(seen.has(key)||chosen&&chosen!==o.id)continue;
  seen.add(key);const m=index.materials.get(o.alchemyMaterialId),rule=fieldGatherRule(m?.rarity);
  out.push({id:`field-${out.length}`,kind:'field',optionId:o.id,materialId:m.id,name:o.resolvedName||m.name,...rule,minutes,quantity:null});
 }
 if(job.sources.loot)out.push({id:'loot',kind:'loot',name:'Обыск',dc:null,minutes:0});
 return out;
}
