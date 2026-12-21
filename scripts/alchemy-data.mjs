import {configureMaterialAliases} from './alchemy-knowledge.mjs';
import {indexAlchemy,normalSettings} from './alchemy-engine.mjs';
import {ID} from './rules.mjs';
import {sharedCulinaryLink} from './shared-ingredients.mjs';
export let alchemy;
const actorKey=u=>u?.replace('.Actor.','.');
function optionsFor(m){
 const base={id:'alchemy:'+m.id,name:m.name,pool:'alchemy',kind:'component',materialId:m.id,alchemyMaterialId:m.id,stockFamily:m.stock_family??m.family,properties:{},rarity:m.rarity,price:{value:m.unit_value_gp,denomination:'gp'},needsProcessing:false,normalYield:1,sourceClaim:m.source_claim??'Реальный исходный материал с рабочим профилем.'};
 if(m.id==='authored.boggle_oil')return ['adhesive','slippery'].map(form=>({...base,id:base.id+':'+form,alchemyForm:form,name:m.name+' ('+(form==='adhesive'?'клейкое':'скользкое')+')'}));
 if(m.ordinal===273)return ['red','blue','green','white','black'].map(color=>({...base,id:base.id+':'+color,alchemyVariant:{color},name:m.name+' ('+({red:'красная',blue:'синяя',green:'зелёная',white:'белая',black:'чёрная'}[color])+')'}));
 return [base];
}
export function initializeAlchemy(db,catalog){
 alchemy=indexAlchemy(db);configureMaterialAliases(db.materials);
 if(!catalog)return alchemy;
 const pairs=new Map();for(const p of db.donor_pairs){const key=actorKey(p.actor_uuid),list=pairs.get(key)??[];list.push(p);pairs.set(key,list);}
 for(const c of catalog.creatures){
  const ps=pairs.get(actorKey(c.uuid))??[];c.options=c.options.filter(o=>o.pool!=='alchemy');
  for(const p of ps){const m=alchemy.materials.get(p.material_id),f=m.stock_family??m.family;
   c.options.push(...optionsFor(m).map(o=>({...o,donorId:c.id,bodyMaterial:p.body_material,harvestConditions:p.conditions,condition:p.conditions,stockFamily:f,bodySource:true})));
  }
  c.pools=[...new Set([...c.pools.filter(k=>k!=='alchemy'),...(c.options.some(o=>o.pool==='alchemy')?['alchemy']:[])])];
  if(ps.length){c.biomes=[...new Set([...c.biomes,...ps.flatMap(p=>p.biomes)])];c.planes=[...new Set([...(c.planes??[]),...ps.flatMap(p=>p.planes??[])])];}
  c.sharedCulinary=sharedCulinaryLink(alchemy,{donorId:c.id,primary:true});
 }
 catalog.resources=[];
 for(const m of db.materials){const route=m.routes.find(r=>r.kind==='field');if(!route)continue;
  catalog.resources.push({id:'alchemy.field.'+m.id,name:m.name,kind:['plant','wood'].includes(m.kind)?'plant':m.kind==='fungal'?'fungal':m.kind==='fluid'?'water':'mineral',alchemyMaterialId:m.id,rarity:m.rarity,biomes:route.biomes,planes:route.planes??[],site:route.site,location:route.site,options:optionsFor(m).map(o=>({...o,condition:route.site}))});
 }
 for(const [id,ordinal] of Object.entries({balsam:27,mugwort:263,quartz:156,sulfur:310})){
  const m=db.materials.find(m=>m.ordinal===ordinal),current=catalog.resources.find(r=>r.alchemyMaterialId===m?.id);if(current)catalog.resources.push({...current,id,legacyAlias:true});
 }
 catalog.dataVersion='alchemy-0.18.0';catalog.resetPolicy={...catalog.resetPolicy,recipes:db.recipes.length,alchemyRuntime:true};
 return alchemy;
}
export function alchemySettings(){let value;try{value=game.settings.get(ID,'alchemyRules');}catch{}return normalSettings(value??{});}
export {knowledgeOf,materialStage,knownRecipeIds} from './alchemy-knowledge.mjs';
