import {recognizedProfiles} from './item-recognition.mjs';
import {alchemyTestEnabled,virtualAlchemyInputs,alchemyInputItem} from './alchemy-test-mode.mjs';

import {alchemyProfilePresentation,alchemyProfileAvailable} from './alchemy-presentation.mjs';
import {applyAlchemyDescription} from './alchemy-descriptions.mjs';
import {ID,elapsed} from './rules.mjs';
import {attachSharedCulinaryUse,sharedFoodFlag,culinaryAlchemyUsable,isSharedMaterial} from './shared-ingredients.mjs';
import {alchemy} from './alchemy-data.mjs';
import {numberOf,fraction,addFraction,subtractFraction,multiplyFraction,divideFraction} from './alchemy-engine.mjs';
export const alchemyFlag=item=>item?.getFlag?.(ID,'alchemy')??item?.flags?.[ID]?.alchemy??{};
const rawQuantity=i=>Number(i.system?.quantity??0);
export function materialIds(index,item){
 const f=alchemyFlag(item);if(f.transactionPending)return [];if(f.materialId&&index.materials.has(f.materialId))return [f.materialId];
 // Creation flags record provenance; they must not hide another genuine use
 // of the same item as an ingredient.
 const ids=recognizedProfiles(index.materials.values(),item,index.materialNames);return ids.length===1?ids:[];
}
function nativeCapacity(item,q=rawQuantity(item),spent=Number(item.system?.uses?.spent??0),max=Number(item.system?.uses?.max)){
 const partial=Number.isFinite(max)&&max>0?divideFraction(Math.min(max,Math.max(0,spent)),max):fraction(0),out=subtractFraction(q,partial);return numberOf(out)>0?out:fraction(0);
}
// dnd5e 6 quantity and uses.spent are integer fields. Exact remaining native
// package equivalents live in flags; snapshots reconcile later native uses.
export function itemQuantity(item){
 const f=alchemyFlag(item),current=nativeCapacity(item);
 if(f.quantityExact&&Number.isInteger(f.quantitySnapshot)){
  const before=nativeCapacity(item,f.quantitySnapshot,f.usesSpentSnapshot??0,f.usesMaxSnapshot??0),value=addFraction(f.quantityExact,subtractFraction(current,before));return numberOf(value)>0?value:fraction(0);
 }return current;
}
export function portionRate(m,item){
 const f=alchemyFlag(item);if(f.materialId===m.id&&f.portionsPerItemExact)return f.portionsPerItemExact;
 if(m.contained_product_conversion?.source_eggs_per_ingredient_portion_exact)return divideFraction(1,m.contained_product_conversion.source_eggs_per_ingredient_portion_exact);
 return divideFraction(1,m.native_units_per_portion_exact??1);
}
export function barrelState(item){
 const max=Number(item.system?.uses?.max),spent=Number(item.system?.uses?.spent??0);
 if(!Number.isFinite(spent)||spent<0||!Number.isFinite(max)||max<0)throw Error('У бочки не определён числовой остаток использований.');
 if(max===0){if(spent>0)throw Error('Нельзя восстановить остаток бочки без исходной ёмкости.');return {max:100,spent:0,remaining:100};}
 const scaled=Math.ceil(numberOf(multiplyFraction(divideFraction(spent,max),100))-1e-9);return {max:100,spent:scaled,remaining:Math.max(0,100-scaled)};
}
function useFraction(item){const max=Number(item.system?.uses?.max),spent=Number(item.system?.uses?.spent??0);return Number.isFinite(max)&&max>0?fraction(Math.max(0,max-spent)/max):fraction(1);}
export function availablePortions(m,item,now=globalThis.game?.time?.worldTime??0){
 const food=sharedFoodFlag(alchemy,item);if(!culinaryAlchemyUsable(food,now))return fraction(0);
 const f=alchemyFlag(item),age=food?.alchemyMaterialId?elapsed(food,now):now-f.collectedAt;if(f.shelfLifeHours&&Number.isFinite(f.collectedAt)&&age>=f.shelfLifeHours*3600)return fraction(0);
 if(m.ordinal===173)return f.contentsRemainingExact??fraction(Math.max(0,rawQuantity(item)));
 if(m.shelf_life_hours&&!Number.isFinite(f.collectedAt))return fraction(0); // freshness cannot be invented from an old card
 if(m.container_capacity_portions){if(rawQuantity(item)!==1)return fraction(0);return fraction(barrelState(item).remaining);}
 return multiplyFraction(itemQuantity(item),portionRate(m,item));
}
export function stockMatches(item,requirement){
 const f=alchemyFlag(item),variant=f.variant??{};
 if(requirement.requiredForm&&f.form!==requirement.requiredForm)return false;
 if(requirement.variant?.color&&variant.color!==requirement.variant.color)return false;
 return true;
}
const presented=(index,row,p,own=row.item)=>{
 const view=alchemyProfilePresentation(index,p,own);if(view.name===row.item.name&&view.img===row.item.img)return row;
 // Foundry Documents expose id/system/flags through getters. Keep the original
 // document and bound methods; an object spread would silently lose those fields.
 const item=new Proxy(row.item,{get(target,key){if(key==='name'||key==='img')return view[key];const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});
 return {...row,item};
};
export function ingredientStock(index,actor){
 if(alchemyTestEnabled(actor)){
  const own=new Map();for(const item of actor?.items??[])for(const id of materialIds(index,item)){const p=index.materials.get(id);if(numberOf(availablePortions(p,item))>0)own.set(p.identity?.canonicalId??id,item);}
  return virtualAlchemyInputs(index).materials.filter(x=>alchemyProfileAvailable(index,x.material)||own.has(x.material.identity?.canonicalId??x.material.id)).map(x=>presented(index,x,x.material,own.get(x.material.identity?.canonicalId??x.material.id)??x.item));
 }
 return [...actor?.items??[]].flatMap(item=>materialIds(index,item).map(id=>{const material=index.materials.get(id);return presented(index,{item,material,quantity:availablePortions(material,item),key:id+'::'+item.id},material);})).filter(x=>numberOf(x.quantity)>0);
}
const physicalForm=item=>{const f=alchemyFlag(item);return JSON.stringify([f.form??null,Object.entries(f.variant??{}).sort(([a],[b])=>a.localeCompare(b))]);};
// The menu represents usable portions, while physical stacks retain their IDs
// and culinary provenance. Only the newly shared materials pool leftovers.
export function pooledIngredientStock(index,actor){
 const out=[],groups=new Map();for(const row of ingredientStock(index,actor)){
  if(row.infinite||!Number.isFinite(numberOf(row.quantity))||!isSharedMaterial(index,row.material.id)){out.push(row);continue;}
  const key=(row.material.identity?.canonicalId??row.material.id)+'|'+physicalForm(row.item),old=groups.get(key);
  if(old)old.quantity=addFraction(old.quantity,row.quantity);else{const group={...row,quantity:fraction(row.quantity)};groups.set(key,group);out.push(group);}
 }return out;
}
export function supportingStock(index,actor,kind){if(alchemyTestEnabled(actor))return productStock(index,actor).filter(x=>kind==='base'?!!x.profile.family_id:!!x.profile.research_compatibility);return [...actor?.items??[]].flatMap(item=>{
 const p=index.products.get(productId(index,item));
 if(p&&(kind==='base'?!!p.family_id:!!p.research_compatibility)&&rawQuantity(item)>0)return [presented(index,{item,profile:p,quantity:numberOf(itemQuantity(item))},p)];
 return [];
});}
export function productStock(index,actor){
 const own=[...actor?.items??[]].flatMap(item=>{const profile=index.products.get(productId(index,item));return profile&&numberOf(itemQuantity(item))>0?[{item,profile,quantity:numberOf(itemQuantity(item))}]:[];});
 if(!alchemyTestEnabled(actor))return own.map(x=>presented(index,x,x.profile));
 const byId=new Map(own.map(x=>[x.profile.id,x.item])),v=virtualAlchemyInputs(index);
 return [...v.products,...v.bases,...v.reagents].filter(x=>alchemyProfileAvailable(index,x.profile)||byId.has(x.profile.id)).map(x=>presented(index,x,x.profile,byId.get(x.profile.id)??x.item));
}
export function productId(index,item){
 const f=alchemyFlag(item);if(f.transactionPending)return null;if(f.productId||f.baseId)return f.productId??f.baseId;
 const ids=recognizedProfiles(index.products.values(),item,index.productNames);return ids.length===1?ids[0]:null;
}
export function planAlchemyInventory(index,actor,requirements,{test=false}={}){
 const updates=new Map(),remaining=new Map(),taken=[];
 const sameMaterial=(a,b)=>(index.materials.get(a)?.identity?.canonicalId??a)===(index.materials.get(b)?.identity?.canonicalId??b);
 for(const req of requirements){
  let need=fraction(req.quantity??1);const m=index.materials.get(req.materialId);
  if(test){
   const virtuals=virtualAlchemyInputs(index),rows=m?virtuals.materials:[...virtuals.bases,...virtuals.reagents,...virtuals.products],virtual=rows.find(x=>m?(x.material.identity?.canonicalId??x.material.id)===(m.identity?.canonicalId??m.id)&&stockMatches(x.item,req):x.profile.id===req.productId);
   const item=req.itemId?alchemyInputItem(index,actor,req.itemId,{test:true}):virtual?.item;
   if(!item||!virtual||!(m?materialIds(index,item).some(id=>sameMaterial(id,m.id))&&stockMatches(item,req):productId(index,item)===req.productId))throw Error('Неверный тестовый материал или его вариант.');
   taken.push({itemId:item.id,materialId:req.materialId??null,productId:req.productId??null,quantity:need,test:true});continue;
  }
  const anchor=req.itemId?(actor.items.get?.(req.itemId)??[...actor.items].find(i=>i.id===req.itemId)):null,pool=req.poolCompatible&&m&&isSharedMaterial(index,m.id)&&anchor&&materialIds(index,anchor).some(id=>sameMaterial(id,m.id));
  const candidates=[...actor.items].filter(item=>req.itemId?item.id===req.itemId||pool&&physicalForm(item)===physicalForm(anchor):true).filter(item=>m?materialIds(index,item).some(id=>sameMaterial(id,m.id))&&stockMatches(item,req):productId(index,item)===req.productId);
  if(pool)candidates.sort((a,b)=>Number(b.id===anchor.id)-Number(a.id===anchor.id));
  for(const item of candidates){
   const key=item.id,available=remaining.get(key)??(m?availablePortions(m,item):itemQuantity(item));
   if(numberOf(available)<=0)continue;
   const amount=numberOf(available)>=numberOf(need)?need:available;remaining.set(key,subtractFraction(available,amount));taken.push({itemId:key,materialId:req.materialId??null,productId:req.productId??null,quantity:amount});need=subtractFraction(need,amount);
   let patch=updates.get(key)??{_id:key};
   if(m?.ordinal===173){
    const prior=patch[`flags.${ID}.alchemy.contentsRemainingExact`]??availablePortions(m,item),left=subtractFraction(prior,amount);patch[`flags.${ID}.alchemy.contentsRemainingExact`]=left;patch[`flags.${ID}.alchemy.materialId`]=m.id;
    if(numberOf(left)===0){patch.name='Рубиновый флакон (пустой)';patch[`flags.${ID}.alchemy.contentsEmpty`]=true;}
   }else if(m?.container_capacity_portions){
    if(rawQuantity(item)!==1)throw Error('Разделите стопку бочек: у каждой должен быть собственный остаток.');
    if(!Number.isInteger(numberOf(amount)))throw Error('Из бочки расходуется целое число нормированных порций.');
    const st=barrelState(item),prior=Number(patch['system.uses.spent']??st.spent);patch['system.uses.max']='100';patch['system.uses.spent']=prior+numberOf(amount);patch['system.uses.recovery']=[];patch['system.uses.autoDestroy']=false;
   }else{
    const rate=m?portionRate(m,item):fraction(1),prior=patch[`flags.${ID}.alchemy.quantityExact`]??itemQuantity(item),q=subtractFraction(prior,divideFraction(amount,rate));
    if(numberOf(q)<-1e-8)throw Error('Недостаточно физического запаса.');
    Object.assign(patch,physicalQuantityUpdate(item,q,{material:m,rate}));
   }
   updates.set(key,patch);if(numberOf(need)<=0)break;
  }
  if(numberOf(need)>1e-8)throw Error('Не хватает пригодного материала: '+(m?.name??index.products.get(req.productId)?.name??'основа/реагент')+'. Проверьте количество, свежесть и нужный вариант.');
 }
 return {updates:[...updates.values()],taken};
}
export function physicalQuantityUpdate(item,left,{material,rate=fraction(1)}={}){
 const q=fraction(left);if(numberOf(q)<-1e-8)throw Error('Недостаточно физического запаса.');
 const spent=Number(item.system?.uses?.spent??0),max=Number(item.system?.uses?.max)||0,display=Math.max(0,Math.ceil(numberOf(q)+(max>0?Math.min(max,spent)/max:0)-1e-9));
 const patch={_id:item.id,'system.quantity':display,[`flags.${ID}.alchemy.quantityExact`]:q,[`flags.${ID}.alchemy.quantitySnapshot`]:display,[`flags.${ID}.alchemy.usesSpentSnapshot`]:spent,[`flags.${ID}.alchemy.usesMaxSnapshot`]:max};
 if(material){patch[`flags.${ID}.alchemy.materialId`]=material.id;patch[`flags.${ID}.alchemy.portionsPerItemExact`]=rate;patch['system.price']={value:display?numberOf(multiplyFraction(material.unit_value_gp_exact,multiplyFraction(q,rate)))/display:0,denomination:'gp'};}
 return patch;
}
function cloneSource(source){
 const data=structuredClone(source);for(const key of ['_id','_stats','folder','sort','ownership'])delete data[key];
 if(data.flags?.[ID])for(const key of ['alchemy','material','gatherReceipt','food'])delete data.flags[ID][key];
 return data;
}
const clone=x=>structuredClone(x);
export function preparedAlchemyItem(index,source,r,requestId){
 const p=index.products.get(r.product_id),m=index.materials.get(r.product_id),src=source,data=src?cloneSource(src):{name:p.name,type:r.kind==='base'||r.kind==='research_reagent'?'loot':'consumable',img:`modules/${ID}/assets/ingredient.svg`,system:{},effects:[]};
 delete data._id;delete data._stats;data.flags??={};delete data.flags.exportSource;data.flags[ID]??={};data.system??={};data.system.container=null;
 data.name=src?.name??p.name;data.system.quantity=r.output.quantity;data.system.price={value:r.output.price_gp,denomination:'gp'};data.system.identified=true;
 data.img=alchemyProfilePresentation(index,p,src).img;
 if(r.kind==='base'&&p.identity?.names.includes(data.name))data.name=p.name;
 if(!src||p.source_rarity!==p.rarity&&r.kind==='product'){data.system.rarities=r.kind==='product'?[r.product_rarity]:[];delete data.system.rarity;}
 const f={schema:1,kind:r.kind==='base'?'base':r.kind==='research_reagent'?'reagent':'product',productId:p.id,recipeId:r.id,requestId,transactionPending:true,quantityExact:fraction(r.output.quantity),quantitySnapshot:r.output.quantity,usesSpentSnapshot:0,usesMaxSnapshot:r.output.uses_per_item>1?r.output.uses_per_item:0,workingRarity:p.rarity,sourceRarity:p.source_rarity??null};
 if(m){f.materialId=m.id;f.portionsPerItemExact=m.crafted_output_conversion?.ingredient_portions_per_output_item_exact??fraction(1);}
 if(r.variant){f.variant=clone(r.variant);data.name+=' — '+(r.variant.dragon_species??'вариант');}
 if(r.output.uses_per_item>1){data.system.uses={max:String(r.output.uses_per_item),spent:0,recovery:[],autoDestroy:false};}
 if(!src&&data.type==='consumable'){data.system.type={value:'potion'};data.system.uses={max:'1',spent:0,recovery:[],autoDestroy:false};}
 if(src&&data.system.uses)data.system.uses.spent=0;
 data.flags[ID].alchemy=f;
 // Working overrides must not retain contradictory native activities/effects.
 if(p.working_parameters){
  data.flags[ID].alchemy.workingParameters=clone(p.working_parameters);
  if(p.ordinal===533){
   if(!data.effects?.length)data.effects=[{name:p.name,img:data.img,type:'base',system:{},disabled:false,transfer:false}];
   for(const e of data.effects??[]){delete e._stats;delete e.changes;e.system??={};e.system.changes=[{key:'system.attributes.movement.speeds.fly',type:'upgrade',value:'60',phase:'initial',priority:20}];e.duration={value:60,units:'seconds',expiry:null,expired:false};e.description=p.working_effect;}
  }else{
   data.flags[ID].alchemy.nativeAutomationOverridden=true;data.effects=[];
   // A normal consumable utility posts the agreed effect and spends one dose.
   // Narrative choices/targets remain with the table, not an invented rules engine.
   if(p.ordinal!==456){data.type='consumable';data.system.type={value:'potion'};data.system.uses={max:'1',spent:0,recovery:[],autoDestroy:false};
    const aid='alchemyUse000001';data.system.activities={[aid]:{_id:aid,type:'utility',name:'Применить',activation:{type:'action',value:1,override:true},consumption:{targets:[{type:'itemUses',target:'',value:'1',scaling:{mode:'',formula:''}}],spellSlot:false},description:{chatFlavor:p.working_effect},target:{override:true,prompt:false}}};
   }else data.system.activities={};
  }
 }
 return applyAlchemyDescription(index,p,data);
}
export function harvestedAlchemyItem(index,source,option,quantity){
 const m=index.materials.get(option.alchemyMaterialId);if(!m)throw Error('Материал отсутствует в базе.');
 const src=source,data=src?cloneSource(src):{name:m.name,type:'loot',img:`modules/${ID}/assets/ingredient.svg`,system:{},effects:[]};
 data.img=alchemyProfilePresentation(index,m,src).img;delete data._id;delete data._stats;data.name=src?.name??m.name;data.system??={};data.system.container=null;data.system.quantity=quantity;if(!src){data.system.rarities=[];delete data.system.rarity;}data.system.price={value:m.unit_value_gp,denomination:'gp'};
 data.flags??={};data.flags[ID]??={};data.flags[ID].alchemy={schema:1,kind:'material',materialId:m.id,portionsPerItemExact:fraction(1),quantityExact:fraction(quantity),quantitySnapshot:quantity,usesSpentSnapshot:Number(data.system.uses?.spent??0),usesMaxSnapshot:Number(data.system.uses?.max)||0,workingRarity:m.rarity,collectedAt:globalThis.game?.time?.worldTime??0,shelfLifeHours:m.shelf_life_hours??null,form:option.alchemyForm??null,variant:option.alchemyVariant??{}};
 if(option.alchemyVariant?.color)data.name+=' ('+({red:'красная',blue:'синяя',green:'зелёная',white:'белая',black:'чёрная'}[option.alchemyVariant.color]??option.alchemyVariant.color)+')';
 if(option.alchemyForm)data.name+=' ('+(option.alchemyForm==='adhesive'?'клейкое':'скользкое')+')';
 return attachSharedCulinaryUse(index,applyAlchemyDescription(index,m,data),option);
}
