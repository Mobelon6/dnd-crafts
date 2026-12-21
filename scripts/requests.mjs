import {ID,esc,taskDuration} from "./rules.mjs";
import {creatures} from "./data.mjs";
import {donorTaskEntries,freezeDonorYield,markDonorAttempt} from "./donor-tasks.mjs";
import {alchemyProfilePresentation} from './alchemy-presentation.mjs';
import {alchemy} from './alchemy-data.mjs';

import {privateState,savePrivateState} from "./workflow-state.mjs";
import {rollVisibility,gmIds,rollAudience,rollBadge,chatHeading,statValue} from "./visibility.mjs";
import {rollingPlayers} from './participants.mjs';

const clone=x=>foundry.utils.deepClone(x);
const deny=s=>{throw new Error(s);};
const taskOf=m=>{const t=m?.getFlag?.(ID,"task");return t?(privateState("tasks",t.id)??t):null;};
export function publicTask(t){
 t={...t,entries:t.entries.map(e=>{if(!e.result){const out={...e};delete out.quantityRoll;return out;}const result={...e.result};delete result.pendingItems;const out={...e,result};delete out.quantityRoll;return out;})};
 if(t.entries.every(e=>(e.visibility??t.visibility??"open")==="open"))return t;
 return {...t,redacted:true,entries:t.entries.map(e=>{const mode=e.visibility??t.visibility??"open";return mode==="open"?e:{...e,visibility:mode,total:null,quantity:null,quantityRoll:null,row:{...e.row,donorQuantity:null},result:e.result?{...e.result,portions:null,lines:mode==="hidden"?[]:e.result.lines.map(s=>s.replace(/:\s*-?\d+(?:\.\d+)?\s+против Сл\.?\s*\d+\s*→/g," →"))}:null};})};
}
export function taskMessages({includeArchived=false}={}){return [...game.messages??[]].filter(m=>{const t=taskOf(m);return t&&(includeArchived||!t.historyArchived)&&(game.user.isGM||t.rollerId===game.user.id);}).sort((a,b)=>(b.timestamp??0)-(a.timestamp??0));}
export function taskPending(t){return t?.status==="pending"&&t.entries.some(e=>!e.result&&e.status!=="cancelled");}
export const taskData=taskOf;
export const eligibleRollers=rollingPlayers;
export function taskCard(t){
 const done=t.entries.filter(e=>e.result).length,active=taskPending(t),state=t.status==="cancelled"?"Отменено":t.status==="declined"?"Игрок отказался":done===t.entries.length?"Завершено":"Ожидает бросков";
 return `<section class="dio-crafts-chat dc-task-card" data-task-id="${esc(t.id)}">${chatHeading("Разделка","Мудрость (Выживание)")}<div class="dc-chat-actor">${t.actorImg?`<img src="${esc(t.actorImg)}" alt="">`:""}<strong>${esc(t.actorName)}</strong></div><p class="dc-chat-progress">${state} · ${done}/${t.entries.length}</p>${t.entries.map(e=>{
  if(t.redacted&&(e.visibility??t.visibility)==="hidden"&&e.result)return "";
  const material=e.work?.materialId&&alchemy.materials.get(e.work.materialId),component=material?alchemyProfilePresentation(alchemy,material).name:e.work?creatures.get(e.work.cookeryId)?.ingredient:null;
  const rolling=e.status==="rolling"&&e.leaseUntil>Date.now(),canRoll=active&&!e.result&&e.status!=="cancelled";
  return `<div class="dc-chat-entry"><div><strong>${esc(e.sourceName)}</strong>${component?`<small class="dc-donor-component">${esc(component)} · ${e.yieldFormula}</small>`:""}<small class="dc-stats">${e.result?"":statValue("dc",e.dc)}${statValue("time",taskDuration(e.minutes))}${e.result?.portions!=null?statValue("portions",e.result.portions,"Добавлено в запасы, порций"):""}</small></div>${e.result?rollBadge({total:e.total,dc:e.dc,faces:e.faces??20}):canRoll?`<button type="button" data-cook-task="roll" data-entry="${esc(e.id)}" ${rolling?"disabled":""} title="Бросить Выживание; Shift+ЛКМ — настройки броска"><i class="fa-solid fa-dice-d20"></i> </button>`:'<small>Отменено</small>'}${e.result&&e.result.portions==null?`<p class="dc-chat-outcome">${e.result.lines.map(esc).join("<br>")}</p>`:""}${e.error?'<p>Результат сохранён. Повторите применение.</p>':""}</div>`;
 }).join("")}${active?`<button type="button" data-cook-task="cancel" ${t.entries.some(e=>e.rollUuid&&!e.result)?"disabled":""}>Отказаться от разделки</button>`:""}<button type="button" class="dc-chat-details" data-cook-task="open" hidden>Подробнее в окне</button></section>`;
}

