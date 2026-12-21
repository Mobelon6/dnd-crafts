import {initialGatherSources} from './gather-defaults.mjs';
import {fieldEntries} from './field-gather.mjs';
import {actorRoller} from './actor-selection.mjs';
import {taskData} from './requests.mjs';
import {alchemyAction} from './alchemy-actions.mjs';
import {alchemy} from './alchemy-data.mjs';
import {resolveProfileItem,resolveWorldItem,requireNativeItem} from './item-recognition.mjs';
import {itemScore} from './compendium-resolver.mjs';
import {harvestedAlchemyItem} from './alchemy-inventory.mjs';

import {craftCatalog,ownedActors,defaultActor} from './data.mjs';
import {hunterLevel} from './hunting-rules.mjs';
import {huntData} from './hunting.mjs';
import {gatherJobs,gatherRoller,gatherAssigneeChanged} from './gathering.mjs';
import {request} from './service.mjs';
import {resolveCompendium} from './compendium-resolver.mjs';
import {picker} from './targeting.mjs';

import {gatherSources} from './gather-selection.mjs';
import {gatherQueue} from './gather-queue.mjs';
import {defaultGatherAssignment} from './gather-assignees.mjs';
import {selectGatherJob,prepareGatherSource,removeGatherSource,setGatherActor} from './gather-actions.mjs';
import {gatherEdit,gatherFood} from './gather-preview.mjs';
import {searchFinds,searchFindState} from './search-findings.mjs';
import {huntGatherJobIds} from './source-links.mjs';
import {huntLevel} from './hunting-ui.mjs';
export function invalidateGather(app){app.gather.operation=null;app.gather.jobId=null;app.gather.sourceHunt=null;app.gather.selected={};app.gather.quantities={};}
export function addGatherCreature(app,id,count=1){
 const spec=craftCatalog.creatures.find(c=>c.id===id);if(!spec)throw Error('Существо отсутствует.');
 const actor=ownedActors().find(a=>a.uuid===app.actorUuid)||defaultActor(ownedActors()),assignment=actor?{actorUuid:actor.uuid,rollerId:actorRoller(actor).id}:defaultGatherAssignment(app);
 const row=app.gather.rows.find(r=>r.id===id);if(row)row.count=Math.min(50,row.count+count);else app.gather.rows.push({id,count,key:foundry.utils.randomID(),sources:initialGatherSources(alchemy,spec,actor,app.gather.sources),...assignment});invalidateGather(app);
}
export async function importGatherTargets(app,tokens){
 const actor=await app.actor()||defaultActor(ownedActors());if(!actor)throw Error('Выберите исполнителя сбора.');if(!app.actorUuid){app.actorUuid=actor.uuid;app.actorInitialized=true;}
 for(const token of tokens){const doc=token.document??token;
  const result=await request('gatherRequest',{actorUuid:actor.uuid,rollerId:defaultGatherAssignment(app).rollerId,tokenUuid:doc.uuid,sources:app.gather.sources});
  selectGatherJob(app,gatherJobs().find(j=>j.id===result.jobId));
 }
 app.section='hunt';app.tab='harvest';app.gather.view='search';await app.rerender();
}
export async function craftAction(app,action,data){
 if(await alchemyAction(app,action,data))return true;
 if(action.startsWith('searchFind')||action==='searchFoundItem'){
  if(!game.user.isGM)return true;
  if(action==='searchFoundItem'){const cached=app.searchItemViews?.get(data.foundItem);if(!cached?.data)throw Error(cached?.error??'Предмет не найден в доступных компендиумах.');new CONFIG.Item.documentClass(foundry.utils.deepClone(cached.data)).sheet.render(true,{editable:false});return true;}
  const message=await fromUuid(data.message),t=huntData(message);if(!t)throw Error('Поиск не найден.');
  if(action==='searchFindRefresh'){
   app.searchRefreshOperation??=foundry.utils.randomID();const actor=await app.actor(),settings={...app.hunt,level:huntLevel(app,actor),partyLevels:app.searchActors?.length?app.searchActors.map(a=>hunterLevel(a)??app.hunt.level):[app.hunt.level]};
   await app.run(()=>request('huntRefreshFinds',{messageUuid:message.uuid,settings},app.searchRefreshOperation));app.searchRefreshOperation=null;app.searchItemViews?.clear();await app.rerender();return true;
  }
  const row=searchFinds(t).find(r=>r.key===data.find);if(!row)throw Error('Находка больше не входит в подбор.');const state=searchFindState(t,row),payload={messageUuid:message.uuid,findKey:row.key};
  if(action==='searchFindActorMenu'){app.searchAssignee=app.searchAssignee===message.uuid+'|'+row.key?null:message.uuid+'|'+row.key;await app.rerender();return true;}
  if(action==='searchFindActor'||action==='searchFindActorClear'||action==='searchFindChange'){
   if(action==='searchFindActor'||action==='searchFindActorClear')payload.actorUuid=action==='searchFindActorClear'?null:data.actor;else if(data.pool)payload.sources={...state.sources,[data.pool]:data.checked};else payload.count=data.count;
   if(state.job&&Object.hasOwn(payload,'actorUuid')){const actor=payload.actorUuid?await fromUuid(payload.actorUuid):null;await app.run(()=>request(actor?'gatherAssign':'gatherUnassign',{jobId:state.job.id,actorUuid:actor?.uuid??null,rollerId:actor?actorRoller(actor).id:null}));}
   else await app.run(()=>request('huntFindConfigure',payload));app.searchAssignee=null;await app.rerender();return true;
  }
  if(action==='searchFindRemove'){await app.run(()=>request('huntFindRemove',payload));app.searchAssignee=null;await app.rerender();return true;}
  if(action==='searchFindSend'){
   if(!state.member.actorUuid)throw Error('Выберите исполнителя сбора.');
   const sources=state.sources,actorUuid=state.member.actorUuid,rollerId=state.member.rollerId??game.user.id,rows=row.kind==='creature'?[{id:row.id,count:state.count,sources}]:[],resources=row.kind==='resource'?[row.id]:[];
   await app.run(()=>request('gatherPrepare',{actorUuid,rollerId,rows,resources,sources,huntUuid:message.uuid,huntSourceKey:row.key,dispatch:true,manualCollect:true},foundry.utils.randomID()));app.refreshRequests();return true;
  }
  return true;
 }
 if(action==='craftResource'||action==='gatherItem'||action==='gatherFoodItem'){
  if(!game.user.isGM)return true;
  const job=gatherJobs().find(j=>j.id===data.job);let document;
  if(action==='gatherFoodItem'){const row=job&&gatherFood(job).find(x=>x.entry.id===data.entry);if(row)document=new CONFIG.Item.documentClass(row.data);}
  else {const spec=action==='craftResource'?craftCatalog.resources.find(r=>r.id===data.id)?.options?.[0]:job?.options.find(o=>o.id===data.option);if(spec){if(spec.alchemyMaterialId){const p=alchemy.materials.get(spec.alchemyMaterialId);if(!p)throw Error('Материал отсутствует в базе.');const source=requireNativeItem(p,await resolveProfileItem(p));document=new CONFIG.Item.documentClass(harvestedAlchemyItem(alchemy,source,spec,1));}else document=(await resolveWorldItem(spec,itemScore))?.document;}}
  if(!document?.sheet)throw Error('Подходящий предмет не найден.');document.sheet.render(true,{editable:false});return true;
 }
 if(action==='clearRequests'){
  if(!game.user.isGM)return true;const all=!!app.clearAll.requests;
  if(await foundry.applications.api.DialogV2.confirm({window:{title:'Очистить записи'},content:all?'<p>Убрать все записи из этой ленты? Карточки чата, предметы и журнал времени сохранятся.</p>':'<p>Убрать завершённые записи из ленты?</p>'})){
   await app.run(async()=>{await request('gatherArchiveHistory',{confirmed:true,all});await request('huntArchiveHistory',{confirmed:true,all});await request('activityFeedArchive',{confirmed:true,all});return {lines:[]};});app.focusedTask=null;app.hunt.focused=null;app.clearAll.requests=false;await app.rerender();
  }return true;
 }
 if(action==='reference'){if(!['requests','rules','catalog','effects'].includes(data.view)||data.view==='requests'&&!game.user.isGM)return true;if(!['rules','requests'].includes(data.view)&&!['kitchen','alchemy'].includes(app.section))return true;app.reference=app.reference===data.view?null:data.view;await app.rerender();const panel=app.element.querySelector('.dc-reference-body');if(panel)panel.scrollTop=0;app.positionAttachments({makeRoom:false});return true;}
 if(action==='closeReference'){app.reference=null;await app.rerender();return true;}
 if(action==='section'){
  if(!['hunt','gather','kitchen','alchemy'].includes(data.section)||!game.user.isGM&&['hunt','gather'].includes(data.section))return true;
  app.section=data.section==='gather'?'hunt':data.section;if(app.section==='kitchen'&&!['cook','inventory'].includes(app.tab))app.tab='cook';
  if(!['kitchen','alchemy'].includes(app.section)&&app.reference&&!['rules','requests'].includes(app.reference))app.reference=null;
  app.actorQuery=null;app.actorSearchOpen=false;await app.rerender();return true;
 }
 if(action==='craftItem'||action==='craftActor'){
  const type=action==='craftItem'?'Item':'Actor',catalog=type==='Item'?craftCatalog.items:craftCatalog.creatures,spec=catalog.find(e=>e.id===data.id);
  if(!spec)throw Error('Описание для подбора не найдено. Обновите результаты.');
  const found=type==='Item'?await resolveWorldItem(spec,itemScore):await resolveCompendium(type,spec);if(!found?.document?.sheet)throw Error('Подходящая запись не найдена в установленных компендиумах.');found.document.sheet.render(true);return true;
 }
 if(action==='actor'&&app.section==='hunt'){
  const actor=ownedActors().find(a=>a.uuid===data.uuid);if(!actor)throw Error('Выберите доступного актёра.');
  if(!app.hunt.members.includes(actor.uuid))app.hunt.members.push(actor.uuid);app.actorUuid=actor.uuid;app.actorInitialized=true;app.actorQuery='';app.actorSearchOpen=false;app.huntOperation=null;await app.rerender();return true;
 }
 if(action==='searchRemove'){app.hunt.members=app.hunt.members.filter(id=>id!==data.uuid);app.huntOperation=null;await app.rerender();return true;}
 if(!game.user.isGM&&action.startsWith('gather'))return true;
 if(action==='gatherSourceActorMenu'){const key='manual:'+data.source;app.searchAssignee=app.searchAssignee===key+'|'+key?null:key+'|'+key;await app.rerender();return true;}
 if(action==='gatherSourceActor'||action==='gatherSourceActorClear'){await app.run(()=>setGatherActor(app,data.source,action==='gatherSourceActorClear'?null:data.actor));app.searchAssignee=null;await app.rerender();return true;}

 if(action==='gatherRefreshOption'){await app.run(()=>request('gatherRefreshOption',{jobId:data.job,optionId:data.option}));await app.rerender();return true;}
 if(action==='gatherTargets'||action==='targets'&&['hunt','gather'].includes(app.section)){await picker.start(app,tokens=>importGatherTargets(app,tokens));return true;}
 if(action==='gatherView'){app.gather.view='search';if(data.view==='requests')app.reference='requests';await app.rerender();return true;}
 if(action==='gatherAdd'||action==='gatherResolve'){
  const job=gatherJobs().find(j=>j.id===app.gather.jobId);
  if(job?.needsProfile){const result=await app.run(()=>request('gatherResolve',{jobId:job.id,profileId:data.id}));if(result)selectGatherJob(app,gatherJobs().find(j=>j.id===job.id));}
  else if(action==='gatherAdd')addGatherCreature(app,data.id);
  await app.rerender();return true;
 }
 if(action==='gatherSourceRemove'){await app.run(()=>removeGatherSource(app,data.source));await app.rerender();return true;}
 if(['gatherSourceSend','gatherSourcePrepare','gatherSendAll','gatherPrepareAll','gatherRollAll'].includes(action)){
  const keys=['gatherSourceSend','gatherSourcePrepare'].includes(action)?[data.source]:gatherQueue(app).filter(r=>r.actorUuid&&Object.values(r.sources).some(Boolean)).map(r=>r.key);
  await app.run(async()=>{const errors=[];for(const key of keys)try{await prepareGatherSource(app,key,{dispatch:!['gatherPrepareAll','gatherSourcePrepare'].includes(action),own:action==='gatherRollAll'});}catch(e){errors.push(e.message);}if(errors.length)throw Error([...new Set(errors)].join(' · '));return {lines:[]};});app.refreshRequests();return true;
 }
 if(action==='gatherRemove'){app.gather.rows=app.gather.rows.filter(r=>r.id!==data.id);invalidateGather(app);await app.rerender();return true;}
 if(action==='gatherRemoveResource'){app.gather.resources=app.gather.resources.filter(id=>id!==data.id);invalidateGather(app);await app.rerender();return true;}
 if(action==='searchGather'){
  const t=huntData(await fromUuid(data.message)),s=t?.result?.selection;if(s?.status!=='selected')throw Error('Нет найденных источников сбора.');
  const member=t.participants?.[0]??t,actorUuid=member.actorUuid,rollerId=member.rollerId,entries=s.entries.filter(e=>e.craftId&&(!data.kind||data.kind==='creature'&&e.craftId===data.id)),resources=(s.resources??[]).filter(id=>!data.kind||data.kind==='resource'&&id===data.id);
  await app.run(async()=>{for(const e of entries){const sources=gatherSources(t.settings.sources),r=await request('gatherPrepare',{actorUuid,rollerId,rows:[{id:e.craftId,count:e.count,sources}],resources:[],sources,huntUuid:data.message,huntSourceKey:'creature:'+e.craftId,dispatch:false,manualCollect:true},foundry.utils.randomID());selectGatherJob(app,gatherJobs().find(j=>j.id===r.jobId));}
   for(const id of resources){const sources={hunt:false,alchemy:true,loot:false},r=await request('gatherPrepare',{actorUuid,rollerId,rows:[],resources:[id],sources,huntUuid:data.message,huntSourceKey:'resource:'+id,dispatch:false,manualCollect:true},foundry.utils.randomID());selectGatherJob(app,gatherJobs().find(j=>j.id===r.jobId));}return {lines:[]};});
  app.gather.view='search';app.section='hunt';app.tab='harvest';await app.rerender();return true;
 }
 if(action==='gatherRetry'){
  const old=gatherJobs().find(j=>j.id===data.job);if(!old)throw Error('Источник не найден.');
  await app.run(async()=>{const next=await request('gatherRetry',{jobId:old.id});const job=gatherJobs().find(j=>j.id===next.jobId);return request('gatherPrepare',{actorUuid:job.actorUuid,rollerId:job.rollerId,rows:job.rows,resources:job.resources,sources:job.sources,dispatch:true,manualCollect:true},job.id);});app.refreshRequests();return true;
 }
 if(action==='gatherCollect'){
  const job=gatherJobs().find(j=>j.id===data.job);if(!job)throw Error('Источник не найден.');const edit=gatherEdit(app,job),task=taskData(await fromUuid(job.harvestMessage)),selected=job.options.filter(o=>edit.selected[o.id]&&!(task?.donorHarvestVersion===2&&o.bodySource)&&!fieldEntries(job).some(e=>e.optionId===o.id)).map(o=>({id:o.id,quantity:Number(edit.quantities[o.id]||1)}));
  await app.run(()=>request('gatherCollect',{jobId:job.id,selected,confirmed:true}));app.refreshRequests();return true;
 }
 if(action==='gatherPrepare'){
  const actor=await app.actor();if(!actor)throw Error('Выберите получателя.');const g=app.gather;g.operation??=foundry.utils.randomID();
  const payload={actorUuid:actor.uuid,rollerId:gatherRoller(gatherJobs().find(j=>j.id===g.jobId))||app.rollerId||game.user.id,rows:foundry.utils.deepClone(g.rows),resources:[...g.resources],sources:{...g.sources},huntUuid:g.sourceHunt};
  const result=await app.run(()=>request('gatherPrepare',payload,g.operation));
  if(result?.jobId){g.jobId=result.jobId;selectGatherJob(app,gatherJobs().find(j=>j.id===result.jobId));await app.rerender();}return true;
 }
 if(action==='gatherOpen'){let job=gatherJobs({includeArchived:true}).find(j=>j.id===data.job);if(job?.historyArchived){await request('gatherRestore',{jobId:job.id});job=gatherJobs().find(j=>j.id===data.job);}if(!job)throw Error('Заявка не найдена.');selectGatherJob(app,job);app.section='hunt';app.tab='harvest';app.gather.view='search';app.gmDrawerOpen=job.needsProfile?true:app.gmDrawerOpen;const related=(await import('./hunting.mjs')).huntMessages().find(m=>huntGatherJobIds(huntData(m)).has(job.id)||huntData(m).collectionGatherId===job.id);if(related)app.hunt.focused=related.uuid;await app.rerender();return true;}
 if(action==='gatherDeliver'){
  const job=gatherJobs().find(j=>j.id===data.job);if(!job)throw Error('Заявка не найдена.');
  if(gatherAssigneeChanged(job,app.actorUuid,gatherRoller(job)))throw Error('Сначала примените выбранного исполнителя к заявке.');
  const selected=job.status==='delivering'?job.plan.map(o=>({id:o.id,quantity:o.quantity})):job.options.filter(o=>app.gather.selected[o.id]).map(o=>({id:o.id,quantity:Number(app.gather.quantities[o.id]||1)}));
  await app.run(()=>request('gatherDeliver',{jobId:job.id,selected,minutes:job.status==='delivering'?job.minutes:Number(app.gather.minutes),confirmed:true},`${job.id}_delivery`));return true;
 }
 return false;
}
