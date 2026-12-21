import {privateState} from './workflow-state.mjs';
import {ID,esc,taskDuration} from './rules.mjs';
import {alchemy,alchemySettings} from './alchemy-data.mjs';
import {fieldCheckEntries,fieldGatherRule} from './field-gather.mjs';
import {donorTimeMultiplier} from './donor-work.mjs';
import {recordActivity} from './activity-journal.mjs';
import {rollAudience,rollVisibility,rollRecord,publicRoll,rollBadge} from './visibility.mjs';
export function gatherCheckView(t,user=game.user){
 if(!user.isGM)return t;
 const check=privateState('gatherJobs',t.jobId)?.check;if(!check)return t;
 return {...t,roll:check.record?{...check.record,mode:'open'}:null,entries:check.entries?.map(e=>({...e,roll:e.record?{...e.record,mode:'open'}:null}))};
}
export function gatherCheckCard(t){
 const rows=t.entries??[{id:null,name:t.sourceName,roll:t.roll,complete:t.status==='complete'}];
 return `<section class="dio-crafts-chat dc-gather-check"><h3>Сбор · ${esc(t.sourceName)}</h3><p>${esc(t.actorName)} · Выживание</p>${rows.map(e=>`<div class="dc-chat-entry"><div><strong>${esc(e.name)}</strong><small class="dc-stats">${Number.isFinite(e.dc)?`Сл. ${e.dc} · `:''}${e.minutes?taskDuration(e.minutes):''}${e.quantity!=null?` · × ${esc(e.quantity)}`:''}</small></div>${e.roll?rollBadge(e.roll):!e.complete&&t.status!=='cancelled'?`<button type="button" data-cook-gather-roll="${esc(t.jobId)}" data-gather-message="${esc(t.messageUuid||'')}" data-entry="${esc(e.id||'')}" title="Бросить Выживание" aria-label="Бросить Выживание"><i class="fa-solid fa-dice-d20" aria-hidden="true"></i></button>`:`<small>${t.status==='cancelled'?'Отменено':'Результат у мастера'}</small>`}</div>`).join('')}</section>`;
}
export function publicCheck(job){
 const c=job.check,open=c.visibility==='open';
 return {jobId:job.id,messageUuid:c.messageUuid,actorUuid:job.actorUuid,actorName:job.actorName,sourceName:job.tokenName||job.sourceName||'Источник сбора',rollerId:job.rollerId,status:Number.isFinite(c.total)?'complete':'pending',roll:c.record?publicRoll(c.record):null,...(c.entries?{entries:c.entries.map(e=>({id:e.id,kind:e.kind,name:e.name,dc:e.dc,minutes:e.minutes,complete:Number.isFinite(e.total),quantity:open?e.quantity:null,roll:e.record?publicRoll(e.record):null}))}:{})};
}
export async function syncGatherCheck(job){
 const message=await fromUuid(job.check?.messageUuid);if(!message)throw Error('Карточка проверки сбора не найдена.');
 const t=publicCheck(job);await message.update({content:gatherCheckCard(t),whisper:rollAudience(game.users.get(job.rollerId)),speaker:ChatMessage.getSpeaker({actor:await fromUuid(job.actorUuid)}),[`flags.${ID}.gatherCheck`]:t});
 const {syncGatherWorkflow}=await import('./workflow-chat.mjs');await syncGatherWorkflow(job);
}
export async function sendGatherCheck(job){
 if(!job.sources.loot&&!job.options.some(o=>o.pool==='alchemy'&&!o.bodySource))return;
 if(job.check?.messageUuid){if(!job.check.entries&&!Number.isFinite(job.check.total)&&!job.check.rollUuid&&!(job.check.leaseUntil>Date.now()))job.check.entries=fieldCheckEntries(job,alchemy,alchemySettings().harvestMinutes*donorTimeMultiplier(await fromUuid(job.actorUuid)));await syncGatherCheck(job);return;}
 const previous=[...game.messages??[]].find(m=>m.author?.isGM&&m.getFlag?.(ID,'gatherCheck')?.jobId===job.id&&m.getFlag(ID,'gatherCheck').status!=='cancelled');
 const actor=await fromUuid(job.actorUuid);
 job.check={checkId:`${job.id}_check_${job.dispatchRevision||0}`,visibility:rollVisibility('harvest'),entries:fieldCheckEntries(job,alchemy,alchemySettings().harvestMinutes*donorTimeMultiplier(actor))};
 if(previous){job.check.messageUuid=previous.uuid;return;}
 const {gatherWorkflowParent}=await import('./workflow-chat.mjs'),parent=await gatherWorkflowParent(job),t=publicCheck(job);
 const m=await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),whisper:rollAudience(game.users.get(job.rollerId)),content:gatherCheckCard(t),flags:{[ID]:{gatherCheck:t,...(parent?{workflowParent:parent}:{})}}});job.check.messageUuid=m.uuid;await syncGatherCheck(job);
}
export async function cancelGatherCheck(job){const message=await fromUuid(job.check?.messageUuid);if(message){const t={...publicCheck(job),status:'cancelled'};await message.update({content:gatherCheckCard(t),[`flags.${ID}.gatherCheck`]:t});}job.check=null;}
async function recordFieldTime(job,e,actor,user,checkId){
 if(e.kind==='field'&&Number.isFinite(e.total))await recordActivity(actor,user,checkId,{type:'gather',minutes:e.minutes,journalVersion:1,activityUserId:job.rollerId,activityLabel:`${e.name} · ${e.total>=e.dc?'собрано '+e.quantity:'неудачная попытка'}`});
}
export async function executeGatherCheck(action,p,user,job,{resolveActor,rollTotal,save}){
 const check=job.check;if(!check?.messageUuid||p.messageUuid!==check.messageUuid)throw Error('Эта карточка сбора уже недействительна.');
 if(!user.isGM&&user.id!==job.rollerId)throw Error('Бросок назначен другому игроку.');
 const actor=await resolveActor(job.actorUuid,user);
 if(!check.entries&&!Number.isFinite(check.total)&&!check.rollUuid&&!(check.leaseUntil>Date.now()))check.entries=fieldCheckEntries(job,alchemy,alchemySettings().harvestMinutes*donorTimeMultiplier(actor));
 const e=check.entries?(p.entryId?check.entries.find(e=>e.id===p.entryId):check.entries.find(e=>!Number.isFinite(e.total))??check.entries.at(-1)):check;
 if(!e)throw Error('Проверка этого ингредиента не найдена.');
 const checkId=check.entries?`${check.checkId}_${e.id}`:check.checkId,result=()=>({entryId:e.id,total:user.isGM||check.visibility==='open'?e.total:null,...(e.kind==='field'?{quantity:user.isGM||check.visibility==='open'?e.quantity:null}:{})});
 const saveCheck=async()=>{if(check.entries){check.leaseUntil=Math.max(0,...check.entries.map(e=>e.leaseUntil||0));if(check.entries.every(e=>Number.isFinite(e.total)))check.total=e.total;}await save(job);};
 const complete=async()=>{await recordFieldTime(job,e,actor,user,checkId);await syncGatherCheck(job);return result();};
 if(action==='gatherCheckClaim'){
  if(Number.isFinite(e.total)){await complete();return {result:result()};}
  if(e.leaseUntil>Date.now())throw Error('Проверка уже выполняется.');
  const proof=[...game.messages??[]].find(m=>{const f=m.getFlag?.(ID,'check');return m.author?.id===user.id&&f?.actorUuid===actor.uuid&&f.requestId===checkId&&f.purpose==='gather'&&Number.isFinite(m.rolls?.[0]?.total);});
  if(proof)e.rollUuid=proof.uuid;
  e.claimedBy=user.id;e.leaseUntil=Date.now()+90000;await saveCheck();
  return {actorUuid:actor.uuid,checkId,entryId:e.id,rollUuid:e.rollUuid,purpose:'gather'};
 }
 if(action==='gatherCheckRelease'){if(e.claimedBy===user.id&&!e.rollUuid){e.leaseUntil=0;await saveCheck();}return {};}
 if(action!=='gatherCheckApply')throw Error('Неизвестная проверка сбора.');
 if(Number.isFinite(e.total))return complete();
 if(e.claimedBy!==user.id||e.leaseUntil<Date.now())throw Error('Сначала начните проверку сбора.');
 const saved=e.rollUuid?await fromUuid(e.rollUuid):null,proofUser=saved?.author??user;
 const total=await rollTotal(e.rollUuid||p.rollUuid,actor,proofUser,checkId,'gather');e.rollUuid??=p.rollUuid;check.rollUuid=e.rollUuid;await saveCheck();
 if(e.kind==='field'&&e.quantity==null){
  const rule=fieldGatherRule(e.rarity,total);e.yieldFormula=rule.formula;
  if(rule.faces>1){const die=await new Roll(rule.formula,{}, {dioCraftsFieldYield:true}).evaluate();if(!Number.isInteger(die.total)||die.total<1||die.total>rule.faces)throw Error('Выход полевого сбора не соответствует формуле.');e.quantity=die.total;e.quantityRoll=die.toJSON?.()??{formula:rule.formula,total:die.total};}
  else {e.quantity=rule.success?1:0;e.quantityRoll=null;}
  await saveCheck();
 }
 e.total=total;e.record=rollRecord('harvest',await fromUuid(e.rollUuid),{label:'Сбор · Выживание',dc:e.dc??null,mode:check.visibility});e.leaseUntil=0;check.record=e.record;
 await saveCheck();return complete();
}
