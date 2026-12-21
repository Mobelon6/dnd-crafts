import {renderWorkflowChat} from './workflow-chat.mjs';
import {invalidateAlchemyPresentation} from './alchemy-presentation.mjs';
import {renderInventoryBadges} from './inventory-badges.mjs';
import {migrateLegacy} from './legacy-migration.mjs';
import {registerCraftsSettings} from './settings.mjs';
import {registerAlchemySettings} from './alchemy-settings.mjs';
import {rollAlchemy,refreshAlchemyResearch} from './alchemy-actions.mjs';
import {alchemyTaskHTML} from './alchemy-service.mjs';
import {alchemy} from './alchemy-data.mjs';
import {alchemyFlag,materialIds,barrelState,itemQuantity} from './alchemy-inventory.mjs';
import {numberOf} from './alchemy-engine.mjs';
import {promptTokenGather} from "./gather-prompt.mjs";
import {ID} from "./rules.mjs";
import {loadDatabase,flag} from "./data.mjs";
import {setupService,request,activeGM,recordDeath,recordSpoilage,refreshDescriptions,syncCorpseEligibility,normalizeInventories} from "./service.mjs";
import {openCrafts,getApp} from "./app.mjs";
import {renderHUD} from "./hud.mjs";
import {picker} from "./targeting.mjs";
import {setupTokenHUD,CRAFTS_ICON} from "./token-hud.mjs";
import {taskData,taskCard} from "./requests.mjs";
import {huntData,huntCard} from "./hunting.mjs";
import {rollHarvest,rollHunting,rollGather} from "./rolls.mjs";
import {gatherCheckCard,gatherCheckView} from './gather-checks.mjs';
import {mealOf} from "./meal-state.mjs";
import {setupMealRolls,configureMealRoll,renderMealChoice,finalizeMealMessage,activateMeal} from "./meal-rolls.mjs";
import {registerRollVisibility} from "./visibility.mjs";
import {renderRollPresentation} from "./roll-cards.mjs";

let refreshTimer;
function refresh(){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{renderHUD();getApp().refresh();},100);}
Hooks.once("init",()=>{
  game.settings.register(ID,"legacyMigration",{scope:"world",config:false,type:Number,default:0});
  game.settings.register(ID,"ledger",{scope:"world",config:false,type:Object,default:{deaths:{},harvested:{}}});
  game.settings.register(ID,"gmDrawerOpen",{scope:"client",config:false,type:Boolean,default:true});
  game.settings.register(ID,"aliases",{scope:"client",config:false,type:Object,default:{}});
  game.settings.register(ID,"logDrawerOpen",{scope:"client",config:false,type:Boolean,default:false});
  registerRollVisibility();registerCraftsSettings();registerAlchemySettings();
  game.keybindings.register(ID,"open",{name:"Открыть поиск и ремёсла",editable:[{key:"KeyK",modifiers:["Shift"]}],onDown:()=>{openCrafts().catch(e=>ui.notifications.error(e.message));return true;}});
});
Hooks.on("getSceneControlButtons",controls=>{
  if(game.system.id!=="dnd5e")return;
  const tool={name:ID,title:"DIO Crafts — Поиск и ремёсла",icon:CRAFTS_ICON,order:Math.max(0,...Object.values(controls.tokens?.tools??{}).map(t=>Number(t.order)||0))+1,button:true,visible:true,onChange:()=>openCrafts().catch(e=>ui.notifications.error(e.message))};
  if(controls.tokens?.tools)controls.tokens.tools[ID]=tool;
});
Hooks.once("ready",async()=>{
  if(game.system.id!=="dnd5e")return;
  try {
    await loadDatabase();await migrateLegacy();setupService();setupMealRolls();
    if(activeGM()?.id===game.user.id){const direct=await request('alchemySyncDirectTasks',{});if(direct.failed?.length)ui.notifications.warn('Не все незавершённые опыты синхронизированы; повторите загрузку мира.');const tests=await request('alchemySyncTestModes',{});if(tests.failed?.length)ui.notifications.warn('Не все режимы тестирования синхронизированы; повторите загрузку мира.');const icons=await request('alchemyRefreshIcons',{});if(icons.failed?.length)ui.notifications.warn('Не все изображения и описания алхимических предметов обновлены; повторите загрузку мира.');const repair=await request('alchemyRepairKnowledge',{});if(repair.failed?.length)ui.notifications.warn(`Не удалось сохранить восстановленные знания ${repair.failed.length} персонажей. Повторите загрузку мира; прежние записи не удалены.`);const starter=await request('alchemySyncStarterKnowledge',{});if(starter.failed?.length)ui.notifications.warn('Не все начальные знания алхимии сохранены; повторите открытие вкладки.');await request("taskSweep",{});await request("huntSweep",{});await request('gatherSweep',{});await request("mealSweep",{});await request("activityList",{});}
    setupTokenHUD((token,options)=>promptTokenGather(token,t=>openCrafts({token:t}),options));
    await syncCorpseEligibility();
    await refreshDescriptions().catch(e=>{console.error(ID,"Descriptions update",e);ui.notifications.warn("Не все старые описания удалось обновить. Повторите загрузку мира.");});
    await normalizeInventories();
    game.modules.get(ID).api={open:openCrafts};
    renderHUD();recordSpoilage();
  }catch(e){console.error(ID,e);ui.notifications.error(`DIO Crafts: ${e.message}`);}
});
Hooks.on(`${ID}.activitiesChanged`,()=>{const app=getApp();clearTimeout(app.activityRefreshTimer);app.activityRefreshTimer=setTimeout(()=>app.refreshActivities().catch(e=>console.warn(ID,e)),80);});
const inventoryTimers=new Map();
for(const hook of ["createItem","updateItem"])
 Hooks.on(hook,item=>{const actor=item.parent;if(activeGM()?.id!==game.user.id||!flag(item)||actor?.documentName!=="Actor")return;clearTimeout(inventoryTimers.get(actor.uuid));inventoryTimers.set(actor.uuid,setTimeout(()=>{inventoryTimers.delete(actor.uuid);request("inventorySync",{actorUuid:actor.uuid}).catch(e=>console.warn(ID,"Inventory sync",e));},120));});
