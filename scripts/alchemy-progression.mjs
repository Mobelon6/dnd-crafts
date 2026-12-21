import {alchemyTools,allowedTool,researchCompatible} from './alchemy-engine.mjs';
import {knowledgeOf,materialAliases,learnAlchemyRecipe} from './alchemy-knowledge.mjs';

const slotIds=s=>[s.ingredient_id,...s.alternatives.map(a=>a.ingredient_id)];
const signature=r=>r.ingredients.map((s,slot)=>({materialId:s.ingredient_id,slot,requiredForm:s.required_form??null,variant:s.variant_constraints??null}));
export function starterKnowledge(index,actor,{knowledge=knowledgeOf(actor),reconcile=false}={}){
 const tools=alchemyTools(actor),granted=[];
 for(const pack of index.db.progression?.starter_packs??[]){
  const key=`${index.db.progression.grant_version}:${pack.id}`;
  if(!tools[pack.tool]?.proficient||!reconcile&&knowledge.starterGrants.includes(key))continue;
  for(const id of pack.recipes){
   const r=index.recipes.get(id);if(!r)throw Error('Неполная стартовая ветка: '+id);
   learnAlchemyRecipe(knowledge,id,signature(r),{origin:'starter',knownAlternatives:r.ingredients.map(slotIds)});
   for(const s of r.ingredients)for(const mid of slotIds(s)){
    for(const alias of materialAliases(mid))knowledge.materials[alias]={...knowledge.materials[alias],stage:2,at:globalThis.game?.time?.worldTime??0};
   }
   if(r.kind==='research_reagent')knowledge.reagents[r.product_id]={at:globalThis.game?.time?.worldTime??0,origin:'starter'};
  }
  if(!knowledge.starterGrants.includes(key))knowledge.starterGrants.push(key);granted.push(pack.name);
 }
 return {knowledge,granted};
}
export const productAnalysisRecipes=(index,actor,productId,tools=alchemyTools(actor))=>(index.recipesByProduct.get(productId)??[]).filter(r=>r.tool_permissions?r.tool_permissions.some(t=>tools[t]?.available):allowedTool(index,actor,r,undefined,undefined,tools));
export function productResearchCompatible(index,reagentId,product){
 return (index.recipesByProduct.get(product.id)??[]).some(r=>r.ingredients.some(s=>slotIds(s).some(id=>researchCompatible(index,reagentId,index.materials.get(id)))));
}
