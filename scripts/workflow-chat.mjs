import {alchemyProfilePresentation} from './alchemy-presentation.mjs';
import {ID,esc,taskDuration} from './rules.mjs';
import {privateRows,savePrivateState} from './workflow-state.mjs';
import {huntData} from './hunting.mjs';
import {publicHunt} from './hunt-state.mjs';
import {taskData,publicTask} from './requests.mjs';
import {publicCheck} from './gather-checks.mjs';
import {rollAudience,rollBadge,dieIcon} from './visibility.mjs';
import {BIOMES} from './hunting-rules.mjs';
import {alchemy} from './alchemy-data.mjs';
import {creatures} from './data.mjs';
import {gatheringQuantityRoles,gatheringQuantityHTML} from './gather-quantity.mjs';
const same=(a,b)=>JSON.stringify([...new Set(a??[])].sort())===JSON.stringify([...new Set(b??[])].sort());
const messages=()=>[...game.messages??[]];
const messageOf=uuid=>uuid?messages().find(m=>m.uuid===uuid):null;
const audience=job=>rollAudience(game.users.get(job.rollerId));
// A team search owns the visible workflow. Child service records keep their
// narrower audience; only their redacted display joins the team's card.
function sharesWorkflow(job,message){
 if(same(message.whisper,audience(job)))return true;
 const hunt=huntData(message);
 return !!hunt&&job.huntUuid===message.uuid&&!!job.huntSourceKey&&
  (hunt.participants??[{rollerId:hunt.rollerId}]).some(p=>p.rollerId===job.rollerId)&&
  audience(job).every(id=>(message.whisper??[]).includes(id));
}
export async function gatherWorkflowParent(job){
 for(const uuid of [job.huntUuid,job.workflowMessage,job.workflowAnchor,job.harvestMessage]){const m=messageOf(uuid);if(m?.author?.isGM&&sharesWorkflow(job,m))return m.uuid;}
 return null;
}
export async function linkGatherWorkflow(job){
 const own=messageOf(job.harvestMessage||job.check?.messageUuid);if(!own)return;
 const previous=job.workflowMessage,parent=await gatherWorkflowParent(job),root=parent||own.uuid;
 if(job.workflowMessage!==root){job.workflowMessage=root;await savePrivateState('gatherJobs',job.id,job);}
 const m=messageOf(root);if(!m.getFlag(ID,'workflowRoot')||m.getFlag(ID,'workflowParent'))await m.update({[`flags.${ID}.workflowRoot`]:true,[`flags.${ID}.workflowParent`]:null});
 for(const uuid of [job.harvestMessage,job.check?.messageUuid]){const child=messageOf(uuid);if(child&&child.uuid!==root&&sharesWorkflow(job,m)&&(child.getFlag(ID,'workflowParent')!==root||child.getFlag(ID,'workflowChat')||child.getFlag(ID,'workflowRoot')))await child.update({[`flags.${ID}.workflowParent`]:root,[`flags.${ID}.workflowRoot`]:false,[`flags.${ID}.workflowChat`]:null});}
 await syncWorkflowChat(root);if(previous&&previous!==root)await syncWorkflowChat(previous);
}
// Clearing an unstarted assignment cancels its service records first. Retain
// a cancelled standalone card, or remove its stage from the shared search.
export async function detachGatherWorkflow(uuid){
 const m=messageOf(uuid);if(!m)return;
 if(!m.getFlag(ID,'hunt')&&!privateRows('gatherJobs').some(j=>j.workflowMessage===uuid))await m.update({[`flags.${ID}.workflowChat`]:null,[`flags.${ID}.workflowRoot`]:false,[`flags.${ID}.workflowParent`]:null});
 else await syncWorkflowChat(uuid);
}
function taskChecks(t,uuid,full){
 if(!t)return [];
 const v=full?t:publicTask(t);
 return v.entries.map(e=>{const m=alchemy.materials.get(e.work?.materialId),c=creatures.get(e.work?.cookeryId??e.creatureId),closed=!full&&(e.visibility??t.visibility)!=='open';return {id:e.id,kind:'task',messageUuid:uuid,materialId:e.work?.materialId,quantityRoles:gatheringQuantityRoles(alchemy,e.work??{pool:'hunt'}),name:m?.name??c?.ingredient??e.sourceName,img:m?alchemyProfilePresentation(alchemy,m).img:null,label:e.work?.pool==='alchemy'?'Алхимия':e.work?.pool==='shared'?'Кулинария · алхимия':'Кулинария',dc:e.dc,minutes:e.minutes,complete:!!e.result||e.status==='cancelled',total:closed?null:e.total,quantity:closed?null:e.result?.portions,rollerId:t.rollerId,disabled:e.leaseUntil>Date.now()&&!e.rollUuid,cancelled:e.status==='cancelled'};});
}
function projectJob(job,full=false){
 const t=taskData(messageOf(job.harvestMessage)),c=job.check,view=c&&(full?{entries:c.entries?.map(e=>({...e,roll:e.record})),roll:c.record}:publicCheck(job));
 const checks=taskChecks(t,job.harvestMessage,full);
 if(c)for(const e of view.entries??[{name:'Обыск',roll:view.roll,complete:Number.isFinite(c.total)}])checks.push({id:e.id,kind:'field',jobId:job.id,messageUuid:c.messageUuid,name:e.name,quantityRoles:gatheringQuantityRoles(alchemy,job.options?.find(o=>o.id===c.entries?.find(x=>x.id===e.id)?.optionId)),img:job.options?.find(o=>o.id===c.entries?.find(x=>x.id===e.id)?.optionId)?.resolvedImg,label:e.kind==='loot'?'Обыск':'Алхимия',dc:e.dc,minutes:e.minutes,complete:full?Number.isFinite(e.total):e.complete,total:e.roll?.total,quantity:e.quantity,rollerId:job.rollerId,disabled:full&&e.leaseUntil>Date.now()&&!e.rollUuid});
 const actor=[...game.actors??[],...[...game.scenes??[]].flatMap(s=>[...s.tokens??[]].map(t=>t.actor).filter(Boolean))].find(a=>a.uuid===job.actorUuid);
 for(const e of checks){const option=job.options?.find(o=>e.materialId&&o.alchemyMaterialId===e.materialId);if(option?.resolvedImg)e.img=option.resolvedImg;if(option?.resolvedName)e.name=option.resolvedName;const native=job.plan?.find(o=>o.itemData?.flags?.[ID]?.food?.requestId===`${t?.id}_${e.id}`||e.kind==='field'&&o.id===c?.entries?.find(x=>x.id===e.id)?.optionId);if(native){e.name=native.itemData?.name??native.name;e.img=native.itemData?.img??native.resolvedImg??e.img;}}
 return {id:job.id,name:job.tokenName||job.sourceName||'Источник сбора',count:job.rows?.reduce((n,r)=>n+r.count,0)||1,actorName:job.actorName,actorImg:actor?.img??t?.actorImg??'icons/svg/mystery-man.svg',actorUuid:job.actorUuid,status:job.status,checks,delivered:job.status==='delivered'?(full||checks.every(e=>e.quantity!=null)?job.plan?.map(o=>({name:o.itemData?.name??o.name,quantity:o.quantity,img:o.itemData?.img,quantityRoles:gatheringQuantityRoles(alchemy,o)}))??[]:[]):null};
}
function projection(message,full=false){
 const h=huntData(message),hunt=h?(full?h:publicHunt(h)):null;
 const sourceOrder=new Map([...(h?.result?.selection?.entries??[]).map(e=>'creature:'+e.craftId),...(h?.result?.selection?.resources??[]).map(id=>'resource:'+id)].map((key,n)=>[key,n]));
 const jobs=privateRows('gatherJobs').filter(j=>j.workflowMessage===message.uuid&&sharesWorkflow(j,message)).sort((a,b)=>(sourceOrder.get(a.huntSourceKey)??Infinity)-(sourceOrder.get(b.huntSourceKey)??Infinity)||a.createdAt-b.createdAt).map(j=>projectJob(j,full));
 return {messageUuid:message.uuid,hunt,jobs};
}
const button=(kind,attrs,disabled=false)=>`<button type="button" class="dc-flow-roll" data-flow-roll="${kind}" ${attrs} ${disabled?'disabled':''} title="Бросить Выживание; Shift+ЛКМ — настройки" aria-label="Бросить Выживание"><i class="fa-solid fa-dice-d20" aria-hidden="true"></i></button>`;
function checkControl(e,user){
 if(Number.isFinite(e.total))return `<span class="dc-flow-check-result ${Number.isFinite(e.dc)?e.total>=e.dc?'success':'failure':''}">${rollBadge({total:e.total,faces:20})}</span>`;
 if(e.complete)return `<small>${e.cancelled?'Отменено':'Результат у мастера'}</small>`;
 return user.isGM||user.id===e.rollerId?button(e.kind,`data-message="${esc(e.messageUuid)}" data-job="${esc(e.jobId||'')}" data-entry="${esc(e.id||'')}"`,e.disabled):'<small>Ожидает броска</small>';
}
function sourceCheckHTML(j,e,user,multiple){
 const issued=!!j.delivered&&e.quantity>0;
 return `<div class="dc-flow-source-check"><div class="dc-flow-source-heading"><${multiple?'strong':'h4'}>${esc(multiple?e.label||'Сбор':j.name)}</${multiple?'strong':'h4'}>${checkControl(e,user)}</div><div class="dc-flow-chat-meta">${Number.isFinite(e.dc)?`<span>Сл. ${esc(e.dc)}</span>`:''}${e.minutes?`<span><i class="fa-solid fa-clock" aria-hidden="true"></i> ${esc(taskDuration(e.minutes))}</span>`:''}<span>× ${esc(j.count??1)}</span></div><div class="dc-flow-chat-drop">${e.img?`<img src="${esc(e.img)}" alt="">`:''}<strong>${esc(e.name)}</strong><span class="dc-flow-drop-quantity">${gatheringQuantityHTML(e.quantity,e.quantityRoles)}</span>${issued?'<i class="fa-solid fa-bag-shopping" title="Передано в снаряжение" aria-label="Передано в снаряжение"></i>':''}</div></div>`;
}
export function workflowChatHTML(v,user=game.user){
 const h=v.hunt,members=h?.participants??(h?[{actorUuid:h.actorUuid,name:h.actorName,img:h.actorImg,total:h.result?.total,complete:!!h.result,rollerId:h.rollerId,leaseUntil:h.leaseUntil}]:[]);
 const search=h?`<section class="dc-flow-chat-stage" data-flow-stage="search"><header><h3>Поиск</h3><small>${esc(BIOMES[h.settings.biome]??h.settings.biome)} · Выживание</small></header><div class="dc-flow-chat-meta"><span aria-label="Сложность: ${esc(h.settings.dc)}">Сл. ${esc(h.settings.dc)}</span><span><i class="fa-solid fa-clock" aria-hidden="true"></i> ${h.result?.minutes??60} мин</span></div>${members.map(p=>`<div class="dc-flow-chat-row dc-flow-participant">${p.img?`<img src="${esc(p.img)}" alt="">`:''}<strong>${esc(p.name)}</strong>${Number.isFinite(p.total)?`<strong class="dc-flow-participant-total ${p.total>=h.settings.dc?'success':'failure'}">${esc(p.total)}</strong>`:p.complete?'<small>Результат у мастера</small>':h.status==='pending'&&(user.isGM||p.rollerId===user.id)?button('hunt',`data-message="${esc(v.messageUuid)}" data-actor="${esc(p.actorUuid)}"`,p.leaseUntil>Date.now()):'<small>—</small>'}</div>`).join('')}${h.result&&members.length>1?`<div class="dc-flow-chat-summary"><small>Средний результат</small><span>${dieIcon(20)}<strong>${Number.isFinite(h.result.total)?esc(h.result.total):'Скрыт'}</strong></span></div>`:''}</section>`:'';
 const gather=v.jobs.length?`<section class="dc-flow-chat-stage" data-flow-stage="gather"><header><h3>Сбор</h3></header>${v.jobs.map(j=>`<article class="dc-flow-chat-source" data-flow-job="${esc(j.id)}"><div class="dc-flow-chat-assignee"><img src="${esc(j.actorImg||'icons/svg/mystery-man.svg')}" alt=""><strong>${esc(j.actorName||'Выберите участника')}</strong></div>${j.checks.length>1?`<h4 class="dc-flow-multiple-source">${esc(j.name)}</h4>`:''}${j.checks.map(e=>sourceCheckHTML(j,e,user,j.checks.length>1)).join('')}${j.delivered?`<small class="dc-flow-chat-issued"><i class="fa-solid fa-check" aria-hidden="true"></i> Передано в снаряжение${j.checks.length&&j.checks.every(e=>e.quantity===0)?' · Выход: 0':''}</small>${j.checks.some(e=>e.label==='Обыск')?j.delivered.filter(o=>!j.checks.some(e=>e.name===o.name)).map(o=>`<div class="dc-flow-chat-drop"><strong>${esc(o.name)}</strong>${gatheringQuantityHTML(o.quantity,o.quantityRoles)}</div>`).join(''):''}`:''}</article>`).join('')}</section>`:'';
 return `<section class="dio-crafts-chat dc-workflow-chat">${search}${gather}</section>`;
}
export async function syncWorkflowChat(uuid){
 const m=messageOf(uuid);if(!m?.author?.isGM||m.getFlag(ID,'workflowParent'))return;
 if(!m.getFlag(ID,'hunt')&&!m.getFlag(ID,'workflowRoot'))return;
 const v=projection(m),content=workflowChatHTML(v);if(m.content===content&&JSON.stringify(m.getFlag(ID,'workflowChat'))===JSON.stringify(v))return;await m.update({content,[`flags.${ID}.workflowChat`]:v,[`flags.${ID}.workflowRoot`]:true});
}
export async function syncGatherWorkflow(job){if(job.workflowMessage)await syncWorkflowChat(job.workflowMessage);}
export async function syncTaskWorkflow(uuid){const job=privateRows('gatherJobs').find(j=>j.harvestMessage===uuid);if(job)await syncGatherWorkflow(job);}
export function workflowChatView(message,user=game.user){
 const v=message.getFlag?.(ID,'workflowChat');if(!v&&!message.getFlag?.(ID,'workflowRoot'))return null;
 return user.isGM?projection(message,true):v;
}
export function renderWorkflowChat(message,html,{onRefresh=()=>{}}={}){
 const root=html?.querySelector?html:html?.[0];if(!root)return;
 const element=root.closest?.('.chat-message')??root;
 if(message.getFlag?.(ID,'workflowParent')){element.hidden=true;element.style.display='none';return;}
 const v=workflowChatView(message);if(!v)return;
 element.hidden=false;element.style.display='';element.classList.add('dc-cookery-message');
 const existing=root.querySelector('.dio-crafts-chat');if(existing)existing.outerHTML=workflowChatHTML(v);
 if(root.dataset.dcWorkflowListeners)return;root.dataset.dcWorkflowListeners='true';
 root.addEventListener('click',event=>{const b=event.target.closest('[data-flow-roll]');if(!b||b.disabled)return;event.preventDefault();event.stopPropagation();b.disabled=true;
  (async()=>{const {rollHunting,rollHarvest,rollGather}=await import('./rolls.mjs'),options={configure:event.shiftKey,onRefresh};
   if(b.dataset.flowRoll==='hunt')await rollHunting(b.dataset.message,{...options,actorUuid:b.dataset.actor});
   else if(b.dataset.flowRoll==='task')await rollHarvest(b.dataset.message,b.dataset.entry,options);
   else await rollGather(b.dataset.job,b.dataset.message,{...options,entryId:b.dataset.entry||undefined});
  })().catch(e=>ui.notifications.error(e.message)).finally(()=>{b.disabled=false;});
 });
}
