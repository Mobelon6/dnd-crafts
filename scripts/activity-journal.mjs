import {ID,esc,taskDuration} from "./rules.mjs";
import {privateState,privateRows,savePrivateState,savePrivateStates} from "./workflow-state.mjs";

const minutesLabel=new Intl.NumberFormat("ru-RU",{style:"unit",unit:"minute",unitDisplay:"long"});
const titles={gather:"Сбор сырья и лута",hunt:"Охота",harvest:"Разделка",cook:"Готовка",eat:"Приём пищи",storage:"Консервация",alchemy:'Алхимия'};
const keyOf=(actor,id)=>`${encodeURIComponent(actor.uuid).replaceAll(".","%2E")}:${id}`;
function changed(){globalThis.Hooks?.callAll?.(`${ID}.activitiesChanged`);game.socket?.emit?.(`module.${ID}`,{type:"activitiesChanged"});}
export function activityRows(user=game.user){return privateRows("activities").filter(r=>!r.historyArchived&&(user.isGM||r.userId===user.id)).sort((a,b)=>b.createdAt-a.createdAt||b.id.localeCompare(a.id));}
export async function archiveActivityHistory(user,{confirmed=false,all=false,ids=null,feedOnly=false}={}){
 if(!user.isGM)throw Error("Очищать журнал может только мастер.");
 if(confirmed!==true)throw Error("Подтвердите очистку журнала.");
 const selected=Array.isArray(ids)?new Set(ids):null;
 const rows=privateRows("activities").filter(r=>!r.historyArchived&&(!feedOnly||!r.feedArchived)&&(!selected||selected.has(r.id))&&(feedOnly||all===true||r.status==="applied"));
 if(rows.length){await savePrivateStates("activities",Object.fromEntries(rows.map(r=>[r.id,{...r,...(feedOnly?{feedArchived:true}:{historyArchived:true,historyArchivedAt:game.time.worldTime})}])));changed();}
 return {lines:[],cleared:rows.length};
}
export async function recordActivity(actor,user,id,result){
 if(result.journalVersion!==1||!titles[result.type]||!(result.minutes>0)&&!result.durationUnknown)return;
 const key=keyOf(actor,id),old=privateState("activities",key);
 if(old)return old;
 const row={id:key,operationId:id,actorUuid:actor.uuid,actorName:actor.name,userId:result.activityUserId??user.id,type:result.type,title:titles[result.type],detail:result.activityLabel??"",minutes:result.minutes,durationUnknown:result.durationUnknown===true,createdAt:Date.now(),worldTime:game.time.worldTime,status:result.minutes>0?"pending":"untimed"};
 await savePrivateState("activities",key,row);changed();return row;
}
// Called through the same elected-GM serial queue as inventory operations.
// Duration is read exclusively from a persisted server-created row.
export async function applyActivityTime(user,id,{acknowledge=false}={}){
 if(!user.isGM)throw Error("Продвигать время из журнала может только мастер.");
 const old=privateState("activities",id);if(!old)throw Error("Действие отсутствует в журнале.");
 if(old.historyArchived)return {lines:[],entry:old,warning:"Эта запись журнала очищена. Часы не изменены."};
 if(old.status==="applied")return {lines:[],entry:old};
 if(acknowledge){
  if(!["applying","uncertain"].includes(old.status))throw Error("Учёт этого действия не требует подтверждения.");
  const next={...old,status:"applied",acknowledged:true,appliedAt:game.time.worldTime};await savePrivateState("activities",id,next);changed();return {lines:[],entry:next};
 }
 if(old.status!=="pending")return {lines:[],entry:old,warning:"Учёт времени не подтверждён. Проверьте часы мира; повторной перемотки не будет."};
 if(!Number.isFinite(old.minutes)||old.minutes<=0)throw Error("Неверная длительность действия.");
 const next={...old,status:"applying",timeBefore:game.time.worldTime};
 await savePrivateState("activities",id,next);changed();
 try{
  await game.time.advance(old.minutes*60);next.status="applied";next.appliedAt=game.time.worldTime;
  await savePrivateState("activities",id,next);changed();return {lines:[],entry:next};
 }catch(error){
  next.status="uncertain";try{await savePrivateState("activities",id,next);}catch{}changed();
  return {lines:[],entry:next,warning:"Продвижение времени не подтверждено. Проверьте часы мира, затем отметьте действие учтённым. Повторной перемотки по этой записи не будет."};
 }
}
export function activityJournalHTML(rows,{master=false,busy=false}={}){
 if(!rows.length)return '<p class="dc-hint">Выполненные действия появятся здесь. Время учитывает мастер.</p>';
 return rows.map(r=>`<article class="dc-activity-row"><div><strong>${esc(r.actorName)} · ${esc(r.title)}</strong>${r.detail?`<small>${esc(r.detail)}</small>`:""}${r.durationUnknown?`<small>${r.minutes>0?"Дополнительное время сбора не задано":"Время сбора не задано"}</small>`:""}${["applying","uncertain"].includes(r.status)?'<small class="dc-activity-warning">Проверьте часы мира</small>':""}</div>${r.status==="untimed"?'<span class="dc-activity-duration">—</span>':master?r.status==="pending"?`<button type="button" data-cook="activityTime" data-activity-id="${esc(r.id)}" ${busy?"disabled":""} title="Учесть ${esc(taskDuration(r.minutes))} один раз">+${esc(minutesLabel.format(r.minutes))}</button>`:r.status==="applied"?'<span class="dc-activity-done"><i class="fa-solid fa-check" aria-hidden="true"></i> Учтено</span>':`<button type="button" data-cook="activityAcknowledge" data-activity-id="${esc(r.id)}" ${busy?"disabled":""} title="Только отметить учёт; часы не изменяются">Отметить учтённым</button>`:`<span class="dc-activity-duration">${esc(taskDuration(r.minutes))}${r.status==="applied"?" · учтено":""}</span>`}</article>`).join("");
}
