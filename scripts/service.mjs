import {migrationRunning,LEGACY_ID} from './legacy-migration.mjs';
import {executeAlchemy} from './alchemy-service.mjs';
import {donorOutput} from './donor-output.mjs';
import {corpseHP} from "./token-hud.mjs";
import {cookingRollBonus} from './cooking-proficiency.mjs';
import {ID,HOUR,BLOCKED,METHODS,DAMAGE,integer,legacyHarvestYield as harvestYield,legacyHarvestMinutes as harvestMinutes,preservationMinutes,cookingOutcome,remaining,setStorage,pauseStorage,esc} from "./rules.mjs";
import {loadDatabase,creatures,effects,flag,itemData,randomDishName,cookProficiency,characterLabel} from "./data.mjs";
import {presentationUpdate,ingredientNameUpdate} from "./migrations.mjs";
import {executeTask} from "./requests.mjs";
import {executeGather} from "./gathering.mjs";
import {executeHunt,huntData} from "./hunting.mjs";
import {publicHuntResult} from "./hunt-state.mjs";
import {learnProperty,knowledgeEpoch,resetKnowledge} from "./knowledge.mjs";
import {cookingMetadata,planEating,eatPrepared,finishEating,recordEating,cancelEating} from "./eating.mjs";
import {mealOf,saveMeal} from "./meal-state.mjs";
import {executeMeal,clearMeal,ensureMealDocuments} from "./meals.mjs";
import {postProof,rollRecord} from "./visibility.mjs";
import {recordActivity,activityRows,applyActivityTime,archiveActivityHistory} from "./activity-journal.mjs";
import {publishRollCard,republishRollCard} from "./roll-cards.mjs";
import {planInventory,resolveFoodId,cookingGroup,spendIngredients,spendSalt,isSalt,foodPortions} from "./food-stacks.mjs";

// Only the elected GM commits inventory mutations. Its queue serializes harvest,
// cooking and eating from every connected client; clients never send document updates.
import {alchemy} from './alchemy-data.mjs';
import {sharedCulinaryLink,culinaryFlag,sharedFoodRate} from './shared-ingredients.mjs';
import {harvestedAlchemyItem,itemQuantity,portionRate,physicalQuantityUpdate} from './alchemy-inventory.mjs';
import {resolveProfileItem,requireNativeItem} from './item-recognition.mjs';
import {fraction,divideFraction,numberOf,subtractFraction,addFraction} from './alchemy-engine.mjs';
import {privateRows} from './workflow-state.mjs';
const pending=new Map();
let queue=Promise.resolve();
export const activeGM=()=>migrationRunning||game.modules?.get(LEGACY_ID)?.active?undefined:game.users.filter(u=>u.active&&u.isGM).sort((a,b)=>a.id.localeCompare(b.id))[0];
const now=()=>game.time.worldTime;
const clone=x=>foundry.utils.deepClone(x);
function fail(message){throw new Error(message);}
async function resolveActor(uuid,user) {
  const actor=await fromUuid(uuid);
  if(actor?.documentName!=="Actor"||!["character","npc"].includes(actor.type)||!actor.testUserPermission(user,"OWNER"))fail("Нет прав владельца выбранного персонажа.");
  return actor;
}
async function rollTotal(uuid,actor,user,requestId,purpose) {
  const message=await fromUuid(uuid),f=message?.getFlag(ID,"check");
  if(message?.documentName!=="ChatMessage"||message.author?.id!==user.id||f?.actorUuid!==actor.uuid||f?.requestId!==requestId||f?.purpose!==purpose)fail("Не найден соответствующий бросок этого персонажа.");
  const total=Number(message.rolls?.[0]?.total);
  if(!Number.isFinite(total))fail("Бросок ещё не завершён.");
  return total;
}
function currentItem(actor,id,kind) {
  const item=actor.items.get(resolveFoodId(actor,id)),f=flag(item);
  if(!f||f.kind!==kind||item.system.quantity<1)fail("Предмет отсутствует или уже израсходован.");
  return item;
}
async function receipt(actor,id,result) {
  const receipts=clone(actor.getFlag(ID,"receipts")||{});
  receipts[id]=result.type==="hunt"?publicHuntResult(result):result;
  const retained=new Set([...game.messages??[]].flatMap(m=>{const t=m.getFlag?.(ID,"task");return t?.actorUuid===actor.uuid&&t.status==="pending"?t.entries.filter(e=>!e.result).map(e=>`${t.id}_${e.id}`):[];}));
  for(const m of game.messages??[]){const h=huntData(m);if(h?.actorUuid===actor.uuid&&h.status==="pending")retained.add(`${h.id}_hunt`);}
  for(const k of Object.keys(receipts).slice(0,-100))if(!retained.has(k))delete receipts[k];
  await actor.setFlag(ID,"receipts",receipts);
}
async function chat(actor,user,title,body,presentation=null) {
  try {if(presentation)await publishRollCard({...presentation,actor,user,title,body});else await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content:`<section class="dio-crafts-chat"><h3>${esc(title)}</h3>${body}</section>`,whisper:[...new Set([user.id,...game.users.filter(u=>u.isGM).map(u=>u.id)])]});}
  catch(e){console.warn(ID,"Result saved; chat failed",e);}
}

