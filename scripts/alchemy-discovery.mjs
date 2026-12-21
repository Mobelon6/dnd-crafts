import {alchemyTools,allowedTool,matchRecipe} from './alchemy-engine.mjs';
import {knowledgeOf,learnAlchemyRecipe} from './alchemy-knowledge.mjs';
import {alchemyProfileAvailable} from './alchemy-presentation.mjs';
export const productDiscoveryCount=total=>Number.isFinite(total)&&total>=11?Math.min(5,1+Math.floor((total-11)/2)):0;
const ids=s=>[s.ingredient_id,...s.alternatives.map(a=>a.ingredient_id)];
const canonical=(index,id)=>index.materials.get(id)?.identity?.canonicalId??id;
const componentKey=(index,x)=>JSON.stringify([x.slot,canonical(index,x.materialId),x.requiredForm??null,x.variant??null]);
export function knownRecipeComponents(record={},recipe){
 const legacyFull=Object.hasOwn(record,'at')&&record.partial!==true&&!record.signature?.length&&!record.signatures?.length&&!record.components?.length?recipe.ingredients.map((s,slot)=>({materialId:record.choices?.[slot]?.materialId??s.ingredient_id,slot,requiredForm:s.required_form??null,variant:s.variant_constraints??null})):[];
 const full=[...(legacyFull.length?[legacyFull]:[]),...record.signatures??[],...(record.signature?.length?[record.signature]:[])],out=[...record.components??[],...full.flatMap(s=>s.map((x,n)=>({...x,slot:x.slot??n})))];
 for(const [slot,known] of (record.knownAlternatives??[]).entries())for(const materialId of known)out.push({materialId,slot,requiredForm:recipe.ingredients[slot]?.required_form??null,variant:recipe.ingredients[slot]?.variant_constraints??null});
 return out;
}
export function productAnalysisTool(index,actor,productId,{ability='int',requested,tools=alchemyTools(actor,ability)}={}){
 const choices=Object.keys(tools).filter(t=>(!requested||requested===t)&&tools[t].available&&(index.recipesByProduct.get(productId)??[]).some(r=>r.tool_permissions?r.tool_permissions.includes(t):allowedTool(index,actor,r,undefined,t,tools)));
 return choices.sort((a,b)=>tools[b].bonus-tools[a].bonus||tools[b].proficiency-tools[a].proficiency)[0]??null;
}
// The GM fixes the shuffled unknown pool before rolling; hidden entries stay private.
export function planProductDiscovery(index,actor,productId,{tool,ability='int',random=Math.random,held=new Set()}={}){
 const knowledge=knowledgeOf(actor),tools=alchemyTools(actor,ability),pool=[];
 for(const r of index.recipesByProduct.get(productId)??[]){
  if(!(r.tool_permissions?r.tool_permissions.includes(tool):allowedTool(index,actor,r,undefined,tool,tools)))continue;
  const known=new Set(knownRecipeComponents(knowledge.recipes[r.id],r).map(x=>componentKey(index,x))),seen=new Set();
  for(const [slot,s] of r.ingredients.entries())for(const materialId of ids(s)){
   const m=index.materials.get(materialId),component={materialId,slot,requiredForm:s.required_form??null,variant:s.variant_constraints??null},key=componentKey(index,component);
   if(known.has(key)||seen.has(key)||!m||!(alchemyProfileAvailable(index,m)||held.has(materialId)||held.has(canonical(index,materialId)))||!allowedTool(index,actor,r,[materialId],tool,tools))continue;
   const visit=(at,selected)=>{
    if(at===r.ingredients.length)return !!matchRecipe(index,r,selected,{baseId:r.base.required?r.base.family_id+'.'+r.base.rarity:null,herbal:tool==='herbalist'});
    for(const id of at===slot?[materialId]:ids(r.ingredients[at]))if(matchRecipe(index,r,[...selected,id],{partial:true,herbal:tool==='herbalist'})&&allowedTool(index,actor,r,[...selected,id],tool,tools)&&visit(at+1,[...selected,id]))return true;
    return false;
   };
   if(visit(0,[])){seen.add(key);pool.push({recipeId:r.id,...component});}
  }
 }
 return pool.map(x=>({x,n:random()})).sort((a,b)=>a.n-b.n).map(x=>x.x);
}
export function learnAlchemyComponents(index,knowledge,discoveries){
 for(const x of discoveries){
  const r=index.recipes.get(x.recipeId);if(!r)continue;
  const old=knowledge.recipes[r.id]??{},components=[...old.components??[]],entry={materialId:x.materialId,slot:x.slot,requiredForm:x.requiredForm??null,variant:x.variant??null};
  if(!knownRecipeComponents(old,r).some(s=>componentKey(index,s)===componentKey(index,entry)))components.push(entry);
  knowledge.recipes[r.id]={...old,at:globalThis.game?.time?.worldTime??0,origin:old.origin??'analysis',partial:old.partial===true||!Object.keys(old).length,components};
  const candidates=knownRecipeComponents(knowledge.recipes[r.id],r),visit=(slot,path)=>{
   if(slot===r.ingredients.length)return matchRecipe(index,r,path.map(s=>s.materialId),{baseId:r.base.required?r.base.family_id+'.'+r.base.rarity:null})?path:null;
   for(const c of candidates.filter(c=>c.slot===slot))if(matchRecipe(index,r,[...path,c].map(s=>s.materialId),{partial:true})){const found=visit(slot+1,[...path,c]);if(found)return found;}
   return null;
  },complete=visit(0,[]);
  if(complete)learnAlchemyRecipe(knowledge,r.id,complete,{partial:false,origin:old.origin??'analysis'});
 }
 return knowledge;
}
export function selectUnknownComponents(index,knowledge,pool,total){
 return pool.filter(x=>{const r=index.recipes.get(x.recipeId);return r&&!knownRecipeComponents(knowledge.recipes[x.recipeId],r).some(s=>componentKey(index,s)===componentKey(index,x));}).slice(0,productDiscoveryCount(total));
}
