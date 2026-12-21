import {ID,esc} from "./rules.mjs";
import {effects} from "./data.mjs";
import {mealOf,activeMeals} from "./meal-state.mjs";
import {request} from "./service.mjs";
import {mealRule,mealReady,matchesMealRoll,rollContext,mealActionLabel} from "./meal-rules.mjs";
import {postProof,proofData,rollVisibility,mealRollKind} from "./visibility.mjs";

const clone=x=>foundry.utils.deepClone(x),rid=()=>foundry.utils.randomID();
const read=(actor,id)=>mealOf(actor,id);
const candidates=(actor,context,phase)=>activeMeals(actor).filter(m=>mealRule(m)?.phase===phase&&matchesMealRoll(m,context,{before:phase==="before"}));
const dialog=options=>foundry.applications.api.DialogV2.confirm({...options,rejectClose:false});
const title=meal=>effects.get(meal.effectId)?.name??meal.name;
const proofMessage=(actor,meal)=>[...game.messages??[]].find(m=>m.author?.id===game.user.id&&m.rolls?.some(r=>r.options?.[ID]?.useId===meal.use?.id&&r.options[ID].actorUuid===actor.uuid));

export function configureMealRoll(process,dialogConfig){
 const actor=process.subject;if(process.dioCookeryNoMeal||!actor?.isOwner||process.rolls?.length!==1||process.evaluate===false)return;
 const possible=activeMeals(actor).filter(m=>matchesMealRoll(m,rollContext(process),{before:true}));if(!possible.length)return;
 const scope=process[ID]={actorUuid:actor.uuid,phase:possible.some(m=>mealRule(m).phase==="before")?"before":"after",choiceMade:false};
 const build=dialogConfig.options?.buildConfig;dialogConfig.options??={};
 dialogConfig.options.buildConfig=(config,roll,formData,index)=>{
  build?.(config,roll,formData,index);if(index!==0)return;
  if(formData)scope.choiceMade=true;
  const context=rollContext(config,{options:roll.options}),available=candidates(actor,context,"before");
  const meal=available.find(m=>m.requestId===formData?.get("dioCookeryMealId"))??available[0];
  if(formData?.get("dioCookeryMeal")&&meal){
   roll.parts??=[];roll.parts.push(`1d${meal.die}[Кулинарная кость]`);
   roll.options??={};roll.options[ID]={actorUuid:actor.uuid,mealId:meal.requestId,context,selected:true};
  }
 };
}
export function renderMealChoice(app){
 if(app.config?.dioCookeryTempMeal&&app.form){
  let hint=app.form.querySelector('.dc-temp-roll-hint');if(!hint){hint=document.createElement('p');hint.className='dc-temp-roll-hint';app.form.prepend(hint);}
  hint.textContent=`Сейчас временных хитов: ${Number(app.config.subject?.system.attributes.hp.temp)||0}. Бросок выдаст новый запас, если он больше. Можно закрыть окно и оставить текущий.`;return;
 }
 const scope=app.config?.[ID];if(!scope)return;
 const actor=app.config.subject,form=app.form;if(!form)return;
 const available=candidates(actor,rollContext(app.config,app.rolls?.[0]),"before");
 let field=form.querySelector(".dc-meal-choice");if(!field&&!available.length)return;
 if(!field){field=document.createElement("div");field.className="dc-meal-choice";field.setAttribute("role","group");field.innerHTML='<input type="checkbox" name="dioCookeryMeal" aria-label="Применить выбранный бонус еды"><span><strong>Бонус еды</strong><select name="dioCookeryMealId" aria-label="Свойство еды"></select><small></small></span>';form.prepend(field);}
 const input=field.querySelector('input'),select=field.querySelector('select'),previous=select.value;
 field.hidden=!available.length;if(!available.length){input.checked=false;return;}
 if(previous&&!available.some(m=>m.requestId===previous))input.checked=false;
 select.innerHTML=available.map(m=>`<option value="${esc(m.requestId)}">${esc(title(m))} · +1d${m.die} — ${esc(m.name)}</option>`).join('');
 if(available.some(m=>m.requestId===previous))select.value=previous;
 const meal=available.find(m=>m.requestId===select.value)??available[0];
 field.querySelector('small').textContent=mealRule(meal).condition;
}
export function combineMealRoll(roll,bonus,meta){
 const data=roll.toJSON(),extra=bonus.toJSON();
 data.terms.push({class:"OperatorTerm",operator:"+",options:{}},...extra.terms);
 data.formula=`${roll.formula} + ${bonus.formula}`;data.total=roll.total+bonus.total;
 data.options={...data.options,[ID]:meta};
 return roll.constructor.fromData(data);
}
async function chooseMeal(available,after,total){
 if(!available.length)return null;
 const selected=await dialog({window:{title:"Бонус еды"},content:`${after?`<p>Результат проверки: <strong>${total}</strong>. Решите до определения исхода.</p>`:""}${available.length>1?`<label>Одно свойство <select name="mealId">${available.map(m=>`<option value="${esc(m.requestId)}">${esc(title(m))} · +1d${m.die} — ${esc(m.name)}</option>`).join('')}</select></label>`:""}${available.map(m=>`<p><strong>${esc(title(m))} · +1d${m.die}</strong>: ${esc(mealRule(m).condition)}</p>`).join('')}<p>Добавить одну кулинарную кость и использовать выбранное свойство?</p>`,yes:{label:"Применить бонус",callback:(_e,b)=>b.form.elements.mealId?.value??available[0].requestId},no:{label:"Без бонуса"}});
 return selected?available.find(m=>m.requestId===selected)??available[0]:null;
}
const pendingMessages=new Set();
export async function finalizeMealMessage(message){
 if(message.author?.id!==game.user.id)return;
 const roll=message.rolls?.find(r=>r.options?.[ID]?.useId),meta=roll?.options[ID];if(!meta||pendingMessages.has(message.uuid))return;
 pendingMessages.add(message.uuid);
 try{return await request("mealCommit",{actorUuid:meta.actorUuid,mealId:meta.mealId,useId:meta.useId,rollUuid:message.uuid});}
 finally{pendingMessages.delete(message.uuid);}
}
export function setupMealRolls(){
 const Base=CONFIG.Dice.BasicRoll;if(!Base?.buildEvaluate||Base[ID])return false;
 const evaluate=Base.buildEvaluate,post=Base.buildPost;Base[ID]=true;
 Base.buildEvaluate=async function(rolls,process,message){
  const scope=process[ID],actor=process.subject;
  if(!scope||rolls.length!==1||process.evaluate===false)return evaluate.call(this,rolls,process,message);
  let context=rollContext(process,rolls[0]),meal=rolls[0].options?.[ID]?.selected?read(actor,rolls[0].options[ID].mealId):null,useId;
  if(rolls[0].options?.[ID]?.selected&&(!mealReady(meal)||!matchesMealRoll(meal,context)))throw Error("Выбранное свойство еды уже изменилось. Откройте проверку заново.");
  if(!scope.choiceMade){
   meal=await chooseMeal(candidates(actor,context,"before"),false);
   if(meal)rolls[0]=new rolls[0].constructor(`${rolls[0].formula} + 1d${meal.die}[Кулинарная кость]`,rolls[0].data,clone(rolls[0].options));
  }
  if(meal){
   useId=(await request("mealClaim",{actorUuid:actor.uuid,mealId:meal.requestId,kind:"roll",context,confirmed:true},rid())).useId;
   rolls[0].options[ID]={actorUuid:actor.uuid,mealId:meal.requestId,useId,context};
   try{return await evaluate.call(this,rolls,process,message);}
   catch(e){await request("mealRelease",{actorUuid:actor.uuid,mealId:meal.requestId,useId}).catch(()=>{});throw e;}
  }
  const result=await evaluate.call(this,rolls,process,message);context=rollContext(process,rolls[0]);
  meal=await chooseMeal(candidates(actor,context,"after"),true,rolls[0].total);if(!meal)return result;
  try{
   useId=(await request("mealClaim",{actorUuid:actor.uuid,mealId:meal.requestId,kind:"roll",context,confirmed:true},rid())).useId;
   const bonus=await new Roll(`1d${meal.die}[Кулинарная кость]`).evaluate();
   rolls[0]=combineMealRoll(rolls[0],bonus,{actorUuid:actor.uuid,mealId:meal.requestId,useId,context});
  }catch(e){if(useId)await request("mealRelease",{actorUuid:actor.uuid,mealId:meal.requestId,useId}).catch(()=>{});ui.notifications.warn(`Бонус еды не добавлен: ${e.message}`);}
  return result;
 };
 Base.buildPost=async function(rolls,process,message){
  const meta=rolls?.[0]?.options?.[ID],present=!!meta?.useId&&message.create!==false&&rollVisibility("mealBonus")!=="open"&&!message.data?.flags?.[ID]?.rollProof;
  if(present){message.data=proofData("mealBonus",message.data);message.rollMode="blind";}
  const result=await post.call(this,rolls,process,message);
  if(message.document)await finalizeMealMessage(message.document).catch(e=>ui.notifications.warn(`Бросок сохранён. Не удалось завершить применение бонуса: ${e.message}`));
  if(present&&message.document)await request("rollPresent",{actorUuid:meta.actorUuid,rollUuid:message.document.uuid}).catch(e=>ui.notifications.warn(e.message));
  return result;
 };
 return true;
}
export async function activateMeal(actor,{immediate=false,mealId,afterEating=false}={}){
 let meal=(await request("mealGet",{actorUuid:actor.uuid,mealId})).meal;if(!meal){if(afterEating)return;throw Error("У персонажа нет свойства еды.");}
 const r=mealRule(meal),payload={actorUuid:actor.uuid,mealId:meal.requestId};
 if(!r)throw Error("Для этого свойства применение пока не настроено.");
 if(meal.used){
  if(afterEating&&meal.activation?.complete!==false)return;
  if(meal.activation&&!meal.activation.complete)return request("mealApply",{...payload,useId:meal.activation.id,rollUuid:meal.activation.rollUuid,confirmed:true});
  throw Error("Это свойство уже использовано.");
 }
 if(r.kind==="temp")return activateTempMeal(actor,meal);
 if(meal.savedProof?.kind==="roll")return request("mealCommit",{...payload,useId:meal.use.id,rollUuid:meal.savedProof.uuid});
 if(r.kind==="roll"){
  const proof=meal.use&&proofMessage(actor,meal);if(proof)return finalizeMealMessage(proof);
 }
 const previous=meal.savedProof?{uuid:meal.savedProof.uuid}:[...game.messages??[]].find(m=>m.author?.id===game.user.id&&m.getFlag?.(ID,"mealUse")?.useId===meal.use?.id&&meal.use);
 const answer=immediate&&r.immediate?{confirmed:true}:await dialog({window:{title:title(meal)},content:`${meal.description??""}${r.condition?`<p><strong>Подтверждаю:</strong> ${esc(r.condition)}</p>`:""}${r.kind==="roll"?`<p>Отдельно бросить <strong>1d${meal.die}</strong> и добавить результат к подходящему броску вручную? Свойство будет израсходовано.${r.phase==="after"?" Применяйте после d20, до определения исхода.":" Вместо отдельной кости можно использовать галочку в штатном окне проверки."}</p>`:""}${r.kind==="reduction"||r.kind==="damage"?`<p>Бросок <strong>1d${meal.die}</strong> расходует свойство. Хиты себе или цели измените вручную.</p>`:""}${r.kind==="narrative"?"<p>Модуль рассчитает дальность, количество или время и сохранит состояние. Условия сцены и сведения о целях определяет мастер.</p>":""}`,yes:{label:previous?"Применить сохранённый бросок":mealActionLabel(meal),callback:()=>({confirmed:true})}});
 if(!answer)return;const inputs=typeof answer==="object"?answer:{confirmed:true};
 if(r.kind==="light"){
  const token=[...canvas.tokens.controlled,...canvas.tokens.placeables].find(t=>t.actor?.uuid===actor.uuid);
  if(!token)throw Error("Для свечения нужен ваш токен на текущей сцене.");inputs.tokenUuid=token.document.uuid;
 }
 let useId=meal.use?.id,proof=previous;
 if(!proof){
  useId=(await request("mealClaim",{...payload,kind:r.kind==="roll"?"manual":"action",confirmed:true},rid())).useId;
  try{const roll=await new Roll(`1d${meal.die}`).evaluate();proof=await postProof(roll,mealRollKind(r),{speaker:ChatMessage.getSpeaker({actor}),flavor:`${title(meal)} · кулинарная кость`,flags:{[ID]:{mealUse:{mealId:meal.requestId,useId}}}});}
  catch(e){await request("mealRelease",{...payload,useId}).catch(()=>{});throw e;}
 }
 return request("mealApply",{...payload,...inputs,useId,rollUuid:proof.uuid});
}

