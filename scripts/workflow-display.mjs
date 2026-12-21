import {fieldGatherRule} from './field-gather.mjs';
import {donorTimeMultiplier} from './donor-work.mjs';
import {esc,harvestMinutes,taskDuration} from './rules.mjs';

import {donorWorks} from './donor-work.mjs';
import {alchemy} from './alchemy-data.mjs';
import {ownedActors} from './data.mjs';
import {alchemySettings} from './alchemy-data.mjs';
import {gatherTask,gatherEdit,gatherFood} from './gather-preview.mjs';
export const displayNumber=n=>Number.isFinite(n)?new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n):'—';
export function gatheringMetrics(app,job,row=null){
 const task=job&&gatherTask(job),entries=task?.entries??[],checks=entries.map(e=>({dc:e.dc,total:e.result?e.total:null}));
 if(job?.check)checks.push(...(job.check.entries??[job.check]).map(e=>({dc:e.dc,total:e.total})));
 else if(row?.kind==='resource'){const m=alchemy.materials.get(row.spec?.options?.[0]?.alchemyMaterialId);if(m)checks.push({dc:fieldGatherRule(m.rarity).dc,total:null});}
 const actor=ownedActors().find(a=>a.uuid===(job?.actorUuid??row?.member?.actorUuid));let works=[];try{if(!entries.length&&row?.kind==='creature')works=donorWorks(alchemy,row.spec,row.sources,actor);}catch{}
 if(!checks.length)checks.push(...works.map(w=>({dc:w.dc,total:null})));
 let minutes=job?.minutes,estimated=minutes==null;
 if(minutes==null){
  const food=entries.length?entries.filter(e=>e.status!=='cancelled').reduce((n,e)=>n+(Number(e.minutes)||0),0):works.reduce((n,w)=>n+w.minutes,0)*(row?.count??1);
  const shared=job?gatherFood(job).filter(f=>f.sharedMaterialId):[];
  const native=job?(job.options??[]).filter(o=>!(task?.donorHarvestVersion===2&&o.bodySource)&&gatherEdit(app,job).selected[o.id]&&!shared.some(f=>f.sharedMaterialId===o.alchemyMaterialId&&f.sourceRowId===o.sourceRowId)).reduce((n,o)=>n+Number(gatherEdit(app,job).quantities[o.id]||1),0):new Set((row?.spec?.options??[]).filter(o=>!o.bodySource&&row.sources[o.pool]&&!(row.sources.hunt&&row.spec.sharedCulinary?.material_id===o.alchemyMaterialId)).map(o=>o.pool)).size;
  const fields=job?.check?.entries?.filter(e=>e.kind==='field');
  const fieldTime=fields?.length?fields.reduce((n,e)=>n+e.minutes,0):native*(Number(alchemySettings().harvestMinutes)||0)*(row?.kind==='resource'?donorTimeMultiplier(actor):1);
  minutes=food+fieldTime;if(!minutes)minutes=null;
 }
 return {dc:[...new Set(checks.map(c=>c.dc).filter(Number.isFinite))].map(displayNumber).join(' / ')||'—',result:checks.filter(c=>Number.isFinite(c.total)).map(c=>displayNumber(c.total)).join(' / ')||'—',minutes,time:minutes==null?'—':taskDuration(minutes),estimated};
}
export function gatheringStatsHTML(metrics){return `<div class="dc-find-check-values" title="Сложность и полученные результаты проверок; прочерк — значение ещё не определено"><span><small>Сл.</small><strong>${esc(metrics.dc)}</strong></span><b aria-hidden="true">|</b><span class="dc-find-result"><small>Результат</small><strong>${esc(metrics.result)}</strong></span></div>`;}
