import {linkGatherWorkflow,syncGatherWorkflow,gatherWorkflowParent,detachGatherWorkflow} from './workflow-chat.mjs';
import {initialGatherSources} from './gather-defaults.mjs';
import {fieldEntries} from './field-gather.mjs';
import {ID} from './rules.mjs';
import {alchemy,alchemySettings} from './alchemy-data.mjs';
import {resolveProfileItem,resolveWorldItem,requireNativeItem} from './item-recognition.mjs';
import {itemScore} from './compendium-resolver.mjs';
import {harvestedAlchemyItem} from './alchemy-inventory.mjs';
import {alchemyTools} from './alchemy-engine.mjs';
import {craftCatalog,creatures} from './data.mjs';
import {privateRows,privateState,savePrivateState} from './workflow-state.mjs';
import {recordActivity} from './activity-journal.mjs';
import {matchGatherProfile,materialForm} from './compendium-resolver.mjs';
import {taskData} from './requests.mjs';
import {huntData} from './hunting.mjs';
import {savePrivateHunt} from './hunt-state.mjs';
import {sourceGatherJob,setSourceMapValue} from './source-links.mjs';
import {donorWorks} from './donor-work.mjs';
import {sourceKeys} from './search-rules.mjs';
import {gatherSources,rowSources,unionSources} from './gather-selection.mjs';
import {sendGatherCheck,syncGatherCheck,cancelGatherCheck,executeGatherCheck} from './gather-checks.mjs';
export const gatherJobs=({includeArchived=false}={})=>privateRows('gatherJobs').filter(j=>includeArchived||!j.historyArchived).sort((a,b)=>b.createdAt-a.createdAt);
export const gatherRoller=job=>job&&Object.hasOwn(job,'rollerId')?job.rollerId:taskData([...game.messages??[]].find(m=>m.uuid===job?.harvestMessage))?.rollerId??null;
export function gatherAssignmentLocked(job){const task=taskData([...game.messages??[]].find(m=>m.uuid===job?.harvestMessage));return !!job&&(job.status!=='review'||!!job.plan||Number.isFinite(job.check?.total)||!!job.check?.rollUuid||job.check?.leaseUntil>Date.now()||!!task?.entries.some(e=>e.result||e.rollUuid||e.leaseUntil>Date.now()));}
export const gatherAssigneeChanged=(job,actorUuid,rollerId)=>!!job&&(job.actorUuid!==actorUuid||!!gatherRoller(job)&&gatherRoller(job)!==(rollerId||game.user.id));
const copy=x=>foundry.utils.deepClone(x);
function number(value,min,max){if(!Number.isSafeInteger(Number(value))||Number(value)<min||Number(value)>max)throw Error(`Укажите целое число от ${min} до ${max}.`);return Number(value);}
export function collectionOptions(rows,resources,sources){
 const options=[];
 for(const row of rows){const c=craftCatalog.creatures.find(c=>c.id===row.id);if(!c)throw Error('Существо отсутствует в бестиарии.');
  for(const o of c.options)if(rowSources(row,sources)[o.pool])options.push({...o,id:`${row.id}|${o.id}`,sourceRowId:row.id,originName:c.name,originUuid:c.uuid,max:o.alchemyMaterialId?row.count*(o.normalYield??1):1000});
 }
 for(const id of resources){const r=craftCatalog.resources.find(r=>r.id===id);if(!r)throw Error('Место сбора отсутствует.');if(!sources.alchemy)continue;
  for(const o of r.options)options.push({...o,id:`resource:${r.id}|${o.id}`,originName:r.name,originUuid:null,fieldSource:true,max:o.alchemyMaterialId?o.normalYield??1:1000});
 }
 return options;
}
async function prepareFood(job,createHarvestTask,rollerId,{dispatch=true}={}){
 const awaitActor=await fromUuid(job.actorUuid);
 if(dispatch)for(const r of job.rows){const c=craftCatalog.creatures.find(c=>c.id===r.id),sources=rowSources(r,job.sources);if(c&&sources.alchemy)donorWorks(alchemy,c,sources,awaitActor,{strict:true});}
 const harvest=dispatch?job.rows.flatMap(r=>{
  const c=craftCatalog.creatures.find(c=>c.id===r.id),sources=rowSources(r,job.sources);if(!c||!sources.hunt&&!sources.alchemy||!donorWorks(alchemy,c,sources,awaitActor).length)return [];
  const tokens=r.tokens??[];if(tokens.length>r.count||new Set(tokens).size!==tokens.length)throw Error('Проверьте число исходных токенов и туш.');
  const chosen=job.chosenOptionIds?.[c.name+'|alchemy'],option=job.options.find(o=>o.id===chosen)??job.options.find(o=>o.sourceRowId===r.id&&o.pool==='alchemy');
  const base={donorId:c.id,creatureId:c.cookeryId,donorOptionId:option?.id.split('|').slice(1).join('|'),sources,ageHours:0,storage:'raw'};
  return [...(tokens.length?[{...base,count:tokens.length,tokens}]:[]),...(r.count>tokens.length?[{...base,count:r.count-tokens.length,tokens:[]}]:[])];
 }):[];
 if(harvest.length&&!job.harvestMessage){
  const foodId=job.dispatchRevision?`${job.id}_food_${job.dispatchRevision}`:`${job.id}_food`,prior=[...game.messages??[]].find(m=>m.author?.isGM&&taskData(m)?.id===foodId);
  if(prior){const t=taskData(prior);if(t.actorUuid!==job.actorUuid||t.rollerId!==(rollerId||job.rollerId||game.user.id))throw Error('Идентификатор броска занят другой заявкой.');}
  const result=prior?{messageUuid:prior.uuid}:await createHarvestTask({actorUuid:job.actorUuid,rollerId:rollerId||job.rollerId||game.user.id,rows:harvest,workflowParent:await gatherWorkflowParent(job),deferDelivery:job.manualCollect===true},foodId);
  job.harvestMessage=result.messageUuid;
 }
 for(const o of job.options){
  if(o.alchemyMaterialId){const m=alchemy.materials.get(o.alchemyMaterialId);try{const f=await resolveProfileItem(m);o.resolvedName=f?.document?.name??(!m.identity?.native?m.name:null);o.resolvedImg=f?.document?.img??f?.document?.toObject?.().img??null;o.matchWarning=o.resolvedName?null:'Исходный предмет не найден в мире или компендиумах.';}catch(e){o.resolvedName=null;o.matchWarning=e.message;}continue;}
  try{const found=await resolveWorldItem(o,itemScore);o.resolvedName=found?.document?.name??found?.document?.toObject?.().name??null;o.resolvedImg=found?.document?.img??found?.document?.toObject?.().img??null;o.matchWarning=found?null:o.sourceUuid?'Подходящего предмета в установленных компендиумах пока нет.':null;}
  catch(e){o.resolvedName=null;o.matchWarning=e.message;}
 }
 job.prepared=true;job.prepareError=null;await savePrivateState('gatherJobs',job.id,job);
}
async function forwardFood(job,createHarvestTask,rollerId){
 if(job.needsProfile)return;
 try{await prepareFood(job,createHarvestTask,rollerId);}catch(e){job.prepared=false;job.prepareError=String(e.message).slice(0,240);await savePrivateState('gatherJobs',job.id,job);}
}
export async function executeGather(action,p,user,id,{resolveActor,createHarvestTask,reassignHarvestTask,cancelHarvestTask,archiveHarvestHistory,rollTotal}){
 if(action==='gatherRequest'){
  const actor=await resolveActor(p.actorUuid,user),token=await fromUuid(p.tokenUuid),hp=token?.actor?.system?.attributes?.hp;
  if(token?.documentName!=='Token'||token.hidden&&!user.isGM||hp?.value!==0||!(hp.max>0))throw Error('Доступные останки не найдены.');
  let sources=gatherSources(p.sources);if(!sourceKeys(sources).length&&!user.isGM)throw Error('Выберите виды сбора.');
  const matched=matchGatherProfile(craftCatalog.creatures,token,user.isGM?{hunt:true,alchemy:true,loot:true}:sources);if(matched.selected&&user.isGM)sources=initialGatherSources(alchemy,matched.selected,actor,sources);if(matched.selected&&sources.alchemy)donorWorks(alchemy,matched.selected,sources,actor,{strict:true});
  const previous=gatherJobs({includeArchived:true}).find(j=>j.requestToken===token.uuid&&j.actorUuid===actor.uuid&&j.status!=='delivered'&&JSON.stringify(j.sources)===JSON.stringify(sources));
  if(previous){const job=copy(previous);if(job.historyArchived){job.historyArchived=false;await savePrivateState('gatherJobs',job.id,job);}return {jobId:job.id,lines:['Заявка уже передана мастеру.']};}
  if(privateState('gatherJobs',id))throw Error('Идентификатор заявки занят.');
  const rows=matched.selected?[{id:matched.selected.id,count:1,tokens:[token.uuid],sources:{...sources}}]:[];
  const priorKey=token.actorLink&&token.actor?.uuid?token.actor.uuid:token.uuid,hasPriorAttempt=Object.keys(game.settings.get(ID,'ledger')?.donorAttempts??{}).some(k=>k.startsWith(priorKey+'|donor:'));
  const job={id,donorHarvestVersion:2,hasPriorAttempt,requestToken:token.uuid,tokenName:token.name||token.actor.name,requested:true,manualCollect:true,actorUuid:actor.uuid,actorName:actor.name,rollerId:user.isGM?p.rollerId||user.id:user.id,createdBy:user.id,createdAt:Date.now(),sources,rows,resources:[],options:collectionOptions(rows,[],sources),needsProfile:!matched.selected,candidates:matched.candidates.map(c=>c.id),status:'review',prepared:false};
  await savePrivateState('gatherJobs',id,job);globalThis.Hooks?.callAll?.(`${ID}.gatherRequested`,{jobId:id});
  return {jobId:id,lines:[job.needsProfile?'Заявка передана мастеру для уточнения вида.':'Заявка передана мастеру.']};
 }

 if(action.startsWith('gatherCheck')){const job=copy(privateState('gatherJobs',p.jobId));if(!job)throw Error('Заявка сбора не найдена.');return executeGatherCheck(action,p,user,job,{resolveActor,rollTotal,save:j=>savePrivateState('gatherJobs',j.id,j)});}
 if(!user.isGM)throw Error('Подбор и выдача находок доступны мастеру.');
 if(action==='gatherRefreshOption'){
  const job=copy(privateState('gatherJobs',p.jobId)),current=job?.options?.find(o=>o.id===p.optionId);
  if(!job||job.plan||job.status!=='review'||job.dispatched||!current)throw Error('Обновление этой находки недоступно.');
  const alternatives=job.options.filter(o=>o.originName===current.originName&&o.pool===current.pool&&o.id!==current.id);if(!alternatives.length)throw Error('Для этого источника один вариант.');
  const previous=current.id,group=current.originName+'|'+current.pool,chosen=alternatives[Math.floor(Math.random()*alternatives.length)];
  job.chosenOptionIds??={};job.chosenOptionIds[group]=chosen.id;job.choiceRevision=(job.choiceRevision??0)+1;await savePrivateState('gatherJobs',job.id,job);return {jobId:job.id,previous,chosen:chosen.id,lines:[]};
 }
 if(action==='gatherRetry'){
  const old=copy(privateState('gatherJobs',p.jobId)),task=taskData([...game.messages??[]].find(m=>m.uuid===old?.harvestMessage));
  if(!old||!task||task.entries.some(e=>!e.result&&e.status!=='cancelled')||old.status!=='delivered'&&(task.entries.some(e=>e.result?.pendingItems?.length)||old.options.some(o=>!o.bodySource))||old.check&&!Number.isFinite(old.check.total))throw Error('Сначала завершите текущие проверки и выдачу.');
  const job={...old,id,donorHarvestVersion:2,hasPriorAttempt:old.hasPriorAttempt||task.entries.some(e=>e.result||e.rollUuid),sources:{...old.sources,loot:false},rows:old.rows.map(r=>({...r,sources:{...rowSources(r,old.sources),loot:false}})),resources:[],createdAt:Date.now(),status:'review',prepared:false,dispatched:false,historyArchived:false};
  job.options=collectionOptions(job.rows,[],job.sources);
  for(const key of ['harvestMessage','check','plan','granted','minutes','timeRecorded','alchemySourceKeys','durationUnknown','workflowMessage','workflowAnchor'])delete job[key];
  if(old.huntUuid&&old.huntSourceKey){const parent=copy(huntData(await fromUuid(old.huntUuid)));parent.collectionGatherIds??={};setSourceMapValue(parent.collectionGatherIds,old.huntSourceKey,id);await savePrivateHunt(parent);}
  old.historyArchived=true;await savePrivateState('gatherJobs',old.id,old);await savePrivateState('gatherJobs',job.id,job);return {jobId:job.id};
 }
 if(action==='gatherRestore'){
  const job=copy(privateState('gatherJobs',p.jobId));if(!job)throw Error('Заявка не найдена.');
  if(job.historyArchived){job.historyArchived=false;await savePrivateState('gatherJobs',job.id,job);}return {jobId:job.id};
 }
 if(action==='gatherUnassign'){
  const job=copy(privateState('gatherJobs',p.jobId));if(!job)throw Error('Заявка сбора не найдена.');
  if(gatherAssignmentLocked(job))throw Error('Проверка источника уже начата; исполнитель зафиксирован.');
  if(!job.actorUuid&&!job.harvestMessage&&!job.check)return {jobId:job.id};
  const previousRoot=job.workflowMessage;job.workflowAnchor=previousRoot??job.workflowAnchor??null;
  if(job.harvestMessage)await cancelHarvestTask({messageUuid:job.harvestMessage});
  if(job.check)await cancelGatherCheck(job);
  job.actorUuid=null;job.actorName='';job.rollerId=null;job.harvestMessage=null;job.check=null;job.workflowMessage=null;job.dispatched=false;job.dispatchRevision=(job.dispatchRevision||0)+1;
  await savePrivateState('gatherJobs',job.id,job);await detachGatherWorkflow(previousRoot);
  return {jobId:job.id};
 }
 if(action==='gatherAssign'){
  const job=copy(privateState('gatherJobs',p.jobId));if(!job)throw Error('Заявка сбора не найдена.');
  const actor=await resolveActor(p.actorUuid,user),roller=game.users.get(p.rollerId);if(!roller)throw Error('Выберите бросающего.');
  if(!roller.isGM&&!actor.testUserPermission(roller,'OWNER'))throw Error('Выберите персонажа игрока с владельцем.');
  const changed=job.actorUuid!==actor.uuid||gatherRoller(job)!==roller.id;
  const task=taskData([...game.messages??[]].find(m=>m.uuid===job.harvestMessage));
  if(changed&&(job.status!=='review'||job.plan||Number.isFinite(job.check?.total)||job.check?.rollUuid||job.check?.leaseUntil>Date.now()||task?.entries.some(e=>e.result||e.rollUuid||e.leaseUntil>Date.now())))throw Error('Проверка источника уже начата; бросающий зафиксирован.');
  if(job.harvestMessage)await reassignHarvestTask({messageUuid:job.harvestMessage,actorUuid:actor.uuid,rollerId:roller.id});
  job.actorUuid=actor.uuid;job.actorName=actor.name;job.rollerId=roller.id;
  await savePrivateState('gatherJobs',job.id,job);if(job.check)await syncGatherCheck(job);await linkGatherWorkflow(job);
  return {jobId:job.id};
 }
 if(action==='gatherSweep'){
  let updated=0;for(const saved of gatherJobs({includeArchived:true})){
   const job=copy(saved);
   if(saved.catalogEpoch!==craftCatalog.dataVersion&&!saved.plan&&saved.status!=='delivered'){job.options=collectionOptions(job.rows,job.resources,job.sources);job.catalogEpoch=craftCatalog.dataVersion;await savePrivateState('gatherJobs',job.id,job);updated++;}
   // Repair the display link after upgrading, including already rolled jobs.
   // Service records, proofs, quantities and inventory are never recreated.
   if(!saved.historyArchived&&saved.dispatched&&(saved.harvestMessage||saved.check?.messageUuid))await linkGatherWorkflow(job);
  }return {updated};
 }
 if(action==='gatherDismiss'){
  const job=copy(privateState('gatherJobs',p.jobId));if(!job)throw Error('Заявка сбора не найдена.');
  const task=taskData([...game.messages??[]].find(m=>m.uuid===job.harvestMessage));
  if(job.plan||job.status!=='review'||Number.isFinite(job.check?.total)||job.check?.rollUuid||job.check?.leaseUntil>Date.now()||task?.entries.some(e=>e.result||e.rollUuid||e.leaseUntil>Date.now()))throw Error('Работы уже начаты; используйте историю запросов.');
  if(job.harvestMessage)await cancelHarvestTask({messageUuid:job.harvestMessage});if(job.check)await cancelGatherCheck(job);
  job.historyArchived=true;await savePrivateState('gatherJobs',job.id,job);return {jobId:job.id};
 }
 if(action==='gatherConfigure'){
  const job=copy(privateState('gatherJobs',p.jobId));if(!job||job.status!=='review'||job.plan)throw Error('Работы по источнику уже завершены или передаются.');
  const sources=p.sources?gatherSources(p.sources):job.sources,count=p.count==null?null:number(p.count,1,50);
  if(count!==null&&job.rows.some(r=>(r.tokens?.length||0)>count))throw Error('Количество меньше числа указанных токенов.');
  const changed=JSON.stringify(sources)!==JSON.stringify(job.sources)||count!==null&&count!==job.rows.reduce((n,r)=>n+r.count,0);
  if(!changed)return {jobId:job.id};
  const task=taskData([...game.messages??[]].find(m=>m.uuid===job.harvestMessage));
  if(Number.isFinite(job.check?.total)||job.check?.rollUuid||job.check?.leaseUntil>Date.now()||task?.entries.some(e=>e.result||e.rollUuid||e.leaseUntil>Date.now()))throw Error('Проверка источника уже начата; состав работ зафиксирован.');
  if(job.harvestMessage){await cancelHarvestTask({messageUuid:job.harvestMessage});job.harvestMessage=null;}
  if(job.check)await cancelGatherCheck(job);
  job.sources=sources;for(const r of job.rows)r.sources={...sources};if(count!==null&&job.rows.length===1)job.rows[0].count=count;
  job.options=collectionOptions(job.rows,job.resources,sources);job.prepared=false;job.dispatched=false;job.dispatchRevision=(job.dispatchRevision||0)+1;
  await savePrivateState('gatherJobs',job.id,job);return {jobId:job.id};
 }
 if(action==='gatherArchiveHistory'){
  if(p.confirmed!==true)throw Error('Подтвердите очистку запросов сбора.');
  const archived=await archiveHarvestHistory({confirmed:true,all:p.all===true});let jobs=0;
  for(const j of gatherJobs()){
   const child=taskData([...game.messages??[]].find(m=>m.uuid===j.harvestMessage));
   const closed=j.status==='delivered'||!j.manualCollect&&j.prepared&&(j.dispatched||j.harvestMessage)&&!j.options?.length&&(!j.harvestMessage||['complete','cancelled','declined'].includes(child?.status))&&(!j.check||Number.isFinite(j.check.total));
   if(p.all!==true&&!closed)continue;
   await savePrivateState('gatherJobs',j.id,{...copy(j),historyArchived:true});jobs++;
  }
  return {count:jobs+archived.count,jobs,tasks:archived.count,lines:[`Из списка убрано: ${jobs} заявок сбора и ${archived.count} запросов разделки.`]};
 }
 if(action==='gatherResolve'){
  const job=copy(privateState('gatherJobs',p.jobId));if(!job||!job.needsProfile||job.status!=='review')throw Error('Выбор профиля для этой заявки недоступен.');
  const c=craftCatalog.creatures.find(c=>c.id===p.profileId);if(!c)throw Error('Выберите профиль в бестиарии.');
  job.sources=initialGatherSources(alchemy,c,await resolveActor(job.actorUuid,user),job.sources);job.rows=[{id:c.id,count:1,tokens:[job.requestToken],sources:{...job.sources}}];job.options=collectionOptions(job.rows,[],job.sources);job.needsProfile=false;
  await savePrivateState('gatherJobs',job.id,job);
  return {jobId:job.id,lines:['Профиль выбран; работы подготовлены.']};
 }
 if(action==='gatherPrepare'){
  let parent=null;
  if(p.huntUuid){
   const message=await fromUuid(p.huntUuid);parent=copy(huntData(message));const selection=parent?.result?.selection;
   if(!message?.author?.isGM||selection?.status!=='selected')throw Error('Поиск не завершён.');
   if(p.huntSourceKey){const expected=p.rows?.length===1&&!p.resources?.length?'creature:'+p.rows[0].id:p.resources?.length===1&&!p.rows?.length?'resource:'+p.resources[0]:null;if(p.huntSourceKey!==expected)throw Error('Проверьте источник поиска.');const linked=sourceGatherJob(parent,expected);if(linked)id=linked.id;}
   else if(parent.collectionGatherId)id=parent.collectionGatherId;
   if(p.rows?.some(r=>!selection.entries.some(e=>e.craftId===r.id&&r.count<=e.count))||p.resources?.some(r=>!selection.resources?.includes(r)))throw Error('Источник не входит в результаты поиска.');
   if(p.huntSourceKey){parent.collectionGatherIds??={};setSourceMapValue(parent.collectionGatherIds,p.huntSourceKey,id);}else parent.collectionGatherId=id;
   await savePrivateHunt(parent);
  }
  const old=copy(privateState('gatherJobs',id));
  if(old&&old.donorHarvestVersion!==2&&p.dispatch===true&&old.rows?.some(r=>{const c=craftCatalog.creatures.find(c=>c.id===r.id);return c?.pools.some(k=>['hunt','alchemy'].includes(k)&&rowSources(r,old.sources)[k]);})){
   const task=taskData([...game.messages??[]].find(m=>m.uuid===old.harvestMessage)),started=task?.entries.some(e=>e.result||e.rollUuid||e.leaseUntil>Date.now())||Number.isFinite(old.check?.total)||old.check?.rollUuid||old.check?.leaseUntil>Date.now();
   if(!started&&task?.donorHarvestVersion!==2){if(old.harvestMessage)await cancelHarvestTask({messageUuid:old.harvestMessage});if(old.check)await cancelGatherCheck(old);old.harvestMessage=null;old.prepared=false;old.dispatched=false;old.dispatchRevision=(old.dispatchRevision??0)+1;old.donorHarvestVersion=2;await savePrivateState('gatherJobs',id,old);}
  }

  if(old?.historyArchived){old.historyArchived=false;await savePrivateState('gatherJobs',id,old);}
  const actor=await resolveActor(p.actorUuid,user),requested=gatherSources(p.sources),sources=old?.sources??unionSources([...(Array.isArray(p.rows)?p.rows:[]).map(r=>({sources:rowSources(r,requested)})),...(p.resources?.length?[{sources:requested}]:[])]);
  const rollerId=p.rollerId||gatherRoller(old)||user.id;
  if(!game.users.get(rollerId))throw Error('Выберите, кто выполняет бросок.');
  if(old&&gatherAssigneeChanged(old,actor.uuid,rollerId)){
   if(old.status!=='review'||old.plan)throw Error('Передача находок уже начата; исполнитель этой заявки зафиксирован.');
   if(Number.isFinite(old.check?.total)||old.check?.rollUuid||old.check?.leaseUntil>Date.now())throw Error('Проверка сбора уже начата; исполнитель зафиксирован.');
   if(old.harvestMessage)await reassignHarvestTask({messageUuid:old.harvestMessage,actorUuid:actor.uuid,rollerId});
   old.actorUuid=actor.uuid;old.actorName=actor.name;old.rollerId=rollerId;
   await savePrivateState('gatherJobs',id,old);
  }
  if(old&&parent){old.huntUuid=p.huntUuid;old.huntId=parent.id;old.huntSourceKey=p.huntSourceKey??old.huntSourceKey;await savePrivateState('gatherJobs',id,old);}
  if(old?.prepared&&(!p.dispatch||old.dispatched)){if(old.check)await syncGatherCheck(old);return {jobId:id,lines:[`Находки подготовлены для: ${old.actorName}.`],harvestMessage:old.harvestMessage,checkMessage:old.check?.messageUuid};}
  if(!sourceKeys(sources).length)throw Error('Выберите виды сбора.');
  if(!Array.isArray(p.rows)||p.rows.length>50||!Array.isArray(p.resources)||p.resources.length>20||!p.rows.length&&!p.resources.length)throw Error('Добавьте существ или найденный участок сырья.');
  const rows=p.rows.map(r=>({id:r.id,count:number(r.count,1,50),tokens:Array.isArray(r.tokens)?r.tokens:[],sources:rowSources(r,sources)})),resources=[...new Set(p.resources)];
  if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Существо добавлено дважды.');
  const job=old??{id,donorHarvestVersion:2,manualCollect:p.manualCollect===true,actorUuid:actor.uuid,actorName:actor.name,rollerId,createdAt:Date.now(),createdBy:user.id,sources,rows,resources,sourceName:[...rows.map(r=>craftCatalog.creatures.find(c=>c.id===r.id)?.name),...resources.map(id=>craftCatalog.resources.find(r=>r.id===id)?.name)].filter(Boolean).join(', '),options:collectionOptions(rows,resources,sources),status:'review',prepared:false};
  if(parent){job.huntUuid=p.huntUuid;job.huntId=parent.id;job.huntSourceKey=p.huntSourceKey??null;}
  await savePrivateState('gatherJobs',id,job);
  if(job.needsProfile)throw Error('Уточните вид существа в заявке.');
  await prepareFood(job,createHarvestTask,job.rollerId||p.rollerId||user.id,{dispatch:p.dispatch!==false});
  if(p.dispatch===true){await sendGatherCheck(job);job.dispatched=true;await savePrivateState('gatherJobs',job.id,job);}
  else if(p.dispatch!==false)job.dispatched=true;
  await savePrivateState('gatherJobs',job.id,job);await linkGatherWorkflow(job);
  return {jobId:id,harvestMessage:job.harvestMessage,checkMessage:job.check?.messageUuid,lines:['Находки источника подобраны.']};
 }
 const job=copy(privateState('gatherJobs',p.jobId));if(!job)throw Error('Заявка сбора не найдена.');
 const actor=await resolveActor(job.actorUuid,user);
 if(!['gatherDeliver','gatherCollect'].includes(action))throw Error('Неизвестная операция сбора.');
 if(job.status==='delivered'){await finishGather(job,actor,user);return {jobId:job.id,lines:['Находки уже переданы.']};}
 if(p.confirmed!==true)throw Error('Подтвердите наличие и пригодность выбранных материалов.');
 const collecting=action==='gatherCollect',task=taskData([...game.messages??[]].find(m=>m.uuid===job.harvestMessage));
 if(!collecting&&(job.donorHarvestVersion===2||!task?.entries.some(e=>e.result))&&job.rows.some(r=>{const c=craftCatalog.creatures.find(c=>c.id===r.id);return c?.pools.some(k=>['hunt','alchemy'].includes(k)&&rowSources(r,job.sources)[k]);}))throw Error('Сначала выполните проверки донорского сбора.');
 if(collecting&&(!job.dispatched||(task?.entries??[]).some(e=>!e.result&&e.status!=='cancelled')||job.check&&!Number.isFinite(job.check.total)))throw Error('Сначала завершите проверки сбора.');
 const food=collecting&&task?.deferDelivery?task.entries.flatMap(e=>(e.result?.pendingItems??[]).map(data=>{
  const f=data.flags?.[ID]?.food,m=alchemy.materials.get(f?.alchemyMaterialId);return {food:true,name:data.name,itemData:copy(data),quantity:data.system.quantity,...(m?{alchemyMaterialId:m.id,materialId:m.id,sourceRowId:f.sharedDonorId,donorId:f.sharedDonorId,bodySource:true,stockFamily:m.stock_family??m.family,foodClaimId:f.requestId}: {})};
 })):[];
 const fields=collecting?fieldEntries(job):[],fieldPlan=fields.filter(e=>e.quantity>0).map(e=>{const o=job.options.find(o=>o.id===e.optionId);if(!o)throw Error('Исходный ингредиент изменён после проверки.');return {...o,quantity:e.quantity,fieldAuto:true};});
 if(collecting&&p.selected?.some(x=>fields.some(e=>e.optionId===x.id)))throw Error('Выход полевого сбора определяется сохранённым броском.');
 if(!Array.isArray(p.selected)||!p.selected.length&&!food.length&&!fields.length&&!(collecting&&task?.donorHarvestVersion===2&&task.entries.every(e=>e.result||e.status==='cancelled')))throw Error('Выберите находки для выдачи.');
 if(job.status==='delivering'){
  // A persisted plan and item markers recover a lost response without duplicating output.
  if(!job.plan)throw Error('Передача прервана; мастеру нужно проверить инвентарь.');
 }else{
  if(new Set(p.selected.map(x=>x.id)).size!==p.selected.length)throw Error('Повторяющиеся находки.');
  const foodMinutes=collecting&&task?.deferDelivery?task.entries.reduce((n,e)=>n+(e.result?e.minutes:0),0):0;
  job.durationUnknown=collecting&&p.selected.length>0&&p.minutes==null;
  const fieldMinutes=fields.reduce((n,e)=>n+(Number.isFinite(e.total)?e.minutes:0),0);
  job.minutes=foodMinutes+fieldMinutes+(p.selected.length&&!job.durationUnknown?number(p.minutes,1,10080):0);if(job.durationUnknown&&!job.minutes)job.minutes=null;job.plan=p.selected.map(x=>{const o=job.options.find(o=>o.id===x.id);if(o?.bodySource&&task?.donorHarvestVersion===2)throw Error('Выход донора определяется сохранённым броском.');if(!o)throw Error('Находка не входит в эту заявку.');return {...o,quantity:number(x.quantity,1,o.max)};});
  // Resolve every line before starting inventory writes, and freeze that choice
  // so an interrupted delivery cannot pick a different item on a retry.
  // A shared part is one physical output even when both acquisition pools
  // were selected. The culinary line carries both uses and its actual yield.
  job.plan=job.plan.filter(o=>!food.some(f=>f.alchemyMaterialId===o.alchemyMaterialId&&f.sourceRowId===o.sourceRowId));
  job.plan.push(...fieldPlan);for(const o of job.plan)await resolveMaterial(o);job.plan.push(...food);
  const alchemySelected=job.plan.filter(o=>o.alchemyMaterialId&&!o.food&&!o.fieldAuto);
  if(alchemySelected.some(o=>o.bodySource)){
   const tools=alchemyTools(actor);if(!tools.alchemist.available&&!tools.poisoner.available)throw Error('Для добычи компонентов с существа нужны владение и набор алхимика либо отравителя.');
  }
  const families=new Map();for(const o of alchemySelected){const key=(o.sourceRowId??o.originName)+'|'+o.stockFamily,f=families.get(key)??{sum:0,max:o.max};f.sum+=o.quantity;families.set(key,f);if(f.sum>f.max)throw Error('Нельзя выдать несколько форм одной и той же части/находки как независимые запасы.');}
  if(collecting&&p.minutes==null&&alchemySelected.length){job.durationUnknown=false;job.minutes=foodMinutes+fieldMinutes+alchemySettings().harvestMinutes*alchemySelected.reduce((n,o)=>n+o.quantity,0);}
  await reserveAlchemyBodyStock(job,{preview:true});
  job.status='delivering';await savePrivateState('gatherJobs',job.id,job);
 }
 await reserveAlchemyBodyStock(job);
 for(let i=0;i<job.plan.length;i++){
  if(job.granted?.[i])continue;
  const o=job.plan[i],marker=`${job.id}:${i}`,existing=[...actor.items].find(item=>item.getFlag?.(ID,'gatherReceipt')===marker);if(existing){job.granted??={};job.granted[i]=existing.id;await savePrivateState('gatherJobs',job.id,job);continue;}
  let data;
  if(o.itemData&&!o.resolvedUuid&&!o.food&&!o.alchemyMaterialId)throw Error('Старая выдача придуманных предметов отключена.');
  if(!o.itemData){await resolveMaterial(o);await savePrivateState('gatherJobs',job.id,job);}data=copy(o.itemData);
  data.system??={};data.system.quantity=o.quantity;data.flags??={};data.flags[ID]??={};data.flags[ID].gatherReceipt=marker;
  if(!o.food)data.flags[ID].material={materialId:o.materialId,pool:o.pool,properties:o.properties,form:materialForm(data),needsProcessing:!!o.needsProcessing,becomes:o.becomes??null,sourceCreature:o.originName,resolvedUuid:o.resolvedUuid??null,valueStatus:o.resolvedUuid||o.price?'source_price':'unpriced_not_free',collectedAt:game.time.worldTime};
  // Native effects/activities are retained only on actual native items. Raw authored materials gain none.
  const made=await actor.createEmbeddedDocuments('Item',[data]);if(made.length!==1)throw Error('Не удалось создать предмет.');job.granted??={};job.granted[i]=made[0].id;await savePrivateState('gatherJobs',job.id,job);
 }
 job.status='delivered';await savePrivateState('gatherJobs',job.id,job);await finishGather(job,actor,user);
 return {jobId:job.id,lines:[`Находки переданы: ${actor.name}.` ]};
}
async function resolveMaterial(o){
 if(o.alchemyMaterialId){
  const m=alchemy.materials.get(o.alchemyMaterialId);if(!m)throw Error('Материал отсутствует в базе.');
  const found=await resolveProfileItem(m),source=requireNativeItem(m,found);
  o.itemData=harvestedAlchemyItem(alchemy,source,o,1);o.resolvedUuid=found?.uuid??null;return;
 }
 const found=await resolveWorldItem(o,itemScore);
 if(found){o.itemData=found.document.toObject();o.resolvedUuid=found.uuid;
  if(materialForm(o)!==materialForm(o.itemData)&&o.properties?.giantKind){o.materialId=`giant-material:${o.properties.giantKind}:${materialForm(o.itemData)}`;o.becomes=null;}
  o.name=o.itemData.name;delete o.itemData._id;delete o.itemData._stats;if(o.itemData.system)o.itemData.system.container=null;
 }else{
  throw Error(`Не найден реальный предмет «${o.name}» в установленных компендиумах. Выдуманные предметы не создаются.`);
 }
}
async function reserveAlchemyBodyStock(job,{preview=false}={}){
 if(taskData([...game.messages??[]].find(m=>m.uuid===job.harvestMessage))?.donorHarvestVersion===2)return;
 if(!job.plan?.some(o=>o.bodySource))return;
 const ledger=copy(game.settings.get(ID,'ledger')??{});ledger.alchemyHarvested??={};
 if(!job.alchemySourceKeys){
  const keys=[];
  for(const o of job.plan.filter(o=>o.bodySource)){
   const rows=job.rows.filter(r=>r.id===o.sourceRowId),tokens=[...new Set(rows.flatMap(r=>r.tokens??[]))];let need=o.quantity;
   for(const uuid of tokens){const t=await fromUuid(uuid);if(t?.documentName!=='Token')throw Error('Исходное существо удалено.');const source=t.actorLink&&t.actor?.uuid?t.actor.uuid:uuid,key=source+'|'+o.stockFamily;
    if(ledger.alchemyHarvested[key]&&ledger.alchemyHarvested[key]!==job.id&&!(o.food&&ledger.alchemyHarvested[key]===o.foodClaimId)||keys.includes(key))continue;
    keys.push(key);if(--need===0)break;
   }
   if(need>rows.reduce((n,r)=>n+r.count-(r.tokens?.length??0),0))throw Error('Собственная часть этих останков уже добыта.');
  }job.alchemySourceKeys=keys;if(!preview)await savePrivateState('gatherJobs',job.id,job);
 }
 for(const key of job.alchemySourceKeys){if(ledger.alchemyHarvested[key]&&ledger.alchemyHarvested[key]!==job.id&&!job.plan.some(o=>o.food&&o.foodClaimId===ledger.alchemyHarvested[key]))throw Error('Часть тела уже закреплена за другой выдачей.');ledger.alchemyHarvested[key]=job.id;}
 if(!preview)await game.settings.set(ID,'ledger',ledger);
}
async function finishGather(job,actor,user){const task=taskData([...game.messages??[]].find(m=>m.uuid===job.harvestMessage)),donorMinutes=task?.donorHarvestVersion===2?task.entries.reduce((n,e)=>n+(e.result?e.minutes:0),0):0,fieldMinutes=fieldEntries(job).reduce((n,e)=>n+(Number.isFinite(e.total)?e.minutes:0),0),journalMinutes=Math.max(0,(job.minutes??0)-donorMinutes-fieldMinutes);if(journalMinutes||job.durationUnknown)await recordActivity(actor,user,`gather_${job.id}`,{type:'gather',minutes:journalMinutes,durationUnknown:job.durationUnknown===true,journalVersion:1,activityUserId:job.createdBy,activityLabel:job.plan.map(o=>`${o.name} × ${o.quantity}`).join(', ')});job.timeRecorded=true;await savePrivateState('gatherJobs',job.id,job);await syncGatherWorkflow(job);}
