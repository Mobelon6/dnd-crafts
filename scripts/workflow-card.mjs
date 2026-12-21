import {activityDurationHTML} from './activity-duration.mjs';
import {clippedLabel} from './ui-labels.mjs';
import {gatheringQuantityHTML,gatheringQuantityRoles} from './gather-quantity.mjs';
import {fieldResult} from './field-gather.mjs';
import {esc} from './rules.mjs';
import {huntGatherJobIds} from './source-links.mjs';
import {huntData} from './hunting.mjs';
import {gatherTask,gatherFood,gatherReady,gatheredBadge,gatherEdit,gatherTransferHTML} from './gather-preview.mjs';
import {gatherComplete} from './gather-queue.mjs';
import {gatheringMetrics,gatheringStatsHTML,displayNumber} from './workflow-display.mjs';
import {BIOMES} from './hunting-rules.mjs';
import {craftCatalog} from './data.mjs';
import {alchemy} from './alchemy-data.mjs';
import {alchemyProfilePresentation} from './alchemy-presentation.mjs';
export const huntJobIds=huntGatherJobIds;
function participantsHTML(t){const members=t.participants??[{actorUuid:t.actorUuid,name:t.actorName,img:t.actorImg,total:t.result?.total}];return `<div class="dc-flow-participants">${members.map(p=>`<div>${p.img?`<img src="${esc(p.img)}" alt="">`:''}<span>${esc(p.name)}</span><strong>${displayNumber(p.total)}</strong></div>`).join('')}</div>`;}
function sourceList(t){const s=t.result?.selection;return [...(s?.entries??[]).map(e=>`<li>${clippedLabel(e.name)} <small>× ${e.count}</small></li>`),...(s?.resources??[]).map(id=>`<li>${clippedLabel(craftCatalog.resources.find(r=>r.id===id)?.name??id)}</li>`)].join('');}
export function gatherActivityOperations(job){
 const task=gatherTask(job),operations=(task?.entries??[]).filter(e=>e.result).map(e=>`${task.id}_${e.id}`);
 if(job.check){for(const e of job.check.entries??[job.check])if(Number.isFinite(e.total))operations.push(job.check.entries?`${job.check.checkId}_${e.id}`:job.check.checkId);}
 operations.push(`gather_${job.id}`);return operations;
}
function jobStage(app,job){
 const metrics=gatheringMetrics(app,job),food=gatherFood(job),edit=gatherEdit(app,job),delivered=job.status==='delivered'||food.length>0&&!job.options?.length&&food.every(f=>f.delivered),status=delivered?'Передано в снаряжение':gatherReady(job)?'Готово к передаче':job.dispatched?'Ожидаются проверки':'Подобрано';
 const lines=food.map(f=>({name:f.data.name,img:f.data.img,quantity:f.quantity,roles:gatheringQuantityRoles(alchemy,f.entry.work??{pool:'hunt',materialId:f.sharedMaterialId}),material:f.sharedMaterialId,source:f.sourceRowId}));
 for(const o of job.plan??job.options??[]){if(o.food)continue;if(gatherTask(job)?.donorHarvestVersion===2&&o.bodySource||!job.plan&&!edit.selected[o.id]||lines.some(f=>f.material&&f.material===o.alchemyMaterialId&&f.source===o.sourceRowId))continue;const m=alchemy.materials.get(o.alchemyMaterialId),view=m&&alchemyProfilePresentation(alchemy,m);lines.push({name:o.itemData?.name??o.resolvedName??view?.name??o.name,img:o.itemData?.img??view?.img,roles:gatheringQuantityRoles(alchemy,o),quantity:o.quantity??(fieldResult(job,o.id)?fieldResult(job,o.id).quantity:job.dispatched?null:edit.quantities[o.id]??1)});}
 const actor=[...game.actors??[],...[...game.scenes??[]].flatMap(s=>[...s.tokens??[]].map(t=>t.actor).filter(Boolean))].find(a=>a.uuid===job.actorUuid),portrait=actor?.img??gatherTask(job)?.actorImg??'icons/svg/mystery-man.svg';
 return `<section class="dc-flow-stage" data-request-job="${esc(job.id)}"><div class="dc-flow-stage-title"><h4><i class="fa-solid fa-hand" aria-hidden="true"></i> Сбор</h4><small>${status}</small>${gatheredBadge(delivered)}</div><div class="dc-flow-source-name">${clippedLabel(job.tokenName||job.sourceName||job.actorName)}</div><div class="dc-flow-source-time">${activityDurationHTML(app,{actorUuid:job.actorUuid,operationIds:gatherActivityOperations(job),minutes:metrics.minutes,estimated:!gatherReady(job)&&job.status!=='delivered'})}</div><div class="dc-flow-check-row"><img class="dc-flow-assignee-portrait" src="${esc(portrait)}" alt="${esc(job.actorName??'Исполнитель')}" title="${esc(job.actorName??'Исполнитель')}">${gatheringStatsHTML(metrics)}${gatherTransferHTML(app,job)}</div><ul class="dc-flow-drops">${lines.map(o=>`<li>${o.img?`<img src="${esc(o.img)}" alt="">`:''}${clippedLabel(o.name)}${gatheringQuantityHTML(o.quantity,o.roles)}</li>`).join('')||'<li><small>Подбор ещё не выполнен.</small></li>'}</ul></section>`;
}
export function workflowCardHTML(app,{message=null,jobs=[]}={}){
 const t=message&&huntData(message),active=t?.status==='pending',status=active?'Ожидаются броски':jobs.length?jobs.every(gatherComplete)?'Завершено':'Сбор':t?.result?'Поиск завершён':t?'Отменено':'Сбор',id=t?.id??jobs[0]?.id;
 const open=t?`data-cook="huntOpen" data-message="${esc(message.uuid)}"`:`data-cook="gatherOpen" data-job="${esc(jobs[0]?.id)}"`;
 return `<article class="dc-workflow-record" data-workflow-id="${esc(id)}"><header><h3>${t?'Поиск и сбор':'Сбор'}</h3><small>${status}</small><button type="button" class="dc-flow-open" ${open} title="Открыть в рабочей области" aria-label="Открыть в рабочей области"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i></button></header>${t?`<section class="dc-flow-stage"><div class="dc-flow-stage-title"><h4><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i> Поиск</h4><small>${esc(BIOMES[t.settings.biome])}</small></div><div class="dc-flow-search-meta"><span>Выживание · Сл. ${esc(t.settings.dc)}</span>${activityDurationHTML(app,{actorUuid:t.actorUuid,operationIds:[`${t.id}_hunt`],minutes:t.result?.minutes??60,estimated:!t.result})}</div>${participantsHTML(t)}${t.result?`<div class="dc-flow-search-summary"><span>Средний результат</span><strong>${displayNumber(t.result.total)}</strong></div>`:''}</section>${t.result?`<section class="dc-flow-stage"><div class="dc-flow-stage-title"><h4><i class="fa-solid fa-list" aria-hidden="true"></i> Находки</h4></div><ul class="dc-flow-finds">${sourceList(t)||`<li>${esc(t.result.selection?.reason||'Подходящие находки не обнаружены.')}</li>`}</ul></section>`:''}`:''}${jobs.map(j=>jobStage(app,j)).join('')}</article>`;
}
