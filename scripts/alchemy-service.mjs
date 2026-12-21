import {resolveProfileItem,requireNativeItem} from './item-recognition.mjs';
import {ID,esc} from './rules.mjs';
import {alchemy,alchemySettings,knowledgeOf,materialStage,knownRecipeIds} from './alchemy-data.mjs';
import {serializeAlchemyKnowledge,needsAlchemyKnowledgeMigration,materialAliases,learnAlchemyRecipe} from './alchemy-knowledge.mjs';
import {productAnalysisTool,planProductDiscovery,learnAlchemyComponents,selectUnknownComponents} from './alchemy-discovery.mjs';
import {starterKnowledge,productResearchCompatible} from './alchemy-progression.mjs';
import {prepareAlchemyPresentation,alchemyProfilePresentation,isAlchemyPlaceholder} from './alchemy-presentation.mjs';
import {ALCHEMY_GRADES,alchemyDC,alchemyTools,allowedTool,compatibleRecipes,matchRecipe,chooseUnknown,researchCompatible,numberOf,fraction} from './alchemy-engine.mjs';
import {planAlchemyInventory,preparedAlchemyItem,stockMatches,materialIds,alchemyFlag,barrelState,portionRate,itemQuantity,availablePortions} from './alchemy-inventory.mjs';
import {addFraction,divideFraction} from './alchemy-engine.mjs';
import {privateState,privateRows,savePrivateState} from './workflow-state.mjs';
import {actorRoller} from './actor-selection.mjs';
import {rollAudience,rollVisibility,rollRecord} from './visibility.mjs';
import {publishRollCard} from './roll-cards.mjs';
import {recordActivity} from './activity-journal.mjs';
import {alchemyCatalogRows} from './alchemy-ui.mjs';

