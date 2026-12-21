import {rollRecord,mealRollKind} from "./visibility.mjs";
import {ID,esc,integer} from "./rules.mjs";
import {effects,creatures,effectHTML} from "./data.mjs";
import {mealsOf,mealOf,saveMeal,storeMeals,mealActive,mealIdentity,activeMeals} from "./meal-state.mjs";
import {mealRule,mealReady,matchesMealRoll,mealOutcome,mealEffectData,mealActionLabel} from "./meal-rules.mjs";

const tempLimit=a=>a?.tempLimit??a?.bonus;
const clone=x=>foundry.utils.deepClone(x),fail=s=>{throw Error(s)};

const list=(actor,type)=>type==="Item"?actor.items.contents:actor.effects.contents;
const tagged=(actor,type,key,id)=>id?list(actor,type).filter(d=>d.getFlag?.(ID,key)===id||d.flags?.[ID]?.[key]===id):[];
export function mealAbilityData(meal){
 const id="cookeryMealUse01";
 return {name:`Еда · ${effects.get(meal.effectId)?.name??meal.name}`,type:"feat",img:`modules/${ID}/assets/meal.svg`,
  system:{description:{value:meal.description??""},uses:{spent:0,max:"1",recovery:[]},activities:{[id]:{_id:id,type:"utility",name:mealActionLabel(meal),activation:{type:"special",value:1,override:true},consumption:{targets:[],spellSlot:false},target:{override:true,prompt:false}}}},
  flags:{[ID]:{mealAbility:meal.requestId}}};
}
export async function ensureMealDocuments(actor,{finishingMealId}={}){
 const rows=clone(mealsOf(actor));let changed=!!actor.getFlag(ID,"meal");
 const latest=new Map(rows.filter(mealActive).map(m=>[mealIdentity(m),m])),retired=[];
 for(const meal of rows)if(mealActive(meal)&&latest.get(mealIdentity(meal))!==meal){
  const winner=latest.get(mealIdentity(meal));retired.push(clone(meal));carryTemp(actor,winner,meal);
  meal.used=true;meal.use=null;if(meal.activation)meal.activation.ended=true;meal.supersededBy=winner.requestId;changed=true;
 }
 for(const meal of rows){if(!mealRule(meal))continue;
  if(!meal.description){meal.description=effectHTML(effects.get(meal.effectId),meal.die,meal.damage,creatures.get(meal.creatureId));changed=true;}
 }
 if(changed)await storeMeals(actor,rows);
 for(const meal of retired)await removeMealDocuments(actor,meal,{preserveTemp:true});
 for(const meal of rows){if(!mealRule(meal))continue;
  const abilities=tagged(actor,"Item","mealAbility",meal.requestId),markers=tagged(actor,"ActiveEffect","mealEffect",meal.requestId);
  if(!mealActive(meal)&&(meal.activation?.complete!==false||meal.requestId===finishingMealId)){
   if(markers.length)await actor.deleteEmbeddedDocuments("ActiveEffect",markers.map(d=>d.id));
   if(abilities.length)await actor.deleteEmbeddedDocuments("Item",abilities.map(d=>d.id));continue;
  }
  const abilityWanted=!meal.used||meal.activation?.complete===false&&meal.requestId!==finishingMealId;
  if(!abilityWanted){if(abilities.length)await actor.deleteEmbeddedDocuments("Item",abilities.map(d=>d.id));}
  else if(!abilities.length)await actor.createEmbeddedDocuments("Item",[mealAbilityData(meal)]);
  else{
   await actor.updateEmbeddedDocuments("Item",[{_id:abilities[0].id,"system.uses.spent":0,"system.activities.cookeryMealUse01.name":mealActionLabel(meal)}]);
   if(abilities.length>1)await actor.deleteEmbeddedDocuments("Item",abilities.slice(1).map(d=>d.id));
  }
  const data=mealEffectData(meal,effects.get(meal.effectId)?.name??meal.name);
  if(markers.length)await actor.updateEmbeddedDocuments("ActiveEffect",[{_id:markers[0].id,...data}]);
  else await actor.createEmbeddedDocuments("ActiveEffect",[data]);
  if(markers.length>1)await actor.deleteEmbeddedDocuments("ActiveEffect",markers.slice(1).map(d=>d.id));
 }
}
async function restoreLight(actor,meal,{all=false}={}){
 const light=meal.activation?.light;if(!light)return;
 if(!all&&mealsOf(actor).some(m=>m.requestId!==meal.requestId&&mealActive(m)&&m.activation?.light?.uuid===light.uuid))return;
 const token=await fromUuid(light.uuid);if(!token)return;
 const changes={};for(const key of ["bright","dim"])if(token.light?.[key]===light.applied[key])changes[`light.${key}`]=light.before[key];
 if(Object.keys(changes).length)await token.update(changes);
}
export function carryTemp(actor,next,old){
 if(old?.activation?.temp&&mealActive(old)&&actor.system.attributes.hp.temp>0&&actor.system.attributes.hp.temp<=tempLimit(old.activation))next.carryTemp={bonus:tempLimit(old.activation)};
 else if(old?.carryTemp)next.carryTemp=clone(old.carryTemp);
}
export async function removeMealDocuments(actor,meal,{preserveTemp=false}={}){
 await restoreLight(actor,meal);
 if(!preserveTemp&&meal.activation?.temp&&actor.system.attributes.hp.temp>0&&actor.system.attributes.hp.temp<=tempLimit(meal.activation))await actor.update({"system.attributes.hp.temp":0});
 for(const [type,key]of [["ActiveEffect","mealEffect"],["Item","mealAbility"]]){
  const docs=tagged(actor,type,key,meal.requestId);if(docs.length)await actor.deleteEmbeddedDocuments(type,docs.map(d=>d.id));
 }
}
export async function clearMeal(actor,{poison=false}={}){
 const rows=mealsOf(actor);
 for(const meal of rows){
  await restoreLight(actor,meal,{all:true});
  const limit=meal.activation?.temp?tempLimit(meal.activation):meal.carryTemp?.bonus;
  if(limit&&mealActive(meal)&&actor.system.attributes.hp.temp>0&&actor.system.attributes.hp.temp<=limit)
   await actor.update({"system.attributes.hp.temp":0});
 }
 const ids=new Set(rows.map(m=>m.requestId));
 for(const [type,key]of [["ActiveEffect","mealEffect"],["Item","mealAbility"]]){
  const docs=list(actor,type).filter(d=>ids.has(d.getFlag?.(ID,key)));
  if(docs.length)await actor.deleteEmbeddedDocuments(type,docs.map(d=>d.id));
 }
 await storeMeals(actor,[]);
 if(poison){const docs=actor.effects.contents.filter(e=>e.getFlag?.(ID,"mealPoison"));if(docs.length)await actor.deleteEmbeddedDocuments("ActiveEffect",docs.map(d=>d.id));await actor.setFlag(ID,"eating",null);}
}
export function mealExpired(meal,now,combat){
 const a=meal?.activation;if(!a||a.ended)return false;
 if(Number.isFinite(a.expiresAt)&&now>=a.expiresAt)return true;
 const turn=a.turn;if(!turn)return false;
 if(!combat||combat.id!==turn.combatId)return false;
 const advanced=combat.round>turn.round||combat.round===turn.round&&combat.turn>turn.turn;
 if(!advanced)return false;
 return turn.when==="end"||combat.combatant?.actor?.uuid===turn.actorUuid;
}
async function endActivation(actor,mealId){
 const meal=clone(mealOf(actor,mealId));if(!meal?.activation||meal.activation.ended)return;
 await restoreLight(actor,meal);if(meal.activation.temp&&actor.system.attributes.hp.temp>0&&actor.system.attributes.hp.temp<=tempLimit(meal.activation))await actor.update({"system.attributes.hp.temp":0});meal.activation.ended=true;await saveMeal(actor,meal);await ensureMealDocuments(actor);
}
function allActors(){return [...new Map([...game.actors.contents,...game.scenes.contents.flatMap(s=>s.tokens.contents.filter(t=>!t.actorLink&&t.actor).map(t=>t.actor))].map(a=>[a.uuid,a])).values()];}
function pending(meal,id){if(!meal||meal.used||meal.use?.id!==id)fail("Применение свойства не найдено или уже завершено.");return meal.use;}
function bonusFromMessage(m,meal,use){
 if(m?.documentName!=="ChatMessage"||m.author?.id!==use.by)fail("Не найден бросок владельца свойства.");
 const roll=m.rolls?.[0];if(!roll)fail("Бросок не завершён.");
 if(use.kind==="roll"){
  const meta=roll.options?.[ID];if(meta?.mealId!==meal.requestId||meta.useId!==use.id||!matchesMealRoll(meal,meta.context))fail("Бонус не соответствует этому броску.");
  const dice=roll.dice.filter(d=>d.faces===meal.die&&d.number===1&&d.options?.flavor==="Кулинарная кость");
  if(dice.length!==1)fail("Не найдена кулинарная кость.");return integer(dice[0].total,1,meal.die);
 }
 const proof=m.getFlag(ID,"mealUse");if(proof?.mealId!==meal.requestId||proof.useId!==use.id)fail("Бросок относится к другому свойству.");
 const dice=roll.dice;if(dice.length!==1||dice[0].faces!==meal.die||dice[0].number!==1)fail("Неверная кулинарная кость.");
 return integer(roll.total,1,meal.die);
}
async function finishActivation(actor,meal){
 const a=meal.activation,lines=[...a.lines];
 if(a.complete)return {type:"meal",bonus:a.bonus,lines};
 if(a.hp){const hp=actor.system.attributes.hp,current=a.hp.field==="temp"?Number(hp.temp)||0:hp[a.hp.field];
  if(current===a.hp.before)await actor.update({[`system.attributes.hp.${a.hp.field}`]:a.hp.after});
  else if(current!==a.hp.after)lines.push("Хиты уже изменились после прерванного применения. Проверьте результат вручную; текущее значение сохранено.");
 }
 if(a.light){const t=await fromUuid(a.light.uuid);if(t){const change={};for(const k of ["bright","dim"])if(t.light[k]===(a.light.snapshot??a.light.before)[k])change[`light.${k}`]=a.light.applied[k];if(Object.keys(change).length)await t.update(change);}}
 await ensureMealDocuments(actor,{finishingMealId:meal.requestId});a.complete=true;await saveMeal(actor,meal);
 return {type:"meal",bonus:a.bonus,lines};
}
// All mutations run in the existing elected-GM queue. The client submits intent
// and a real ChatMessage, never an arbitrary bonus total or ActiveEffect change.
export async function executeMeal(action,p,user,id,{resolveActor,chat}){
 if(action==="mealSweep"){
  if(!user.isGM)fail("Обновлять эффекты может мастер.");
  for(const a of allActors()){
   for(const meal of mealsOf(a)){
    const tempEnded=meal.activation?.temp&&(!(a.system.attributes.hp.temp>0)||a.system.attributes.hp.temp>tempLimit(meal.activation));
    if(mealExpired(meal,game.time.worldTime,game.combat)||tempEnded||p.endedCombatId&&meal.activation?.turn?.combatId===p.endedCombatId)await endActivation(a,meal.requestId);
   }
   if(mealsOf(a).length)await ensureMealDocuments(a);
  }
  return {lines:[]};
 }
 const actor=await resolveActor(p.actorUuid,user);
 if(action==="mealGet"){
  await ensureMealDocuments(actor);const meal=clone(mealOf(actor,p.mealId)??null);
  if(meal?.use?.by===user.id){const message=[...game.messages??[]].find(m=>{try{bonusFromMessage(m,meal,meal.use);return true;}catch{return false;}});if(message)meal.savedProof={uuid:message.uuid,kind:meal.use.kind};}
  return {meal};
 }
 const meal=clone(mealOf(actor,p.mealId)),rule=mealRule(meal);
 if(!meal||!rule)fail("У персонажа нет свойства еды.");
 if(p.mealId!==meal.requestId)fail("Свойство уже изменилось. Обновите окно.");
 if(action==="mealRepair"){await ensureMealDocuments(actor);return {lines:["Способности и эффекты еды восстановлены в листе персонажа."]};}
 if(action==="mealEnd"){await endActivation(actor,meal.requestId);return {lines:["Действие свойства завершено."]};}
 if(action==="mealRelease"){
  if(meal.use?.id===p.useId&&meal.use.by===user.id&&!meal.used){meal.use=null;await saveMeal(actor,meal);}return {lines:[]};
 }
 if(action==="mealDeclineTemp"){
  if(rule.kind!=="temp"||meal.used)return {lines:[]};
  if(meal.use&&(meal.use.id!==p.useId||meal.use.by!==user.id))fail("Свойство уже применяется в другом окне.");
  const carried=meal.carryTemp&&actor.system.attributes.hp.temp>0&&actor.system.attributes.hp.temp<=meal.carryTemp.bonus;
  meal.used=true;meal.use=null;meal.activation={complete:true,ended:!carried,temp:!!carried,bonus:carried?meal.carryTemp.bonus:0,lines:["Текущий запас временных хитов сохранён."]};
  await saveMeal(actor,meal);await ensureMealDocuments(actor);return {lines:meal.activation.lines};
 }
 if(action==="mealClaim"){
  if(!mealReady(meal))fail(meal.supersededBy?"Это свойство уже заменено новым блюдом.":"Свойство уже использовано.");
  if(!activeMeals(actor).some(m=>m.requestId===meal.requestId))fail("Это свойство уже заменено новым блюдом.");
  if(p.confirmed!==true)fail("Подтвердите условия свойства.");
  const valid=p.kind==="roll"?rule.kind==="roll"&&matchesMealRoll(meal,p.context??{},{before:true}):p.kind==="manual"?rule.kind==="roll":p.kind==="action"&&rule.kind!=="roll";
  if(!valid)fail("Свойство не подходит этому действию.");
  // An evaluated die remains authoritative after the short client lease expires.
  // Offer its saved result through the food action instead of another die.
  if(meal.use?.id!==id&&meal.use&&game.messages.contents.some(m=>{
   try{bonusFromMessage(m,meal,meal.use);return true;}catch{return false;}
  }))fail("Есть сохранённый бросок свойства. Завершите его применение кнопкой свойства еды.");
  if(meal.use&&meal.use.until>Date.now()&&meal.use.id!==id)fail("Это свойство уже применяется в другом окне.");
  const use=meal.use?.id===id?meal.use:{id,by:user.id,kind:p.kind,until:Date.now()+300000};
  meal.use=use;await saveMeal(actor,meal);return {useId:use.id,die:meal.die};
 }
 if(!["mealCommit","mealApply"].includes(action))fail("Неизвестное действие свойства.");
 if(meal.used){
  if(meal.activation?.id===p.useId){const result=await finishActivation(actor,meal),message=await fromUuid(meal.activation.rollUuid);if(message?.rolls?.length)await chat(actor,user,effects.get(meal.effectId)?.name??meal.name,`<p>${result.lines.map(esc).join("<br>")}</p>`,{id:`meal:${p.useId}`,records:[rollRecord(mealRollKind(rule),message)],closedBody:"Свойство еды применено."});return result;}
  if(meal.appliedUseId===p.useId){await ensureMealDocuments(actor);return {lines:["Бонус уже применён."]};}
  fail("Свойство уже использовано.");
 }
 const use=pending(meal,p.useId);if(use.by!==user.id)fail("Свойство применяется другим пользователем.");
 const message=await fromUuid(p.rollUuid),bonus=bonusFromMessage(message,meal,use);
 if(action==="mealCommit"){
  if(use.kind!=="roll")fail("Ожидается бонус к проверке.");
  meal.used=true;meal.use=null;meal.appliedUseId=use.id;meal.rollUuid=message.uuid;await saveMeal(actor,meal);await ensureMealDocuments(actor);
  return {lines:[`Свойство еды применено: +${bonus}.`]};
 }
 const manual=use.kind==="manual"&&rule.kind==="roll";
 if(!manual&&(use.kind!=="action"||rule.kind==="roll"))fail("Используйте свойство через подходящий бросок.");
 if(rule.condition&&p.confirmed!==true)fail("Подтвердите условия свойства.");
 const outcome=manual?{text:`Бонус еды: +${bonus}. Добавьте его к одной подходящей проверке или спасброску вручную. Свойство использовано.`}:mealOutcome(meal,bonus,p.amount),at=game.time.worldTime;
 const a={id:use.id,bonus,rollUuid:message.uuid,at,complete:false,ended:false,lines:[outcome.text]};
 if(outcome.minutes)a.expiresAt=at+outcome.minutes*60;
 if(rule.turn&&game.combat){a.turn={combatId:game.combat.id,round:game.combat.round,turn:game.combat.turn,when:rule.turn,actorUuid:actor.uuid};}
 else if(rule.turn)a.lines.push("Вне боя завершите действие кнопкой «Завершить действие» во вкладке «Эффекты блюд».");
 if(rule.kind==="temp"){
  const before=Number(actor.system.attributes.hp.temp)||0,after=Math.max(before,bonus);a.hp={field:"temp",before,after};a.lines=[`Временные хиты: ${after}. Кулинарная кость: ${bonus}.`];a.temp=bonus>before||!!meal.carryTemp&&before>0&&before<=meal.carryTemp.bonus;if(a.temp)a.tempLimit=after;a.ended=!a.temp;
 }else if(rule.kind==="heal"){
  const hp=actor.system.attributes.hp;a.hp={field:"value",before:hp.value,after:Math.min(hp.max,hp.value+bonus)};a.lines=[`Восстановлено хитов: ${a.hp.after-a.hp.before}.`];a.ended=true;
 }else if(rule.kind==="light"){
  const token=await fromUuid(p.tokenUuid);if(token?.documentName!=="Token"||token.actor?.uuid!==actor.uuid)fail("Выберите свой токен на сцене для свечения.");
  const before={bright:token.light.bright,dim:token.light.dim};if(before.bright<0||before.dim<0)fail("Токен создаёт тьму; настройте свечение с мастером.");
  const applied={bright:Math.max(before.bright,5),dim:Math.max(before.dim,10)};
  const other=mealsOf(actor).find(m=>mealActive(m)&&m.activation?.light?.uuid===token.uuid)?.activation.light;
  const baseline={...before};if(other)for(const k of ["bright","dim"])if(before[k]===other.applied[k])baseline[k]=other.before[k];
  a.light={uuid:token.uuid,before:baseline,snapshot:before,applied};
 }else if(!outcome.minutes&&!rule.turn)a.ended=true;
 if(a.temp){const rows=clone(mealsOf(actor));for(const other of rows)if(other.requestId!==meal.requestId&&other.activation?.temp)other.activation.ended=true;await storeMeals(actor,rows);}
 meal.used=true;meal.use=null;meal.activation=a;await saveMeal(actor,meal);
 const result=await finishActivation(actor,meal);
 await chat(actor,user,effects.get(meal.effectId)?.name??meal.name,`<p>${result.lines.map(esc).join("<br>")}</p>`,{id:`meal:${use.id}`,records:[rollRecord(mealRollKind(rule),message)],closedBody:"Свойство еды применено."});return result;
}