async function activateTempMeal(actor,meal){
 const payload={actorUuid:actor.uuid,mealId:meal.requestId};
 let proof=meal.savedProof?{uuid:meal.savedProof.uuid}:meal.use&&[...game.messages].find(m=>m.author?.id===game.user.id&&m.getFlag?.(ID,"mealUse")?.useId===meal.use.id),useId=meal.use?.id;
 if(!proof){
  useId=(await request("mealClaim",{...payload,kind:"action",confirmed:true},rid())).useId;
  const data=proofData("mealTemp",{speaker:ChatMessage.getSpeaker({actor}),flavor:`Питательность · временные хиты · 1d${meal.die}`,flags:{[ID]:{mealUse:{mealId:meal.requestId,useId}}}});
  try{
   const Base=globalThis.CONFIG?.Dice?.BasicRoll;
   if(Base?.build){
    const message={create:true,rollMode:"blind",data};
    const rolls=await Base.build({subject:actor,dioCookeryNoMeal:true,dioCookeryTempMeal:true,rolls:[{parts:[`1d${meal.die}`],data:{},options:{},situational:false}]},{configure:true,options:{window:{title:`Питательность · 1d${meal.die} временных хитов`}}},message);
    if(rolls?.length)proof=message.document??rolls[0].parent;
   }else{
    const yes=await dialog({window:{title:"Питательность · временные хиты"},content:`<p>Бросить <strong>1d${meal.die}</strong> и получить временные хиты? Сейчас: ${Number(actor.system.attributes.hp.temp)||0}. Более высокий запас сохранится.</p>`,yes:{label:"Бросить"},no:{label:"Оставить текущие"}});
    if(yes)proof=await postProof(await new Roll(`1d${meal.die}`).evaluate(),"mealTemp",data);
   }
   if(!proof){await request("mealRelease",{...payload,useId});return request("mealDeclineTemp",{...payload,useId});}
  }catch(e){await request("mealRelease",{...payload,useId}).catch(()=>{});throw e;}
 }
 return request("mealApply",{...payload,useId,rollUuid:proof.uuid,confirmed:true});
}