async function save(message,t,extra={}){await savePrivateState("tasks",t.id,t);const hidden=t.entries.every(e=>(e.visibility??t.visibility)==="hidden")&&!taskPending(t),view=publicTask(t);await message.update({...extra,[`flags.${ID}.task`]:view,content:taskCard(view),whisper:hidden?gmIds():rollAudience(game.users.get(t.rollerId))});await (await import('./workflow-chat.mjs')).syncTaskWorkflow(message.uuid);return t;}
async function getMessage(uuid,user){const m=await fromUuid(uuid),t=taskOf(m);if(m?.documentName!=="ChatMessage"||!m.author?.isGM||!t||(!user.isGM&&t.rollerId!==user.id))deny("Запрос недоступен этому игроку.");return {m,t:clone(t)};}
function sourceKey(token){return token?.actorLink&&token.actor?.uuid?token.actor.uuid:token?.uuid;}
async function keysFor(tokens){const keys=[];for(const uuid of tokens){const token=await fromUuid(uuid);if(token?.documentName!=="Token")deny("Исходный токен удалён.");keys.push(sourceKey(token));}return keys;}
async function reserve(t){const ledger=clone(game.settings.get(ID,"ledger"));ledger.reservations??={};
 for(const e of t.entries)for(const key of e.sourceKeys){if(t.donorHarvestVersion!==2&&ledger.harvested?.[key])deny("Один из источников уже разделан.");if(ledger.reservations[key]&&ledger.reservations[key].taskId!==t.id)deny("Одна из туш уже участвует в другом запросе.");ledger.reservations[key]={taskId:t.id,entryId:e.id};}
 await game.settings.set(ID,"ledger",ledger);
}
async function release(t,entryIds){const ledger=clone(game.settings.get(ID,"ledger"));let changed=false;for(const [key,r]of Object.entries(ledger.reservations??{}))if(r.taskId===t.id&&(!entryIds||entryIds.includes(r.entryId))){delete ledger.reservations[key];changed=true;}if(changed)await game.settings.set(ID,"ledger",ledger);}

