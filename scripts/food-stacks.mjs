import {ID,remaining} from "./rules.mjs";
import {alchemy} from './alchemy-data.mjs';
import {sharedFoodFlag,sharedFoodRate} from './shared-ingredients.mjs';
import {itemQuantity,physicalQuantityUpdate,portionRate} from './alchemy-inventory.mjs';
import {fraction,numberOf,multiplyFraction,divideFraction,subtractFraction} from './alchemy-engine.mjs';
const copy=x=>foundry.utils.deepClone(x);
const stable=v=>JSON.stringify(canonical(v));
function canonical(v){return Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,canonical(v[k])])):v;}
export const foodFlag=item=>sharedFoodFlag(alchemy,item);
export const foodPortions=item=>{const f=foodFlag(item);return f?.alchemyMaterialId?numberOf(multiplyFraction(itemQuantity(item),sharedFoodRate(f))):Number(item.system?.quantity)||0;};
export const foodUsable=(item,now=game.time.worldTime)=>!!foodFlag(item)&&item.system.quantity>0&&!foodFlag(item).spoiled&&remaining(foodFlag(item),now)>0;
export const isSalt=item=>/(?:^|[^\p{L}\p{N}])(?:соль|salt)(?=$|[^\p{L}\p{N}])/iu.test(item?.name??"");
export const saltQuantity=(actor,excludeId)=>[...actor.items].filter(i=>i.id!==excludeId&&isSalt(i)).reduce((n,i)=>n+Math.max(0,Number(i.system?.quantity)||0),0);
export function spendSalt(actor,count,excludeId){
 if(saltQuantity(actor,excludeId)<count)throw Error(`Недостаточно соли: требуется ${count} ед. на партию.`);
 let left=count;const updated=[];
 for(const item of actor.items){if(item.id===excludeId||!isSalt(item))continue;const used=Math.min(left,Math.max(0,Number(item.system?.quantity)||0));if(used)updated.push({_id:item.id,"system.quantity":item.system.quantity-used});left-=used;if(!left)break;}return updated;
}
function itemObject(item){return copy(item.toObject?.()??{name:item.name,type:item.type,img:item.img,system:item.system,flags:item.flags,effects:item.effects??[]});}
const temporal=new Set(["schema","origin","readyAt","pausedSeconds","pausedAt","spoiled","requestId","sourceTokens","chefName","dishName","cookProficiency","cookingSuccess"]);
export function foodStackKey(item,{ignoreTime=false}={}){
 const f=foodFlag(item);if(!f||!["ingredient","dish"].includes(f.kind))return null;
 const food=Object.fromEntries(Object.entries(f).filter(([k])=>!temporal.has(k)));
 food.damage=f.damage||null;food.storage=f.kind==="dish"?"dish":f.storage||"raw";food.paused=Number.isFinite(f.pausedAt);food.spoiled=f.spoiled===true;
 if(!ignoreTime)food.expiry=food.paused?{age:f.pausedAt-f.origin-(f.pausedSeconds||0)}:{base:f.origin+(f.pausedSeconds||0)};
 if(f.kind==="dish"){food.chefBonus=Number(f.chefBonus)||0;food.tainted=f.tainted===true;food.effectId=f.effectId??null;}
 if(f.effectIds)food.effectIds=[...new Set(f.effectIds)].sort();
 const data=itemObject(item),system=data.system??{},flags=data.flags??{};
 delete system.quantity;if(flags[ID]){delete flags[ID].food;delete flags[ID].presentation;if(!Object.keys(flags[ID]).length)delete flags[ID];}
 return stable({name:data.name,type:data.type,img:data.img,system,flags,effects:data.effects??[],food});
}
export const ingredientKey=item=>{const f=foodFlag(item);return f?.kind==="ingredient"?stable({creatureId:f.creatureId,effectIds:[...new Set(f.effectIds??[])].sort(),damage:f.damage||null,...(f.alchemyMaterialId?{alchemyMaterialId:f.alchemyMaterialId}: {})}):null;};
export function ingredientGroups(actor,now=game.time.worldTime){
 const groups=new Map();
 // Spoiled raw food remains selectable: cooking it carries the critical-failure
 // poisoning flag. Physical stacks and their individual expiry are preserved.
 for(const item of actor.items){if(!foodFlag(item)||!(foodPortions(item)>0))continue;const key=ingredientKey(item);if(!key)continue;if(!groups.has(key))groups.set(key,{key,items:[],quantity:0});const g=groups.get(key);g.items.push(item);g.quantity+=foodPortions(item);}
 for(const group of groups.values()){group.items.sort((a,b)=>remaining(foodFlag(a),now)-remaining(foodFlag(b),now)||String(a.id).localeCompare(b.id));group.item=group.items[0];}
 return [...groups.values()];
}
export function cookingGroup(actor,{itemId,ingredientKey:key}={},now=game.time.worldTime){
 const id=resolveFoodId(actor,itemId),groups=ingredientGroups(actor,now);
 return groups.find(g=>g.items.some(i=>i.id===id))??groups.find(g=>g.key===key);
}
export function spendIngredients(group,count){
 let left=count;const updated=[];
 for(const item of group.items){const used=Math.min(left,foodPortions(item)),f=foodFlag(item);if(used){
  if(f.alchemyMaterialId)updated.push(physicalQuantityUpdate(item,subtractFraction(itemQuantity(item),divideFraction(fraction(used),sharedFoodRate(f))),{material:alchemy?.materials.get(f.alchemyMaterialId),rate:portionRate(alchemy.materials.get(f.alchemyMaterialId),item)}));
  else updated.push({_id:item.id,"system.quantity":item.system.quantity-used});
 }left-=used;if(left<1e-8)break;}
 if(left>1e-8)throw Error("Недостаточно годных ингредиентов.");return updated;
}
export function oldestDish(actor,item){
 const key=foodStackKey(item,{ignoreTime:true});
 return [...actor.items].filter(i=>foodFlag(i)?.kind==="dish"&&i.system.quantity>0&&foodStackKey(i,{ignoreTime:true})===key).sort((a,b)=>remaining(foodFlag(a),game.time.worldTime)-remaining(foodFlag(b),game.time.worldTime)||String(a.id).localeCompare(b.id))[0]??item;
}
export function resolveFoodId(actor,id){const aliases=actor.getFlag(ID,"foodAliases")??{},seen=new Set();while((!actor.items.get(id)||!(actor.items.get(id).system?.quantity>0))&&aliases[id]&&!seen.has(id)){seen.add(id);id=aliases[id];}return id;}
function apply(data,patch){for(const [path,value]of Object.entries(patch)){if(path==="_id")continue;const keys=path.split(".");let o=data;for(const k of keys.slice(0,-1))o=o[k]??={};o[keys.at(-1)]=copy(value);}}
// Merge only completely compatible Item data with the same actual expiry.
// Different expiry/storage remains separate physical inventory, and cooking
// groups those Items without deleting or rewriting their metadata.
export function planInventory(actor,{created=[],updated=[],actorUpdate={}}={}){
 const virtual=new Map([...actor.items].map(i=>[i.id,{...itemObject(i),id:i.id}]));
 const updates=new Map(updated.map(u=>[u._id,copy(u)]));for(const u of updated){const item=virtual.get(u._id);if(!item)throw Error("Предмет уже изменился.");apply(item,u);}
 created.forEach((data,i)=>virtual.set(`@${i}`,{...copy(data),id:`@${i}`}));
 const groups=new Map(),targets=new Map(),aliases={...actor.getFlag(ID,"foodAliases")??{}},cleanup=[];
 for(const item of virtual.values()){
  if(!foodFlag(item)){if(isSalt(item)&&!(item.system.quantity>0)&&updates.has(item.id))cleanup.push(item.id);continue;}
  if(!(item.system.quantity>0)){if(!item.id.startsWith("@"))cleanup.push(item.id);continue;}
  if(foodFlag(item)?.alchemyMaterialId)continue; // retain shared Item IDs, source lineage and reservations
  const key=foodStackKey(item);if(key){if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
 }
 const pinned=actor.getFlag(ID,"eating")?.itemId;
 for(const group of groups.values()){
  const keeper=group.find(i=>i.id===pinned)??group.find(i=>!i.id.startsWith("@"))??group[0];
  const quantity=group.reduce((n,i)=>n+Number(i.system.quantity),0);keeper.system.quantity=quantity;
  if(!keeper.id.startsWith("@")&&(group.length>1||actor.items.get(keeper.id).system.quantity!==quantity))updates.set(keeper.id,{...updates.get(keeper.id),_id:keeper.id,"system.quantity":quantity});
  for(const item of group){targets.set(item.id,keeper.id);if(item.id===keeper.id)continue;
   if(!item.id.startsWith("@")){updates.set(item.id,{...updates.get(item.id),_id:item.id,"system.quantity":0});aliases[item.id]=keeper.id;cleanup.push(item.id);}
  }
 }
 const made=[],madeKeys=[];
 created.forEach((_,i)=>{const key=`@${i}`,item=virtual.get(key);if(targets.has(key)&&targets.get(key)!==key)return;const data=copy(item);delete data.id;delete data._id;delete data._stats;made.push(data);madeKeys.push(key);});
 const nextActor={...actorUpdate};if(stable(aliases)!==stable(actor.getFlag(ID,"foodAliases")??{}))nextActor[`flags.${ID}.foodAliases`]=aliases;
 return {created:made,createdKeys:madeKeys,outputKeys:created.map((_,i)=>targets.get(`@${i}`)??`@${i}`),updated:[...updates.values()],actorUpdate:nextActor,cleanupIds:[...new Set(cleanup)]};
}
