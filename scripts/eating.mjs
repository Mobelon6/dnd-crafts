import {rollRecord} from "./visibility.mjs";
import {ID,integer,remaining,esc,CULINARY_DICE} from './rules.mjs';
import {flag,effects,creatures,effectHTML,cookProficiency} from './data.mjs';
import {mealsOf,activeMeals,mealCapacity,mealIdentity,mealActive} from './meal-state.mjs';
import {mealAbilityData,ensureMealDocuments,clearMeal,mealExpired,carryTemp,removeMealDocuments} from './meals.mjs';
import {oldestDish,resolveFoodId,foodStackKey} from './food-stacks.mjs';
const clone=x=>foundry.utils.deepClone(x),fail=s=>{throw Error(s)};
export function cookingMetadata(actor,roll){
 const dice=roll?.dice??[],d20=roll?.d20??dice.find(d=>d.faces===20);
 const chosen=d20?.results?.filter(r=>r.active!==false&&!r.discarded&&!r.rerolled)??[];
 const natural=chosen.length===1?Number(chosen[0].result):Number(d20?.total);
 const flat=dice.length&&Number.isFinite(roll.total)?roll.total-dice.reduce((n,d)=>n+Number(d.total||0),0):null;
 const proficiency=cookProficiency(actor),backup=Number(actor.system.abilities?.wis?.mod||0)+Math.floor(Number(actor.system.attributes?.prof||0)*proficiency);
 return {chefBonus:proficiency>=0.5?(Number.isFinite(flat)?flat:backup):0,chefName:actor.name,tainted:natural===1};
}
function proof(m,actor,task,purpose){
 const f=m?.getFlag?.(ID,'eating');return m?.documentName==='ChatMessage'&&m.author?.id===task.by&&f?.actorUuid===actor.uuid&&f.requestId===task.id&&f.purpose===purpose&&Number.isFinite(m.rolls?.[0]?.total);
}
function existing(actor,task,purpose){return game.messages.contents.find(m=>proof(m,actor,task,purpose));}
function publicPlan(actor,task){return {id:task.id,itemId:task.itemId,die:task.die,chefBonus:task.chefBonus,count:task.count,capacity:task.capacity,dc:task.dc,effectId:task.effectId,replaces:task.replaces,advanceTime:task.advanceTime,healRollUuid:task.healRollUuid??existing(actor,task,'heal')?.uuid,saveRollUuid:task.saveRollUuid??existing(actor,task,'overeat')?.uuid};}
export async function planEating(actor,user,p,id,{currentItem}){
 const old=actor.getFlag(ID,'eating'),previous=actor.getFlag(ID,'receipts')?.[id];
 if(previous?.type==='eat')return {...previous,id,committed:true};
 if(old){
  if(old.by!==user.id)fail('Другой пользователь уже начал этот приём пищи. Сначала завершите его.');
  const selected=actor.items.get(resolveFoodId(actor,p.itemId)),pending=actor.items.get(old.itemId);
  if(old.itemId!==resolveFoodId(actor,p.itemId)&&(!selected||!pending||foodStackKey(selected,{ignoreTime:true})!==foodStackKey(pending,{ignoreTime:true})))fail('Сначала завершите начатый приём пищи — кнопка находится в запасах.');
  return {...publicPlan(actor,old),committed:!!old.committed};
 }
 const item=oldestDish(actor,currentItem(actor,p.itemId,'dish')),f=flag(item),hasEffect=effects.has(f.effectId),current=activeMeals(actor).filter(m=>!mealExpired(m,game.time.worldTime,game.combat)),count=current.length,capacity=mealCapacity(actor),replaces=hasEffect&&current.some(m=>mealIdentity(m)===mealIdentity(f)),nextCount=count+(hasEffect&&!replaces?1:0);
 if(!CULINARY_DICE.includes(f.die))fail("Неверная кулинарная кость блюда.");
 const task={id,epoch:Number(actor.getFlag(ID,"mealEpoch"))||0,by:user.id,itemId:item.id,effectId:f.effectId,replaces,die:f.die,chefBonus:Number(f.chefBonus)||0,count,capacity,dc:hasEffect&&nextCount>capacity?10+nextCount:null,advanceTime:false};
 await actor.setFlag(ID,'eating',task);return publicPlan(actor,task);
}
export async function recordEating(actor,user,p){
 const task=clone(actor.getFlag(ID,'eating'));if(!task||task.by!==user.id||task.id!==p.eatingId||task.committed)fail('Приём пищи уже изменился.');
 if(!['heal','overeat'].includes(p.purpose))fail('Неизвестный бросок еды.');
 const m=await fromUuid(p.rollUuid);if(!proof(m,actor,task,p.purpose))fail('Не найден бросок этого приёма пищи.');
 const key=p.purpose==='heal'?'healRollUuid':'saveRollUuid';
 if(task[key]&&task[key]!==m.uuid)fail('Для этого приёма пищи уже сохранён другой бросок.');
 task[key]=m.uuid;await actor.setFlag(ID,'eating',task);return {rollUuid:m.uuid};
}
export async function cancelEating(actor,user){
 const task=actor.getFlag(ID,'eating');if(!task)return {lines:[]};
 const item=actor.items.get(task.itemId),food=flag(item),unusable=!food||!(item.system.quantity>0);
 if(task.by!==user.id||task.committed||!unusable&&(task.healRollUuid||task.saveRollUuid||existing(actor,task,'heal')||existing(actor,task,'overeat')))fail('Бросок уже сохранён. Завершите приём пищи вместо отмены.');
 await actor.setFlag(ID,'eating',null);return {lines:['Приём пищи отменён до бросков.']};
}
async function poisonData(id){
 const cls=globalThis.CONFIG?.ActiveEffect?.documentClass??globalThis.ActiveEffect?.implementation??globalThis.ActiveEffect;
 let data=cls?.fromStatusEffect?(await cls.fromStatusEffect('poisoned')).toObject():{img:'icons/svg/poison.svg',statuses:['poisoned'],changes:[]};
 data=clone(data);delete data._id;delete data._stats;
 return {...data,name:'Пищевое отравление',disabled:false,transfer:false,duration:{},description:'Состояние «отравлен» до завершения продолжительного отдыха.',flags:{...data.flags,[ID]:{...data.flags?.[ID],mealPoison:id}}};
}
export async function finishEating(actor,user,id,result,{receipt,chat}){
 if((result.epoch??0)!==(Number(actor.getFlag(ID,"mealEpoch"))||0)){result.foodComplete=true;await receipt(actor,id,result);return result;}
 if(!result.foodComplete){
  try{
   if(result.vomited)await clearMeal(actor);
   else for(const meal of result.replacedMeals??[])await removeMealDocuments(actor,meal,{preserveTemp:true});
   if(result.poisoned&&!actor.effects.contents.some(e=>e.getFlag?.(ID,'mealPoison')===id))await actor.createEmbeddedDocuments('ActiveEffect',[await poisonData(id)]);
   await ensureMealDocuments(actor);
   result.foodComplete=true;delete result.warning;await receipt(actor,id,result);
  }catch(e){
   result.foodComplete=false;result.warning='Порция и лечение сохранены. Нажмите «Завершить приём пищи» в запасах; повторно есть или бросать не нужно.';
   await receipt(actor,id,result);return result;
  }
 }
 const pending=actor.getFlag(ID,'eating');if(pending?.id===id)await actor.setFlag(ID,'eating',null);
 return result;
}
export async function eatPrepared(actor,user,p,id,ctx){
 const task=clone(actor.getFlag(ID,'eating'));if(!task||task.id!==id||task.itemId!==p.itemId||task.by!==user.id)fail('Подготовьте приём пищи перед бросками.');
 if(task.healRollUuid&&p.healRollUuid&&task.healRollUuid!==p.healRollUuid||task.saveRollUuid&&p.saveRollUuid&&task.saveRollUuid!==p.saveRollUuid)fail('Используйте сохранённые броски этого приёма пищи.');
 const item=ctx.currentItem(actor,task.itemId,'dish'),f=flag(item),heal=await fromUuid(task.healRollUuid??p.healRollUuid??existing(actor,task,'heal')?.uuid);
 if(!proof(heal,actor,task,'heal'))fail('Не найден сохранённый бросок лечения.');
 const dice=heal.rolls[0].dice??[];if(dice.length!==1||dice[0].number!==1||dice[0].faces!==task.die)fail('Неверная кость лечения.');
 const healing=Math.max(0,integer(heal.rolls[0].total,1,task.die)+task.chefBonus);
 let vomited=false,saveTotal=null;
 if(task.dc!==null){
  const save=await fromUuid(task.saveRollUuid??p.saveRollUuid??existing(actor,task,'overeat')?.uuid);
  if(!proof(save,actor,task,'overeat')||!save.rolls[0].dice?.some(d=>d.faces===20)||(save.rolls[0].options?.ability??save.system?.ability)!=='con')fail('Не найден спасбросок Телосложения от переедания.');
  saveTotal=save.rolls[0].total;vomited=saveTotal<task.dc;
 }
 const payload={...p,advanceTime:false,activityUserId:user.id},readyAt=ctx.completedAt(payload,600);
 // Expiry is checked at consumption, including a meal that expired after its
 // healing roll. Use the existing critical-failure poisoning workflow; neither
 // player payloads nor rewinding the clock can clear a recorded spoiled flag.
 const poisoned=f.tainted===true||!!f.spoiled||remaining(f,readyAt)<=0;
 const meal=effects.has(f.effectId)?{name:item.name,creatureId:f.creatureId,effectId:f.effectId,die:f.die,damage:f.damage,readyAt,used:false,at:game.time.worldTime,requestId:id,description:effectHTML(effects.get(f.effectId),f.die,f.damage,creatures.get(f.creatureId))}:null;
 const replaced=meal?mealsOf(actor).filter(m=>mealActive(m)&&mealIdentity(m)===mealIdentity(meal)):[];
 for(const old of replaced)carryTemp(actor,meal,old);
 const nextRows=clone(mealsOf(actor)).map(m=>replaced.some(old=>old.requestId===m.requestId)?{...m,used:true,use:null,supersededBy:id,...(m.activation?{activation:{...m.activation,ended:true}}:{})}:m);
 const hp=actor.system.attributes.hp,before=Number(hp.value)||0,after=Math.min(Number(hp.max)||before,before+healing);
 const result=ctx.timedResult(payload,{type:'eat',activityLabel:item.name,epoch:task.epoch,replacedMeals:clone(replaced),mealEffectId:meal?.effectId??null,mealId:vomited||!meal?null:id,readyAt,minutes:10,healing:Math.max(0,after-before),healTotal:healing,saveTotal,dc:task.dc,vomited,poisoned,foodComplete:false,
  lines:[`Порция съедена: ${item.name}. Восстановлено хитов: ${Math.max(0,after-before)}.`,...(task.dc!==null?[`Телосложение: ${saveTotal} против Сл. ${task.dc}. ${vomited?'Тошнота: все полезные свойства еды сброшены.':'Новое свойство еды получено.'}`]:[meal?'Свойство еды получено.':'Блюдо без свойства: только лечение.']),...(poisoned?['Пищевое отравление до продолжительного отдыха.']:[])]});
 await ctx.commit(actor,{updated:[{_id:item.id,'system.quantity':item.system.quantity-1}],created:vomited||!meal?[]:[mealAbilityData(meal)],actorUpdate:{[`flags.${ID}.meals`]:vomited?clone(mealsOf(actor)):meal?[...nextRows,meal]:nextRows,[`flags.${ID}.meal`]:null,[`flags.${ID}.eating`]:{...task,committed:true},'system.attributes.hp.value':after}},id,result);
 await finishEating(actor,user,id,result,ctx);
 await ctx.advanceTaskTime(actor,payload,id,result);
 const healRecord=rollRecord('eatingHeal',heal);healRecord.total=healing;healRecord.label=`Лечение от еды · к${task.die}${task.chefBonus?` ${task.chefBonus>=0?'+':'−'} ${Math.abs(task.chefBonus)}`:''}`;const records=[healRecord];if(task.dc!==null)records.push(rollRecord('overeat',await fromUuid(task.saveRollUuid??p.saveRollUuid??existing(actor,task,'overeat')?.uuid),{dc:task.dc}));
 await ctx.chat(actor,user,'Приём пищи',`<p>${result.lines.map(esc).join('<br>')}</p>`,{id:`eat:${id}`,records,closedBody:'Порция съедена. Эффекты применены.'});
 return result;
}
