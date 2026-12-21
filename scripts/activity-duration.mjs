import {esc,taskDuration} from './rules.mjs';
import {activityRows} from './activity-journal.mjs';
// Durations reference persisted journal records, never a new source of time.
export function activityDurationHTML(app,{actorUuid,operationIds=[],minutes=null,estimated=false}={}){
 const ids=new Set(operationIds),rows=activityRows().filter(r=>r.actorUuid===actorUuid&&ids.has(r.operationId)),pending=rows.filter(r=>r.status==='pending'),uncertain=rows.some(r=>['applying','uncertain'].includes(r.status));
 const complete=rows.length>0&&rows.every(r=>r.status==='applied'),recorded=rows.reduce((n,r)=>n+(Number(r.minutes)||0),0),displayed=rows.length&&!estimated?recorded:minutes,label=displayed==null?'—':taskDuration(displayed),enabled=game.user.isGM&&pending.length>0&&!uncertain&&!estimated;
 const title=uncertain?'Проверьте часы мира и подтвердите учёт в журнале':complete?'Время уже учтено':enabled?'Продвинуть часы мира на длительность действия один раз':estimated?'Ожидается завершение действия':'Время учитывает мастер';
 return `<button type="button" class="dc-activity-time ${complete?'is-applied':''}" data-cook="activityTimeGroup" data-activity-ids="${esc(JSON.stringify(pending.map(r=>r.id)))}" title="${esc(title)}" aria-label="${esc(title+': '+label)}" ${!enabled||app.busy?'disabled':''}><i class="fa-solid ${complete?'fa-check':'fa-clock'}" aria-hidden="true"></i> ${esc(label)}</button>`;
}
