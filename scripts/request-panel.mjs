import {activityDurationHTML} from './activity-duration.mjs';
import {esc} from './rules.mjs';
import {gatherJobs} from './gathering.mjs';
import {huntMessages,huntData} from './hunting.mjs';
import {taskMessages,taskData} from './requests.mjs';
import {activityRows} from './activity-journal.mjs';
import {clearControls} from './clear-controls.mjs';
import {workflowCardHTML,huntJobIds,gatherActivityOperations} from './workflow-card.mjs';
export function requestPanelHTML(app){
 if(!game.user.isGM)return '';
 const jobs=gatherJobs(),allJobs=gatherJobs({includeArchived:true}),children=new Set(allJobs.map(j=>j.harvestMessage).filter(Boolean)),linked=new Set(),rows=[];
 const hunts=huntMessages(),focused=huntMessages({includeArchived:true}).find(m=>m.uuid===app.hunt.focused);if(focused&&!hunts.some(m=>m.uuid===focused.uuid))hunts.unshift(focused);
 for(const message of hunts){const t=huntData(message),ids=huntJobIds(t),related=allJobs.filter(j=>ids.has(j.id)||t.transfer?.messageUuid&&j.harvestMessage===t.transfer.messageUuid);for(const j of related)linked.add(j.id);if(t.transfer?.messageUuid){const legacy=[...game.messages].find(m=>m.uuid===t.transfer.messageUuid),task=taskData(legacy);if(task&&!related.some(j=>j.harvestMessage===legacy.uuid)){children.add(legacy.uuid);related.push({id:task.id,actorUuid:task.actorUuid,actorName:task.actorName,sourceName:'Разделка найденной добычи',rows:[],resources:[],options:[],status:task.status==='complete'&&!task.deferDelivery?'delivered':'review',prepared:true,dispatched:true,harvestMessage:legacy.uuid});}}rows.push({at:t.createdAt??message.timestamp??0,html:workflowCardHTML(app,{message,jobs:related})});}
 for(const job of jobs)if(!linked.has(job.id))rows.push({at:job.createdAt,html:workflowCardHTML(app,{jobs:[job]})});
 const tasks=taskMessages(),focusedTask=taskMessages({includeArchived:true}).find(m=>m.uuid===app.focusedTask);if(focusedTask&&!tasks.some(m=>m.uuid===focusedTask.uuid))tasks.unshift(focusedTask);
 for(const m of tasks)if(!children.has(m.uuid))rows.push({at:m.timestamp??0,html:app.requestsHTML({messages:[m],cardsOnly:true})});
 const embedded=new Set(allJobs.flatMap(gatherActivityOperations));for(const m of hunts)embedded.add(`${huntData(m).id}_hunt`);for(const m of tasks)for(const e of taskData(m).entries)embedded.add(`${taskData(m).id}_${e.id}`);
 for(const a of activityRows().filter(r=>!r.feedArchived&&!embedded.has(r.operationId)))rows.push({at:a.createdAt,html:`<article class="dc-record dc-activity-record"><header><h3>${esc(a.type==='storage'?'Засолка':a.title)}</h3>${activityDurationHTML(app,{actorUuid:a.actorUuid,operationIds:[a.operationId],minutes:a.minutes})}</header><strong>${esc(a.actorName)}</strong><p>${esc(a.detail)}</p></article>`});
 rows.sort((a,b)=>b.at-a.at);
 return `<div class="dc-requests-panel"><div class="dc-feed-tools">${clearControls(app,'requests','clearRequests','Очистить записи')}</div>${rows.map(r=>r.html).join('')||'<p class="dc-empty">Записей пока нет.</p>'}</div>`;
}