for(const hook of ['renderChatMessageHTML','renderChatMessage'])Hooks.on(hook,(message,html)=>renderWorkflowChat(message,html,{onRefresh:()=>getApp().refreshRequests()}));
const taskNotices=new Set();
Hooks.on(`${ID}.gatherRequested`,()=>{
 if(!game.user.isGM)return;
 const app=getApp();if(app.busy){app.refreshRequests();return;}
 openCrafts({section:'hunt'}).then(a=>{a.gather.view='search';return a.rerender();}).catch(e=>ui.notifications.error(e.message));
});
Hooks.on("renderChatMessageHTML",renderRollPresentation);Hooks.on("renderChatMessage",renderRollPresentation);
function taskChanged(message){const hunt=huntData(message),t=taskData(message)??hunt;if(!t)return;getApp().refreshRequests();
 if(t.status==="pending"&&!game.user.isGM&&t.rollerId===game.user.id&&t.createdBy!==game.user.id&&!taskNotices.has(t.id)){taskNotices.add(t.id);ui.notifications.info(hunt?`Охота: мастер передал проверку персонажу ${t.actorName}. Нажмите к20 в карточке чата.`:`Полевая кухня: мастер передал разделку персонажу ${t.actorName}. Нажмите к20 рядом с тушей в карточке чата.`);}}
