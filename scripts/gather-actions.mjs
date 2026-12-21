
import {gatherJobs,gatherRoller} from './gathering.mjs';
import {gatherQueue} from './gather-queue.mjs';
import {gatherSources,nextSourceState,aggregateSources,commonGatherRoller} from './gather-selection.mjs';
import {characterForPlayer,rollingPlayers} from './participants.mjs';
import {request} from './service.mjs';
import {rollGather,rollHarvest} from './rolls.mjs';
import {taskData} from './requests.mjs';
export async function restoreGatherTask(taskUuid){
 if(!game.user.isGM)return;
 const job=gatherJobs({includeArchived:true}).find(j=>j.harvestMessage===taskUuid);
 if(job?.historyArchived)await request('gatherRestore',{jobId:job.id});
}
export function selectGatherJob(app,job,{assign=true}={}){
 if(!job)return;const g=app.gather,changed=g.jobId!==job.id;g.jobId=job.id;g.operation=job.id;
 if(assign){app.actorUuid=job.actorUuid;app.actorInitialized=true;app.actorQuery=null;app.actorSearchOpen=false;app.receiverActorUuid=job.actorUuid;app.rollerId=gatherRoller(job)||app.rollerId;}
 if(!changed)return;g.selected={};g.quantities={};g.minutes=job.minutes??'';
 const seen=new Set();for(const o of job.options??[]){const key=o.originName+':'+o.pool;g.selected[o.id]=job.plan?job.plan.some(x=>x.id===o.id):!seen.has(key);seen.add(key);g.quantities[o.id]=job.plan?.find(x=>x.id===o.id)?.quantity??1;}
}
export async function setGatherPool(app,key,pool,value){
 const records=gatherQueue(app),global=key==null,targets=global?records.filter(r=>!r.locked):records.filter(r=>r.key===key);
 if(!targets.length&&!global)return;
 if(global){value=nextSourceState(aggregateSources(targets,app.gather.sources)[pool]);app.gather.sources[pool]=value;}
 for(const r of targets){
  if(r.locked)throw Error('Проверка источника уже начата.');const sources={...r.sources,[pool]:value};
  if(r.jobId)await request('gatherConfigure',{jobId:r.jobId,sources});
  else if(r.row){r.row.sources=sources;r.row.operation=null;}
  else {app.gather.resourceSources??={};app.gather.resourceSources[r.resource]=sources;}
 }
}
export async function setGatherCount(app,key,count){
 const r=gatherQueue(app).find(r=>r.key===key);if(!r)return;
 count=Math.max(1,Math.min(50,Math.floor(Number(count)||1)));
 if(r.jobId)await request('gatherConfigure',{jobId:r.jobId,count});else if(r.row){r.row.count=count;r.row.operation=null;}
}
export async function setGatherRoller(app,key,rollerId){
 const user=game.users.get(rollerId);if(!game.user.isGM||!user||!user.isGM&&!rollingPlayers().some(u=>u.id===user.id))throw Error('Выберите игрока с персонажем или мастера.');
 const records=gatherQueue(app),targets=key==null?records:records.filter(r=>r.key===key);
 if(key!=null&&!targets.length)throw Error('Источник больше не находится в очереди.');
 const changes=targets.map(r=>{const actorUuid=user.isGM?r.actorUuid:characterForPlayer(user)?.uuid;if(!actorUuid)throw Error('У игрока нет доступного персонажа.');return {r,actorUuid,rollerId:user.id};});
 // Preflight all rows before a global selection, including already-started work.
 if(changes.some(({r,actorUuid})=>r.locked&&(r.rollerId!==user.id||r.actorUuid!==actorUuid)))throw Error('Проверка одного из источников уже начата; бросающий зафиксирован.');
 for(const {r,actorUuid,rollerId} of changes){
  if(r.jobId){if(r.rollerId!==rollerId||r.actorUuid!==actorUuid)await request('gatherAssign',{jobId:r.jobId,actorUuid,rollerId});}
  else if(r.row){r.row.actorUuid=actorUuid;r.row.rollerId=rollerId;}
  else {app.gather.resourceAssignments??={};app.gather.resourceAssignments[r.resource]={actorUuid,rollerId};}
  if(r.jobId===app.gather.jobId){app.actorUuid=actorUuid;app.actorInitialized=true;app.actorQuery=null;app.actorSearchOpen=false;app.receiverActorUuid=actorUuid;}
 }
 if(!targets.length&&key==null&&!user.isGM){app.actorUuid=characterForPlayer(user).uuid;app.actorInitialized=true;app.actorQuery=null;app.actorSearchOpen=false;app.receiverActorUuid=app.actorUuid;}
 if(key==null)app.gather.defaultRollerId=user.id;
 app.rollerId=commonGatherRoller(gatherQueue(app),user.id);
}
export async function removeGatherSource(app,key){
 const r=gatherQueue(app).find(r=>r.key===key);if(!r)return;
 if(r.jobId)await request('gatherDismiss',{jobId:r.jobId});
 else if(r.row)app.gather.rows=app.gather.rows.filter(x=>x!==r.row);
 else app.gather.resources=app.gather.resources.filter(id=>id!==r.resource);
 if(app.gather.jobId===r.jobId){app.gather.jobId=null;app.gather.operation=null;}
}
export async function prepareGatherSource(app,key,{dispatch=false,own=false}={}){
 const r=gatherQueue(app).find(r=>r.key===key);if(!r)return;
 if(!Object.values(r.sources).some(Boolean))return;
 if(r.job?.needsProfile){selectGatherJob(app,r.job);throw Error('Выберите подходящий профиль в бестиарии слева.');}
 const actor=r.actorUuid?await fromUuid(r.actorUuid):null;if(!actor)throw Error('Выберите исполнителя сбора.');
 const issued=r.job?.dispatched||r.job?.harvestMessage||r.job?.check?.messageUuid;
 const {actorRoller}=await import('./actor-selection.mjs');
 const rollerId=own&&!issued?game.user.id:r.locked?r.rollerId:actorRoller(actor).id;
 if(r.jobId&&!r.locked&&r.rollerId!==rollerId)await request('gatherAssign',{jobId:r.jobId,actorUuid:actor.uuid,rollerId});
 const rows=r.job?r.job.rows:r.row?[{...r.row,sources:gatherSources(r.sources)}]:[],resources=r.job?r.job.resources:r.resource?[r.resource]:[];
 let id=r.jobId;if(!id){if(r.row)id=r.row.operation??=foundry.utils.randomID();else{app.gather.resourceOperations??={};id=app.gather.resourceOperations[r.resource]??=foundry.utils.randomID();}}
 const payload={actorUuid:actor.uuid,rollerId,rows:foundry.utils.deepClone(rows),resources:[...resources],sources:{...r.sources},dispatch,manualCollect:true};
 if(!r.jobId&&app.gather.sourceHunt){payload.huntUuid=app.gather.sourceHunt;payload.huntSourceKey=r.resource?'resource:'+r.resource:'creature:'+r.row.id;}
 const result=await request('gatherPrepare',payload,id),job=gatherJobs().find(j=>j.id===result.jobId);
 if(r.row)app.gather.rows=app.gather.rows.filter(x=>x!==r.row);
 if(r.resource)app.gather.resources=app.gather.resources.filter(x=>x!==r.resource);
 // The visible assignee follows the focused source, never the first actor.
 selectGatherJob(app,job);
 if(own){
  if(result.harvestMessage){const t=taskData(await fromUuid(result.harvestMessage));for(const e of t?.entries??[])if(!e.result&&e.status!=='cancelled')await rollHarvest(result.harvestMessage,e.id,{onRefresh:()=>app.refreshRequests?.()});}
  if(result.checkMessage)for(const e of job.check?.entries??[{}])if(!Number.isFinite(e.total))await rollGather(job.id,result.checkMessage,{entryId:e.id,onRefresh:()=>app.refreshRequests?.()});
 }
 return result;
}

