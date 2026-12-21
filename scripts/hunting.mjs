import {visibilitySnapshot,gmIds,rollAudience,rollBadge,chatHeading,statValue} from "./visibility.mjs";
import {ID,esc} from "./rules.mjs";
import {BIOMES,hunterLevel,hunterWisdom,huntSettings,huntOutcome} from "./hunting-rules.mjs";
import {sourceGatherJob,sourceFindEdit,setSourceMapValue,sourceMapEntries,huntGatherJobIds} from './source-links.mjs';
import {privateHunt,savePrivateHunt,publicHunt,publicHuntResult,huntRollRecords} from "./hunt-state.mjs";
import {database,craftCatalog} from "./data.mjs";

import {groupAverage,searchOutcome,selectSearchFinds,sourceKeys} from './search-rules.mjs';

import {resolveCompendium,availableActorProfiles} from './compendium-resolver.mjs';

export const huntData=m=>{const t=m?.getFlag?.(ID,"hunt");return t?(privateHunt(t.id)??t):null;};
export const huntPending=t=>t?.status==="pending"&&!t.result;
export function huntMessages({includeArchived=false}={}){return [...game.messages??[]].filter(m=>{const t=huntData(m);return t&&(includeArchived||!t.historyArchived)&&(game.user.isGM||t.rollerId===game.user.id||t.participants?.some(p=>p.rollerId===game.user.id));}).sort((a,b)=>(b.timestamp??0)-(a.timestamp??0));}
export function huntCard(t,{gm=false}={}){if(t.participants)return groupHuntCard(t,gm);const state=t.status==="cancelled"?"Отменено":t.result?"Завершено":t.status==="declined"?"Игрок отказался":t.rollUuid?"Бросок сохранён":t.leaseUntil>Date.now()?"Выполняется бросок":"Ожидает броска",busy=t.leaseUntil>Date.now(),r=publicHuntResult(t.result,gm?{...t.visibility,hunt:'open'}:t.visibility);
 return `<section class="dio-crafts-chat dc-hunt-card">${chatHeading("Охота","Мудрость (Выживание)","fa-paw")}<p class="dc-hunt-chat-meta"><span>${esc(BIOMES[t.settings.biome])}${t.settings.plane?` · ${esc(t.settings.plane)}`:""}</span><span class="dc-stats">${statValue("dc",t.settings.dc)}${statValue("time","1 час")}</span></p><div class="dc-chat-actor">${t.actorImg?`<img src="${esc(t.actorImg)}" alt="">`:""}<strong>${esc(t.actorName)}</strong>${r?(gm?huntRollRecords(t,true):t.displayRolls??huntRollRecords(t,false)).filter(x=>x.kind==="hunt").map(rollBadge).join(""):huntPending(t)?`<button type="button" data-cook-hunt="roll" ${busy?"disabled":""} title="Бросить Выживание; Shift+ЛКМ — настройки броска"><i class="fa-solid fa-dice-d20"></i> </button>`:""}</div><p class="dc-chat-progress">${state}</p>${r?`<div>${(gm?huntRollRecords(t,true):t.displayRolls??huntRollRecords(t,false)).filter(x=>x.kind!=="hunt").map(x=>`<div class="dc-roll-row"><span>${esc(x.label)}</span>${rollBadge(x)}</div>`).join("")}</div><p>${r.lines.map(esc).join("<br>")}</p>`:""}${huntPending(t)?`<button type="button" data-cook-hunt="cancel" ${t.rollUuid?"disabled":""}>Отказаться от охоты</button>`:""}<button type="button" class="dc-chat-details" data-cook-hunt="open" hidden>Подробнее в окне</button></section>`;
}
const clone=x=>foundry.utils.deepClone(x);
const deny=s=>{throw new Error(s);};
function groupHuntCard(t,gm=false){
 const open=gm||t.visibility?.hunt==='open',done=t.participants.filter(p=>p.complete||Number.isFinite(p.total)).length;
 return `<section class="dio-crafts-chat dc-hunt-card dc-group-search">${chatHeading('Коллективный поиск','Мудрость (Выживание)','fa-magnifying-glass')}<p>${esc(BIOMES[t.settings.biome])} · ${sourceKeys(t.settings.sources).map(k=>({hunt:'Охота',alchemy:'Алхимия',loot:'Лут'}[k])).join(' / ')}</p>${t.participants.map(p=>`<div class="dc-chat-actor">${p.img?`<img src="${esc(p.img)}" alt="">`:''}<strong>${esc(p.name)}</strong>${p.complete||Number.isFinite(p.total)?`<span class="dc-group-value">${open&&Number.isFinite(p.total)?esc(p.total):'✓'}</span>`:t.status==='pending'?`<button type="button" data-cook-hunt="roll" data-actor="${esc(p.actorUuid)}" ${p.leaseUntil>Date.now()?'disabled':''}><i class="fa-solid fa-dice-d20"></i> </button>`:''}</div>`).join('')}${t.participants.length>1?`<div class="dc-group-average"><span>${t.status==='cancelled'?'Поиск отменён':t.result?'Средний результат':`Получено ${done} / ${t.participants.length}`}</span><strong>${t.result?open?new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(t.result.total):'Скрыт':'—'}</strong></div>`:""}${t.status==='pending'?'<button type="button" data-cook-hunt="cancel">Отменить поиск</button>':''}<button type="button" data-cook-hunt="open" class="dc-chat-details" hidden>Открыть результаты</button></section>`;
}
const syncChat=async m=>(await import('./workflow-chat.mjs')).syncWorkflowChat(m.uuid);
async function save(m,t){
 for(const e of t.result?.selection?.entries??[]){
  const spec=craftCatalog.creatures.find(c=>c.id===e.craftId)??database.creatures.find(c=>c.id===e.creatureId);
  if(!spec)continue;
  try{const found=await resolveCompendium('Actor',{...spec,cr:e.cr,crValues:[e.cr]});e.compendiumUuid=found?.uuid??null;e.resolutionError=found?null:'Подходящий статблок не найден.';}catch(error){e.compendiumUuid=null;e.resolutionError=error.message;}
 }
 await savePrivateHunt(t);const view=publicHunt(t),hidden=!!t.result&&!view.displayRolls.length;await m.update({[`flags.${ID}.hunt`]:view,content:huntCard(view),whisper:t.participants?[...new Set([...gmIds(),...t.participants.map(p=>p.rollerId)])]:hidden?gmIds():rollAudience(game.users.get(t.rollerId))});await syncChat(m);
}
async function getTask(uuid,user){const m=await fromUuid(uuid),t=huntData(m);if(m?.documentName!=="ChatMessage"||!m.author?.isGM||!t||(!user.isGM&&t.rollerId!==user.id&&!t.participants?.some(p=>p.rollerId===user.id)))deny("Запрос охоты недоступен.");return {m,t:clone(t)};}
const hiddenDice=new Map();
async function auxRoll(m,t,kind,faces){
 // Old posted dice are recognised for pending pre-0.4 requests. New internal
 // rolls never create chat messages or trigger dice-to-chat animations.
 const key=`${t.id}:${kind}`;if(hiddenDice.has(key))return hiddenDice.get(key);
 const old=[...game.messages??[]].find(msg=>{const f=msg.getFlag?.(ID,"huntDie");return msg.author?.isGM&&f?.taskId===t.id&&f?.kind===kind;});
 const prior=old?.rolls?.[0]?.total;if(Number.isInteger(prior)&&prior>=1&&prior<=faces){hiddenDice.set(key,prior);return prior;}
 const roll=await new Roll(`1d${faces}`).evaluate({allowInteractive:false});
 hiddenDice.set(key,roll.total);
 return roll.total;
}
async function withSelection(t,result){
 // Actor receipts deliberately omit private fields. Recover them only from
 // already saved dice, without rolling or touching the world clock again.
 if(result.success&&!Number.isFinite(result.maxPounds)&&t.dice?.food&&t.dice?.kind)Object.assign(result,huntOutcome(t.settings,result.total,t.wis,t.dice));
 result.lines=(result.lines??[]).map(line=>line.includes("Автоматический подбор ещё не подключён")?"Выход указан до проверки разделки; её бонусы считаются отдельно.":line);
 if(!result.selection){
  let catalog=craftCatalog,old=database.creatures;
  if(t.settings.sources&&result.success){
   const live=await availableActorProfiles(craftCatalog.creatures),food=new Set(live.map(c=>c.cookeryId));
   catalog={...craftCatalog,creatures:live};old=old.filter(c=>food.has(c.id));
  }
  result.selection=selectSearchFinds(old,catalog,t.settings,result,t.selectionSeed??`${t.id}:prey-v1`,t.selectionOptions??{noDinosaurs:t.settings.noDinosaurs===true});result.selectionPending=false;
 }
 return result;
}
async function transferPrey(m,t,p,user,createHarvestTask){
 if(!user.isGM)deny("Передать добычу на разделку может мастер.");
 if(t.status!=="complete"||!t.result?.success)deny("Сначала завершите успешную охоту.");
 const selection=(await withSelection(t,t.result)).selection;
 if(selection.status!=="selected"||!selection.entries.length)deny("В этой находке нет туш для разделки.");
 if(p.confirmed!==true)deny("Подтвердите, что добыча получена; сложная встреча проводится отдельно.");
 if(t.transfer?.messageUuid){
  const task=await fromUuid(t.transfer.messageUuid);
  if(!task?.getFlag?.(ID,"task"))deny("Запрос разделки удалён. Повторная выдача этой добычи отключена; проверьте запасы.");
  return {messageUuid:task.uuid,lines:["Запрос разделки уже создан."]};
 }
 const hunter=await fromUuid(t.actorUuid);
 const allowedRoller=id=>[user.id,t.rollerId].includes(id)||!!(game.users.get(id)&&!game.users.get(id).isGM&&hunter?.testUserPermission(game.users.get(id),"OWNER"));
 if(!t.transfer){
  const rollerId=p.rollerId??t.rollerId;if(!allowedRoller(rollerId))deny("Выберите владельца охотника или бросок мастером.");
  t.transfer={id:foundry.utils.randomID(),origin:game.time.worldTime,rollerId,advanceTime:false};
  await savePrivateHunt(t); // Stable task ID and death time survive a failed chat write.
 }
 const prior=[...game.messages??[]].find(msg=>msg.author?.isGM&&msg.getFlag?.(ID,"task")?.id===t.transfer.id);
 if(!prior){
  if(selection.entries.some(e=>!database.creatures.some(c=>c.id===e.creatureId&&c.portions===e.base)))deny("Выход этого профиля изменился после подбора. Мастеру нужно проверить туши вручную.");
  const rollerId=p.rollerId??t.transfer.rollerId;
  if(!allowedRoller(rollerId))deny("Выберите владельца охотника или бросок мастером.");
  if(!game.users.get(rollerId)?.active)deny("Игрок не в сети. Мастер может выполнить разделку сам.");
  t.transfer.rollerId=rollerId;t.transfer.advanceTime=p.advanceTime===true;await savePrivateHunt(t);
 }
 const result=prior?{messageUuid:prior.uuid,lines:["Запрос разделки уже создан."]}:await createHarvestTask({actorUuid:t.actorUuid,rollerId:t.transfer.rollerId,advanceTime:t.transfer.advanceTime,rows:selection.entries.map(e=>({creatureId:e.creatureId,count:e.count,base:e.base,tokens:[],ageHours:Math.max(0,(game.time.worldTime-t.transfer.origin)/3600),storage:"raw",damaged:false}))},t.transfer.id,{id:t.id,origin:t.transfer.origin});
 t.transfer.messageUuid=result.messageUuid;await save(m,t);return result;
}
// Uses the same elected-GM serial queue as cookery. Clients send only intent.
export async function executeHunt(action,p,user,id,{resolveActor,rollTotal,receipt,advanceTaskTime,createHarvestTask}){
 if(action==="huntArchiveHistory"){
  if(!user.isGM)deny("Очистка истории охоты доступна мастеру.");
  if(p.confirmed!==true)deny("Подтвердите очистку завершённой охоты.");
  let count=0;
  for(const message of game.messages??[]){
   const t=huntData(message);
   if(!message.author?.isGM||!t||t.historyArchived||p.all!==true&&(!["complete","cancelled","declined"].includes(t.status)||t.rollUuid&&!t.result||t.transfer&&!t.transfer.messageUuid))continue;
   await save(message,{...clone(t),historyArchived:true});count++;
  }
  return {count,lines:[`История охоты очищена: ${count} запросов.`]};
 }
 if(action==="huntSweep"){
  if(!user.isGM)deny("Очистка охоты доступна мастеру.");
  const gmIds=game.users.filter(u=>u.isGM).map(u=>u.id);
  for(const m of game.messages??[]){
   if(m.author?.isGM&&m.getFlag?.(ID,"huntDie"))await m.update({whisper:gmIds,blind:true});
   const t=huntData(m);if(t&&m.author?.isGM){const actor=await fromUuid(t.actorUuid),old=actor?.getFlag(ID,"receipts")?.[`${t.id}_hunt`];if(old?.type==="hunt"&&!t.result&&!t.checkpoint)t.checkpoint=old;await save(m,t);if(old?.type==="hunt")await receipt(actor,`${t.id}_hunt`,old);}
  }
  return {lines:[]};
 }
 if(action==="huntCreate"){
  if(!user.isGM)deny("Охоту назначает мастер.");
  const old=[...game.messages??[]].find(m=>m.author?.isGM&&huntData(m)?.id===id);if(old){if(huntData(old).createdBy!==user.id)deny("Идентификатор занят.");return {messageUuid:old.uuid,lines:["Запрос охоты уже создан."]};}
  if(Array.isArray(p.participants)){
   if(!p.participants.length||p.participants.length>20)deny('Выберите от 1 до 20 участников.');
   const settings={...huntSettings(p),sources:Object.fromEntries(['hunt','alchemy','loot'].map(k=>[k,p.sources?.[k]===true]))},participants=[];
   if(!sourceKeys(settings.sources).length)deny('Выберите хотя бы одну цель поиска.');
   for(const input of p.participants){
    if(participants.some(x=>x.actorUuid===input.actorUuid))deny('Участник добавлен дважды.');
    const actor=await resolveActor(input.actorUuid,user),roller=game.users.get(input.rollerId);
    if(!roller||!actor.testUserPermission(roller,'OWNER'))deny(`Выберите владельца для ${actor.name}.`);
    participants.push({actorUuid:actor.uuid,name:actor.name,img:actor.img,rollerId:roller.id,level:hunterLevel(actor)??settings.level,wis:hunterWisdom(actor)});
   }
   settings.partyLevels=participants.map(x=>x.level);settings.level=Math.round(settings.partyLevels.reduce((a,b)=>a+b,0)/participants.length);
   const first=participants[0],t={id,visibility:visibilitySnapshot(),createdBy:user.id,createdAt:Date.now(),actorUuid:first.actorUuid,actorName:participants.map(x=>x.name).join(', '),actorImg:first.img,rollerId:first.rollerId,participants,settings,wis:first.wis,status:'pending',dice:{},selectionSeed:foundry.utils.randomID()};
   await savePrivateHunt(t);const view=publicHunt(t),m=await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:await fromUuid(first.actorUuid)}),whisper:[...new Set([...gmIds(),...participants.map(x=>x.rollerId)])],content:huntCard(view),flags:{[ID]:{hunt:view}}});
   await syncChat(m);return {messageUuid:m.uuid,lines:[`Коллективный поиск: ${participants.length} участников.`]};
  }
  const actor=await resolveActor(p.actorUuid,user),settings=huntSettings(p),roller=game.users.get(p.rollerId??user.id);
  if(!roller?.active||!actor.testUserPermission(roller,"OWNER"))deny("Игрок не в сети или не владеет охотником.");
  const actualLevel=hunterLevel(actor);if(actualLevel)settings.level=actualLevel;
  const t={id,visibility:visibilitySnapshot(),createdBy:user.id,createdAt:Date.now(),actorUuid:actor.uuid,actorName:actor.name,actorImg:actor.img,rollerId:roller.id,rollerName:roller.name??roller.id,settings,wis:hunterWisdom(actor),status:"pending",dice:{},selectionSeed:foundry.utils.randomID()};
  await savePrivateHunt(t);
  const m=await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),whisper:[...new Set([roller.id,...game.users.filter(u=>u.isGM).map(u=>u.id)])],content:huntCard(publicHunt(t)),flags:{[ID]:{hunt:publicHunt(t)}}});
  await syncChat(m);return {messageUuid:m.uuid,lines:[`Охота назначена: ${t.actorName} · ${BIOMES[settings.biome]} · Сл. ${settings.dc}.`]};
 }
 const {m,t}=await getTask(p.messageUuid,user),actor=await resolveActor(t.actorUuid,t.participants?game.user:user),checkId=`${t.id}_hunt`;
 if(['huntFindConfigure','huntFindRemove'].includes(action)){
  if(!user.isGM)deny('Изменять находки может только мастер.');
  if(t.status!=='complete'||!t.result?.selection)deny('Сначала завершите поиск.');
  const s=t.result.selection,key=String(p.findKey??''),entry=s.entries?.find(e=>'creature:'+e.craftId===key),resource=s.resources?.find(id=>'resource:'+id===key);
  if(!entry&&!resource){if(action==='huntFindRemove')return {messageUuid:m.uuid,lines:[]};deny('Находка отсутствует в этом поиске.');}
  if(action==='huntFindRemove'){
   s.entries=(s.entries??[]).filter(e=>'creature:'+e.craftId!==key);s.resources=(s.resources??[]).filter(id=>'resource:'+id!==key);
   s.pounds=s.entries.reduce((n,e)=>n+(e.base??0)*e.count,0);if(!s.entries.length&&!s.resources.length){s.status='empty';s.reason='Находки убраны из списка.';}
   t.findEdits??={};setSourceMapValue(t.findEdits,key,null);await save(m,t);return {messageUuid:m.uuid,lines:[]};
  }
  if(sourceGatherJob(t,key))deny('Броски этой находки уже переданы в сбор.');
  const spec=entry?craftCatalog.creatures.find(c=>c.id===entry.craftId):null,allowed=entry?spec?.pools??[]:['alchemy'],edit={...sourceFindEdit(t,key),revision:t.findEditRevision??0};
  if(Object.hasOwn(p,'actorUuid')){if(p.actorUuid!==null)await resolveActor(p.actorUuid,user);edit.actorUuid=p.actorUuid;}
  if(p.sources)edit.sources=Object.fromEntries(['hunt','alchemy','loot'].map(k=>[k,allowed.includes(k)&&p.sources[k]===true]));
  if(p.count!=null){const count=Number(p.count);if(!entry||!Number.isSafeInteger(count)||count<1||count>50)deny('Укажите количество от 1 до 50.');edit.count=count;entry.count=count;s.pounds=(s.entries??[]).reduce((n,e)=>n+(e.base??0)*e.count,0);}
  t.findEdits??={};setSourceMapValue(t.findEdits,key,edit);await save(m,t);return {messageUuid:m.uuid,lines:[]};
 }
 if(action==='huntRefreshFinds'){
  if(!user.isGM)deny('Обновлять подбор может только мастер.');
  if(t.status!=='complete'||!t.result)deny('Сначала завершите поиск.');
  if(t.selectionRequestIds?.workbench===id)return {messageUuid:m.uuid,lines:[]};
  if(t.transfer||huntGatherJobIds(t).size)deny('Находки уже переданы в сбор.');
  const settings={...huntSettings(p.settings??t.settings),sources:Object.fromEntries(['hunt','alchemy','loot'].map(k=>[k,(p.settings??t.settings).sources?.[k]===true]))};
  if(!sourceKeys(settings.sources).length)deny('Выберите цели поиска.');
  const levels=p.settings?.partyLevels??t.settings.partyLevels;
  if(levels){if(!Array.isArray(levels)||!levels.length||levels.length>20||levels.some(n=>!Number.isInteger(n)||n<1||n>20))deny('Проверьте уровни участников.');settings.partyLevels=levels;}
  const previous=t.result.selection,total=t.result.total;
  if(total>=settings.dc){for(const[k,f]of[['food',6],['kind',20]])if(!t.dice[k])t.dice[k]=await auxRoll(m,t,k,f);if(t.dice.kind>settings.complexMax&&!t.dice.special)t.dice.special=await auxRoll(m,t,'special',6);}
  const result=searchOutcome(settings,total,t.wis,t.dice),live=settings.sources?await availableActorProfiles(craftCatalog.creatures):craftCatalog.creatures;
  result.selection=selectSearchFinds(database.creatures,{...craftCatalog,creatures:live},settings,result,`${t.selectionSeed??t.id}:workbench:${id}`,{noDinosaurs:settings.noDinosaurs,previous});
  t.settings=settings;t.result={...t.result,...result};t.findEditRevision=(t.findEditRevision??0)+1;t.selectionRequestIds??={};t.selectionRequestIds.workbench=id;await save(m,t);return {messageUuid:m.uuid,lines:['Подбор обновлён по текущим настройкам.']};
 }
 if(t.participants&&['huntClaim','huntRelease','huntApply','huntCancel'].includes(action)){
  if(t.result){if(t.status!=='complete'){await receipt(actor,checkId,publicHuntResult(t.result,t.visibility));await advanceTaskTime(actor,t.settings,checkId,t.result);t.status='complete';await save(m,t);}return {type:'hunt',...publicHuntResult(t.result,t.visibility),messageUuid:m.uuid};}
  if(action==='huntCancel'){if(!user.isGM)deny('Групповой поиск отменяет мастер.');t.status='cancelled';await save(m,t);return {lines:['Поиск отменён.']};}
  if(t.status!=='pending')deny('Поиск закрыт.');
  const member=t.participants.find(x=>x.actorUuid===p.actorUuid)||(!p.actorUuid?t.participants.find(x=>!Number.isFinite(x.total)&&(user.isGM||x.rollerId===user.id)):null);
  if(!member||!user.isGM&&member.rollerId!==user.id)deny('Можно выполнить только назначенный вам бросок.');
  const participant=await resolveActor(member.actorUuid,user),memberCheck=`${t.id}_hunt_${t.participants.indexOf(member)}`;
  if(action==='huntClaim'){
   if(member.leaseUntil>Date.now()&&!member.rollUuid)deny('Этот бросок уже открыт.');
   if(!member.rollUuid){member.claimedBy=user.id;member.leaseUntil=Date.now()+180000;await save(m,t);}
   return {actorUuid:member.actorUuid,checkId:memberCheck,purpose:'hunt',rollUuid:member.rollUuid};
  }
  if(action==='huntRelease'){if(member.claimedBy===user.id&&!member.rollUuid){member.leaseUntil=null;await save(m,t);}return {lines:[]};}
  if(!member.rollUuid){if(member.claimedBy!==user.id)deny('Сначала откройте бросок.');await rollTotal(p.rollUuid,participant,user,memberCheck,'hunt');member.rollUuid=p.rollUuid;await savePrivateHunt(t);}
  const author=(await fromUuid(member.rollUuid))?.author;if(!author)deny('Сохранённый бросок недоступен.');
  member.total=await rollTotal(member.rollUuid,participant,author,memberCheck,'hunt');member.complete=true;member.leaseUntil=null;
  await save(m,t);const total=groupAverage(t.participants);
  if(total===null)return {messageUuid:m.uuid,lines:['Бросок принят; ожидаются остальные участники.']};
  if(total>=t.settings.dc){for(const[k,f]of [['food',6],['kind',20]])if(!t.dice[k]){t.dice[k]=await auxRoll(m,t,k,f);await savePrivateHunt(t);}if(t.dice.kind>t.settings.complexMax&&!t.dice.special){t.dice.special=await auxRoll(m,t,'special',6);await savePrivateHunt(t);}}
  t.result=await withSelection(t,{...searchOutcome(t.settings,total,t.wis,t.dice),type:'hunt',timeStatus:'unchanged',journalVersion:1,activityUserId:t.createdBy,activityLabel:`Коллективный поиск · ${BIOMES[t.settings.biome]}`});
  await savePrivateHunt(t);await receipt(actor,checkId,publicHuntResult(t.result,t.visibility));await advanceTaskTime(actor,t.settings,checkId,t.result);t.status='complete';await save(m,t);
  return {messageUuid:m.uuid,lines:[`${t.participants.length>1?"Средний результат":"Результат"}: ${total}. Поиск завершён.`]};
 }
 const reply=r=>({...(user.isGM?r:publicHuntResult(r,t.visibility)),messageUuid:m.uuid});
 if(action==="huntHarvest")return transferPrey(m,t,p,user,createHarvestTask);
 if(action==="huntSelect"){
  if(!user.isGM)deny("Подбор добычи доступен мастеру.");
  if(t.status!=="complete"||!t.result?.success)deny("Сначала завершите успешную охоту.");
  if(p.refresh===true&&t.transfer)deny("Добыча уже передана на разделку. Обновление подбора недоступно.");
  const pool=p.pool??'all';if(!['all','creatures','resources'].includes(pool))deny('Неизвестный вид находки.');
  if(p.refresh===true&&sourceMapEntries(t.collectionGatherIds).some(([k])=>pool==='all'||k.startsWith(pool==='creatures'?'creature:':'resource:')))deny('Эта находка уже передана в сбор.');
  if(p.refresh===true&&t.selectionRequestIds?.[pool]!==id&&t.selectionRequestId!==id){
   t.selectionOptions={noDinosaurs:p.noDinosaurs??t.settings.noDinosaurs??false};
   const previous=t.result.selection,live=t.settings.sources?await availableActorProfiles(craftCatalog.creatures):craftCatalog.creatures;
   const next=selectSearchFinds(database.creatures,{...craftCatalog,creatures:live},t.settings,t.result,`${t.selectionSeed??t.id}:refresh:${id}`,{...t.selectionOptions,previous});
   t.result.selection=pool==='creatures'?{...next,resources:previous.resources??[]}:pool==='resources'?{...previous,resources:next.resources??[]}:next;
   if(t.result.selection.entries?.length||t.result.selection.resources?.length)t.result.selection.status='selected';
   t.selectionRequestIds??={};t.selectionRequestIds[pool]=id;
   t.selectionRequestId=id;t.result.selectionPending=false;
  }else if(!t.result.selection)t.selectionOptions={noDinosaurs:p.noDinosaurs===true};
  await withSelection(t,t.result);await save(m,t);return {...reply(t.result),lines:[p.refresh?"Подбор обновлён.":"Подбор сохранён."]};
 }
 if(t.result&&t.status==="complete"){await save(m,t);return reply(t.result);}
 if(action==="huntCancel"){
  if(t.rollUuid)deny("Сначала примените сохранённый бросок охоты.");
  if(!huntPending(t))return {lines:["Охота уже закрыта."]};
  t.status=user.isGM?"cancelled":"declined";await save(m,t);return {lines:["Запрос охоты отменён."]};
 }
 if(!huntPending(t))deny("Запрос охоты отменён.");
 if(action==="huntClaim"){
  if(t.rollUuid)return {actorUuid:t.actorUuid,checkId,purpose:"hunt",rollUuid:t.rollUuid};
  if(t.leaseUntil>Date.now())deny("Бросок охоты уже открыт. Завершите или отмените диалог.");
  t.visibility=visibilitySnapshot();t.claimedBy=user.id;t.leaseUntil=Date.now()+180000;await save(m,t);return {actorUuid:t.actorUuid,checkId,purpose:"hunt"};
 }
 if(action==="huntRelease"){
  if(t.claimedBy===user.id&&!t.rollUuid){t.leaseUntil=null;await save(m,t);}return {lines:[]};
 }
 if(action!=="huntApply")deny("Неизвестное действие охоты.");
 let rollUser=user;if(t.rollUuid){rollUser=(await fromUuid(t.rollUuid))?.author;if(!rollUser)deny("Сохранённый бросок недоступен.");}
 else {if(t.claimedBy!==user.id)deny("Сначала откройте бросок охоты.");await rollTotal(p.rollUuid,actor,user,checkId,"hunt");t.rollUuid=p.rollUuid;await save(m,t);}
 try {
  const recorded=actor.getFlag(ID,"receipts")?.[checkId];
  let result=t.checkpoint??t.result??recorded;
  if((t.checkpoint??t.result)&&recorded)result={...(t.checkpoint??t.result),timeStatus:recorded.timeStatus};
  if(result){if(result.timeStatus==="pending")result={...result,warning:"Результат сохранён. Проверьте часы мира; повторной перемотки не будет."};}
  else {
   const total=await rollTotal(t.rollUuid,actor,rollUser,checkId,"hunt");
   if(total>=t.settings.dc){
    for(const [kind,faces]of [["food",6],["kind",20]])if(!t.dice[kind]){t.dice[kind]=await auxRoll(m,t,kind,faces);await save(m,t);}
    if(t.dice.kind>t.settings.complexMax&&!t.dice.special){t.dice.special=await auxRoll(m,t,"special",6);await save(m,t);}
   }
   result=await withSelection(t,{...huntOutcome(t.settings,total,t.wis,t.dice),type:"hunt",timeStatus:"unchanged",journalVersion:1,activityUserId:rollUser.id,activityLabel:BIOMES[t.settings.biome]});
   await receipt(actor,checkId,result);t.checkpoint=result;await savePrivateHunt(t);
   result=await advanceTaskTime(actor,t.settings,checkId,result);
  }
  t.result=await withSelection(t,result);t.checkpoint=null;t.status="complete";t.leaseUntil=null;t.error=null;await save(m,t);return reply(result);
 }catch(e){t.leaseUntil=null;t.error=String(e.message).slice(0,300);try{await save(m,t);}catch{}throw e;}
}
