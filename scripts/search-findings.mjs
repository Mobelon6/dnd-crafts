import {clippedLabel} from './ui-labels.mjs';
import {actorPickerHTML} from './actor-picker.mjs';
import {actorRoller} from './actor-selection.mjs';
import {gatherLocked} from './gather-queue.mjs';
import {esc} from './rules.mjs';
import {craftCatalog,creatures,itemData,ownedActors} from './data.mjs';
import {alchemy} from './alchemy-data.mjs';
import {alchemyProfilePresentation} from './alchemy-presentation.mjs';
import {resolveProfileItem,resolveWorldItem,requireNativeItem} from './item-recognition.mjs';
import {itemScore,availableActorProfiles} from './compendium-resolver.mjs';
import {harvestedAlchemyItem} from './alchemy-inventory.mjs';
import {huntMessages,huntData} from './hunting.mjs';
import {collectionOptions,gatherJobs} from './gathering.mjs';
import {gatherTask,gatherPreviewHTML,gatherTransferHTML} from './gather-preview.mjs';
import {SOURCE_LABELS,SOURCE_ICONS} from './search-rules.mjs';
import {gatherQueue} from './gather-queue.mjs';
import {sourceGatherJob,sourceFindEdit} from './source-links.mjs';
import {donorWorks} from './donor-work.mjs';
import {gatheringMetrics,gatheringStatsHTML} from './workflow-display.mjs';