export async function setGatherActor(app,key,actorUuid){
 const actor=actorUuid?await fromUuid(actorUuid):null;if(!game.user.isGM||actorUuid&&(!actor?.isOwner||!['character','npc'].includes(actor.type)))throw Error('Исполнитель недоступен.');
 const {actorRoller}=await import('./actor-selection.mjs'),rollerId=actor?actorRoller(actor).id:null,records=gatherQueue(app),targets=key==null?records:records.filter(r=>r.key===key);
 if(key!=null&&!targets.length)throw Error('Источник больше не находится в очереди.');
 if(targets.some(r=>r.locked&&(r.actorUuid!==actorUuid||r.rollerId!==rollerId)))throw Error('Проверка одного из источников уже начата; исполнитель зафиксирован.');
 for(const r of targets){
  if(r.jobId){if(r.actorUuid!==actorUuid||r.rollerId!==rollerId)await request(actorUuid?'gatherAssign':'gatherUnassign',{jobId:r.jobId,actorUuid,rollerId});}
  else if(r.row){r.row.actorUuid=actorUuid;r.row.rollerId=rollerId;}
  else {app.gather.resourceAssignments??={};app.gather.resourceAssignments[r.resource]={actorUuid,rollerId};}
 }
 if(key==null){app.gather.actorMixed=false;app.actorUuid=actorUuid;app.actorInitialized=true;app.actorQuery=null;app.rollerId=rollerId;app.gather.defaultRollerId=rollerId;}
}
