import {ID} from './rules.mjs';
import {renderAlchemyPicker} from './alchemy-layout.mjs';
import {request} from './service.mjs';
import {alchemy,knowledgeOf,materialStage} from './alchemy-data.mjs';
import {alchemyState,alchemySelection,splitStock,catalogFilters,pickResearch,researchSelection,alchemyPickerRows} from './alchemy-ui.mjs';
import {validAlchemyFilter} from './alchemy-roles.mjs';
import {pooledIngredientStock as ingredientStock,supportingStock,stockMatches} from './alchemy-inventory.mjs';
import {compatibleRecipes,numberOf,alchemyRollBonus} from './alchemy-engine.mjs';
import {postProof} from './visibility.mjs';
const rolling=new Set();
// Research may finish in chat or on the GM client while a slot button retains
// focus. Unlike the general background refresh, this must update that chain.
export async function refreshAlchemyResearch(app,actorUuid){
 if(!app.rendered||app.section!=='alchemy')return;
 const actor=await app.actor();if(actor?.uuid!==actorUuid)return;
 if(app.busy){app.refreshDirty=true;return;}
 if(app.alchemyRefreshPromise)return app.alchemyRefreshPromise;
 app.alchemyRefreshPromise=new Promise(resolve=>{app.alchemyRefreshTimer=setTimeout(resolve,40);}).then(async()=>{if(app.rendered&&app.section==='alchemy'&&!app.busy&&(await app.actor())?.uuid===actorUuid)await app.rerender();}).finally(()=>{app.alchemyRefreshPromise=null;});
 return app.alchemyRefreshPromise;
}
export async function rollAlchemy(jobId,{configure=true}={}){
 if(rolling.has(jobId))return;rolling.add(jobId);let claimed=false;
 try{
  for(let attempt=0;attempt<8;attempt++){
   const claim=await request('alchemyClaim',{jobId});if(claim.result)return claim.result;claimed=true;
   const actor=await fromUuid(claim.actorUuid);let uuid=claim.rollUuid,keep=claim.keepRollUuids??[];
   if(!uuid){const bonus=alchemyRollBonus(actor,claim.toolKey,claim.ability),rolls=await actor.rollToolCheck({tool:claim.toolKey,ability:claim.ability,...(bonus?{bonus:String(bonus)}:{})},{configure,options:{chooseAbility:false}},{create:false}),roll=Array.isArray(rolls)?rolls[0]:rolls;
    if(!roll){await request('alchemyRelease',{jobId});claimed=false;if(claim.directRoll){await request('alchemyCancel',{jobId});return {cancelled:true,lines:[]};}return;}
    const m=await postProof(roll,'alchemy',{speaker:ChatMessage.getSpeaker({actor}),flavor:'Алхимия · проверка инструментов',flags:{[ID]:{check:{actorUuid:actor.uuid,requestId:jobId,purpose:'alchemyCheck',tool:claim.toolKey}}}});uuid=m.uuid;
   }
   if(claim.needsDice){const at=Array.from({length:claim.needsDice},(_,n)=>n).find(n=>!keep[n]);if(at!==undefined){
    let roll;if(claim.keepFaces===20){const bonus=alchemyRollBonus(actor,claim.toolKey,claim.ability),rolls=await actor.rollToolCheck({tool:claim.toolKey,ability:claim.ability,...(bonus?{bonus:String(bonus)}:{})},{configure:false,options:{chooseAbility:false}},{create:false});roll=Array.isArray(rolls)?rolls[0]:rolls;}
    else roll=await new Roll('1d10').evaluate();
    if(!roll){await request('alchemyRelease',{jobId});claimed=false;return {pending:true,lines:['Проверка изучения сохранена. Продолжите бросок сохранности.']};}
    const m=await postProof(roll,'alchemyKeep',{speaker:ChatMessage.getSpeaker({actor}),flavor:'Алхимия · сохранность образца',flags:{[ID]:{check:{actorUuid:actor.uuid,requestId:jobId,purpose:'alchemyKeep:'+at,...(claim.keepFaces===20?{tool:claim.toolKey}:{})}}}});keep[at]=m.uuid;
   }}
   const result=await request('alchemyApply',{jobId,rollUuid:uuid,keepRollUuids:keep});claimed=false;if(!result.needsDice)return result;
  }throw Error('Опыт не завершён. Продолжите его из сохранённой карточки.');
 }finally{if(claimed)await request('alchemyRelease',{jobId}).catch(()=>{});rolling.delete(jobId);}
}
export async function alchemyChange(app,t){
 const s=alchemyState(app),actor=await app.actor();
 if(t.dataset.alchemyTestMode!==undefined){
  if(!game.user.isGM)throw Error('Переключать тестовый режим может только мастер.');if(!actor)throw Error('Выберите исполнителя.');
  s.testModeOperationId??=foundry.utils.randomID();await app.run(()=>request('alchemySetTestMode',{actorUuid:actor.uuid,enabled:!!t.checked},s.testModeOperationId));s.testModeOperationId=null;s.pendingId=null;await app.rerender();return true;
 }
 if(t.dataset.alchemySlot!==undefined){const at=Number(t.dataset.alchemySlot);s.selected[at]=t.value;
  // Keep compatible choices; clear incompatible later choices deterministically.
  for(let i=s.selected.length-1;i>=0;i--){const ids=s.selected.map(splitStock).filter(Boolean).map(x=>x.materialId);if(compatibleRecipes(alchemy,ids,{partial:true}).length)break;if(i!==at)s.selected[i]='';}
  s.selected=s.selected.slice(0,5);while(s.selected.length>2&&!s.selected.at(-1))s.selected.pop();let x=alchemySelection(app,actor);if(!x.partial.length){s.baseKey='';x=alchemySelection(app,actor);}if(s.recipeId&&!x.partial.some(r=>r.id===s.recipeId))s.recipeId='';s.pendingId=null;await app.rerender();return true;
 }
 if(t.dataset.alchemyField){s[t.dataset.alchemyField]=t.value;if(t.dataset.alchemyField==='baseKey'&&s.recipeId&&!alchemySelection(app,actor).partial.some(r=>r.id===s.recipeId))s.recipeId='';s.pendingId=null;await app.rerender();return true;}
 return false;
}
export async function alchemyContext(app,event){
 const cell=event.target.closest?.('[data-alchemy-clear]');if(!cell||app.section!=='alchemy')return false;
 event.preventDefault();event.stopPropagation();if(app.busy)return true;
 const kind=cell.dataset.alchemyClear;
 if(kind==='ingredient')await alchemyChange(app,{dataset:{alchemySlot:cell.dataset.slotIndex},value:''});
 else if(kind==='base')await alchemyChange(app,{dataset:{alchemyField:'baseKey'},value:''});
 else if(['study','primary','reagent','full'].includes(kind)){
  const actor=await app.actor(),r=researchSelection(app,actor),s=r.s;
  if(kind==='study')s.studyKey='';if(kind==='primary'){s.primaryKey='';s.reagentKey='';}if(kind==='reagent')s.reagentKey='';if(kind==='full'){s.fullKey='';s.fullMaterialId='';}
  s.transfers=s.transfers.filter(t=>kind==='study'?t.mode!=='study':kind==='primary'?false:kind==='full'?t.mode!=='research':true);s.picker=null;s.pendingId=null;await app.rerender();
 }
 return true;
}
export async function alchemyAction(app,action,data){
 if(!action.startsWith('alchemy'))return false;
 const actor=await app.actor();if(!actor)throw Error('Выберите исполнителя.');const s=alchemyState(app);
 if(action==='alchemyView'){if(data.view==='requests'&&game.user.isGM)app.reference='requests';app.alchemyView='workbench';await app.rerender();return true;}
 if(action==='alchemyClear'){s.selected=[];s.baseKey='';s.recipeId='';s.pendingId=null;await app.rerender();return true;}
 if(action==='alchemyCatalog'){const filters=catalogFilters(app);if(!validAlchemyFilter(data.view))return true;s.filters=filters.includes(data.view)?filters.filter(k=>k!==data.view):[...filters,data.view];await app.rerender();return true;}
 if(action==='alchemyResetCatalog'){
  if(!game.user.isGM)throw Error('Сбросить знания может только мастер.');s.resetOperationId??=foundry.utils.randomID();
  await app.run(()=>request('alchemyResetKnowledge',{actorUuid:actor.uuid,all:!!app.clearAll?.alchemyCatalog,filters:catalogFilters(app),query:app.alchemyQuery??''},s.resetOperationId));
  s.resetOperationId=null;if(app.clearAll)app.clearAll.alchemyCatalog=false;await app.rerender();return true;
 }
 if(action==='alchemyPicker'){const r=researchSelection(app,actor);if(!['study','primary','full','reagent','base'].includes(data.slot)&&!/^ingredient:[0-4]$/.test(data.slot)||data.slot==='reagent'&&!r.primary)return true;s.picker=s.picker===data.slot?null:data.slot;if(!renderAlchemyPicker(app,actor,r))await app.rerender();return true;}
 if(action==='alchemyPick'){await selectAlchemyChoice(app,actor,data.slot,data.key);return true;}
 if(action==='alchemySheet'){const item=actor.items.get(data.item);if(!item)throw Error('Предмет отсутствует.');item.sheet.render(true);return true;}
 if(action==='alchemyTeach'){await app.run(()=>request('alchemyTeach',{actorUuid:actor.uuid,materialId:data.material,stage:2}));await app.rerender();return true;}
 if(action==='alchemyResume'){await app.run(()=>rollAlchemy(data.job));await app.rerender();return true;}
 if(action==='alchemyCancel'){await app.run(()=>request('alchemyCancel',{jobId:data.job,invalidated:data.invalid==='true'}));s.pendingId=null;await app.rerender();return true;}
 if(action==='alchemySplit'){s.pendingId??=foundry.utils.randomID();const result=await app.run(()=>request('alchemySplitBarrels',{actorUuid:actor.uuid,itemId:data.item},s.pendingId));if(result)s.pendingId=null;await app.rerender();return true;}
 if(action==='alchemyFill'){
  const record=knowledgeOf(actor).recipes?.[data.recipe],r=alchemy.recipes.get(data.recipe);if(!record||record.partial||!r)throw Error('Состав ещё не известен полностью.');
  const stock=ingredientStock(alchemy,actor),used=new Set();s.selected=(record.signature??[]).map(z=>{const x=stock.find(a=>a.material.id===z.materialId&&!used.has(a.item.id)&&numberOf(a.quantity)>=1&&materialStage(actor,z.materialId)===2&&stockMatches(a.item,z));if(x){used.add(x.item.id);return x.key;}return '';});
  s.baseKey='';if(r.base.required){const entry=supportingStock(alchemy,actor,'base').find(x=>x.profile.id===r.base.family_id+'.'+r.base.rarity&&numberOf(x.quantity)>=1);if(entry)s.baseKey=entry.profile.id+'::'+entry.item.id;}
  s.recipeId=r.id;app.alchemyView='workbench';s.pendingId=null;await app.rerender();return true;
 }
 if(['alchemyStudy','alchemyResearch','alchemyCreate'].includes(action)){
  let payload={actorUuid:actor.uuid,directRoll:true};
  if(action==='alchemyCreate'){const x=alchemySelection(app,actor);payload={...payload,mode:'craft',selected:x.selected,baseId:x.base?.materialId??null,baseItemId:x.base?.itemId??null,recipeId:s.recipeId||null};}
  else{const r=researchSelection(app,actor),material=splitStock(action==='alchemyStudy'?s.studyKey:s.primaryKey);if(!material)throw Error('Выберите образец.');const reagent=splitStock(s.reagentKey);payload={...payload,mode:action==='alchemyStudy'?'study':r.primary?.isProduct?'analysis':'research',...(r.primary?.isProduct&&action!=='alchemyStudy'?{productId:r.primary.profile.id,itemId:r.primary.item.id}:material),reagentId:reagent?.materialId,reagentItemId:reagent?.itemId};}
  s.pendingId??=foundry.utils.randomID();
  if(action==='alchemyStudy')s.lastStudy=null;if(action==='alchemyResearch')s.lastResearch=null;
  const result=await app.run(async()=>{const task=await request('alchemyPlan',payload,s.pendingId);if(task.result)return task.result;return rollAlchemy(task.jobId,{configure:true});});
  if(result)s.pendingId=null;await app.rerender();return true;
 }
 return false;
}