export function focusedSearch(app){const all=huntMessages();return all.find(m=>m.uuid===app.hunt.focused)??all[0]??null;}
export function searchFinds(t){
 const s=t?.result?.selection;if(!s)return [];
 return [...(s.entries??[]).filter(e=>e.craftId).map(e=>({key:'creature:'+e.craftId,id:e.craftId,kind:'creature',entry:e,spec:craftCatalog.creatures.find(c=>c.id===e.craftId)})),...(s.resources??[]).map(id=>({key:'resource:'+id,id,kind:'resource',spec:craftCatalog.resources.find(r=>r.id===id)}))].filter(r=>r.spec);
}
export function searchFindState(t,row){
 const edit=sourceFindEdit(t,row.key),job=sourceGatherJob(t,row.key),chosen=Object.hasOwn(edit,'actorUuid'),selected=chosen?ownedActors().find(a=>a.uuid===edit.actorUuid):null;
 const member=chosen?{actorUuid:selected?.uuid??null,name:selected?.name??'Выберите участника',img:selected?.img,rollerId:selected?actorRoller(selected).id:null}:{...(t.participants?.[0]??{actorUuid:t.actorUuid,name:t.actorName,img:t.actorImg,rollerId:t.rollerId})};
 if(job){const actor=ownedActors().find(a=>a.uuid===job.actorUuid),assigned=t.participants?.find(p=>p.actorUuid===job.actorUuid);Object.assign(member,{actorUuid:job.actorUuid,name:(actor?.name??assigned?.name??job.actorName)||'Выберите участника',img:actor?.img??assigned?.img,rollerId:job.rollerId});}
 const allowed=row.kind==='resource'?['alchemy']:row.spec.pools;
 const sources=Object.fromEntries(Object.keys(SOURCE_LABELS).map(k=>[k,allowed.includes(k)&&(edit.sources?.[k]??(row.kind==='resource'?k==='alchemy':t.settings.sources?.[k]))===true]));
 if(row.kind==='creature'&&!job){const actor=ownedActors().find(a=>a.uuid===member.actorUuid);try{if(!donorWorks(alchemy,row.spec,{alchemy:true},actor).length)sources.alchemy=false;}catch{sources.alchemy=false;}}
 return {...row,member,allowed,sources:job?.sources??sources,count:job?.rows?.length?job.rows.reduce((n,r)=>n+r.count,0):edit.count??row.entry?.count??1,job};
}
export function standaloneSearchSources(app){
 if(!app.gather)return [];
 const current=huntData(focusedSearch(app)),used=new Set(searchFinds(current).map(r=>sourceGatherJob(current,r.key)?.id).filter(Boolean)),queue=gatherQueue(app),focused=gatherJobs().find(j=>j.id===app.gather.jobId);
 if(focused&&!queue.some(r=>r.jobId===focused.id)&&!used.has(focused.id))queue.push({key:'job:'+focused.id,jobId:focused.id,job:focused,actorUuid:focused.actorUuid,name:focused.tokenName||focused.sourceName||focused.actorName,count:focused.rows.reduce((n,r)=>n+r.count,0)||1,sources:focused.sources,locked:true});
 return queue.filter(r=>!used.has(r.jobId)).map(r=>{
  const id=r.row?.id??r.job?.rows?.[0]?.id,resource=r.resource??r.job?.resources?.[0],spec=id?craftCatalog.creatures.find(c=>c.id===id):craftCatalog.resources.find(x=>x.id===resource),actor=ownedActors().find(a=>a.uuid===r.actorUuid);
  return {key:'manual:'+r.key,sourceKey:r.key,id:id??resource,manual:true,kind:id?'creature':resource?'resource':'unknown',spec,entry:{name:r.name,count:r.count},member:{actorUuid:r.actorUuid,name:(actor?.name??r.job?.actorName)||'Выберите участника',img:actor?.img,rollerId:r.rollerId},allowed:id?spec?.pools??[]:resource?['alchemy']:Object.keys(SOURCE_LABELS),sources:r.sources,count:r.count,job:r.job,locked:r.locked};
 });
}
export function searchFindOptions(row){
 if(!row.spec)return [];
 const task=row.job&&gatherTask(row.job);
 if(task?.donorHarvestVersion===2){const seen=new Set();return task.entries.flatMap(e=>{const w=e.work,key=[w.pool,w.materialId,w.cookeryId,w.option?.id].join('|');if(seen.has(key))return [];seen.add(key);const m=alchemy.materials.get(w.materialId),c=creatures.get(w.cookeryId),o=row.job.options.find(o=>o.alchemyMaterialId===w.materialId&&o.id.endsWith('|'+w.option?.id));return [{...o,id:w.pool==='hunt'||w.shared?'food:'+row.id:o?.id??'donor:'+w.materialId,pool:w.pool==='hunt'||w.shared?'hunt':'alchemy',food:!!w.cookeryId,profile:m,alchemyMaterialId:m?.id,sourceRowId:row.id,donorId:row.id,bodySource:true,...(c?{foodData:itemData({schema:2,kind:'ingredient',creatureId:c.id,effectIds:[c.effect,...c.alternatives],origin:game.time.worldTime,readyAt:game.time.worldTime,storage:'raw'},1)}:{}),name:m?.name??c?.ingredient}];});}
 const options=collectionOptions(row.kind==='creature'?[{id:row.id,count:row.count,sources:row.sources}]:[],row.kind==='resource'?[row.id]:[],row.sources),chosen=[],seen=new Set();
 if(row.sources.hunt&&row.kind==='creature'){
  const c=creatures.get(row.spec.cookeryId);if(c){const m=alchemy.materials.get(row.spec.sharedCulinary?.material_id);chosen.push({id:'food:'+row.id,pool:'hunt',food:true,profile:m,alchemyMaterialId:m?.id,sourceRowId:row.id,donorId:row.id,bodySource:true,foodData:itemData({schema:2,kind:'ingredient',creatureId:c.id,effectIds:[c.effect,...c.alternatives],origin:game.time.worldTime,readyAt:game.time.worldTime,storage:'raw'},1),name:m?.name??c.ingredient});}
 }
 for(const o of options){const group=o.originName+'|'+o.pool;if(seen.has(group))continue;seen.add(group);if(o.alchemyMaterialId&&chosen.some(x=>x.profile?.id===o.alchemyMaterialId))continue;chosen.push({...o,profile:alchemy.materials.get(o.alchemyMaterialId)});}
 return chosen;
}
const dragKey=(message,row,o)=>message.uuid+'|'+row.key+'|'+o.id;
export async function prepareSearchFindings(app){
 if(app.section!=='hunt'||!game.user.isGM)return;const message=focusedSearch(app),t=huntData(message);
 app.searchItemViews??=new Map();
 const rows=[...searchFinds(t).map(r=>({...searchFindState(t,r),message})),...standaloneSearchSources(app).map(r=>({...r,message:{uuid:r.key}}))];
 app.searchActorViews??=new Map();
 const manual=rows.filter(r=>r.manual&&r.kind==='creature'&&r.spec);
 if(manual.some(r=>Date.now()-(app.searchActorViews.get(r.id)?.at??0)>30000)){const available=new Map((await availableActorProfiles([...new Map(manual.map(r=>[r.id,r.spec])).values()]).catch(()=>[])).map(c=>[c.id,c.uuid]));for(const row of manual)app.searchActorViews.set(row.id,{uuid:available.get(row.id)??null,at:Date.now()});}
 const tasks=rows.flatMap(row=>searchFindOptions(row).map(o=>({row,o,key:dragKey(row.message,row,o)})));
 // Only the visible auto-selected choices are resolved, never the whole catalogue.
 const visible=new Set(tasks.map(t=>t.key));for(const key of app.searchItemViews.keys())if(!visible.has(key))app.searchItemViews.delete(key);
 const resolve=async({row,o,key})=>{
  const cached=app.searchItemViews.get(key);if(cached&&Date.now()-cached.at<30000)return;
  try{let data;
   if(o.profile){const found=await resolveProfileItem(o.profile),source=requireNativeItem(o.profile,found);data=harvestedAlchemyItem(alchemy,source,o,1);}
   else if(o.food)data=o.foodData;
   else{const found=await resolveWorldItem(o,itemScore);data=found?.document?.toObject();}
   if(data){delete data._id;delete data._stats;data.system??={};data.system.quantity=1;data.system.container=null;app.searchItemViews.set(key,{at:Date.now(),data});}
   else app.searchItemViews.set(key,{at:Date.now(),error:'Предмет не найден в доступных компендиумах.'});
  }catch(e){app.searchItemViews.set(key,{at:Date.now(),error:e.message});}
 };let cursor=0;await Promise.all(Array.from({length:Math.min(4,tasks.length)},async()=>{while(cursor<tasks.length)await resolve(tasks[cursor++]);}));
}
function optionHTML(app,message,row,o){
 const key=dragKey(message,row,o),cached=app.searchItemViews?.get(key),view=o.profile&&alchemyProfilePresentation(alchemy,o.profile),data=cached?.data,name=data?.name??view?.name??o.name,img=data?.img??view?.img??o.foodData?.img;
 return `<div class="dc-search-find-output"><button type="button" class="dc-item-link" data-cook="searchFoundItem" data-found-item="${esc(key)}" ${data?'draggable="true"':''} title="${esc(cached?.error??'Открыть предмет; перетащить в снаряжение')}">${img?`<img class="dc-found-item-image" src="${esc(img)}" alt="">`:''}${esc(name)}</button></div>`;
}
export function searchFindingsHTML(app,message){
 const t=huntData(message);if(!t)return '';
 if(!t.result)return `<p class="dc-search-progress">${t.status==='pending'?`Ожидаются броски · ${t.participants?.filter(p=>p.complete||Number.isFinite(p.total)).length??0} / ${t.participants?.length??1}`:'Поиск отменён'}</p>`;
 const rows=searchFinds(t).map(r=>searchFindState(t,r));
 if(!rows.length)return '<p class="dc-search-progress">'+esc(t.result.selection?.reason||'Подходящие находки не обнаружены.')+'</p>';
 return rows.map(row=>sourceCardHTML(app,message,row,t)).join('');
}
export function standaloneSearchHTML(app){
 const rows=standaloneSearchSources(app);return `<section class="dc-standalone-sources"><div class="dc-standalone-heading"><h3>Сбор</h3><button type="button" data-cook="gatherTargets" title="Добавить выбранных на сцене существ" aria-label="Выбрать цель для сбора"><i class="fa-solid fa-crosshairs" aria-hidden="true"></i></button></div>${rows.map(row=>sourceCardHTML(app,{uuid:row.key},row)).join('')}</section>`;
}
function sourceCardHTML(app,message,row,t=null){
 const manual=!!row.manual,attrs=manual?`data-source="${esc(row.sourceKey)}"`:`data-message="${esc(message.uuid)}" data-find="${esc(row.key)}"`,locked=manual?row.locked:gatherLocked(row.job),disabled=app.busy||locked,member=row.member,menuKey=message.uuid+'|'+row.key,open=app.searchAssignee===menuKey,metrics=gatheringMetrics(app,row.job,row);
 const selector=`<div class="dc-search-assignee"><button type="button" class="dc-search-actor-slot ${member.actorUuid?'':'dc-source-unassigned'}" data-cook="${manual?'gatherSourceActorMenu':'searchFindActorMenu'}" ${attrs} aria-label="Исполнитель: ${esc(member.name)}" title="${esc(member.name)} · ЛКМ: выбрать участника; ПКМ: снять назначение" aria-haspopup="dialog" aria-expanded="${open}" ${disabled?'disabled':''}>${member.actorUuid?`<img src="${esc(member.img||'icons/svg/mystery-man.svg')}" alt="">`:'<i class="fa-solid fa-user" aria-hidden="true"></i>'}</button>${open?`<div class="dc-search-actor-menu" role="dialog" aria-label="Выбор участника сбора" data-source-menu-key="${esc(menuKey)}" popover="auto">${actorPickerHTML({key:'source:'+menuKey,label:'Участник сбора',open:true,portraits:true})}</div>`:''}</div>`;
 const options=searchFindOptions(row),primary=options[0],primaryKey=primary&&dragKey(message,row,primary),primaryData=app.searchItemViews?.get(primaryKey)?.data,uuid=manual?app.searchActorViews?.get(row.id)?.uuid:row.entry?.compendiumUuid;
 const title=row.kind==='creature'?`<button type="button" class="dc-item-link dc-hunt-actor-link" data-cook="craftActor" data-id="${esc(row.id)}" ${uuid?`draggable="true" data-hunt-actor-uuid="${esc(uuid)}"`:''} title="Открыть существо; перетащить на сцену">${clippedLabel(row.entry?.name??row.spec?.name)}</button>`:row.kind==='resource'?`<button type="button" class="dc-item-link" data-cook="${primaryData?'searchFoundItem':'craftResource'}" data-id="${esc(row.id)}" ${primaryData?`data-found-item="${esc(primaryKey)}" draggable="true"`:''} title="Открыть предмет; перетащить в снаряжение">${clippedLabel(row.spec?.name??row.entry?.name)}</button>`:`<button type="button" class="dc-item-link" data-cook="gatherOpen" data-job="${esc(row.job?.id)}">${clippedLabel(row.entry?.name)}</button>`;
 let alchemyAccess=true;try{if(row.kind==='creature')alchemyAccess=donorWorks(alchemy,row.spec,{alchemy:true},ownedActors().find(a=>a.uuid===member.actorUuid)).length>0;}catch{alchemyAccess=false;}
 const task=row.job&&gatherTask(row.job),retryable=task?.donorHarvestVersion===2&&task.entries.every(e=>e.result||e.status==='cancelled')&&(!row.job.check||Number.isFinite(row.job.check.total))&&(row.job.status==='delivered'||!row.job.options.some(o=>!o.bodySource)&&task.entries.every(e=>!(e.result?.pendingItems?.length))),attempted=row.job?.hasPriorAttempt||row.job&&gatherTask(row.job)?.entries.some(e=>e.result||e.rollUuid),attemptBadge=attempted?'<i class="fa-solid fa-clock-rotate-left dc-donor-attempt" title="Сбор уже предпринимался; повторная попытка разрешена" aria-label="Попытка сбора была"></i>':'';
 const pools=`<div class="dc-search-find-pools" role="group" aria-label="Виды сбора">${Object.entries(SOURCE_LABELS).map(([k,label])=>`<label class="dc-check" title="${label}"><input type="checkbox" ${manual?`data-gather-source-pool="${k}" data-gather-source="${esc(row.sourceKey)}"`:`data-search-find-pool="${k}" ${attrs}`} aria-label="${label}" ${row.sources[k]?'checked':''} ${disabled||!row.allowed.includes(k)||k==='alchemy'&&!alchemyAccess?'disabled':''}><i class="fa-solid ${SOURCE_ICONS[k]}" aria-hidden="true"></i></label>`).join('')}</div>`;
 let output=row.job?.needsProfile?'<div class="dc-search-find-outputs"><small>Уточните вид существа в бестиарии</small></div>':row.job&&member.actorUuid?gatherPreviewHTML(app,row.job,{transfer:false}):`<div class="dc-search-find-outputs">${options.map(o=>optionHTML(app,message,row,o)).join('')||`<small>${row.job?.needsProfile?'Уточните вид существа в бестиарии':row.allowed.length?'Выберите вид сбора':'У этого существа нет размеченных компонентов'}</small>`}</div>`;
 if(row.job)for(const o of options){const key=dragKey(message,row,o);if(!app.searchItemViews?.get(key)?.data)continue;
  const entries=gatherTask(row.job)?.entries??[];for(const e of entries){const matches=e.work?o.alchemyMaterialId?e.work.materialId===o.alchemyMaterialId:!e.work.materialId&&o.food:e.row.sharedMaterialId===o.alchemyMaterialId||!o.alchemyMaterialId&&o.food;if(matches)output=output.replace(`data-cook="gatherFoodItem" data-job="${esc(row.job.id)}" data-entry="${esc(e.id)}"`,`data-cook="searchFoundItem" data-found-item="${esc(key)}" draggable="true"`);}
  output=output.replace(`data-cook="gatherItem" data-job="${esc(row.job.id)}" data-option="${esc(o.id)}"`,`data-cook="searchFoundItem" data-found-item="${esc(key)}" draggable="true"`);
 }

 const countAttrs=manual?`data-gather-source-count="${esc(row.sourceKey)}"`:`data-search-find-count ${attrs}`;
 return `<article class="dc-search-find" data-search-find="${esc(row.key)}" ${open?'data-source-menu-open="true"':''}>${selector}<button type="button" class="dc-search-find-remove" data-cook="${manual?'gatherSourceRemove':'searchFindRemove'}" ${attrs} aria-label="Убрать находку" title="Убрать находку из этого списка" ${app.busy||manual&&locked?'disabled':''}><i class="fa-solid fa-xmark" aria-hidden="true"></i></button><div class="dc-search-find-header"><div class="dc-search-find-name">${title}${attemptBadge}<label class="dc-find-count-wrap"><span>×</span><input type="number" class="dc-search-find-count" min="1" max="50" value="${row.count}" ${countAttrs} aria-label="Количество источников" ${disabled||row.kind==='resource'||manual&&row.job?.rows.length>1?'disabled':''}></label></div><div class="dc-find-controls">${pools}<div class="dc-find-roll-time"><button type="button" class="dc-search-find-d20" data-cook="${retryable?'gatherRetry':manual?'gatherSourceSend':'searchFindSend'}" ${attrs} data-job="${esc(row.job?.id??'')}" aria-label="${retryable?'Повторить сбор':'Передать бросок сбора'}" title="${retryable?'Повторить сбор: новая проверка, новый выход и время':'Передать бросок сбора в чат'}" ${app.busy||!member.actorUuid||row.job?.dispatched&&!retryable||row.job?.needsProfile||!Object.values(row.sources).some(Boolean)?'disabled':''}><i class="fa-solid fa-dice-d20" aria-hidden="true"></i></button><small title="${metrics.estimated?'Оценка времени по действующим правилам; итог фиксируется при выдаче':'Учтённое время'}">${esc(metrics.time)}</small></div>${gatheringStatsHTML(metrics)}<div class="dc-find-transfer-slot">${gatherTransferHTML(app,row.job)}</div></div></div>${output}</article>`;
}
export function startFoundItemDrag(app,event){
 const button=event.target.closest?.('[data-found-item]');if(!button||app.section!=='hunt')return false;
 const data=app.searchItemViews?.get(button.dataset.foundItem)?.data;if(!game.user.isGM||app.busy||!data||!event.dataTransfer){event.preventDefault();return false;}
 const payload={type:'Item',data:foundry.utils.deepClone(data)};event.dataTransfer.setData('text/plain',JSON.stringify(payload));event.dataTransfer.effectAllowed='copy';event.stopPropagation();return true;
}

