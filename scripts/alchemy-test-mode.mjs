import {ID} from './rules.mjs';
import {alchemyMaterialImage} from './alchemy-icons.mjs';
import {privateState} from './workflow-state.mjs';
import {alchemyPresentationState,alchemyProfilePresentation} from './alchemy-presentation.mjs';

// The actor flag is an owner-readable display mirror. Only the private GM
// journal authorizes an infinite plan; a forged owner flag grants no stock.
export const alchemyTestEnabled=actor=>(actor?.getFlag?.(ID,'alchemyTestMode')??actor?.flags?.[ID]?.alchemyTestMode)?.enabled===true;
export const testActorKey=actor=>encodeURIComponent(actor.uuid).replaceAll('.','%2E');
export const authorizedAlchemyTest=actor=>{const s=privateState('alchemyTestModes',testActorKey(actor));return s?.actorUuid===actor.uuid&&s.enabled===true;};
const cache=new WeakMap();
const variantLabel=v=>v.color?({red:'красная',blue:'синяя',green:'зелёная',white:'белая',black:'чёрная'}[v.color]??v.color):'';
export function virtualAlchemyInputs(index){
 const version=alchemyPresentationState(index).version;if(cache.get(index)?.version===version)return cache.get(index);
 const constraints=new Map(),add=(id,form,variant)=>{const xs=constraints.get(id)??new Map();const v=variant??{},f=form??null;xs.set(JSON.stringify([f,v]),{form:f,variant:v});constraints.set(id,xs);};
 for(const m of index.materials.values())add(m.id,null,{});
 for(const r of index.recipes.values())for(const slot of r.ingredients)for(const id of [slot.ingredient_id,...(slot.alternatives??[]).map(a=>typeof a==='string'?a:a.ingredient_id)])if(index.materials.has(id))add(id,slot.required_form,slot.variant_constraints);
 const items=new Map(),materials=[],bases=[],reagents=[],products=[],seen=new Set();
 for(const m of index.materials.values())for(const [n,c]of [...constraints.get(m.id).values()].entries()){
  const id='alchemy-test:material:'+m.id+':'+n,suffix=[c.form,variantLabel(c.variant)].filter(Boolean).join(', '),item={id,name:m.name+(suffix?' ('+suffix+')':''),img:alchemyMaterialImage(m),type:'loot',system:{quantity:1,uses:{max:'',spent:0}},flags:{[ID]:{alchemy:{kind:'material',materialId:m.id,form:c.form,variant:c.variant,virtualTest:true}}}};
  const source=alchemyProfilePresentation(index,m);item.name=source.name+(suffix?' ('+suffix+')':'');item.img=source.img;
  items.set(id,item);const group=JSON.stringify([m.identity?.canonicalId??m.id,c]);if(!seen.has(group)){seen.add(group);materials.push({key:m.id+'::'+id,item,material:m,quantity:1,infinite:true});}
 }
 for(const p of index.products.values()){
  const kind=p.family_id?'base':p.research_compatibility?'reagent':'product';
  const id='alchemy-test:'+kind+':'+p.id,item={id,name:p.name,img:alchemyMaterialImage({kind:kind==='base'?'fluid':'powder'}),type:'loot',system:{quantity:1,uses:{max:'',spent:0}},flags:{[ID]:{alchemy:{kind,productId:p.id,virtualTest:true}}}};
  const source=alchemyProfilePresentation(index,p);item.name=source.name;item.img=source.img;
  items.set(id,item);(kind==='base'?bases:kind==='reagent'?reagents:products).push({item,profile:p,quantity:1,infinite:true});
 }
 const out={items,materials,bases,reagents,products,version};cache.set(index,out);return out;
}
export function alchemyInputItem(index,actor,id,{test=alchemyTestEnabled(actor)}={}){return actor.items.get(id)??(test?virtualAlchemyInputs(index).items.get(id):undefined);}