export async function selectAlchemyChoice(app,actor,slot,key){
 if(!alchemyPickerRows(app,actor,slot).some(x=>x.key===key&&x.held))throw Error('Предмет отсутствует или не подходит выбранному слоту.');
 const s=alchemyState(app);s.picker=null;
 if(slot==='base')return alchemyChange(app,{dataset:{alchemyField:'baseKey'},value:key});
 if(slot.startsWith('ingredient:'))return alchemyChange(app,{dataset:{alchemySlot:slot.split(':')[1]},value:key});
 pickResearch(app,actor,slot,key);await app.rerender();return true;
}
export function startAlchemyDrag(app,event){
 const card=event.target.closest?.('[data-alchemy-drag-actor]');if(!card||app.section!=='alchemy'||app.busy||!event.dataTransfer)return false;
 const payload={type:'DIOCraftsAlchemy',actorUuid:card.dataset.alchemyDragActor,materialId:card.dataset.alchemyMaterial??null,productId:card.dataset.alchemyProduct??null};
 const text=JSON.stringify(payload);event.dataTransfer.setData('application/json',text);event.dataTransfer.setData('text/plain',text);event.dataTransfer.effectAllowed='copy';return true;
}
export async function dropAlchemy(app,event){
 const target=event.target.closest?.('[data-alchemy-clear]');if(!target||app.section!=='alchemy')return false;
 event.preventDefault();event.stopPropagation();if(app.busy||target.disabled)return true;
 let data;try{data=JSON.parse(event.dataTransfer.getData('application/json')||event.dataTransfer.getData('text/plain'));}catch{return true;}
 if(data.type!=='DIOCraftsAlchemy')return true;
 const actor=await app.actor();if(!actor||actor.uuid!==data.actorUuid)throw Error('Выберите того же персонажа, из каталога которого перетаскивается предмет.');
 const kind=target.dataset.alchemyClear,slot=kind==='ingredient'?'ingredient:'+target.dataset.slotIndex:kind;
 const canonical=id=>alchemy.materials.get(id)?.identity?.canonicalId??id;
 const rows=alchemyPickerRows(app,actor,slot),entry=rows.find(x=>{const parts=splitStock(x.key),isProduct=parts?.materialId.startsWith('product@');return x.held&&(isProduct?parts.materialId==='product@'+data.productId:slot==='full'?canonical(x.key)===canonical(data.materialId):kind==='base'||kind==='reagent'?parts?.materialId===data.productId:canonical(parts?.materialId)===canonical(data.materialId));});
 if(!entry)throw Error('Предмет отсутствует или не подходит выбранному слоту и стадии изучения.');
 await selectAlchemyChoice(app,actor,slot,entry.key);return true;
}
