import {craftCatalog} from './data.mjs';
import {gatherJobs,gatherAssignmentLocked} from './gathering.mjs';
import {taskData} from './requests.mjs';
import {rowSources,gatherSources} from './gather-selection.mjs';
import {defaultGatherAssignment} from './gather-assignees.mjs';
import {gatherRoller} from './gathering.mjs';
export const gatherLocked=gatherAssignmentLocked;
export function gatherComplete(job){
 if(job.status==='delivered')return true;
 if(!job.prepared||job.options?.length||!job.dispatched)return false;
 const task=taskData([...game.messages??[]].find(m=>m.uuid===job.harvestMessage));
 if(job.manualCollect&&task?.entries.some(e=>e.result?.pendingItems?.length))return false;
 return (!job.harvestMessage||['complete','cancelled','declined'].includes(task?.status))&&(!job.check||Number.isFinite(job.check.total));
}
export function gatherQueue(app){
 const g=app.gather,rows=[],fallback=defaultGatherAssignment(app);
 for(const r of g.rows??[]){const c=craftCatalog.creatures.find(c=>c.id===r.id);rows.push({key:'row:'+(r.key??r.id),row:r,name:c?.name||r.id,count:r.count,actorUuid:Object.hasOwn(r,'actorUuid')?r.actorUuid:fallback.actorUuid,rollerId:Object.hasOwn(r,'rollerId')?r.rollerId:fallback.rollerId,sources:rowSources(r,g.sources),locked:false});}
 for(const id of g.resources??[]){const r=craftCatalog.resources.find(r=>r.id===id),assignment=g.resourceAssignments?.[id]??fallback;if(r)rows.push({key:'resource:'+id,resource:id,name:r.name,detail:r.location,count:1,...assignment,sources:rowSources({sources:g.resourceSources?.[id]},g.sources),locked:false});}
 for(const job of gatherJobs()){
  if(gatherComplete(job))continue;
  const first=job.rows?.[0],creature=craftCatalog.creatures.find(c=>c.id===first?.id),resource=craftCatalog.resources.find(r=>job.resources?.includes(r.id));
  rows.push({key:'job:'+job.id,jobId:job.id,job,actorUuid:job.actorUuid,rollerId:job.actorUuid?gatherRoller(job)||fallback.rollerId:null,name:job.tokenName||creature?.name||resource?.name||'Источник сбора',detail:job.actorName,count:job.rows?.reduce((n,r)=>n+r.count,0)||1,sources:gatherSources(job.sources),locked:gatherLocked(job)});
 }
 return rows;
}