export function closeSourceActorMenus(app,event=null){
 if(!app.searchAssignee)return;
 if(event&&(event.button!==0||event.target.closest?.('.dc-search-actor-menu,.dc-search-actor-slot')))return;
 app.searchAssignee=null;
 for(const menu of app.element.querySelectorAll('.dc-search-actor-menu')){
  const slot=menu.parentElement.querySelector('.dc-search-actor-slot');slot?.setAttribute('aria-expanded','false');menu.closest('[data-source-menu-open]')?.removeAttribute('data-source-menu-open');
  if(menu.matches?.(':popover-open'))menu.hidePopover();menu.remove();
 }
}
export function positionSourceActorMenus(app){
 const win=app.element?.ownerDocument?.defaultView??globalThis;for(const menu of app.element?.querySelectorAll?.('.dc-search-actor-menu')??[]){
  if(app.searchAssignee!==menu.dataset.sourceMenuKey)continue;
  if(!menu.dataset.dismissBound){
   menu.dataset.dismissBound='true';
   menu.addEventListener('toggle',e=>{if(e.newState==='closed'&&menu.isConnected&&app.searchAssignee===menu.dataset.sourceMenuKey)closeSourceActorMenus(app);});
   menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();const slot=menu.parentElement.querySelector('.dc-search-actor-slot');closeSourceActorMenus(app);slot?.focus({preventScroll:true});}},true);
  }
  let opened=false;
  if(typeof menu.showPopover!=='function')menu.removeAttribute('popover');
  else if(!menu.matches(':popover-open')){menu.showPopover();opened=true;}
  const anchor=menu.parentElement.querySelector('.dc-search-actor-slot').getBoundingClientRect(),width=Math.min(240,win.innerWidth-16);menu.style.position='fixed';menu.style.margin='0';menu.style.inset='auto';menu.style.width=width+'px';menu.style.maxHeight=Math.min(260,win.innerHeight-16)+'px';const list=menu.querySelector('.dc-actor-results');if(list)list.style.maxHeight=Math.min(190,Math.max(40,win.innerHeight-66))+'px';
  const height=menu.getBoundingClientRect().height,left=Math.max(8,Math.min(anchor.left,win.innerWidth-width-8)),top=anchor.bottom+4+height<=win.innerHeight-8?anchor.bottom+4:Math.max(8,anchor.top-height-4);menu.style.left=left+'px';menu.style.top=top+'px';
  if(opened)menu.querySelector('[data-actor-input]')?.focus({preventScroll:true});
 }
}
