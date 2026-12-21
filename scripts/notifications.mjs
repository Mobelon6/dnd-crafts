import {taskMessages,taskPending,taskData} from './requests.mjs';
import {huntMessages,huntPending,huntData} from './hunting.mjs';
import {gatherJobs} from './gathering.mjs';
export function notificationCounts(){
 if(!game.user.isGM)return {hunt:0,gather:0,tasks:0,requests:0};
 const tasks=taskMessages().filter(m=>taskPending(taskData(m))).length,hunt=huntMessages().filter(m=>huntPending(huntData(m))).length;
 const jobs=gatherJobs().filter(j=>{
  if(j.status==='delivered')return false;
  const child=[...game.messages??[]].find(m=>m.uuid===j.harvestMessage);
  const task=taskData(child);
  return !j.prepared||j.needsProfile||j.options?.length>0||!j.dispatched||!!j.check&&!Number.isFinite(j.check.total)||taskPending(task)||j.manualCollect&&task?.entries.some(e=>e.result?.pendingItems?.length);
 }).length;
 return {hunt,gather:tasks+jobs,tasks,requests:hunt+tasks+jobs};
}
export const notificationDot=(key,counts=notificationCounts())=>counts[key]?'<span class="dc-notification-dot" aria-hidden="true"></span>':'';
export function updateNotifications(root){
 const counts=notificationCounts();
 for(const tab of root?.querySelectorAll?.('[data-notification-key]')??[]){
  const key=tab.dataset.notificationKey,has=!!counts[key],old=tab.querySelector('.dc-notification-dot');
  if(has&&!old){const dot=tab.ownerDocument.createElement('span');dot.className='dc-notification-dot';dot.setAttribute('aria-hidden','true');tab.append(dot);}else if(!has)old?.remove();
  if(tab.dataset.notificationLabel)tab.setAttribute('aria-label',`${tab.dataset.notificationLabel}${has?' · есть запросы':''}`);
 }
}