Hooks.on("createChatMessage",taskChanged);Hooks.on("updateChatMessage",taskChanged);Hooks.on("deleteChatMessage",message=>{getApp().refreshRequests();if(taskData(message)&&activeGM()?.id===game.user.id)request("taskSweep",{}).catch(e=>console.warn(ID,e));});
function taskChatListeners(message,html){if(message.getFlag?.(ID,'workflowChat')||message.getFlag?.(ID,'workflowParent'))return;const t=taskData(message);if(!t)return;const root=html?.querySelector?html:html?.[0];if(!root)return;
 const card=root.querySelector(".dc-task-card");if(card)card.outerHTML=taskCard(t);
 for(const b of root.querySelectorAll('[data-cook-task="open"]'))b.hidden=!game.user.isGM;
 for(const b of root.querySelectorAll('[data-cook-task="roll"],[data-cook-task="cancel"]')){b.hidden=!game.user.isGM&&t.rollerId!==game.user.id;if(b.dataset.cookTask==="cancel")b.textContent=game.user.isGM?"Отменить оставшиеся броски":"Отказаться от разделки";}
 if(root.dataset.dcTaskListeners)return;root.dataset.dcTaskListeners="true";
 root.addEventListener("click",event=>{const button=event.target.closest("[data-cook-task]");if(!button||button.disabled)return;event.preventDefault();event.stopPropagation();const action=button.dataset.cookTask;
  (async()=>{if(action==="open"&&game.user.isGM)await openCrafts({taskUuid:message.uuid});else if(action==="cancel"){const yes=await foundry.applications.api.DialogV2.confirm({window:{title:game.user.isGM?"Отменить разделку":"Отказаться от разделки"},content:"<p>Отменить оставшиеся броски? Уже полученные ингредиенты сохранятся.</p>",rejectClose:false});if(yes)await request("taskCancel",{messageUuid:message.uuid});}else if(action==="roll"){button.disabled=true;try{await rollHarvest(message.uuid,button.dataset.entry,{configure:event.shiftKey,onRefresh:()=>getApp().refreshRequests()});}finally{button.disabled=false;}}})().catch(e=>ui.notifications.error(e.message));});
}
Hooks.on("renderChatMessageHTML",taskChatListeners);Hooks.on("renderChatMessage",taskChatListeners);
function alchemyChatListeners(message,html){
 const t=message.getFlag?.(ID,'alchemyTask');if(!t||message.getFlag?.(ID,'rollCard'))return;const root=html?.querySelector?html:html?.[0];if(!root)return;
 const card=root.querySelector('.dc-alchemy-task');if(card)card.outerHTML=alchemyTaskHTML(t);
 for(const b of root.querySelectorAll('[data-alchemy-roll]'))b.hidden=!game.user.isGM&&t.rollerId!==game.user.id;
 if(root.dataset.dcAlchemyListeners)return;root.dataset.dcAlchemyListeners='true';
 root.addEventListener('click',event=>{const b=event.target.closest('[data-alchemy-roll]');if(!b||b.disabled)return;event.preventDefault();event.stopPropagation();b.disabled=true;rollAlchemy(b.dataset.alchemyRoll,{configure:event.shiftKey}).then(refresh).catch(e=>ui.notifications.error(e.message)).finally(()=>{b.disabled=false;});});
}
Hooks.on('renderChatMessageHTML',alchemyChatListeners);Hooks.on('renderChatMessage',alchemyChatListeners);
for(const hook of ['createChatMessage','updateChatMessage'])Hooks.on(hook,m=>{const t=m.getFlag?.(ID,'alchemyTask');if(!t)return;refresh();if(t.status==='complete'&&['study','research','analysis'].includes(t.mode))refreshAlchemyResearch(getApp(),t.actorUuid).catch(e=>console.warn(ID,e));if(t.status==='pending'&&t.rollerId===game.user.id&&hook==='createChatMessage')ui.notifications.info('Алхимия: выполните назначенную проверку в карточке чата.');});
Hooks.on('updateActor',(actor,change)=>{if(change.flags?.[ID]?.alchemyTasks||change.flags?.[ID]?.alchemyTestMode||change.flags?.[ID]?.alchemyKnowledge||change.flags?.[ID]?.receipts||Object.keys(change).some(k=>k.startsWith(`flags.${ID}.alchemyTasks`)||k.startsWith(`flags.${ID}.alchemyTestMode`)||k.startsWith(`flags.${ID}.alchemyKnowledge`)||k.startsWith(`flags.${ID}.receipts`)))refreshAlchemyResearch(getApp(),actor.uuid).catch(e=>console.warn(ID,e));});
function gatherChatListeners(message,html){if(message.getFlag?.(ID,'workflowChat')||message.getFlag?.(ID,'workflowParent'))return;
 const t=message.getFlag?.(ID,'gatherCheck');if(!t)return;const root=html?.querySelector?html:html?.[0];if(!root)return;
 const card=root.querySelector('.dc-gather-check');if(card)card.outerHTML=gatherCheckCard(gatherCheckView({...t,messageUuid:message.uuid}));
 for(const button of root.querySelectorAll('[data-cook-gather-roll]'))button.hidden=!game.user.isGM&&t.rollerId!==game.user.id;
 if(root.dataset.dcGatherListeners)return;root.dataset.dcGatherListeners='true';
 root.addEventListener('click',event=>{const b=event.target.closest('[data-cook-gather-roll]');if(!b||b.disabled)return;event.preventDefault();event.stopPropagation();b.disabled=true;
  rollGather(t.jobId,message.uuid,{entryId:b.dataset.entry||undefined,configure:event.shiftKey,onRefresh:()=>getApp().refreshRequests()}).catch(e=>ui.notifications.error(e.message)).finally(()=>{b.disabled=false;});
 });
}
Hooks.on('renderChatMessageHTML',gatherChatListeners);Hooks.on('renderChatMessage',gatherChatListeners);
for(const hook of ['createChatMessage','updateChatMessage'])Hooks.on(hook,message=>{if(message.getFlag?.(ID,'gatherCheck'))getApp().refreshRequests();});
function huntChatListeners(message,html){if(message.getFlag?.(ID,'workflowChat')||message.getFlag?.(ID,'workflowParent'))return;if(message.getFlag?.(ID,"huntDie")&&!game.user.isGM){const root=html?.querySelector?html:html?.[0];if(root)root.hidden=true;return;}const t=huntData(message);if(!t)return;const root=html?.querySelector?html:html?.[0];if(!root)return;
 const card=root.querySelector(".dc-hunt-card");if(card)card.outerHTML=huntCard(t,{gm:game.user.isGM});
 for(const b of root.querySelectorAll('[data-cook-hunt="open"]'))b.hidden=!game.user.isGM;
 for(const b of root.querySelectorAll('[data-cook-hunt="roll"],[data-cook-hunt="cancel"]')){b.hidden=!game.user.isGM&&(t.participants?b.dataset.cookHunt==="cancel"||!t.participants.some(p=>p.actorUuid===b.dataset.actor&&p.rollerId===game.user.id):t.rollerId!==game.user.id);if(b.dataset.cookHunt==="cancel")b.textContent=game.user.isGM?"Отменить охоту":"Отказаться от охоты";}
 if(root.dataset.dcHuntListeners)return;root.dataset.dcHuntListeners="true";
 root.addEventListener("click",event=>{const button=event.target.closest("[data-cook-hunt]");if(!button||button.disabled)return;event.preventDefault();event.stopPropagation();
  (async()=>{if(button.dataset.cookHunt==="open"&&game.user.isGM)await openCrafts({huntUuid:message.uuid});else if(button.dataset.cookHunt==="cancel"){const yes=await foundry.applications.api.DialogV2.confirm({window:{title:game.user.isGM?"Отменить охоту":"Отказаться от охоты"},content:"<p>Отменить поиск добычи? Время не будет потрачено.</p>",rejectClose:false});if(yes)await request("huntCancel",{messageUuid:message.uuid});}else if(button.dataset.cookHunt==="roll"){button.disabled=true;try{await rollHunting(message.uuid,{actorUuid:button.dataset.actor,configure:event.shiftKey,onRefresh:()=>getApp().refreshRequests()});}finally{button.disabled=false;}}})().catch(e=>ui.notifications.error(e.message));});}
