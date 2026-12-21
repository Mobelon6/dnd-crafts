import {clippedLabel} from './ui-labels.mjs';
import {gatheringQuantityRoles,gatheringQuantityHTML} from './gather-quantity.mjs';
import {fieldResult} from './field-gather.mjs';
import {ID,esc} from './rules.mjs';
import {creatures,itemData} from './data.mjs';
import {alchemy} from './alchemy-data.mjs';
import {alchemyProfilePresentation} from './alchemy-presentation.mjs';

import {rollBadge} from './visibility.mjs';
import {taskData} from './requests.mjs';
export const gatherTask=job=>taskData([...game.messages??[]].find(m=>m.uuid===job.harvestMessage));
export function gatherFood(job){
 const task=gatherTask(job);return (task?.entries??[]).map(e=>{
  const c=creatures.get(e.creatureId),pending=e.result?.pendingItems??[],w=e.work,m=alchemy.materials.get(w?.materialId??e.row.sharedMaterialId),view=m&&alchemyProfilePresentation(alchemy,m);
  const preview=pending[0]??(c?itemData({schema:2,kind:'ingredient',creatureId:e.creatureId,effectIds:[c.effect,...c.alternatives],origin:e.origin,readyAt:e.origin,storage:'raw',damage:e.row.damage},e.result?.portions??1):{name:view?.name??'Алхимический компонент',img:view?.img,system:{quantity:e.result?.portions??1},flags:{}});
  if(!pending.length&&view){preview.name=view.name;preview.img=view.img;}
  return {entry:e,data:preview,quantity:e.result?.portions??null,sharedMaterialId:w?.materialId??e.row.sharedMaterialId??preview.flags?.[ID]?.food?.alchemyMaterialId,sourceRowId:w?.donorId??e.row.sharedDonorId??preview.flags?.[ID]?.food?.sharedDonorId,physicalQuantity:e.result?.portions??null,delivered:!!e.result&&!task.deferDelivery};
 });
}
export function gatherReady(job){const t=gatherTask(job);return !!job.dispatched&&(!t||t.entries.every(e=>!!e.result||e.status==='cancelled'))&&(!job.check||Number.isFinite(job.check.total));}
export function gatherEdit(app,job){
 app.gather.jobEdits??={};let old=app.gather.jobEdits[job.id];if(old&&(old.choiceRevision??0)!==(job.choiceRevision??0)){delete app.gather.jobEdits[job.id];old=null;}if(old){const seen=new Set((job.options??[]).filter(o=>old.selected[o.id]).map(o=>o.originName+':'+o.pool));for(const o of job.options??[]){const key=o.originName+':'+o.pool;if(!Object.hasOwn(old.selected,o.id)){old.selected[o.id]=!seen.has(key);if(old.selected[o.id])seen.add(key);}old.quantities[o.id]??=1;}return old;}
 const seen=new Set(),selected={},quantities={};for(const o of job.options??[]){const k=o.originName+':'+o.pool,chosen=job.chosenOptionIds?.[o.originName+'|'+o.pool];selected[o.id]=job.plan?job.plan.some(x=>x.id===o.id):chosen?chosen===o.id:!seen.has(k);seen.add(k);quantities[o.id]=job.plan?.find(x=>x.id===o.id)?.quantity??1;}
 return app.gather.jobEdits[job.id]={selected,quantities,minutes:job.minutes??'',choiceRevision:job.choiceRevision??0};
}
export const gatheredBadge=(yes)=>yes?'<span class="dc-gathered-badge" title="Добыча передана в снаряжение" aria-label="Добыча передана"><span class="dc-bag-icon" aria-hidden="true"></span></span>':'';
export function gatherRollsHTML(job){
 const food=gatherFood(job),badges=food.filter(x=>x.entry.result).map(x=>rollBadge({total:x.entry.total,dc:x.entry.dc,faces:20}));
 for(const e of job.check?.entries??[job.check].filter(Boolean))if(Number.isFinite(e.total))badges.push(rollBadge({total:e.total,dc:e.dc,faces:20}));
 return badges.length?`<span class="dc-source-rolls">${badges.join('')}</span>`:'';
}
export function gatherPreviewHTML(app,job,{transfer=true}={}){
 if(!job.prepared)return '';
 const edit=gatherEdit(app,job),food=gatherFood(job),delivered=job.status==='delivered';
 const native=(job.options??[]).filter(o=>!(gatherTask(job)?.donorHarvestVersion===2&&o.bodySource)&&edit.selected[o.id]&&!food.some(f=>f.entry.status!=='cancelled'&&f.sharedMaterialId===o.alchemyMaterialId&&f.sourceRowId===o.sourceRowId));
 const lines=food.map(({entry:e,data,quantity,sharedMaterialId,physicalQuantity,delivered:already})=>`<div class="dc-gather-output"><button type="button" class="dc-item-link" data-cook="gatherFoodItem" data-job="${esc(job.id)}" data-entry="${esc(e.id)}" title="Открыть ингредиент">${data.img?`<img class="dc-found-item-image" src="${esc(data.img)}" alt="">`:''}${clippedLabel(data.name)}</button><span class="dc-output-count">${gatheringQuantityHTML(quantity,gatheringQuantityRoles(alchemy,e.work??{pool:'hunt',materialId:sharedMaterialId}))}</span>${already?gatheredBadge(true):''}${!e.result?`<small>${e.status==='cancelled'?'Отменено':'Ожидает броска'}</small>`:''}</div>`);
 for(const o of native){const m=alchemy?.materials.get(o.alchemyMaterialId),view=m&&alchemyProfilePresentation(alchemy,m);lines.push(`<div class="dc-gather-output"><button type="button" class="dc-item-link" data-cook="gatherItem" data-job="${esc(job.id)}" data-option="${esc(o.id)}" title="${esc(view?'Открыть: '+view.name:o.condition??'Открыть предмет')}">${view?`<img class="dc-found-item-image" src="${esc(view.img)}" alt="">`:''}${clippedLabel(o.resolvedName||view?.name||o.name)}</button><span class="dc-output-count">${gatheringQuantityHTML(fieldResult(job,o.id)?fieldResult(job,o.id).quantity:job.dispatched?null:edit.quantities[o.id]||1,gatheringQuantityRoles(alchemy,o))}</span>${!job.dispatched&&!job.plan&&!delivered&&job.options.filter(x=>x.originName===o.originName&&x.pool===o.pool).length>1?`<button type="button" data-cook="gatherRefreshOption" data-job="${esc(job.id)}" data-option="${esc(o.id)}" aria-label="Обновить вариант компонента" title="Обновить вариант этой находки"><i class="fa-solid fa-rotate-right"></i></button>`:''}</div>`);}
 const control=transfer?gatherTransferHTML(app,job):'';
 return `<div class="dc-source-output"><div class="dc-output-lines">${lines.join('')||'<small>Подходящие предметы пока не размечены.</small>'}</div>${control}${delivered?gatheredBadge(true):''}</div>`;
}

export function gatherTransferHTML(app,job){
 if(!job?.prepared||job.status==='delivered'||!gatherReady(job))return '';
 const edit=gatherEdit(app,job),food=gatherFood(job),collectable=food.some(x=>!x.delivered&&x.entry.status!=='cancelled')||(job.options??[]).some(o=>!o.food&&edit.selected[o.id]&&!(gatherTask(job)?.donorHarvestVersion===2&&o.bodySource));
 if(!collectable)return '';
 return `<button type="button" class="dc-gather-transfer" data-cook="gatherCollect" data-job="${esc(job.id)}" aria-label="Передать в снаряжение" title="Передать в снаряжение" ${app.busy||!job.actorUuid?'disabled':''}><span class="dc-bag-icon" aria-hidden="true"></span></button>`;
}