// Consumption dice and the forced saving throw are created once, then the GM
// commits quantity, HP and the new benefit together. Retrying reuses chat proof.
export async function consumeDish(actor,itemId,{advanceTime=false,id=rid()}={}){
 const plan=await request("eatPlan",{actorUuid:actor.uuid,itemId,advanceTime},id);id=plan.id;
 const payload={actorUuid:actor.uuid,itemId:plan.itemId,advanceTime:plan.advanceTime};
 if(!plan.committed){
  if(plan.dc!==null&&!plan.saveRollUuid){
   const rolls=await actor.rollSavingThrow({ability:"con",target:plan.dc,dioCookeryNoMeal:true},{configure:false},{create:false});
   const roll=Array.isArray(rolls)?rolls[0]:rolls;if(!roll)throw Error("Спасбросок не завершён. Повторите приём пищи в запасах.");
   plan.saveRollUuid=(await postProof(roll,"overeat",{type:"save",system:{ability:"con"},speaker:ChatMessage.getSpeaker({actor}),flavor:`Переедание · Телосложение · Сл. ${plan.dc}`,flags:{[ID]:{eating:{actorUuid:actor.uuid,requestId:id,purpose:"overeat"}}}})).uuid;
  }
  if(plan.saveRollUuid)await request("eatRecord",{actorUuid:actor.uuid,eatingId:id,purpose:"overeat",rollUuid:plan.saveRollUuid});
  if(!plan.healRollUuid){
   const roll=await new Roll(`1d${plan.die}`).evaluate();
   plan.healRollUuid=(await postProof(roll,"eatingHeal",{speaker:ChatMessage.getSpeaker({actor}),flavor:`Лечение от еды · бонус повара ${plan.chefBonus>=0?"+":""}${plan.chefBonus}`,flags:{[ID]:{eating:{actorUuid:actor.uuid,requestId:id,purpose:"heal"}}}})).uuid;
  }
  await request("eatRecord",{actorUuid:actor.uuid,eatingId:id,purpose:"heal",rollUuid:plan.healRollUuid});
  payload.healRollUuid=plan.healRollUuid;payload.saveRollUuid=plan.saveRollUuid;
 }
 const result=await request("eat",payload,id);
 if(result.foodComplete&&result.mealId&&result.mealEffectId==="THP"){const applied=await activateMeal(actor,{afterEating:true,mealId:result.mealId});if(applied)result.lines.push(...applied.lines);}
 return result;
}