// Called exclusively from the elected GM's existing serial service queue.
export async function executeTask(action,p,user,id,{resolveActor,harvest,rollTotal,huntSource=null}){
 if(action==="taskArchiveHistory"){
  if(!user.isGM)deny("Очистка истории доступна мастеру.");
  if(p.confirmed!==true)deny("Подтвердите очистку завершённых запросов.");
  let count=0;
  for(const message of game.messages??[]){
   const t=taskOf(message);
   if(!message.author?.isGM||!t||t.historyArchived||p.all!==true&&(!["complete","cancelled","declined"].includes(t.status)||t.entries.some(e=>e.rollUuid&&!e.result)))continue;
   await save(message,{...clone(t),historyArchived:true});count++;
  }
  return {count,lines:[`История очищена: ${count} запросов.`]};
 }
 if(action==="taskSweep"){
  if(!user.isGM)deny("Очистка запросов доступна мастеру.");
  const messages=[...game.messages??[]],live=new Map(messages.filter(m=>m.author?.isGM&&taskOf(m)).map(m=>[taskOf(m).id,taskOf(m)])),ledger=clone(game.settings.get(ID,"ledger"));let changed=false;
  for(const [key,reservation]of Object.entries(ledger.reservations??{})){
   const task=live.get(reservation.taskId),entry=task?.entries.find(e=>e.id===reservation.entryId);
   if(!task||task.status!=="pending"||!entry||entry.result||entry.status==="cancelled"){delete ledger.reservations[key];changed=true;}
  }
  if(changed)await game.settings.set(ID,"ledger",ledger);
  for(const message of messages)if(message.author?.isGM&&taskOf(message))await save(message,clone(taskOf(message)));
  return {lines:[]};
 }
 if(action==="taskCreate"){
  const existing=[...game.messages??[]].find(m=>m.author?.isGM&&taskOf(m)?.id===id);if(existing){const t=taskOf(existing);if(t.createdBy!==user.id)deny("Идентификатор запроса занят.");return {messageUuid:existing.uuid,lines:["Запрос уже создан."]};}
  const actor=await resolveActor(p.actorUuid,user),roller=game.users.get(p.rollerId??user.id);
  if(!roller)deny("Выберите, кто выполняет бросок.");
  if(!user.isGM&&(!roller.active||!actor.testUserPermission(roller,"OWNER")))deny("Игрок не в сети или не владеет исполнителем.");
  if(!user.isGM&&roller.id!==user.id)deny("Передавать броски другому игроку может мастер.");
  if(!Array.isArray(p.rows)||!p.rows.length||p.rows.length>50)deny("Выберите туши для разделки.");
  const t={id,visibility:rollVisibility("harvest"),createdBy:user.id,createdAt:Date.now(),actorUuid:actor.uuid,actorName:actor.name,actorImg:actor.img,rollerId:roller.id,rollerName:roller.name??roller.id,advanceTime:false,status:"pending",entries:[]},seen=new Set();
  if(huntSource)t.huntId=huntSource.id;if(p.deferDelivery===true&&user.isGM)t.deferDelivery=true;
  t.donorHarvestVersion=2;t.entries=await donorTaskEntries(p.rows,actor,user,huntSource);
  await reserve(t);let message;
  try {message=await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content:taskCard(publicTask(t)),whisper:rollAudience(roller),flags:{[ID]:{task:publicTask(t),...(user.isGM&&p.workflowParent?{workflowParent:p.workflowParent}:{})}}});}
  catch(e){await release(t);throw e;}
  t.messageUuid=message.uuid;try{await save(message,t);}catch(e){console.warn(ID,"Task saved without card link",e);}
  return {messageUuid:message.uuid,lines:[roller.id===user.id?"Запрос разделки создан.":`Броски переданы: ${t.actorName}.`]};
 }
 const {m,t}=await getMessage(p.messageUuid,user);
 if(action==='taskAssign'){
  if(!user.isGM)deny('Исполнителя заявки меняет мастер.');
  const actor=await resolveActor(p.actorUuid,user),roller=game.users.get(p.rollerId??user.id);
  if(!roller)deny('Выберите, кто выполняет бросок.');
  if(t.actorUuid===actor.uuid&&t.rollerId===roller.id){await save(m,t,{speaker:ChatMessage.getSpeaker({actor})});return {messageUuid:m.uuid,lines:['Исполнитель уже выбран.']};}
  if(t.status!=='pending'||t.entries.some(e=>e.result||e.rollUuid||e.leaseUntil>Date.now()))deny('Разделка уже начата. Завершите или отмените текущие броски перед сменой исполнителя.');
  if(t.donorHarvestVersion===2){const {donorTool,donorTimeMultiplier}=await import('./donor-work.mjs');for(const e of t.entries){if(e.work.pool==='alchemy'&&!donorTool(actor))deny('Нужны владение и набор алхимика либо отравителя.');const mult=donorTimeMultiplier(actor,e.work.pool==='alchemy');e.minutes=e.minutes/e.work.timeMultiplier*mult;e.work.minutes=e.minutes;e.work.timeMultiplier=mult;e.row.donorWork=clone(e.work);}}
  t.actorUuid=actor.uuid;t.actorName=actor.name;t.actorImg=actor.img;t.rollerId=roller.id;t.rollerName=roller.name??roller.id;
  for(const e of t.entries){e.status='waiting';e.claimedBy=null;e.leaseUntil=null;}
  await save(m,t,{speaker:ChatMessage.getSpeaker({actor})});return {messageUuid:m.uuid,lines:['Исполнитель запроса разделки изменён.']};
 }
 const actor=await resolveActor(t.actorUuid,user);
 const e=t.entries.find(e=>e.id===p.entryId),checkId=e?`${t.id}_${e.id}`:null;
 if(action==="taskCancel"){
  if(t.entries.some(e=>e.rollUuid&&!e.result))deny("Сначала примените уже сделанный бросок. Его результат сохранён в запросе.");
  if(t.status!=="pending")return {lines:["Запрос уже закрыт."]};
  t.status=user.isGM?"cancelled":"declined";for(const entry of t.entries)if(!entry.result)entry.status="cancelled";
  await save(m,t);await release(t);return {lines:["Оставшиеся броски отменены. Выполненные результаты сохранены."]};
 }
 if(!e)deny("Туша не найдена в запросе.");
 if(e.result){e.status="complete";e.error=null;e.leaseUntil=null;if(t.entries.every(x=>x.result||x.status==="cancelled"))t.status="complete";await save(m,t);await release(t,[e.id]);const view={...e.result};delete view.pendingItems;return {result:view,lines:e.result.lines??[]};}
 if(t.status!=="pending"||e.status==="cancelled")deny("Этот запрос отменён.");
 if(t.donorHarvestVersion===2&&e.work?.pool==='alchemy'&&["taskClaim","taskApply"].includes(action)){const {donorTool}=await import('./donor-work.mjs');if(!donorTool(actor))deny('Нужны владение и набор алхимика либо отравителя.');}
 if(action==="taskClaim"){
  if(e.rollUuid)return {actorUuid:t.actorUuid,checkId,purpose:`harvest:${e.id}`,rollUuid:e.rollUuid,entryId:e.id};
  if(e.status==="rolling"&&Date.now()<(e.leaseUntil??0))deny("Бросок этой туши уже открыт. Завершите или отмените диалог.");
  e.visibility=rollVisibility("harvest");e.status="rolling";e.claimedBy=user.id;e.leaseUntil=Date.now()+180000;
  await save(m,t);return {actorUuid:t.actorUuid,checkId,purpose:`harvest:${e.id}`,entryId:e.id};
 }
 if(action==="taskRelease"){
  if(e.claimedBy===user.id&&!e.rollUuid){e.status="waiting";e.leaseUntil=null;await save(m,t);}return {lines:[]};
 }
 if(action!=="taskApply")deny("Неизвестное действие запроса.");
 let rollUser;
 if(e.rollUuid){const msg=await fromUuid(e.rollUuid);rollUser=msg?.author;if(!rollUser)deny("Сохранённый бросок недоступен.");}
 else {
  if(e.status!=="rolling"||e.claimedBy!==user.id)deny("Сначала откройте бросок из запроса.");
  await rollTotal(p.rollUuid,actor,user,checkId,`harvest:${e.id}`);e.rollUuid=p.rollUuid;rollUser=user;
 }
 e.total=await rollTotal(e.rollUuid,actor,rollUser,checkId,`harvest:${e.id}`);
 e.faces=(await fromUuid(e.rollUuid))?.rolls?.[0]?.dice?.[0]?.faces??20;
 e.status="applying";e.error=null;await freezeDonorYield(e);await save(m,t);
 if(t.donorHarvestVersion===2)await markDonorAttempt(e,actor,checkId);
 try {
  const previous=actor.getFlag(ID,"receipts")?.[checkId];
  const result=previous?{...previous,...(previous.timeStatus==="pending"?{warning:"Результат сохранён. Проверьте часы мира; повторной перемотки не будет."}:{})}:await harvest(actor,rollUser,{advanceTime:t.advanceTime,rows:[{...e.row,...(t.donorHarvestVersion===2?{}:{legacyHarvestSnapshot:{dc:e.dc,base:e.base,minutes:e.minutes}}),ageHours:Math.max(0,(game.time.worldTime-e.origin)/3600),origin:e.origin,rollUuid:e.rollUuid}]},checkId,{taskId:t.id,sourceKeys:(e.sourceKeys??[]).filter(key=>key.startsWith("hunt:")),deferDelivery:t.deferDelivery===true});
  e.result=result;e.status="complete";e.leaseUntil=null;
  if(t.entries.every(x=>x.result||x.status==="cancelled"))t.status="complete";
  await save(m,t);await release(t,[e.id]);const view={...result};delete view.pendingItems;return {...view,messageUuid:m.uuid};
 }catch(error){e.status="error";e.error=String(error.message).slice(0,300);try{await save(m,t);}catch(update){console.warn(ID,"Result card update failed",update);}throw error;}
}
