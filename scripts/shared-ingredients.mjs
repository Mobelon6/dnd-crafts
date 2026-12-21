import {ID,remaining} from './rules.mjs';
import {identityNames} from './identity.mjs';
import {fraction,divideFraction} from './alchemy-engine.mjs';
const indexes=new WeakMap();
function links(index){
 if(!index)return {byMaterial:new Map(),byDonor:new Map(),byCookery:new Map()};let x=indexes.get(index);if(x)return x;
 x={byMaterial:new Map(),byDonor:new Map(),byCookery:new Map()};
 for(const l of index.db.culinary_links??[]){for(const [map,key]of[[x.byMaterial,l.material_id],[x.byDonor,l.donor_id],[x.byCookery,l.cookery_id]]){const rows=map.get(key)??[];rows.push(l);map.set(key,rows);}}
 indexes.set(index,x);return x;
}
export function sharedCulinaryLink(index,{materialId,donorId,cookeryId,sourceName,primary=false}={}){
 const x=links(index);let rows=materialId?x.byMaterial.get(materialId)??[]:donorId?x.byDonor.get(donorId)??[]:x.byCookery.get(cookeryId)??[];
 if(donorId)rows=rows.filter(l=>l.donor_id===donorId);if(cookeryId)rows=rows.filter(l=>l.cookery_id===cookeryId);if(primary)rows=rows.filter(l=>l.primary);
 if(sourceName){const ns=identityNames(sourceName),matched=rows.filter(l=>identityNames(l.donor_name).some(n=>ns.includes(n)));if(matched.length)rows=matched;}
 // An old generic item cannot acquire the powers of an arbitrary donor.
 const variants=new Map(rows.map(l=>[JSON.stringify([l.material_id,l.cookery_id,l.food_servings_per_item,l.methods]),l]));return variants.size===1?[...variants.values()][0]:null;
}
export const isSharedMaterial=(index,id)=>links(index).byMaterial.has(id);
export function sharedFoodFlag(index,item){
 const existing=item?.getFlag?.(ID,'food')??item?.flags?.[ID]?.food;if(existing)return existing;
 const a=item?.getFlag?.(ID,'alchemy')??item?.flags?.[ID]?.alchemy;if(!a||a.transactionPending||!Number.isFinite(a.collectedAt))return undefined;
 const material=item?.getFlag?.(ID,'material')??item?.flags?.[ID]?.material,l=sharedCulinaryLink(index,{materialId:a.materialId,donorId:a.donorId,sourceName:material?.sourceCreature});
 if(!l)return undefined;return culinaryFlag(l,{origin:a.collectedAt,requestId:material?.requestId??null});
}
export function culinaryFlag(link,overrides={}){
 return {schema:2,kind:'ingredient',creatureId:link.cookery_id,effectIds:[...link.effect_ids],origin:globalThis.game?.time?.worldTime??0,storage:'raw',pausedSeconds:0,pausedAt:null,readyAt:globalThis.game?.time?.worldTime??0,damage:null,alchemyMaterialId:link.material_id,sharedDonorId:link.donor_id,servingsPerItemExact:fraction(link.food_servings_per_item),culinaryMethods:[...link.methods],alchemyFreshnessRequired:link.alchemy_requires_fresh!==false,culinaryPreparation:link.preparation,...overrides};
}
export function attachSharedCulinaryUse(index,data,option={}){
 const l=sharedCulinaryLink(index,{materialId:option.alchemyMaterialId,donorId:option.donorId??option.originUuid});if(!l)return data;
 data.flags??={};data.flags[ID]??={};data.flags[ID].food=culinaryFlag(l,{origin:data.flags[ID].alchemy?.collectedAt??globalThis.game?.time?.worldTime??0});
 if(data.flags[ID].alchemy)data.flags[ID].alchemy.donorId=l.donor_id;
 return data;
}
export function sharedFoodRate(f){return f?.alchemyMaterialId?f.servingsPerItemExact??fraction(1):fraction(1);}
export const sharedFoodQuantity=(amount,servings)=>divideFraction(amount,sharedFoodRate(servings));
export const culinaryAlchemyUsable=(food,now)=>!food||food.storage!=='preserved'&&!food.preservedOnce&&(food.alchemyFreshnessRequired===false||!food.spoiled&&remaining(food,now)>0);