const completedAt=()=>now();
const timedResult=(p,result)=>({...result,timeStatus:"unchanged",journalVersion:1,activityUserId:p.activityUserId});
async function advanceTaskTime(actor,p,id,result,user=game.users.get(result.activityUserId)??game.user){
  try{await recordActivity(actor,user,id,result);}catch(e){console.warn(ID,"Activity journal write failed",e);result.warning="Действие завершено, но запись в журнал ещё не сохранена. Откройте журнал повторно для восстановления.";}
  return result;
}
async function recoverActivities(){
 const actors=new Map([...game.actors??[]].map(a=>[a.uuid,a]));
 for(const scene of game.scenes??[])for(const token of scene.tokens??[])if(token.actor)actors.set(token.actor.uuid,token.actor);
 for(const actor of actors.values())for(const [id,result]of Object.entries(actor.getFlag(ID,"receipts")??{}))if(result.journalVersion===1)await recordActivity(actor,game.users.get(result.activityUserId)??game.user,id,result);
}

// When a cross-document write fails, restore quantities and remove only the
// items created by this transaction. Failure is shown; no automatic reroll/retry.
async function commit(actor,change,id,result) {
  const {created,updated,actorUpdate,createdKeys,outputKeys,cleanupIds}=planInventory(actor,change);
  const oldItems=updated.map(u=>{
    const item=actor.items.get(u._id),food=flag(item),next=u[`flags.${ID}.food`],patch={_id:u._id,"system.quantity":item.system.quantity};
    if(next){patch[`flags.${ID}.food`]=clone(food);for(const key of Object.keys(next))if(!Object.hasOwn(food,key))patch[`flags.${ID}.food.-=${key}`]=null;}
    // Storage also changes visible names. Restore them and their presentation
    // hash when a later inventory or receipt write fails.
    for(const path of Object.keys(u))if(!['_id','system.quantity',`flags.${ID}.food`].includes(path)){
      const keys=path.split('.'),value=keys.reduce((v,k)=>v?.[k],item);
      if(value===undefined)patch[[...keys.slice(0,-1),'-='+keys.at(-1)].join('.')]=null;else patch[path]=clone(value);
    }
    return patch;
  });
  const oldActor=Object.fromEntries(Object.keys(actorUpdate).map(path=>[path,clone(path.split(".").reduce((v,k)=>v?.[k],actor)??null)]));
  for(const [path,value]of Object.entries(actorUpdate))if(value&&typeof value==="object"&&!Array.isArray(value))for(const key of Object.keys(value))if(!Object.hasOwn(oldActor[path]??{},key))oldActor[`${path}.-=${key}`]=null;
  let made=[];
  try {
    if(updated.length)await actor.updateEmbeddedDocuments("Item",updated);
    if(created.length)made=await actor.createEmbeddedDocuments("Item",created);
    if(created.length&&made.length!==created.length)throw new Error("Созданы не все предметы.");
    if(Object.keys(actorUpdate).length)await actor.update(actorUpdate);
    const ids=new Map(createdKeys.map((key,i)=>[key,made[i].id]));result.itemIds=outputKeys.map(key=>ids.get(key)??key);result.inventoryCleanupIds=cleanupIds;
    if(result.pendingItems&&result.donorHarvestVersion!==2)result.journalVersion=0;await receipt(actor,id,result);
  } catch(e) {
    try {
      if(made.length)await actor.deleteEmbeddedDocuments("Item",made.map(i=>i.id));
      if(oldItems.length)await actor.updateEmbeddedDocuments("Item",oldItems);
      if(Object.keys(actorUpdate).length)await actor.update(oldActor);
    } catch(rollback) {console.error(ID,"Rollback failed",rollback);throw new Error("Операция прервана, восстановить инвентарь полностью не удалось. Мастеру нужно проверить предметы; не повторяйте бросок.");}
    throw e;
  }
  await finishInventory(actor,result);return result;
}
async function finishInventory(actor,result){
 const ids=(result.inventoryCleanupIds??[]).filter(id=>{const item=actor.items.get(id);return (flag(item)||isSalt(item))&&!(item.system.quantity>0);});
 if(!ids.length)return;
 try{await actor.deleteEmbeddedDocuments("Item",ids);}
 catch(e){console.warn(ID,"Inventory cleanup",e);result.warning="Результат сохранён. Не все пустые стопки удалены; повторно откройте кухню для очистки.";}
}
async function syncInventory(actor,id=foundry.utils.randomID()){
 const change=planInventory(actor);if(!change.updated.length&&!change.cleanupIds.length)return {lines:[]};
 return commit(actor,{},id,{type:"inventory",lines:[]});
}
async function harvest(actor,user,p,id,{taskId=null,sourceKeys=[],deferDelivery=false}={}) {
  p={...p,advanceTime:false,activityUserId:user.id};
  if(p.rows?.every(r=>r.donorWork)){
   const outputs=[],lines=[];let minutes=0,portions=0;
   for(const row of p.rows){const w=row.donorWork,total=await rollTotal(row.rollUuid,actor,user,id,`harvest:${row.key}`),quantity=total<w.dc?0:row.donorQuantity;
    if(!Number.isInteger(quantity)||quantity<0)fail('Выход сбора не сохранён.');
    const items=await donorOutput(w,quantity,{origin:row.origin,storage:row.storage,damage:row.damage,requestId:id});outputs.push(...items);minutes+=w.minutes;portions+=quantity;lines.push(`${items[0]?.name??'Сбор'}: ${total} против Сл. ${w.dc} → ${quantity} порц.`);
   }
   const result=await commit(actor,{created:deferDelivery?[]:outputs},id,timedResult(p,{type:'harvest',donorHarvestVersion:2,success:portions>0,...(deferDelivery?{pendingItems:outputs}:{}),activityLabel:lines.join(', '),minutes,readyAt:now(),portions,lines}));
   await advanceTaskTime(actor,p,id,result);return result;
  }
  if(!Array.isArray(p.rows)||!p.rows.length||p.rows.length>50)fail("Выберите от 1 до 50 записей.");
  const state=clone(game.settings.get(ID,"ledger")), seen=new Set(), output=[];
  let minutes=0;
  for(const row of p.rows) {
    const c=creatures.get(row.creatureId); if(!c||BLOCKED.has(c.effect))fail("Для одной из записей нет особого ингредиента.");
    const count=integer(row.count,1,50); minutes+=(taskId&&row.legacyHarvestSnapshot?row.legacyHarvestSnapshot.minutes:harvestMinutes(c,row.base))*count;
    const total=await rollTotal(row.rollUuid,actor,user,id,`harvest:${row.key}`);
    const sourceTokens=row.tokens||[];
    if(sourceTokens.length&&sourceTokens.length!==count)fail("Число токенов не совпадает с количеством туш.");
    const age=Number(row.ageHours);if(!Number.isFinite(age)||age<0||age>87600)fail("Укажите корректное время с гибели существа.");
    let origin=taskId&&Number.isFinite(row.origin)?row.origin:now()-age*HOUR;
    for(const uuid of sourceTokens) {
      if(seen.has(uuid)||state.harvested?.[uuid])fail("Один из токенов уже разделан.");seen.add(uuid);
      const token=await fromUuid(uuid);if(token?.documentName!=="Token")fail("Исходный токен удалён.");
      if(token.hidden&&!user.isGM)fail("Скрытый токен нельзя использовать как источник.");
      const key=token.actorLink&&token.actor?.uuid?token.actor.uuid:uuid;
      if(key!==uuid){if(seen.has(key)||state.harvested?.[key])fail("Эти останки уже разделаны.");seen.add(key);}
      if(state.reservations?.[key]&&state.reservations[key].taskId!==taskId||Object.keys(state.reservations??{}).some(k=>k.startsWith(key+'|donor:')&&state.reservations[k].taskId!==taskId))fail("Эта туша уже закреплена за другим запросом.");
      if(Number.isFinite(state.deaths?.[uuid]))origin=Math.min(origin,state.deaths[uuid]);
    }
    for(const key of sourceKeys){
      if(seen.has(key)||state.harvested?.[key])fail("Эта добыча уже разделана.");
      if(state.reservations?.[key]?.taskId!==taskId)fail("Добыча не закреплена за этим запросом.");
      seen.add(key);
    }
    const link=row.sharedDonorId||row.sharedMaterialId?sharedCulinaryLink(alchemy,{donorId:row.sharedDonorId,cookeryId:c.id,materialId:row.sharedMaterialId,primary:true}):null; // old queued rows retain their original culinary output
    if((row.sharedDonorId||row.sharedMaterialId)&&!link)fail('Общий компонент не соответствует выбранному донору.');
    const snapshot=taskId?row.legacyHarvestSnapshot:null,base=snapshot?.base??(link?link.food_servings_per_item*link.physical_yield:c.portions>0?c.portions:integer(row.base,1,32)),dc=snapshot?.dc??c.dc;
    const amount=harvestYield(Number(base),total,Number(dc),!!row.damaged)*count;
    const storage=["raw","cold"].includes(row.storage)?row.storage:"raw";
    const f={schema:2,kind:"ingredient",creatureId:c.id,effectIds:[c.effect,...c.alternatives],origin,storage,readyAt:now(),pausedSeconds:0,pausedAt:null,requestId:id,sourceTokens,damage:row.damage||null};
    if(f.effectIds.includes("WARD_SELECT")&&!DAMAGE[f.damage])fail("Укажите тип урона, от которого защищён этот кобольд.");
    if(remaining(f,now())<=0)fail(`«${c.name}»: срок сырья уже истёк.`);
    if(link)Object.assign(f,culinaryFlag(link,{...f,servingsPerItemExact:divideFraction(amount,count*link.physical_yield)}));
    output.push({f,link,amount,total,dc,count,name:c.ru||c.name});
  }
  const readyAt=completedAt(p,minutes*60);
  for(const x of output){x.f.readyAt=readyAt;if(remaining(x.f,readyAt)<=0)fail(`«${x.name}»: ингредиент испортится до завершения разделки.`);}
  // Resolve native shared Items before claiming remains or writing inventory.
  const outputs=[];
  for(const x of output){
   if(!x.link){outputs.push(itemData(x.f,x.amount));continue;}
   const m=alchemy.materials.get(x.link.material_id),source=requireNativeItem(m,await resolveProfileItem(m)),data=harvestedAlchemyItem(alchemy,source,{alchemyMaterialId:m.id,donorId:x.link.donor_id},x.count*x.link.physical_yield);
   data.flags[ID].food=x.f;data.flags[ID].alchemy.collectedAt=x.f.origin;outputs.push(data);
  }
  state.alchemyHarvested??={};const bodyClaims=[];
  for(const x of output.filter(x=>x.link))for(const uuid of x.f.sourceTokens){const token=await fromUuid(uuid),source=token.actorLink&&token.actor?.uuid?token.actor.uuid:uuid,m=alchemy.materials.get(x.link.material_id),key=source+'|'+(m.stock_family??m.family);
   if(state.alchemyHarvested[key]&&state.alchemyHarvested[key]!==id)fail('Эта общая часть тела уже добыта; используйте существующий предмет.');state.alchemyHarvested[key]=id;bodyClaims.push(key);
  }
  // Reserve source tokens before creating any inventory; rollback only this reservation.
  state.harvested??={}; for(const uuid of seen)state.harvested[uuid]={requestId:id,actorUuid:actor.uuid,at:now()};
  await game.settings.set(ID,"ledger",state);
  let result;
  try {result=await commit(actor,{created:deferDelivery?[]:outputs},id,timedResult(p,{type:"harvest",...(deferDelivery?{pendingItems:outputs}:{}),activityLabel:output.map(x=>`${x.name} × ${x.count}`).join(", "),minutes,readyAt,portions:output.reduce((n,x)=>n+x.amount,0),lines:output.map(x=>`${x.name} × ${x.count} → ${x.amount} порц.`)}));}
  catch(e){const rollback=clone(game.settings.get(ID,"ledger"));for(const uuid of seen)if(rollback.harvested?.[uuid]?.requestId===id)delete rollback.harvested[uuid];for(const key of bodyClaims)if(rollback.alchemyHarvested?.[key]===id)delete rollback.alchemyHarvested[key];await game.settings.set(ID,"ledger",rollback);throw e;}
  if(!deferDelivery)await advanceTaskTime(actor,p,id,result);
  if(!taskId)await chat(actor,user,"Разделка",`<p>${result.lines.map(esc).join("<br>")}</p>`,{id:`harvest:${id}`,records:await Promise.all(p.rows.map(async row=>rollRecord("harvest",await fromUuid(row.rollUuid),{dc:creatures.get(row.creatureId)?.dc}))),closedBody:"Разделка завершена. Ингредиенты добавлены в запасы."});
  return result;
}
async function cook(actor,user,p,id) {
  p={...p,advanceTime:false,activityUserId:user.id};
  const group=cookingGroup(actor,p);if(!group)fail("Ингредиент отсутствует или уже израсходован.");
  const item=group.item,f=flag(item),c=creatures.get(f.creatureId);
  const method=METHODS[p.method];if(!method)fail("Выберите способ готовки.");
  if(f.culinaryMethods&&!f.culinaryMethods.includes(p.method))fail('Этот компонент требует варки или тушения.');
  const count=integer(p.count,1,method.max);if(count>group.quantity)fail("Недостаточно ингредиента.");
  if(!p.randomEffect&&(!f.effectIds.includes(p.effectId)||!effects.has(p.effectId)||BLOCKED.has(p.effectId)))fail("Этот эффект недоступен из выбранного ингредиента.");
  const total=await rollTotal(p.rollUuid,actor,user,id,"cook"),proficiency=cookProficiency(actor),outcome=cookingOutcome(total,proficiency),{die,success,produced}=outcome,readyAt=completedAt(p,method.seconds);
  const spent=spendIngredients(group,count);
  for(const patch of spent){const i=actor.items.get(patch._id);let reserved=fraction(0);
   for(const job of privateRows('alchemyJobs').filter(j=>j.actorUuid===actor.uuid&&['pending','committing'].includes(j.status)))for(const r of job.reserved??[])if(!r.test&&r.itemId===i.id){const m=alchemy.materials.get(r.materialId);reserved=addFraction(reserved,m?divideFraction(r.quantity,portionRate(m,i)):r.quantity);}
   const left=patch[`flags.${ID}.alchemy.quantityExact`]??fraction(patch['system.quantity']);if(numberOf(left)+1e-8<numberOf(reserved))fail('Часть этого запаса участвует в незавершённом опыте алхимии.');
  }
  const spoiled=spent.some(row=>{const food=flag(actor.items.get(row._id));return food.spoiled||remaining(food,readyAt)<=0;});
  const cookingRoll=(await fromUuid(p.rollUuid)).rolls[0];
  if(p.randomEffect){
   const key=encodeURIComponent(actor.uuid)+':'+id,store=await import('./workflow-state.mjs'),old=store.privateState('cookChoices',key),choices=[...new Set(f.effectIds)].filter(x=>effects.has(x)&&!BLOCKED.has(x));
   if(!choices.length)fail('У ингредиента нет доступных свойств.');
   if(old&&(old.rollUuid!==p.rollUuid||old.ingredientKey!==group.key||old.method!==p.method||old.count!==count))fail('Параметры сохранённой готовки изменены.');
   const choice=old??{effectId:choices[Math.floor(Math.random()*choices.length)],rollUuid:p.rollUuid,ingredientKey:group.key,method:p.method,count};
   if(!old)await store.savePrivateState('cookChoices',key,choice);p.effectId=choice.effectId;
  }
  const effect=success?effects.get(p.effectId):null;
  const metadata=cookingMetadata(actor,cookingRoll);
  const dish=produced?{schema:2,kind:"dish",...metadata,tainted:metadata.tainted||spoiled,cookProficiency:proficiency,cookingSuccess:success,creatureId:f.creatureId,effectId:effect?.id??null,die,method:p.method,origin:readyAt,readyAt,storage:"dish",pausedSeconds:0,pausedAt:null,damage:success?f.damage:null,dishName:String(p.dishName||"").trim().slice(0,100)||randomDishName(c,effect,p.method),requestId:id}:null;
  const learner=user.isGM&&p.learningUserId?game.users.get(p.learningUserId):user;
  if(!learner||!actor.testUserPermission(learner,"OWNER"))fail("У получателя знания нет прав на исполнителя.");
  const learning=success?{userId:learner.id,creatureId:f.creatureId,effectId:p.effectId,damage:f.damage,at:readyAt,epoch:knowledgeEpoch(learner)}:null;
  const lines=produced?[`${count} порц. · ${effect?.name??"без свойства"} · d${die}`,...(!success?[`Только лечение: 1d4${dish.chefBonus?` ${dish.chefBonus>=0?"+":"−"} ${Math.abs(dish.chefBonus)}`:""}.`]:[])]:[`Готовка не удалась: результат ниже 11. Блюдо не создано.`,`Израсходовано ингредиента: ${count} порц.`];
  const result=await commit(actor,{updated:spent,created:produced?[itemData(dish,count)]:[]},id,timedResult(p,{type:"cook",activityLabel:`${dish?.dishName??"Неудачная готовка"} · ${count} порц.`,success,produced,die:produced?die:null,learning,rollUuid:p.rollUuid,readyAt,minutes:method.seconds/60,lines}));
  await advanceTaskTime(actor,p,id,result);
  await completeLearning(actor,id,result);
  await chat(actor,user,"Готовка",`<p>${result.lines.map(esc).join("<br>")}</p>`,{id:`cook:${id}`,records:[rollRecord("cook",await fromUuid(p.rollUuid),{dc:outcome.dc})],closedBody:produced?"Блюдо готово. Ингредиенты списаны.":"Готовка завершена. Блюдо не создано, ингредиенты списаны."});return result;
}
async function completeLearning(actor,id,result){
  if(!result.learning)return result;
  try{await learnProperty(result.learning);if(result.knowledgePending){delete result.knowledgePending;result.warning=result.knowledgeBaseWarning;delete result.knowledgeBaseWarning;if(!result.warning)delete result.warning;await receipt(actor,id,result);}}
  catch(e){if(!result.knowledgePending)result.knowledgeBaseWarning=result.warning;result.knowledgePending=true;result.warning=[result.knowledgeBaseWarning,"Блюдо готово, но каталог пока не обновлён. Повторите применение результата; ингредиенты повторно не спишутся."].filter(Boolean).join(" ");await receipt(actor,id,result);console.warn(ID,"Discovery update",e);}
  return result;
}
const eatingContext=()=>({currentItem,completedAt,timedResult,commit,receipt,chat,advanceTaskTime});
async function eat(actor,user,p,id){return eatPrepared(actor,user,p,id,eatingContext());}
async function storage(actor,user,p,id) {
  p={...p,advanceTime:false,activityUserId:user.id};
  const item=actor.items.get(resolveFoodId(actor,p.itemId)),f=flag(item);if(!f||item.system.quantity<1)fail("Предмет отсутствует.");
  const shared=f.alchemyMaterialId,available=shared?foodPortions(item):item.system.quantity;
  if(shared&&privateRows('alchemyJobs').some(j=>j.actorUuid===actor.uuid&&['pending','committing'].includes(j.status)&&j.reserved?.some(r=>!r.test&&r.itemId===item.id)))fail('Сначала завершите или отмените опыт с этим компонентом.');
  let next,readyAt=null,count=null,minutes=0;
  if(p.mode==="pause") {if(!p.confirmed)fail("Подтвердите действующую магию сохранения.");next=pauseStorage(f,now());}
  else {next=setStorage(f,p.mode,now());if(p.mode==="preserved"){
    if(!p.confirmed)fail("Подтвердите засолку.");
    count=integer(p.count===undefined?Math.floor(available):p.count,1,Math.floor(available));minutes=preservationMinutes(count);
    readyAt=completedAt(p,minutes*60);
    if(remaining(f,readyAt)<=0)fail("Сырьё испортится до окончания консервации.");next.readyAt=readyAt;
  }}
  const split=p.mode==="preserved"&&count<available-1e-8;
  const names=ingredientNameUpdate(item,next)??{};
  const takenPackages=shared&&count!==null?divideFraction(count,sharedFoodRate(f)):null,material=shared?alchemy.materials.get(shared):null;
  const change=split?{created:[],updated:[shared?physicalQuantityUpdate(item,subtractFraction(itemQuantity(item),takenPackages),{material,rate:portionRate(material,item)}):{_id:item.id,"system.quantity":item.system.quantity-count}]}:{updated:[{_id:item.id,[`flags.${ID}.food`]:next}]};
  if(!split)Object.assign(change.updated[0],names);
  if(p.mode==="preserved")change.updated.push(...spendSalt(actor,1,item.id));
  if(split){
    const part=item.toObject();delete part._id;delete part._stats;
    part.system.quantity=count;part.flags??={};part.flags[ID]??={};part.flags[ID].food=next;
    if(shared){const q=physicalQuantityUpdate(item,takenPackages,{material,rate:portionRate(material,item)});for(const [path,value]of Object.entries(q)){if(path==='_id')continue;const keys=path.split('.');let target=part;for(const key of keys.slice(0,-1))target=target[key]??={};target[keys.at(-1)]=value;}}
    for(const [path,value]of Object.entries(names)){if(path==='_id')continue;const keys=path.split('.');let target=part;for(const key of keys.slice(0,-1))target=target[key]??={};target[keys.at(-1)]=value;}
    change.created.push(part);
  }
  const result=await commit(actor,change,id,timedResult(p,{type:"storage",activityLabel:`${item.name}${count!==null?` · ${count} порц.`:""}`,readyAt,minutes,...(count!==null?{count,saltSpent:1}:{}),lines:[p.mode==="preserved"?`Засолено: ${count} порц. Израсходовано соли: 1 ед.`:"Режим хранения изменён."]}));
  return advanceTaskTime(actor,p,id,result);
}
async function execute(request) {
  await loadDatabase();
  const {id,userId,action,payload}=request,user=game.users.get(userId),p=payload?{...payload,advanceTime:false,activityUserId:userId}:null;
  if(typeof id!=="string"||!/^[a-zA-Z0-9_-]{1,64}$/.test(id)||["__proto__","constructor","prototype"].includes(id)||typeof action!=="string"||!user?.active||!p)fail("Неверный запрос.");
  if(action==="activityList"){await recoverActivities();return {entries:activityRows(user)};}
  if(action==='activityFeedArchive')return archiveActivityHistory(user,{...p,feedOnly:true});
  if(action==="activityArchiveHistory")return archiveActivityHistory(user,{confirmed:p.confirmed,all:p.all,ids:p.activityIds});
  if(action==='activityTimeGroup'){
   if(!user.isGM)fail('Продвигать время может только мастер.');
   if(!Array.isArray(p.activityIds)||p.activityIds.length>200||p.activityIds.some(x=>typeof x!=='string'))fail('Неверный список длительностей.');
   const ids=[...new Set(p.activityIds)];
   if(ids.some(id=>!activityRows(user).some(r=>r.id===id)))fail('Действие отсутствует в журнале.');
   const entries=[];for(const id of ids){const result=await applyActivityTime(user,id);entries.push(result.entry);if(result.warning)return {...result,entries};}
   return {lines:[],entries};
  }
  if(action==="activityTime"||action==="activityAcknowledge")return applyActivityTime(user,p.activityId,{acknowledge:action==="activityAcknowledge"});
  if(action==="knowledgeReset"){
    if(!user.isGM)fail("Сброс каталога доступен мастеру.");
    const target=game.users.get(p.userId);if(p.all!==true&&!target)fail("Игрок не найден.");
    if(p.confirmed!==true)fail("Подтвердите сброс каталога выбранного игрока.");
    for(const recipient of p.all===true?[...game.users]:[target])await resetKnowledge(recipient,id);
    return {lines:[p.all===true?'Изученные свойства сброшены для всех.':`Изученные свойства сброшены: ${characterLabel(target)}.`]};
  }
  if(action==="rollPresent"){
    const actor=await resolveActor(p.actorUuid,user),message=await fromUuid(p.rollUuid),meta=message?.rolls?.[0]?.options?.[ID];
    if(message?.author?.id!==user.id||!meta?.useId||meta.actorUuid!==actor.uuid||!message.getFlag?.(ID,"rollProof"))fail("Не найден бросок с бонусом еды.");
    await chat(actor,user,"Проверка с бонусом еды","",{id:`bonus:${message.uuid}`,records:[rollRecord("mealBonus",message)],closedBody:"Проверка с бонусом еды выполнена."});return {lines:[]};
  }
  if(action.startsWith("task"))return executeTask(action,p,user,id,{resolveActor,harvest,rollTotal});
  if(action.startsWith('alchemy'))return executeAlchemy(action,p,user,id,{resolveActor});
  if(action.startsWith("hunt"))return executeHunt(action,p,user,id,{resolveActor,rollTotal,receipt,advanceTaskTime,createHarvestTask:(payload,taskId,huntSource)=>executeTask("taskCreate",payload,user,taskId,{resolveActor,harvest,rollTotal,huntSource})});
  if(action.startsWith("gather"))return executeGather(action,p,user,id,{resolveActor,rollTotal,createHarvestTask:(payload,taskId)=>executeTask("taskCreate",payload,game.user,taskId,{resolveActor,harvest,rollTotal}),reassignHarvestTask:payload=>executeTask("taskAssign",payload,game.user,id,{resolveActor,harvest,rollTotal}),cancelHarvestTask:payload=>executeTask('taskCancel',payload,game.user,id,{resolveActor,harvest,rollTotal}),archiveHarvestHistory:payload=>executeTask('taskArchiveHistory',payload,game.user,id,{resolveActor,harvest,rollTotal})});
  if(action.startsWith("meal"))return executeMeal(action,p,user,id,{resolveActor,chat});
  const actor=await resolveActor(p.actorUuid,user),previous=actor.getFlag(ID,"receipts")?.[id];
  if(action==="inventorySync")return syncInventory(actor,id);
  if(action==="eatRecord")return recordEating(actor,user,p);
  if(action==="eatCancel")return cancelEating(actor,user);
  if(action==="eatPlan")return planEating(actor,user,p,id,eatingContext());
  if(previous)await finishInventory(actor,previous);
  if(previous&&action==="cook")await completeLearning(actor,id,previous);
  if(previous&&action==="eat")await finishEating(actor,user,id,previous,eatingContext());
  if(previous&&["cook","eat"].includes(action))await republishRollCard(`${action}:${id}`,actor,user).catch(e=>console.warn(ID,"Result card retry",e));
  if(previous?.journalVersion===1)await advanceTaskTime(actor,p,id,previous,user);
  if(previous)return previous.timeStatus==="pending"?{...previous,warning:"Результат уже сохранён. Проверьте часы мира: предыдущая перемотка не подтверждена. Повторного списания и перемотки не будет."}:previous;
  // A fresh donor harvest must use the per-creature claim/apply workflow.
  // Explicit GM recovery of a pre-0.18 direct operation remains available.
  if(action==="harvest"){if(p.legacyRules!==true||!user.isGM)fail('Создайте запрос разделки: новые сборы выполняются из карточки запроса.');return harvest(actor,user,p,id);}
  if(action==="cook")return cook(actor,user,p,id);
  if(action==="eat")return eat(actor,user,p,id);
  if(action==="storage")return storage(actor,user,p,id);
  if(action==="markUsed"){
    const meal=mealOf(actor,p.mealId);if(!meal)fail("Бонус еды ещё не получен.");
    await saveMeal(actor,{...meal,used:true});await ensureMealDocuments(actor);return {lines:["Свойство использовано."]};
  }
  if(action==="rest"){
    await actor.setFlag(ID,"mealEpoch",Number(actor.getFlag(ID,"mealEpoch")||0)+1);await clearMeal(actor,{poison:true});return {lines:["Продолжительный отдых: свойства еды и пищевое отравление сняты."]};
  }
  fail("Неизвестная операция.");
}
function enqueue(request) {
  const run=queue.then(()=>execute(request)); queue=run.catch(()=>{});return run;
}
export function request(action,payload,id=foundry.utils.randomID()) {
  const gm=activeGM();if(!gm)return Promise.reject(new Error("Для работы нужен подключённый мастер."));
  const packet={type:"request",id,userId:game.user.id,action,payload};
  if(gm.id===game.user.id)return enqueue(packet);
  if(!game.socket?.emit)return Promise.reject(new Error("Нет соединения с мастером."));
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error("Мастер не ответил. Проверьте инвентарь перед повтором: операция могла завершиться."));},45000);
    pending.set(id,{resolve,reject,timer});game.socket.emit(`module.${ID}`,packet);
  });
}
export function setupService() {
  game.socket.on(`module.${ID}`,packet=>{
    if(packet?.type==="activitiesChanged"){globalThis.Hooks?.callAll?.(`${ID}.activitiesChanged`);return;}
    if(packet?.type==="response"&&packet.userId===game.user.id) {
      const task=pending.get(packet.id);if(!task)return;clearTimeout(task.timer);pending.delete(packet.id);
      packet.error?task.reject(new Error(packet.error)):task.resolve(packet.result);return;
    }
    if(packet?.type!=="request"||activeGM()?.id!==game.user.id)return;
    enqueue(packet).then(result=>game.socket.emit(`module.${ID}`,{type:"response",id:packet.id,userId:packet.userId,result})).catch(e=>{
      console.error(ID,e);game.socket.emit(`module.${ID}`,{type:"response",id:packet.id,userId:packet.userId,error:e.message});
    });
  });
}
export function recordDeath(actor) {
  if(activeGM()?.id!==game.user.id||actor?.documentName!=="Actor"||!actor.statuses?.has("dead"))return;
  queue=queue.then(async()=>{
    const state=clone(game.settings.get(ID,"ledger"));state.deaths??={};let changed=false;
    const tokens=actor.isToken?[actor.token]:game.scenes.contents.flatMap(s=>s.tokens.contents.filter(t=>t.actorId===actor.id));
    for(const token of tokens)if(!Number.isFinite(state.deaths[token.uuid])){state.deaths[token.uuid]=now();changed=true;}
    if(changed)await game.settings.set(ID,"ledger",state);
  }).catch(e=>console.warn(ID,e));
}
// Publish only availability when a player's Token actor does not expose HP.
// No hit-point numbers or private NPC statistics are copied to token flags.
export function syncCorpseEligibility(actor=null,changedToken=null){
 if(activeGM()?.id!==game.user.id)return Promise.resolve();
 const task=queue.then(async()=>{
  // Token hooks and synthetic actors concern one scene document only.
  // Read the live document inside the queue; it may already be gone.
  const single=changedToken??(actor?.isToken?actor.token:null);
  const parent=single?.parent;
  if(single&&(!parent||game.scenes.get(parent.id)!==parent||parent.tokens.get(single.id)!==single))return;
  for(const scene of single?[parent]:game.scenes){const updates=[];
   for(const token of single?[single]:scene.tokens){
    if(actor&&token.actorId!==actor.id)continue;
    const a=token.actor;if(actor&&a?.uuid!==actor.uuid)continue;
    const hp=a?.system?.attributes?.hp,eligible=corpseHP(hp);
    const previous=token.getFlag?.(ID,"corpseEligible");if(eligible?previous!==true:previous===true)updates.push({_id:token.id,[`flags.${ID}.corpseEligible`]:eligible});
   }
   if(updates.length)await scene.updateEmbeddedDocuments("Token",updates);
  }
 });queue=task.catch(()=>{});return task;
}
export function recordSpoilage() {
  if(activeGM()?.id!==game.user.id)return;
  queue=queue.then(async()=>{
    const actors=new Map(game.actors.contents.map(a=>[a.uuid,a]));
    for(const scene of game.scenes)for(const token of scene.tokens)if(!token.actorLink&&token.actor)actors.set(token.actor.uuid,token.actor);
    for(const actor of actors.values()) {
      const updates=actor.items.filter(i=>{const f=flag(i);return f&&!f.spoiled&&i.system.quantity>0&&remaining(f,now())<=0;}).map(i=>({_id:i.id,[`flags.${ID}.food`]:{...flag(i),spoiled:true}}));
      if(updates.length)await actor.updateEmbeddedDocuments("Item",updates);
    }
  }).catch(e=>console.warn(ID,"Expiration update",e));
}
export function normalizeInventories(){
 if(activeGM()?.id!==game.user.id)return Promise.resolve();
 const task=queue.then(async()=>{
  const actors=new Map([...game.actors].map(a=>[a.uuid,a]));
  for(const scene of game.scenes)for(const token of scene.tokens)if(token.actor)actors.set(token.actor.uuid,token.actor);
  for(const actor of actors.values())await syncInventory(actor);
 });queue=task.catch(()=>{});return task;
}
export function refreshDescriptions() {
  if(activeGM()?.id!==game.user.id)return Promise.resolve();
  const task=queue.then(async()=>{
    const actors=new Map(game.actors.contents.map(a=>[a.uuid,a]));
    for(const scene of game.scenes)for(const token of scene.tokens)if(!token.actorLink&&token.actor)actors.set(token.actor.uuid,token.actor);
    for(const actor of actors.values()){
      const updates=actor.items.contents.map(presentationUpdate).filter(Boolean);
      if(updates.length)await actor.updateEmbeddedDocuments("Item",updates);
    }
    for(const item of game.items??[]){const patch=presentationUpdate(item);if(patch){delete patch._id;await item.update(patch);}}
  });queue=task.catch(()=>{});return task;
}
export async function nativeCheck(actor,purpose,requestId,{configure=true,whisper}={}) {
  const options={ability:"wis",...(purpose==="cook"?{tool:"cook"}:{skill:"sur"})};
  if(purpose==='cook'){const bonus=cookingRollBonus(actor);if(bonus)options.bonus=String(bonus);}
  const dialog={configure,options:{chooseAbility:false}};
  const rolls=purpose==="cook"?await actor.rollToolCheck(options,dialog, {create:false}):await actor.rollSkill(options,dialog, {create:false});
  const roll=Array.isArray(rolls)?rolls[0]:rolls;if(!roll)return null;
  const kind=purpose==="cook"?"cook":purpose==="hunt"?"hunt":"harvest";
  const message=await postProof(roll,kind,{speaker:ChatMessage.getSpeaker({actor}),flavor:purpose==="cook"?"Полевая кухня — готовка":purpose==="hunt"?"Охота — поиск добычи":purpose==='gather'?'Сбор — проверка':'Полевая кухня — разделка',flags:{[ID]:{check:{actorUuid:actor.uuid,requestId,purpose}}}});
  return {uuid:message.uuid,total:roll.total};
}