Hooks.on("renderChatMessageHTML",huntChatListeners);Hooks.on("renderChatMessage",huntChatListeners);
Hooks.on("updateWorldTime",()=>{recordSpoilage();if(activeGM()?.id===game.user.id)request("mealSweep",{}).catch(e=>console.warn(ID,e));refresh();});
Hooks.on("dnd5e.preRoll",configureMealRoll);
Hooks.on("renderApplicationV2",renderMealChoice);
Hooks.on("renderRollConfigurationDialog",renderMealChoice);
Hooks.on("createChatMessage",message=>finalizeMealMessage(message).catch(e=>ui.notifications.warn(`Бросок сохранён. Не удалось завершить применение бонуса: ${e.message}`)));
Hooks.on("updateCombat",()=>{if(activeGM()?.id===game.user.id)request("mealSweep",{}).catch(e=>console.warn(ID,e));});
Hooks.on("deleteCombat",combat=>{if(activeGM()?.id===game.user.id)request("mealSweep",{endedCombatId:combat.id}).catch(e=>console.warn(ID,e));});
Hooks.on("updateActor",(actor,change)=>{if((Object.hasOwn(change,"system.attributes.hp.temp")||foundry.utils.hasProperty(change,"system.attributes.hp.temp"))&&activeGM()?.id===game.user.id)request("mealSweep",{}).catch(e=>console.warn(ID,e));if(Object.hasOwn(change,"system.attributes.hp.value")||foundry.utils.hasProperty(change,"system.attributes.hp.value"))recordDeath(actor);if(Object.hasOwn(change,"system.attributes.hp")||Object.hasOwn(change,"system.attributes.hp.value")||Object.hasOwn(change,"system.attributes.hp.max")||foundry.utils.hasProperty(change,"system.attributes.hp"))syncCorpseEligibility(actor).catch(e=>console.warn(ID,e));refresh();});
for(const hook of ['createJournalEntry','updateJournalEntry'])Hooks.on(hook,journal=>{if(journal.getFlag?.(ID,'huntStore')||journal.getFlag?.(ID,'workflowStore'))getApp().refreshRequests();});
Hooks.on("createToken",token=>syncCorpseEligibility(token.actor).catch(e=>console.warn(ID,e)));
Hooks.on("updateToken",(token,change)=>{if(change.actorId!==undefined||change.actorLink!==undefined||change.delta!==undefined)syncCorpseEligibility(token.actor).catch(e=>console.warn(ID,e));});
Hooks.on("createActiveEffect",effect=>{recordDeath(effect.parent);refresh();});
Hooks.on("updateActiveEffect",effect=>{recordDeath(effect.parent);refresh();});
for(const hook of ["createItem","updateItem","deleteItem","controlToken","canvasReady","updateUser","updateSetting"])
  Hooks.on(hook,refresh);