import {validAlchemyFilter} from './alchemy-roles.mjs';
import {isSharedMaterial} from './shared-ingredients.mjs';
import {automaticAlchemyDescription,alchemyDescriptionHash,alchemyDescriptionHTML,itemDescription} from './alchemy-descriptions.mjs';
import {alchemyTestEnabled,authorizedAlchemyTest,testActorKey,alchemyInputItem} from './alchemy-test-mode.mjs';
const clone=x=>foundry.utils.deepClone(x),deny=s=>{throw Error(s);};
const readPath=(o,path)=>path.split('.').reduce((v,k)=>v?.[k],o);
export function alchemyTaskHTML(t){
 const label={study:'Первичное изучение',research:'Полное исследование',analysis:'Разбор продукта',craft:'Создание'}[t.mode]??'Алхимия';
 return `<section class="dio-crafts-chat dc-alchemy-task"><h3>Алхимия · ${esc(label)}</h3><p>${esc(t.actorName)} · ${esc(t.description)}</p>${t.status==='complete'?'<p>Действие завершено.</p>':t.status==='cancelled'?'<p>Действие отменено.</p>':`<button type="button" data-alchemy-roll="${esc(t.id)}" title="Выполнить проверку" aria-label="Выполнить проверку"><i class="fa-solid fa-dice-d20" aria-hidden="true"></i></button>`}</section>`;
}
async function syncTask(job){
 if(job.directRoll){
  const actor=await fromUuid(job.actorUuid);if(!actor)deny('Исполнитель опыта не найден.');
  await syncDirectTasks(actor,job);await savePrivateState('alchemyJobs',job.id,job);return;
 }
 const t={id:job.id,mode:job.mode,actorName:job.actorName,description:job.description,actorUuid:job.actorUuid,rollerId:job.rollerId,status:job.status,phase:job.phase};
 const old=job.messageUuid?await fromUuid(job.messageUuid):[...game.messages??[]].find(m=>m.author?.isGM&&m.getFlag?.(ID,'alchemyTask')?.id===job.id);
 const data={content:alchemyTaskHTML(t),speaker:ChatMessage.getSpeaker({actor:await fromUuid(job.actorUuid)}),whisper:rollAudience(game.users.get(job.rollerId)),flags:{[ID]:{alchemyTask:t}}};
 if(old){await old.update(data);job.messageUuid=old.uuid;}else job.messageUuid=(await ChatMessage.create(data)).uuid;
 await savePrivateState('alchemyJobs',job.id,job);
}
async function syncDirectTasks(actor,current=null,jobs=privateRows('alchemyJobs')){
 const byId=new Map(jobs.filter(j=>j.actorUuid===actor.uuid&&j.directRoll).map(j=>[j.id,j]));if(current)byId.set(current.id,current);
 const tasks=[...byId.values()].filter(j=>['pending','committing'].includes(j.status)).map(j=>({id:j.id,actorUuid:j.actorUuid,mode:j.mode,rollerId:j.rollerId,status:j.status,phase:j.phase,description:j.description})).sort((a,b)=>a.id.localeCompare(b.id));
 const old=actor.getFlag?.(ID,'alchemyTasks')??actor.flags?.[ID]?.alchemyTasks??[];
 if(JSON.stringify(old)===JSON.stringify(tasks))return false;
 await actor.setFlag(ID,'alchemyTasks',tasks);return true;
}
function userMayRoll(job,user){if(!user.isGM&&user.id!==job.rollerId)deny('Проверка назначена другому игроку.');}
function firstProof(job,purpose,user){
 return [...game.messages??[]].filter(m=>{const f=m.getFlag?.(ID,'check');return (m.author?.id===job.rollerId||m.author?.isGM)&&f?.actorUuid===job.actorUuid&&f.requestId===job.id&&f.purpose===purpose&&Number.isFinite(m.rolls?.[0]?.total);}).sort((a,b)=>(a.timestamp??0)-(b.timestamp??0)||a.id.localeCompare(b.id))[0];
}
async function proof(job,purpose,uuid,user,{d10=false}={}){
 const message=firstProof(job,purpose,user)??await fromUuid(uuid),f=message?.getFlag?.(ID,'check'),r=message?.rolls?.[0];
 if(message?.documentName!=='ChatMessage'||!(message.author?.id===job.rollerId||message.author?.isGM)||f?.actorUuid!==job.actorUuid||f.requestId!==job.id||f.purpose!==purpose||!Number.isFinite(r?.total))deny('Не найден соответствующий бросок алхимии.');
 if(d10&&(!r.dice?.some(d=>d.faces===10&&(d.number??1)===1)||r.total<1||r.total>10))deny('Для сохранности нужен отдельный d10.');
 if(!d10&&f.tool!==job.toolKey)deny('Проверка выполнена другим инструментом.');
 if(!d10&&job.rulesVersion>=2&&!r.dice?.some(d=>d.faces===20))deny('Нужен отдельный d20 с бонусом инструментов.');
 return message;
}
function studyTool(actor,m,requested){const ts=alchemyTools(actor),allowed=['alchemist','poisoner',...(m.herbalism_safe?['herbalist']:[])];return allowed.filter(k=>(!requested||requested===k)&&ts[k].available).sort((a,b)=>ts[b].proficiency-ts[a].proficiency)[0];}
function describeInputs(index,selected){return selected.map(x=>index.materials.get(x.materialId)?.name??'').join(' + ');}
async function buildPlan(actor,p,id,user){
 const settings=alchemySettings(),mode=p.mode,testMode=authorizedAlchemyTest(actor);if(!['study','research','analysis','craft'].includes(mode))deny('Неизвестное действие алхимии.');
 const directRoll=p.directRoll===true,roller=directRoll?user:user.isGM?game.users.get(p.rollerId??actorRoller(actor)?.id??user.id):user;
 if(!roller||!roller.isGM&&!actor.testUserPermission(roller,'OWNER'))deny('Не найден владелец для броска.');
 let requirements,tool,rarity,recipeId,description,materialId,selected,sampleProductId,discovery;
 if(mode==='craft'){
  if(!Array.isArray(p.selected)||p.selected.length<2||p.selected.length>5||p.selected.some(x=>!x||typeof x.materialId!=='string'||typeof x.itemId!=='string'))deny('Выберите от двух до пяти разных материалов.');
  selected=p.selected.map(x=>({materialId:x.materialId,itemId:x.itemId}));
  if(selected.some(x=>materialStage(actor,x.materialId)<2))deny('Ингредиенты создания должны быть полностью исследованы.');
  const baseId=p.baseId||null,choiceMatches=(mid,slot)=>stockMatches(alchemyInputItem(alchemy,actor,selected.find(x=>x.materialId===mid)?.itemId,{test:testMode}),{requiredForm:slot.required_form,variant:slot.variant_constraints});
  const matches=compatibleRecipes(alchemy,selected.map(x=>x.materialId),{baseId,choiceMatches}).filter(r=>allowedTool(alchemy,actor,r,selected.map(x=>x.materialId),p.tool));
  const explicit=p.recipeId?matches.find(r=>r.id===p.recipeId):null;
  if(p.recipeId&&(!explicit||!knownRecipeIds(actor).includes(p.recipeId)))deny('Известный рецепт не соответствует выбранному составу.');
  const recipe=explicit??chooseUnknown(matches,knownRecipeIds(actor),settings.unknownPool);if(!recipe)deny('Нет полного совместимого рецепта с доступными инструментами.');
  recipeId=recipe.id;rarity=recipe.product_rarity;tool=allowedTool(alchemy,actor,recipe,selected.map(x=>x.materialId),p.tool);
  const assignment=matchRecipe(alchemy,recipe,selected.map(x=>x.materialId),{baseId,herbal:tool==='herbalist',choiceMatches});if(!assignment)deny('Вариант материала не подходит выбранному пути.');
  requirements=assignment.map(a=>({...a,itemId:selected.find(x=>x.materialId===a.materialId).itemId,poolCompatible:isSharedMaterial(alchemy,a.materialId)}));
  if(recipe.base.required)requirements.push({productId:baseId,itemId:p.baseItemId||undefined,quantity:recipe.base.quantity_recipe_units,isBase:true});
  description=explicit?alchemy.products.get(recipe.product_id).name:'Неизвестное сочетание: '+describeInputs(alchemy,selected);
 }else if(mode==='analysis'){
  const product=alchemy.products.get(p.productId);if(!product)deny('Продукт отсутствует.');
  if(!productResearchCompatible(alchemy,p.reagentId,product))deny('Этот реагент не подходит для разбора продукта.');
  await prepareAlchemyPresentation(alchemy,{actor,profiles:[]});
  tool=productAnalysisTool(alchemy,actor,product.id,{ability:settings.ability,requested:p.tool});
  if(!tool)deny('Нет подходящего владения и набора для изучения этого продукта.');
  discovery={pool:planProductDiscovery(alchemy,actor,product.id,{tool,ability:settings.ability,held:new Set([...actor.items].flatMap(i=>materialIds(alchemy,i)))})};
  if(!discovery.pool.length)deny('Все доступные компоненты этого продукта уже известны.');
  sampleProductId=product.id;rarity=product.rarity;description=product.name;
  requirements=[{productId:product.id,itemId:p.itemId,quantity:fraction(1),isSample:true},{productId:p.reagentId,itemId:p.reagentItemId,quantity:fraction(1),isReagent:true}];
  if(testMode)requireNativeItem(product,await resolveProfileItem(product));
 }else{
  const m=alchemy.materials.get(p.materialId);if(!m)deny('Ингредиент отсутствует.');materialId=m.id;rarity=m.rarity;description=m.name;
  const stage=materialStage(actor,m.id);if(mode==='study'&&stage>0)deny('Редкость уже определена.');if(mode==='research'&&stage!==1)deny('Сначала определите редкость; повторное полное исследование не требуется.');
  tool=studyTool(actor,m,p.tool);requirements=[{materialId:m.id,itemId:p.itemId,quantity:fraction(1),poolCompatible:isSharedMaterial(alchemy,m.id)}];
  if(mode==='research'){
   if(!researchCompatible(alchemy,p.reagentId,m))deny('Этот реагент не подходит для полного исследования.');
   requirements.push({productId:p.reagentId,itemId:p.reagentItemId,quantity:fraction(1),isReagent:true});
  }
 }
 if(!tool)deny('Нужны подходящее владение и физический набор инструментов.');
 if(testMode)for(const req of requirements){const profile=req.materialId?alchemy.materials.get(req.materialId):alchemy.products.get(req.productId);if(profile?.identity?.native&&!actor.items.get(req.itemId))requireNativeItem(profile,await resolveProfileItem(profile));}
 const outputSource=mode==='craft'?requireNativeItem(alchemy.products.get(alchemy.recipes.get(recipeId).product_id),await resolveProfileItem(alchemy.products.get(alchemy.recipes.get(recipeId).product_id))):null;
 const planned=planAlchemyInventory(alchemy,actor,requirements,{test:testMode}),tier=ALCHEMY_GRADES.indexOf(rarity),reserved=new Map();
 for(const previous of privateRows('alchemyJobs').filter(j=>j.actorUuid===actor.uuid&&['pending','committing'].includes(j.status)))for(const take of previous.reserved??[]){if(take.test)continue;const item=actor.items.get(take.itemId),m=alchemy.materials.get(take.materialId);if(!item)continue;const q=m&&!m.container_capacity_portions?divideFraction(take.quantity,portionRate(m,item)):take.quantity;reserved.set(item.id,addFraction(reserved.get(item.id)??0,q));}
 for(const take of planned.taken){if(take.test)continue;const item=actor.items.get(take.itemId),m=alchemy.materials.get(take.materialId),q=m&&!m.container_capacity_portions?divideFraction(take.quantity,portionRate(m,item)):take.quantity,capacity=m?.container_capacity_portions||m?.ordinal===173?availablePortions(m,item):itemQuantity(item),total=addFraction(reserved.get(item.id)??0,q);if(numberOf(total)>numberOf(capacity)+1e-8)deny('Этот запас уже участвует в незавершённом опыте. Завершите или отмените его до нового броска.');reserved.set(item.id,total);}
 return {id,rulesVersion:mode==='analysis'?3:2,keepDC:mode==='analysis'?alchemyDC('research',rarity):undefined,outputSource,status:'pending',phase:'check',mode,testMode,directRoll,actorUuid:actor.uuid,actorName:actor.name,createdBy:user.id,rollerId:roller.id,tool,toolKey:alchemyTools(actor,settings.ability)[tool].key,settings,dc:alchemyDC(mode,rarity,requirements.length),timeMultiplier:alchemyTools(actor,settings.ability)[tool].half?2:1,minutes:settings[mode==='study'?'studyMinutes':['research','analysis'].includes(mode)?'researchMinutes':'craftMinutes'][tier]*(alchemyTools(actor,settings.ability)[tool].half?2:1),recipeId,materialId,sampleProductId,discovery,selected,description,requirements,reserved:planned.taken,plannedItemIds:planned.taken.filter(x=>!x.test).map(x=>x.itemId),visibility:rollVisibility('alchemy'),keepVisibility:rollVisibility('alchemyKeep'),proofs:[],createdAt:Date.now()};
}
async function finishPresentation(job,actor,user){
 if(job.status==='complete')job.outputSource=null;
 const pending=[...actor.items].filter(i=>alchemyFlag(i).requestId===job.id&&alchemyFlag(i).transactionPending);
 if(pending.length)await actor.updateEmbeddedDocuments('Item',pending.map(i=>({_id:i.id,[`flags.${ID}.alchemy.transactionPending`]:false})));
 await syncTask(job);
 try{await recordActivity(actor,user,job.id,job.result);}catch(e){console.warn(ID,'Alchemy activity journal',e);}
 try{await publishRollCard({id:'alchemy:'+job.id,messageUuid:job.directRoll?null:job.messageUuid,actor,user:game.users.get(job.rollerId),title:'Алхимия',records:job.records??[],body:job.result.lines.map(s=>'<p>'+esc(s)+'</p>').join(''),closedBody:job.result.success?'Действие успешно завершено.':'Опыт завершён.'});}catch(e){console.warn(ID,'Alchemy presentation retry',e);}
 return job.result;
}
async function commitJob(job,actor,user){
 const intent=job.intent;if(!intent)deny('Нет плана фиксации результата.');
 const previous=actor.getFlag(ID,'receipts')?.[job.id];if(previous){job.result=previous;job.status='complete';await savePrivateState('alchemyJobs',job.id,job);return finishPresentation(job,actor,user);}
 // Replays set the persisted after-state; they never subtract from it again.
 for(const u of intent.updates){const item=actor.items.get(u._id);if(!item)deny('Изменился инвентарь незавершённой операции. Мастеру нужно восстановить исходный предмет.');
  const before=intent.before.find(x=>x._id===u._id);
  for(const [path,value]of Object.entries(u))if(path!=='_id'){
   const current=readPath(item,path),old=before[path];if(JSON.stringify(current)!==JSON.stringify(old)&&JSON.stringify(current)!==JSON.stringify(value))deny('Запас изменён во время незавершённой операции. Проверьте его перед восстановлением.');
  }
 }
 let made=[];
 try{
  if(intent.updates.length)await actor.updateEmbeddedDocuments('Item',intent.updates);
  const outputs=intent.outputs??(intent.output?[intent.output]:[]),outputIds=[];
  for(let n=0;n<outputs.length;n++){
   let existing=[...actor.items].find(i=>alchemyFlag(i).requestId===job.id&&(alchemyFlag(i).outputIndex??0)===n);
   if(!existing){const row=clone(outputs[n]);row.flags[ID].alchemy.outputIndex=n;const created=await actor.createEmbeddedDocuments('Item',[row]);made.push(...created);if(created.length!==1)deny('Созданы не все результаты алхимии.');existing=created[0];}outputIds.push(existing.id);
  }job.result.itemIds=[...(intent.originalItemId?[intent.originalItemId]:[]),...outputIds];
  const knowledge=clone(knowledgeOf(actor));knowledge.materials??={};knowledge.recipes??={};
  if(job.result.success){
   if(job.mode==='craft')learnAlchemyRecipe(knowledge,job.recipeId,job.requirements.filter(r=>r.materialId).map(r=>({materialId:r.materialId,slot:r.slot,requiredForm:r.requiredForm??null,variant:r.variant??null})),{choices:clone(job.selected),origin:'craft'});
   else if(job.mode==='analysis'){if(job.rulesVersion>=3)learnAlchemyComponents(alchemy,knowledge,job.discovery.revealed??[]);else learnAlchemyRecipe(knowledge,job.discovery.recipeId,job.discovery.signature,{origin:'analysis'});}
   else if(['study','research'].includes(job.mode))knowledge.materials[job.materialId]={stage:Math.max(knowledge.materials[job.materialId]?.stage??0,job.mode==='study'?1:2),at:game.time.worldTime};
   if(['research','analysis'].includes(job.mode)){const reagent=job.requirements.find(r=>r.isReagent);if(reagent)knowledge.reagents[reagent.productId]={at:game.time.worldTime,materialId:job.materialId??null};}
  }
  await actor.update({[`flags.${ID}.alchemyKnowledge`]:serializeAlchemyKnowledge(knowledge),[`flags.${ID}.receipts.${job.id}`]:job.result});
 }catch(error){
  try{const pending=[...actor.items].filter(i=>alchemyFlag(i).requestId===job.id&&alchemyFlag(i).transactionPending&&!intent.updates.some(u=>u._id===i.id));if(pending.length)await actor.deleteEmbeddedDocuments('Item',pending.map(i=>i.id));if(intent.rollback.length)await actor.updateEmbeddedDocuments('Item',intent.rollback);job.phase=job.checkRollUuid?'keep':'check';job.status='pending';job.intent=null;await savePrivateState('alchemyJobs',job.id,job);}
  catch(rollback){console.error(ID,rollback);deny('Операция прервана; мастеру нужно проверить инвентарь. Броски сохранены, не создавайте новый опыт.');}throw error;
 }
 job.status='complete';job.phase='complete';job.intent=null;await savePrivateState('alchemyJobs',job.id,job);return finishPresentation(job,actor,user);
}
async function applyJob(job,actor,user,p){
 const previous=actor.getFlag(ID,'receipts')?.[job.id];if(previous){job.result=previous;job.status='complete';return finishPresentation(job,actor,user);}
 if(job.testMode&&!authorizedAlchemyTest(actor))deny('Для продолжения этого опыта включите тестовый режим персонажа.');
 if(job.status==='committing')return commitJob(job,actor,user);
 if(job.claimedBy!==user.id||job.leaseUntil<Date.now())deny('Сначала начните назначенную проверку.');
 if(!job.checkRollUuid){const m=await proof(job,'alchemyCheck',p.rollUuid,user);job.checkRollUuid=m.uuid;job.total=Number(m.rolls[0].total);job.success=job.total>=job.dc;if(job.mode==='analysis'&&job.rulesVersion>=3){job.discovery.revealed=selectUnknownComponents(alchemy,knowledgeOf(actor),job.discovery.pool,job.total);}job.records=[{...rollRecord('alchemy',m,{dc:job.dc,mode:job.visibility,label:'Проверка инструментов'}),revealDC:job.mode!=='study'||job.success}];await savePrivateState('alchemyJobs',job.id,job);}
 const keepCount=job.mode==='craft'?(job.success?0:job.requirements.filter(r=>!r.isBase).length):1;
 if((p.keepRollUuids??[]).length>keepCount)deny('Лишние броски сохранности.');
 for(let n=0;n<keepCount;n++)if(!job.proofs[n]){
  const existing=firstProof(job,'alchemyKeep:'+n,user),uuid=p.keepRollUuids?.[n]??existing?.uuid;
  if(!uuid){job.phase='keep';await savePrivateState('alchemyJobs',job.id,job);await syncTask(job);return {needsDice:keepCount,keepRollUuids:job.proofs.map(x=>x.uuid),actorUuid:job.actorUuid,id:job.id};}
  const d10=job.mode==='craft'||!(job.rulesVersion>=2),m=await proof(job,'alchemyKeep:'+n,uuid,user,{d10});job.proofs[n]={uuid:m.uuid,total:Number(m.rolls[0].total)};job.records.push({...rollRecord('alchemyKeep',m,{dc:d10?(job.mode==='craft'?job.settings.keepFailedInputAt:job.settings.keepSampleAt):(job.keepDC??job.dc),mode:job.keepVisibility,label:'Сохранность образца '+(n+1)}),revealDC:job.mode!=='study'||job.success});await savePrivateState('alchemyJobs',job.id,job);
 }
 let spend;
 if(job.mode==='craft'){
  let n=0;spend=job.requirements.filter(r=>r.isBase?job.success||job.settings.consumeFailedBase:job.success||job.proofs[n++].total<job.settings.keepFailedInputAt);
 }else spend=job.requirements.filter(r=>r.isReagent||job.proofs[0].total<(job.rulesVersion>=2?(job.keepDC??job.dc):job.settings.keepSampleAt));
 // Revalidate the whole reserved composition even if this outcome preserves it.
 planAlchemyInventory(alchemy,actor,job.requirements,{test:job.testMode===true});
 const plan=planAlchemyInventory(alchemy,actor,spend,{test:job.testMode===true}),before=[],rollback=[];
 for(const u of plan.updates){const item=actor.items.get(u._id),b={_id:u._id},back={_id:u._id};for(const path of Object.keys(u).filter(k=>k!=='_id')){
  const value=readPath(item,path);if(value!==undefined){b[path]=clone(value);back[path]=clone(value);}else{const keys=path.split('.');back[keys.slice(0,-1).concat('-='+keys.at(-1)).join('.')]=null;}
 }before.push(b);rollback.push(back);}
 if(job.success&&job.mode==='craft'&&job.outputSource===undefined){const p=alchemy.products.get(alchemy.recipes.get(job.recipeId).product_id);job.outputSource=requireNativeItem(p,await resolveProfileItem(p));await savePrivateState('alchemyJobs',job.id,job);}
 const output=job.success&&job.mode==='craft'?preparedAlchemyItem(alchemy,job.outputSource??null,alchemy.recipes.get(job.recipeId),job.id):null;
 const name=output?.name,lines=job.mode==='craft'?[job.success?'Создано: '+name+' × '+output.system.quantity+'.':'Создание не удалось. Сохранённые по d10 материалы остаются в запасах.']:job.mode==='analysis'?[job.success?'Изучение продукта: '+alchemy.products.get(job.sampleProductId).name+'.':'Разбор продукта не удался; рецепт не открыт.']:[job.success?(job.mode==='study'?'Редкость определена: ':'Полностью исследовано: ')+alchemy.materials.get(job.materialId).name+'.':'Исследование не удалось; стадия знания не изменилась.'];
 if(job.mode==='analysis'&&job.success){
  if(job.rulesVersion>=3){lines.push('Открыто компонентов: '+job.discovery.revealed.length+'.');for(const x of job.discovery.revealed)lines.push(alchemy.materials.get(x.materialId).name+' · '+alchemy.recipes.get(x.recipeId).product_name);}
  else{const r=alchemy.recipes.get(job.discovery.recipeId);lines.push('Состав: '+job.discovery.signature.map(s=>alchemy.materials.get(s.materialId).name).join(' + ')+'.');lines.push(r.base.required?'Основа: '+alchemy.products.get(r.base.family_id+'.'+r.base.rarity).name+'.':'Основа не требуется.');}
 }
 if(['research','analysis'].includes(job.mode))lines.push('Экспериментальный реагент израсходован.');
 const samplePreserved=job.mode!=='craft'&&job.proofs[0].total>=(job.rulesVersion>=2?(job.keepDC??job.dc):job.settings.keepSampleAt);
 if(job.mode!=='craft')lines.push(samplePreserved?'Образец сохранился.':'Одна порция образца израсходована.');
 job.result={type:'alchemy',mode:job.mode,testMode:job.testMode===true,success:job.success,lines,minutes:job.minutes,journalVersion:1,activityUserId:job.createdBy,activityLabel:job.success&&name?name:job.description,materialId:job.materialId??null,productId:job.sampleProductId??null,recipeId:job.success?job.recipeId??null:null,...(job.mode==='analysis'&&job.rulesVersion>=3?{discovered:clone(job.discovery.revealed??[])}:{}),itemIds:[],operationId:job.id,completedAt:Date.now(),...(job.mode==='craft'?{}:{samplePreserved,sampleItemId:job.requirements.find(r=>r.materialId||r.isSample)?.itemId,reagentId:job.requirements.find(r=>r.isReagent)?.productId??null})};
 job.intent={updates:plan.updates,before,rollback,output};job.status='committing';await savePrivateState('alchemyJobs',job.id,job);return commitJob(job,actor,user);
}
export async function executeAlchemy(action,p,user,id,{resolveActor}){
 if(action==='alchemyEnsureStarter'||action==='alchemySyncStarterKnowledge'){
  if(action==='alchemySyncStarterKnowledge'&&!user.isGM)deny('Начальные знания синхронизирует мастер.');
  const actors=action==='alchemyEnsureStarter'?[await resolveActor(p.actorUuid,user)]:[...new Map([...game.actors??[],...[...game.scenes??[]].flatMap(s=>[...s.tokens??[]].map(t=>t.actor).filter(Boolean))].map(a=>[a.uuid,a])).values()];
  const failed=[];let updated=0;
  for(const actor of actors)try{const {knowledge,granted}=starterKnowledge(alchemy,actor);if(granted.length){await actor.setFlag(ID,'alchemyKnowledge',serializeAlchemyKnowledge(knowledge));updated++;}}catch(error){console.warn(ID,'Alchemy starter knowledge',actor.uuid,error);failed.push(actor.uuid);}
  if(action==='alchemyEnsureStarter'&&failed.length)deny('Не удалось сохранить начальные знания персонажа. Повторите открытие вкладки.');
  return {updated,failed,lines:[]};
 }
 if(action==='alchemySyncDirectTasks'){
  if(!user.isGM)deny('Синхронизировать опыты может только мастер.');
  const actors=new Map([...game.actors??[]].map(a=>[a.uuid,a]));for(const scene of game.scenes??[])for(const token of scene.tokens??[])if(token.actor)actors.set(token.actor.uuid,token.actor);
  const jobs=privateRows('alchemyJobs'),failed=[];let updated=0;
  for(const actor of actors.values())try{if(await syncDirectTasks(actor,null,jobs))updated++;}catch(error){console.warn(ID,'Alchemy direct tasks',actor.uuid,error);failed.push(actor.uuid);}
  return {updated,failed,lines:[]};
 }
 if(action==='alchemySetTestMode'){
  if(!user.isGM)deny('Включать тестовый режим может только мастер.');if(typeof p.enabled!=='boolean')deny('Укажите состояние тестового режима.');
  const actor=await resolveActor(p.actorUuid,user),key=testActorKey(actor),old=authorizedAlchemyTest(actor),mirror=alchemyTestEnabled(actor);
  if(old!==p.enabled&&privateRows('alchemyJobs').some(j=>j.actorUuid===actor.uuid&&['pending','committing'].includes(j.status)))deny('Завершите или отмените текущие опыты перед переключением тестового режима.');
  if(old===p.enabled&&mirror===p.enabled)return {enabled:old,lines:[]};
  const before=clone(actor.getFlag(ID,'alchemyTestMode')??{enabled:false});
  await actor.setFlag(ID,'alchemyTestMode',{enabled:p.enabled,operationId:id});
  try{await savePrivateState('alchemyTestModes',key,{actorUuid:actor.uuid,enabled:p.enabled,operationId:id,changedBy:user.id});}
  catch(error){await actor.setFlag(ID,'alchemyTestMode',before);throw error;}
  return {enabled:p.enabled,lines:[`Тест: ${actor.name} · ${p.enabled?'включён':'выключен'}.`]};
 }
 if(action==='alchemySyncTestModes'){
  if(!user.isGM)deny('Режимы синхронизирует только мастер.');
  const actors=new Map([...game.actors??[]].map(a=>[a.uuid,a]));for(const scene of game.scenes??[])for(const token of scene.tokens??[])if(token.actor)actors.set(token.actor.uuid,token.actor);
  const failed=[];let updated=0;for(const actor of actors.values())if(alchemyTestEnabled(actor)!==authorizedAlchemyTest(actor))try{await actor.setFlag(ID,'alchemyTestMode',{enabled:authorizedAlchemyTest(actor)});updated++;}catch(error){console.warn(ID,'Alchemy test mode sync',actor.uuid,error);failed.push(actor.uuid);}
  return {updated,failed,lines:[]};
 }
 if(action==='alchemyResetKnowledge'){
  if(!user.isGM)deny('Сбросить знания алхимии может только мастер.');
  const actor=await resolveActor(p.actorUuid,user),k=knowledgeOf(actor);
  if(k.resetOperations.includes(id))return {lines:[]};
  const filters=p.filters??[];if(!Array.isArray(filters)||filters.some(k=>!validAlchemyFilter(k)))deny('Неверные фильтры каталога.');
  const rows=p.all===true?null:alchemyCatalogRows({alchemy:{filters},alchemyQuery:String(p.query??'')},actor),materials=new Set(rows?.flatMap(r=>r.material?materialAliases(r.material.id):[])??[]),products=new Set(rows?.flatMap(r=>r.product?[r.product.identity?.canonicalId??r.product.id]:[])??[]);
  let cleared=0;
  for(const key of Object.keys(k.materials))if(p.all===true||materials.has(key)){delete k.materials[key];cleared++;}
  for(const key of Object.keys(k.recipes))if(p.all===true||products.has(alchemy.products.get(alchemy.recipes.get(key)?.product_id)?.identity?.canonicalId??alchemy.recipes.get(key)?.product_id)){delete k.recipes[key];cleared++;}
  for(const key of Object.keys(k.reagents))if(p.all===true||products.has(alchemy.products.get(key)?.identity?.canonicalId??key)){delete k.reagents[key];cleared++;}
  k.starterGrants=[];
  const starter=starterKnowledge(alchemy,actor,{knowledge:k,reconcile:true});
  k.resetOperations.push(id);await actor.setFlag(ID,'alchemyKnowledge',serializeAlchemyKnowledge(k));return {cleared,starter:starter.granted,lines:[`Сброс знаний алхимии: ${actor.name}. Стартовые рецепты и ингредиенты по текущим владениям сохранены и восстановлены${starter.granted.length?': '+starter.granted.join(', '):'; подходящих владений нет'}.`]};
 }
 if(action==='alchemyRefreshIcons'){
  if(!user.isGM)deny('Обновить значки может только мастер.');
  await prepareAlchemyPresentation(alchemy);
  const actors=new Map([...game.actors??[]].map(a=>[a.uuid,a]));for(const scene of game.scenes??[])for(const token of scene.tokens??[])if(token.actor)actors.set(token.actor.uuid,token.actor);
  let updated=0;const failed=[];
  for(const actor of actors.values()){
   const changes=[];for(const item of actor.items??[]){const f=alchemyFlag(item),m=alchemy.materials.get(f.materialId)??alchemy.products.get(f.productId);if(!m)continue;
    const view=alchemyProfilePresentation(alchemy,m),img=view.img,patch={_id:item.id};
    if(item.img!==img&&isAlchemyPlaceholder(item.img))patch.img=img;
    if(f.kind==='base'&&m.family_id&&m.identity.names.includes(item.name)&&item.name!==m.name)patch.name=m.name;
    if(automaticAlchemyDescription(alchemy,m,item)){
     const next=m.identity.native&&!m.working_parameters?view.sourceText:alchemyDescriptionHTML(view.text);
     if(next&&next!==itemDescription(item)){patch['system.description.value']=next;patch[`flags.${ID}.alchemy.descriptionHash`]=alchemyDescriptionHash(next);patch[`flags.${ID}.alchemy.descriptionVersion`]=1;}
    }
    if(Object.keys(patch).length>1)changes.push(patch);
   }
   if(changes.length)try{await actor.updateEmbeddedDocuments('Item',changes);updated+=changes.length;}catch(error){console.warn(ID,'Alchemy icons',actor.uuid,error);failed.push(actor.uuid);}
  }return {updated,failed,lines:[]};
 }
 if(action==='alchemyRepairKnowledge'){
  if(!user.isGM)deny('Восстановить знания может только мастер.');
  const actors=new Map([...game.actors??[]].map(a=>[a.uuid,a]));
  for(const scene of game.scenes??[])for(const token of scene.tokens??[])if(token.actor)actors.set(token.actor.uuid,token.actor);
  const jobs=privateRows('alchemyJobs').filter(j=>j.status==='complete'&&j.result?.success),byActor=new Map();
  for(const j of jobs){const rows=byActor.get(j.actorUuid)??[];rows.push(j);byActor.set(j.actorUuid,rows);}
  let migrated=0;const failed=[];
  for(const actor of actors.values()){
   if(!['character','npc'].includes(actor.type)||!needsAlchemyKnowledgeMigration(actor))continue;
   const k=knowledgeOf(actor),receipts=Object.values(actor.getFlag(ID,'receipts')??{}),history=byActor.get(actor.uuid)??[];
   const learned=(mode,materialId,at)=>{if(!alchemy.materials.has(materialId)||!['study','research'].includes(mode))return;const n=mode==='study'?1:2;if(n>(k.materials[materialId]?.stage??0))k.materials[materialId]={stage:n,at:at??game.time.worldTime};};
   // Schema 2 already contains authoritative stages, including explicit GM resets.
   // Upgrade it by recovering reagent successes only; do not undo those resets.
   const legacy=Number(actor.getFlag(ID,'alchemyKnowledge')?.schema??0)<2;
   const reagentLearned=(mode,id,materialId)=>{if(mode==='research'&&alchemy.products.get(id)?.research_compatibility&&!k.reagents[id])k.reagents[id]={at:game.time.worldTime,materialId};};
   for(const r of receipts)if(r?.type==='alchemy'&&r.success){if(legacy)learned(r.mode,r.materialId);reagentLearned(r.mode,r.reagentId,r.materialId);}
   for(const j of history){if(legacy)learned(j.mode,j.materialId);reagentLearned(j.mode,j.requirements?.find(r=>r.isReagent)?.productId,j.materialId);if(legacy&&j.mode==='craft'&&alchemy.recipes.has(j.recipeId)&&!k.recipes[j.recipeId])k.recipes[j.recipeId]={at:game.time.worldTime,choices:clone(j.selected??[]),signature:(j.requirements??[]).filter(r=>r.materialId).map(r=>({materialId:r.materialId,requiredForm:r.requiredForm??null,variant:r.variant??null}))};}
   if(!Object.keys(k.materials).length&&!Object.keys(k.recipes).length&&!actor.getFlag(ID,'alchemyKnowledge'))continue;
   try{await actor.setFlag(ID,'alchemyKnowledge',serializeAlchemyKnowledge(k));migrated++;}catch(error){console.warn(ID,'Alchemy knowledge migration',actor.uuid,error);failed.push(actor.uuid);}
  }
  return {migrated,failed,lines:migrated?[`Сохранённые знания алхимии восстановлены: ${migrated}.`]:[]};
 }
 if(action==='alchemySplitBarrels'){
  const actor=await resolveActor(p.actorUuid,user),previous=clone(privateState('alchemyJobs',id));
  if(previous){if(previous.actorUuid!==actor.uuid||previous.createdBy!==user.id||previous.mode!=='split')deny('Идентификатор занят другим действием.');if(previous.status==='complete')return finishPresentation(previous,actor,user);if(previous.intent)return commitJob(previous,actor,user);}
  const item=actor.items.get(p.itemId),m=item&&materialIds(alchemy,item).map(id=>alchemy.materials.get(id)).find(m=>m.container_capacity_portions===100),count=Number(item?.system.quantity);
  if(!m||!Number.isInteger(count)||count<2||count>50)deny('Выберите стопку от 2 до 50 одинаково заполненных бочек.');
  const state=barrelState(item),source=item.toObject(),flag=clone(alchemyFlag(item)),system=clone(source.system),baseFlag={...flag,kind:'material',materialId:m.id,workingRarity:m.rarity,requestId:id,transactionPending:true,quantityExact:fraction(1),quantitySnapshot:1,usesSpentSnapshot:state.spent,usesMaxSnapshot:100};
  system.quantity=1;system.uses={...(system.uses??{}),max:'100',spent:state.spent,recovery:[],autoDestroy:false};
  for(const a of Object.values(system.activities??{}))for(const t of a.consumption?.targets??[])if(t.type==='itemUses'&&!t.target)t.value='100';
  const patch={_id:item.id,'system.quantity':1,'system.uses':system.uses,[`flags.${ID}.alchemy`]:{...baseFlag,outputIndex:-1}};if(system.activities)patch['system.activities']=system.activities;
  const before={_id:item.id},rollback={_id:item.id};for(const key of Object.keys(patch).filter(k=>k!=='_id')){const v=readPath(item,key);if(v!==undefined){before[key]=clone(v);rollback[key]=clone(v);}else{const a=key.split('.');rollback[a.slice(0,-1).concat('-='+a.at(-1)).join('.')]=null;}}
  const outputs=Array.from({length:count-1},(_,n)=>{const out=clone(source);delete out._id;delete out.id;delete out._stats;out.system=clone(system);out.flags??={};out.flags[ID]??={};out.flags[ID].alchemy={...baseFlag,outputIndex:n};return out;});
  const job={id,actorUuid:actor.uuid,actorName:actor.name,createdBy:user.id,rollerId:user.id,mode:'split',description:'Разделение стопки бочек: '+item.name,status:'committing',phase:'commit',records:[],result:{type:'alchemy',mode:'split',success:true,lines:['Бочки разделены: '+count+'. Остаток каждой: '+state.remaining+' порций.'],minutes:0,journalVersion:0,itemIds:[]},intent:{updates:[patch],before:[before],rollback:[rollback],outputs,originalItemId:item.id}};
  await savePrivateState('alchemyJobs',id,job);await syncTask(job);return commitJob(job,actor,user);
 }
 if(action==='alchemyPlan'){
  const actor=await resolveActor(p.actorUuid,user),old=privateState('alchemyJobs',id);if(old){if(old.createdBy!==user.id||old.actorUuid!==actor.uuid)deny('Идентификатор опыта занят.');if(old.status==='complete')return {jobId:id,result:old.result};await syncTask(old);return {jobId:id,messageUuid:old.messageUuid,rollerId:old.rollerId};}
  const job=await buildPlan(actor,p,id,user);await savePrivateState('alchemyJobs',id,job);await syncTask(job);return {jobId:id,messageUuid:job.messageUuid,rollerId:job.rollerId};
 }
 if(action==='alchemyTeach'){
  if(!user.isGM)deny('Изменять знания вручную может только мастер.');const actor=await resolveActor(p.actorUuid,user),k=clone(knowledgeOf(actor));k.materials??={};k.recipes??={};
  if(p.materialId){if(!alchemy.materials.has(p.materialId)||![0,1,2].includes(p.stage))deny('Неверная стадия.');for(const alias of materialAliases(p.materialId))delete k.materials[alias];k.materials[p.materialId]={stage:p.stage,at:game.time.worldTime};}
  if(p.recipeId){const r=alchemy.recipes.get(p.recipeId);if(!r)deny('Рецепт не найден.');k.recipes[r.id]={at:game.time.worldTime,signature:r.ingredients.map(i=>({materialId:i.ingredient_id,requiredForm:i.required_form??null,variant:i.variant_constraints??null}))};}
  await actor.setFlag(ID,'alchemyKnowledge',serializeAlchemyKnowledge(k));return {lines:['Знания обновлены мастером.']};
 }
 const job=clone(privateState('alchemyJobs',p.jobId));if(!job)deny('Опыт не найден.');userMayRoll(job,user);const actor=await resolveActor(job.actorUuid,user);
 if(action==='alchemyCancel'){
  const rolled=[...game.messages??[]].some(m=>{const f=m.getFlag?.(ID,'check');return f?.requestId===job.id&&f.actorUuid===actor.uuid&&f.purpose==='alchemyCheck';});
  if(job.status==='committing'||job.status==='complete')deny('Начатую выдачу нужно завершить.');
  if(job.checkRollUuid||rolled){let invalid=false;try{planAlchemyInventory(alchemy,actor,job.requirements,{test:job.testMode===true});}catch{invalid=true;}if(!user.isGM||p.invalidated!==true||!invalid)deny('После броска опыт нужно завершить. Только мастер может аннулировать опыт с утраченными/испорченными входами.');}
  job.status='cancelled';job.outputSource=null;await savePrivateState('alchemyJobs',job.id,job);await syncTask(job);return {lines:['Опыт отменён без выдачи и изменения знаний.']};
 }
 if(action==='alchemyClaim'){
  if(job.status==='complete')return {result:await finishPresentation(job,actor,user)};if(job.status==='cancelled')deny('Опыт отменён.');
  if(job.status==='committing')return {result:await commitJob(job,actor,user)};
  if(job.leaseUntil>Date.now())deny('Этот опыт уже выполняется.');
  const existing=firstProof(job,'alchemyCheck',user);job.claimedBy=user.id;job.leaseUntil=Date.now()+90000;await savePrivateState('alchemyJobs',job.id,job);
  const needsDice=job.phase==='keep'?(job.mode==='craft'?(job.success?0:job.requirements.filter(r=>!r.isBase).length):1):0;
  return {actorUuid:job.actorUuid,id:job.id,directRoll:job.directRoll===true,toolKey:job.toolKey,ability:job.settings.ability,keepFaces:job.mode==='craft'||!(job.rulesVersion>=2)?10:20,rollUuid:job.checkRollUuid??existing?.uuid,needsDice,keepRollUuids:Array.from({length:needsDice},(_,n)=>job.proofs[n]?.uuid??firstProof(job,'alchemyKeep:'+n,user)?.uuid??null)};
 }
 if(action==='alchemyRelease'){if(job.claimedBy===user.id){job.leaseUntil=0;await savePrivateState('alchemyJobs',job.id,job);}return {};}
 if(action!=='alchemyApply')deny('Неизвестная операция алхимии.');
 if(job.status==='cancelled')deny('Опыт отменён.');
 const result=await applyJob(job,actor,user,p);job.leaseUntil=0;await savePrivateState('alchemyJobs',job.id,job);return result;
}