Hooks.on("canvasTearDown",()=>picker.stop(false));
Hooks.on("dnd5e.restCompleted",(actor,result,config)=>{
  if((config?.type==="long"||result?.longRest)&&actor.isOwner)
    request("rest",{actorUuid:actor.uuid}).then(refresh).catch(e=>ui.notifications.error(`DIO Crafts: ${e.message}`));
});
// Stop only this module's own food activity. No interception of normal food,
// attacks, spell workflows, or third-party effects.
Hooks.on("dnd5e.preUseActivity",activity=>{
  const item=activity.item,ability=item.getFlag?.(ID,"mealAbility");
  const af=alchemyFlag(item);
  if(af.transactionPending){ui.notifications.warn('Сначала завершите выдачу алхимического результата.');return false;}
  if(alchemy){
   const materials=materialIds(alchemy,item).map(id=>alchemy.materials.get(id));
   const useMax=Number(item.system?.uses?.max)||0,useCost=activity.consumption?.targets?.filter(t=>t.type==='itemUses'&&!t.target).reduce((n,t)=>n+(Number(t.value)||1),0)||0,needed=useMax>0&&useCost>0?useCost/useMax:1;
   if((materials.length||af.productId)&&numberOf(itemQuantity(item))+1e-9<needed){ui.notifications.warn('Осталась часть фасовки: для этого применения недостаточно целых доз.');return false;}
   const barrel=materials.find(m=>m.container_capacity_portions);
   if(barrel&&barrelState(item).spent>0){ui.notifications.warn('Часть содержимого уже извлечена. Нельзя применить эффект полной бочки повторно.');return false;}
  }
  if(ability){if(!item.actor?.isOwner){ui.notifications.warn("Нужны права владельца персонажа.");return false;}if(!mealOf(item.actor,ability)){ui.notifications.warn("Это свойство еды уже недоступно.");return false;}activateMeal(item.actor,{mealId:ability}).then(refresh).catch(e=>ui.notifications.error(e.message));return false;}
  const f=flag(item);if(!f)return;
  if(!item.actor?.isOwner){ui.notifications.warn("Нужны права владельца персонажа.");return false;}
  if(f.kind==="ingredient")openCrafts({actorUuid:item.actor.uuid,itemId:item.id}).catch(e=>ui.notifications.error(e.message));
  else openCrafts({actorUuid:item.actor.uuid,section:"kitchen"}).then(async app=>{app.tab="inventory";await app.render({force:true});await app.eat(item.actor,item.id);}).catch(e=>ui.notifications.error(e.message));
  return false;
});

Hooks.on('renderApplicationV2',renderInventoryBadges);
Hooks.on('renderActorSheet',renderInventoryBadges);

// Source metadata follows live items and pack changes; slot opens never scan packs.
for(const hook of ['createItem','updateItem','deleteItem','createCompendium','updateCompendium','deleteCompendium'])Hooks.on(hook,document=>{if(!document?.parent||document?.pack)invalidateAlchemyPresentation();});
const starterTimers=new Map();
for(const hook of ['createActor','updateActor'])Hooks.on(hook,(actor,change={})=>{
 if(activeGM()?.id!==game.user.id||hook==='updateActor'&&!change.system?.tools&&!Object.keys(change).some(k=>k.startsWith('system.tools')))return;
 clearTimeout(starterTimers.get(actor.uuid));starterTimers.set(actor.uuid,setTimeout(()=>{starterTimers.delete(actor.uuid);request('alchemyEnsureStarter',{actorUuid:actor.uuid}).catch(e=>console.warn(ID,e));},100));
});
