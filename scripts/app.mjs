import {activityDurationHTML} from './activity-duration.mjs';
import {navigationAction,applyOperationBusy} from './ui-busy.mjs';
import {requestPanelHTML} from './request-panel.mjs';
import {positionAlchemy} from './alchemy-layout.mjs';
import {attachmentLayout} from './attachment-layout.mjs';
import {alchemyChange,alchemyContext,startAlchemyDrag,dropAlchemy} from './alchemy-actions.mjs';
import {scheduleAlchemyAnimation} from './alchemy-ui.mjs';
import {alchemy} from './alchemy-data.mjs';
import {prepareAlchemyPresentation,alchemyPresentationState,alchemyProfilePresentation} from './alchemy-presentation.mjs';
import {alchemyInputItem} from './alchemy-test-mode.mjs';
import {prepareSearchFindings,startFoundItemDrag,positionSourceActorMenus,closeSourceActorMenus} from './search-findings.mjs';
import {starterKnowledge} from './alchemy-progression.mjs';
import {actorRoller,orderedActors} from './actor-selection.mjs';
import {bindActorPickers} from './actor-picker.mjs';
import {openCraftsSettings} from './settings.mjs';
import {craftAppHTML,craftDockHTML,newGather} from "./craft-ui.mjs";
import {craftAction,invalidateGather,importGatherTargets} from "./craft-actions.mjs";
import {ingredientGroups,cookingGroup,resolveFoodId,saltQuantity,foodPortions} from "./food-stacks.mjs";
import {activityRows,activityJournalHTML} from "./activity-journal.mjs";
import {rollBadge,compactLines,statValue} from "./visibility.mjs";
import {ID,BLOCKED,METHODS,DAMAGE,esc,normalize,search,duration,expiryDuration,remaining,usable,integer,harvestMinutes,preservationMinutes,taskDuration} from "./rules.mjs";
import {loadDatabase,database,craftCatalog,creatures,effects,flag,ownedActors,defaultActor,characterLabel,cookProficiency,effectHTML,effectDetails} from "./data.mjs";
import {EFFECT_TEXT} from "./texts.mjs";
import {kitchenRulesHTML,cookingPreviewHTML,dieValue} from "./rules-ui.mjs";
import {nativeCheck,request,activeGM} from "./service.mjs";
import {taskMessages,taskData,taskPending,eligibleRollers} from "./requests.mjs";
import {TYPES,SIZES,filterCreatures,crRangeLabel,matchToken} from "./matching.mjs";
import {captureView,restoreView} from "./view-state.mjs";
import {picker} from "./targeting.mjs";
import {huntMessages,huntData,huntPending} from "./hunting.mjs";
import {newHunt,huntingHTML,huntLevel} from "./hunting-ui.mjs";
import {startHuntActorDrag} from "./hunting-links.mjs";
import {resolveCompendium} from "./compendium-resolver.mjs";
import {BIOMES} from "./hunting-rules.mjs";
import {readableEffect,knowledgeHTML} from "./knowledge.mjs";
import {rollBusy,rollHarvest,rollHunting} from "./rolls.mjs";
import {habitatLabel} from "./habitats.mjs";
import {searchActionHTML} from "./action-ui.mjs";
import {characterForPlayer} from './participants.mjs';
import {updateNotifications} from './notifications.mjs';
import {clearControls} from './clear-controls.mjs';
import {gatherJobs} from './gathering.mjs';
import {setGatherPool,setGatherCount,setGatherRoller,setGatherActor,restoreGatherTask} from './gather-actions.mjs';
import {commonGatherRoller} from './gather-selection.mjs';
import {gatherQueue} from './gather-queue.mjs';

import {clampCooking,ingredientKnowledgeHTML} from './cooking-ui.mjs';
import {gatherEdit} from './gather-preview.mjs';
import {mealActionLabel} from "./meal-rules.mjs";
import {activateMeal,consumeDish} from "./meal-rolls.mjs";
import {mealsOf,mealActive,activeMeals,mealCapacity,mealIdentity} from "./meal-state.mjs";

const button=(action,label,extra="")=>`<button type="button" data-cook="${action}" ${extra}>${label}</button>`;
const checked=v=>v?"checked":"";
const selected=v=>v?"selected":"";
const options=(entries,value)=>entries.map(([id,label])=>`<option value="${esc(id)}" ${selected(id===value)}>${esc(label)}</option>`).join("");
const PAGE_SIZE=80;
export class CraftsApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS={actions:{craftsSettings:()=>openCraftsSettings().catch(e=>ui.notifications.error(e.message))},id:"dio-crafts-app",classes:["dio-crafts"],tag:"section",window:{title:"DIO Crafts — Поиск и ремёсла",icon:"dc-crafts-logo",resizable:true},position:{width:Math.min(700,Math.max(660,(globalThis.innerWidth??1280)*.52)),height:700}};
  get title(){return "DIO Crafts — Поиск и ремёсла";}
  _getFrameButtons(options){
    return [...(super._getFrameButtons?.(options)??[]),{action:'craftsSettings',icon:'fa-solid fa-gear',label:'Настройки DIO Crafts'}];
  }
  constructor(options={}) {
    super(options);this.query="";this.page=0;this.rows=[];this.tab=game.user.isGM?"harvest":"cook";this.actorUuid=null;this.actorInitialized=false;this.actorQuery=null;this.actorSearchOpen=false;this.actorIndex=0;this.log=[];this.activities=[];this.clearLogAll=false;this.busy=false;this.advanceTime=false;
    this.cooking={itemId:"",effectId:"",method:"stew",count:1,dishName:""};this.operation=null;this.filters={type:"",size:"",min:"",max:""};this.rollerId="";this.focusedTask=null;this.taskBusy=rollBusy;this.knowledgeQuery="";this.knowledgeUserId="";this.preyFilters=new Map();this.selectionOperations=new Map();this.tabScrolls=new Map();this.stockScrolls=new Map();this.renderRevision=0;this.refreshDirty=false;
    this.logDrawerOpen=game.settings.get(ID,"logDrawerOpen")??false;this.gmDrawerOpen=game.settings.get(ID,"gmDrawerOpen")??true;this.drawerNeedsRoom=true;this.clearAll={tasks:false,hunt:false,knowledge:false};
    this.section=game.user.isGM?"hunt":"kitchen";this.hunt=newHunt();this.hunt.noDinosaurs=game.settings.get(ID,'noDinosaurs')??false;this.gather=newGather();this.reference=null;this.alchemyView="workbench";this.alchemyQuery="";this.huntOperation=null;this.sectionViews=new Map();this.storageOperations=new Map();
  }
  async actor(){return this.actorUuid?fromUuid(this.actorUuid):null;}
  aliases(){return game.settings.get(ID,"aliases")||{};}
  async _prepareContext() {
    if(this.section==='gather')this.section='hunt';
    if(game.user.isGM)this.activities=activityRows();else this.activities=this.activities.filter(r=>r.userId===game.user.id);
    if(!game.user.isGM){if(!["kitchen","alchemy"].includes(this.section))this.section="kitchen";if(this.tab==="requests")this.tab="cook";if(this.reference==="requests")this.reference=null;}
    if(this.tab==='requests'){this.tab=this.section==='gather'?'harvest':'cook';this.reference='requests';}
    if(this.gather.view==='requests'){this.gather.view='search';if(game.user.isGM)this.reference='requests';}
    if(this.alchemyView==='requests'&&game.user.isGM)this.reference='requests';this.alchemyView='workbench';
    await loadDatabase();const actors=ownedActors();
    if(!this.actorInitialized){this.actorUuid=this.actorUuid??defaultActor(actors)?.uuid??null;this.actorInitialized=true;}
    if(this.actorUuid&&!actors.some(a=>a.uuid===this.actorUuid)){this.actorUuid=null;this.actorQuery=null;this.actorSearchOpen=false;}
    const actor=await this.actor();if(actor&&!this.busy&&this.section==='alchemy'&&starterKnowledge(alchemy,actor).granted.length&&activeGM()&&(game.user.isGM||game.socket?.emit))await request("alchemyEnsureStarter",{actorUuid:actor.uuid});this.searchActors=actors.filter(a=>this.hunt.members.includes(a.uuid));this.hunt.members=this.searchActors.map(a=>a.uuid);if(actor&&!this.busy&&this.inventoryActor!==actor.uuid&&activeGM()&&(game.user.isGM||game.socket?.emit)){this.inventoryActor=actor.uuid;try{await request("inventorySync",{actorUuid:actor.uuid});}catch(e){console.warn(ID,"Inventory sync",e);}}if(game.user.isGM&&(this.receiverActorUuid!==actor?.uuid||this.rollerId&&this.rollerId!==game.user.id&&!eligibleRollers().some(u=>u.id===this.rollerId))){this.syncReceiver(actor);this.receiverActorUuid=actor?.uuid;}if(game.user.isGM&&this.section==='gather')this.rollerId=commonGatherRoller(gatherQueue(this),this.rollerId);return {actors,actor,now:game.time.worldTime};
  }
  async _renderHTML(context){if(this.section==='gather')this.section='hunt';if(this.section==='alchemy')this.prepareAlchemyView(context.actor);await prepareSearchFindings(this);return craftAppHTML(this,context);}
  prepareAlchemyView(actor){
    if(alchemyPresentationState(alchemy).ready||this.alchemyPreparing)return;
    // Draw the tab first. Indexing names/art never waits for every full Item.
    this.alchemyPreparing=new Promise(resolve=>{this.alchemyPrepareTimer=setTimeout(resolve,0);}).then(()=>prepareAlchemyPresentation(alchemy,{profiles:[]})).then(async()=>{
      if(this.rendered&&this.section==='alchemy')await this.rerender();
    }).catch(e=>console.warn(ID,'Alchemy presentation',e)).finally(()=>{this.alchemyPreparing=null;});
  }
  async loadAlchemyDescription(details){
    const id=details.dataset.alchemyDescriptionProfile;if(!details.open||!id)return;
    const actor=await this.actor(),profile=alchemy.materials.get(id)??alchemy.products.get(id);if(!profile)return;
    await prepareAlchemyPresentation(alchemy,{profiles:[id],actor});
    if(!details.isConnected||!details.open||this.actorUuid!==actor?.uuid)return;
    const item=details.dataset.alchemyDescriptionItem&&alchemyInputItem(alchemy,actor,details.dataset.alchemyDescriptionItem);
    details.querySelector('.dc-alchemy-copy').innerHTML=alchemyProfilePresentation(alchemy,profile,item).html;
    this.lastRenderHTML=null;
  }
  async updateActionDock(){
    const dockRevision=this.dockRevision=(this.dockRevision??0)+1,revision=this.renderRevision,actorUuid=this.actorUuid;
    const actor=await this.actor();if(this.section==="kitchen"&&this.tab==="cook")clampCooking(this,actor);await this.waitForInteraction();
    if(!this.rendered||revision!==this.renderRevision||dockRevision!==this.dockRevision)return;
    if(actorUuid!==this.actorUuid)return this.updateActionDock();
    const slot=this.element.querySelector(".dc-dock-slot");if(slot)slot.innerHTML=craftDockHTML(this,actor,game.time.worldTime,activeGM());
    const search=this.element.querySelector('.dc-search-roll');if(this.section==='hunt'&&search)search.innerHTML=searchActionHTML(this,actor,game.time.worldTime,activeGM());
  }
  knowledgeUser(){return game.user.isGM?(game.users.get(this.knowledgeUserId||this.rollerId)??game.user):game.user;}
  personalCatalogHTML(){
    const user=this.knowledgeUser();
    const picker=game.user.isGM?`<div class="dc-catalog-picker"><label>Каталог игрока<select data-field="knowledgeUserId">${options([...game.users].map(u=>[u.id,characterLabel(u)]),user.id)}</select></label>${clearControls(this,'knowledge','resetKnowledge','Сбросить изученные свойства',`data-user="${esc(user.id)}"`)}</div>`:"";
    return picker+knowledgeHTML(user,this.knowledgeQuery);
  }
  playerSourcesHTML(){return this.rows.length?`<div class="dc-player-sources"><h4>Останки для разделки</h4>${this.rows.map(r=>{const c=creatures.get(r.creatureId);return `<article class="dc-selected"><strong>${esc(r.tokenName||c?.ru||c?.name||"Выберите существо")}</strong>${button("remove","×",`data-key="${r.key}" aria-label="Убрать тушу"`)}<label>Найти вид<input data-row="matchQuery" data-key="${r.key}" value="${esc(r.matchQuery)}" placeholder="Имя существа"></label><label>Вид существа<select data-row="creatureId" data-key="${r.key}"><option value="">— выберите —</option>${options([...new Map([...(c?[c]:[]),...search(database.creatures,r.matchQuery,this.aliases()).slice(0,40)].map(x=>[x.id,x])).values()].map(x=>[x.id,x.ru||x.name]),r.creatureId)}</select></label></article>`;}).join("")}</div>`:'<p class="dc-hint">Мастер может передать бросок в чат. Чтобы заняться найденной тушей самостоятельно, нажмите кнопку кухни по ПКМ на её токене.</p>';}
  positionAttachments({makeRoom=false}={}){
    const root=this.element;if(!root||this.minimized||this.positioningAttachments)return;
    const box=root.getBoundingClientRect(),win=root.ownerDocument.defaultView,viewport=win?.innerWidth??globalThis.innerWidth,height=win?.innerHeight??globalThis.innerHeight;
    if(!box.width||!Number.isFinite(viewport)||!Number.isFinite(height))return;
    let referenceWidth=352;
    const canvas=root.ownerDocument.createElement?.('canvas'),context=canvas?.getContext?.('2d');
    if(context&&win?.getComputedStyle)for(const el of root.querySelectorAll('.dc-reference-body :is(.dc-gather-output .dc-item-link,.dc-find-entry button:first-child,.dc-gather-record-heading strong)')){
      context.font=win.getComputedStyle(el).font;referenceWidth=Math.max(referenceWidth,Math.ceil(context.measureText(el.textContent).width)+118);
    }
    const preferred={left:box.left,top:box.top,width:parseFloat(root.style.width)||box.width,height:Math.max(parseFloat(root.style.height)||0,box.height)};
    const fit=attachmentLayout(viewport,height,preferred,{leftOpen:game.user.isGM&&this.section==='hunt'&&this.gmDrawerOpen,rightOpen:!!this.reference,logOpen:this.logDrawerOpen,referenceWidth});
    root.classList.remove('dc-drawer-overlay','dc-log-overlay');
    root.style.setProperty('--dc-drawer-width',`${fit.leftWidth||320}px`);
    root.style.setProperty('--dc-reference-width',`${fit.rightWidth||352}px`);
    root.style.setProperty('--dc-side-space',`${fit.sideSpace}px`);
    root.style.setProperty('--dc-log-height',`${fit.logHeight}px`);
    root.style.setProperty('--dc-main-max-height',`${fit.maxHeight}px`);
    root.style.setProperty('--dc-toggle-shift','0px');
    const patch={};for(const k of ['left','top'])if(Math.abs(fit[k]-box[k])>1)patch[k]=fit[k];
    if(Object.keys(patch).length&&typeof this.setPosition==='function'){
      this.positioningAttachments=true;try{this.setPosition(patch);}finally{this.positioningAttachments=false;}
    }
    const tabs=root.querySelector('.dc-mode-tabs'),layout=root.querySelector('.dc-layout');
    if(tabs&&layout){const r=tabs.getBoundingClientRect();root.style.setProperty('--dc-bestiary-top',`${r.top+r.height/2-layout.getBoundingClientRect().top}px`);}
  }
  _onPosition(position){super._onPosition?.(position);this.positionAttachments({makeRoom:this.drawerNeedsRoom});positionAlchemy(this);}
  centerOnScreen(){
    const root=this.element,view=root?.ownerDocument?.defaultView;if(!root||!this.setPosition)return;
    const box=root.getBoundingClientRect(),width=view?.innerWidth??globalThis.innerWidth,height=view?.innerHeight??globalThis.innerHeight;
    if(!box.width||!box.height||!Number.isFinite(width)||!Number.isFinite(height))return;
    const orbit=root.querySelector('.dc-action-dock')?52:0;
    this.drawerNeedsRoom=false;
    this.setPosition({left:Math.max(8,(width-box.width)/2),top:Math.max(8,Math.min((height-box.height)/2,height-box.height-orbit-8))});
    this.positionAttachments({makeRoom:true});
  }
  async _onFirstRender(context,options){
    await super._onFirstRender?.(context,options);this.centerOnScreen();
  }
  logContentsHTML(){return activityJournalHTML(this.activities,{master:game.user.isGM,busy:this.busy})+(this.log.length?`<details class="dc-log-notes"><summary>Сообщения</summary>${this.log.slice(-30).map(s=>`<p>${esc(s)}</p>`).join("")}</details>`:"");}
  logDrawerHTML(){return `<aside class="dc-log-attachment ${this.logDrawerOpen?"is-open":"is-closed"}"><div id="dc-log-panel" class="dc-log-clip" ${this.logDrawerOpen?"":"inert"}><div class="dc-log-panel"><header><strong>Журнал действий</strong><small>${game.user.isGM?"Время учитывается кнопками напротив действий":"Время учитывает мастер"}</small>${game.user.isGM?`<div class="dc-log-tools"><label class="dc-check"><input type="checkbox" data-field="clearLogAll" ${checked(this.clearLogAll)} ${this.busy?"disabled":""}>Очистить всё</label>${button("clearLogHistory","↺",`class="dc-icon-reset" title="Очистить историю журнала" aria-label="Очистить историю журнала" ${this.busy||!this.activities.length&&!this.log.length?"disabled":""}`)}</div>`:""}</header><div class="dc-log" aria-live="polite">${this.logContentsHTML()}</div></div></div>${button("toggleLog",`${this.logDrawerOpen?"⌃":"⌄"} Журнал${this.activities.length?` · ${this.activities.length}`:""}`,`class="dc-log-toggle" aria-controls="dc-log-panel" aria-expanded="${this.logDrawerOpen}" title="${this.logDrawerOpen?"Скрыть журнал":"Показать журнал действий"}"`)}</aside>`;}
  async refreshActivities(){
    if(!this.rendered)return;
    if(game.user.isGM)this.activities=activityRows();
    else {if(!this.logDrawerOpen)return;try{this.activities=(await request("activityList",{})).entries;}catch{return;}}
    await this.waitForInteraction();if(!this.rendered)return;
    const log=this.element.querySelector(".dc-log"),top=log?.scrollTop??0;
    if(log){const notesOpen=log.querySelector(".dc-log-notes")?.open;log.innerHTML=this.logContentsHTML();const notes=log.querySelector(".dc-log-notes");if(notes)notes.open=!!notesOpen;log.scrollTop=top;}
    const clear=this.element.querySelector('[data-cook="clearLogHistory"]');if(clear)clear.disabled=this.busy||!this.activities.length&&!this.log.length;const all=this.element.querySelector('[data-field="clearLogAll"]');if(all){all.checked=this.clearLogAll;all.disabled=this.busy;}
    const toggle=this.element.querySelector(".dc-log-toggle");if(toggle)toggle.textContent=`${this.logDrawerOpen?"⌃":"⌄"} Журнал${this.activities.length?` · ${this.activities.length}`:""}`;
    if(this.reference==='requests')this.refreshRequests();
  }
  async toggleLog(){
    this.logDrawerOpen=!this.logDrawerOpen;const drawer=this.element.querySelector(".dc-log-attachment"),panel=drawer?.querySelector(".dc-log-clip"),toggle=drawer?.querySelector(".dc-log-toggle");
    drawer?.classList.toggle("is-open",this.logDrawerOpen);drawer?.classList.toggle("is-closed",!this.logDrawerOpen);panel?.toggleAttribute("inert",!this.logDrawerOpen);
    if(toggle){toggle.textContent=`${this.logDrawerOpen?"⌃":"⌄"} Журнал${this.activities.length?` · ${this.activities.length}`:""}`;toggle.setAttribute("aria-expanded",String(this.logDrawerOpen));toggle.title=this.logDrawerOpen?"Скрыть журнал":"Показать журнал действий";}
    this.positionAttachments();await game.settings.set(ID,"logDrawerOpen",this.logDrawerOpen);if(this.logDrawerOpen){if(game.user.isGM)await request("activityList",{});await this.refreshActivities();}
  }
  async toggleDrawer(){
    if(!game.user.isGM)return;
    this.gmDrawerOpen=!this.gmDrawerOpen;
    const drawer=this.element.querySelector(".dc-gm-drawer"),panel=drawer?.querySelector(".dc-gm-panel-clip");
    drawer?.classList.toggle("is-open",this.gmDrawerOpen);drawer?.classList.toggle("is-closed",!this.gmDrawerOpen);panel?.toggleAttribute("inert",!this.gmDrawerOpen);
    for(const button of this.element.querySelectorAll('.dc-bestiary-toggle')){button.classList.toggle('active',this.gmDrawerOpen);button.setAttribute('aria-expanded',String(this.gmDrawerOpen));}
    this.positionAttachments();
    await game.settings.set(ID,"gmDrawerOpen",this.gmDrawerOpen);
  }
  async render(options={},...args){this.renderRevision++;return super.render(options,...args);}
  async rerender(){
    const element=this.element;if(!this.rendered||this.closingCrafts||!element?.querySelector(".dc-layout"))return this;const revision=++this.renderRevision;this.pendingFullRenders=(this.pendingFullRenders??0)+1;
    try{
      await this.waitForInteraction();if(!this.rendered||this.closingCrafts||this.element!==element||revision!==this.renderRevision)return this;
      const context=await this._prepareContext(),html=await this._renderHTML(context),interrupted=!!this.interactionPending;
      await this.waitForInteraction();if(!this.rendered||this.closingCrafts||this.element!==element||revision!==this.renderRevision)return this;
      if(interrupted)return this.rerender();
      const content=this.window?.content??element.querySelector('.window-content');if(content){this._replaceHTML(html,content);this._onRender();}return this;
    }finally{this.pendingFullRenders--;if(!this.pendingFullRenders&&this.requestsDirty&&!this.busy)this.refreshRequests();}
  }
  // A blur/change can request a render between pointerdown and click. Keep the
  // pressed DOM node alive until the browser has dispatched the complete gesture.
  bindInteractions(){
    if(this.interactionRoot===this.element)return;
    this.unbindInteractions?.();this.interactionRoot=this.element;
    const root=this.element,doc=root.ownerDocument,win=doc.defaultView;
    const begin=()=>{
      clearTimeout(this.interactionTimer);
      this.interactionPending??=new Promise(resolve=>{this.resolveInteraction=resolve;});
    };
    const finish=()=>{
      this.interactionDrag=false;
      clearTimeout(this.interactionTimer);
      this.interactionTimer=setTimeout(()=>{
        const resolve=this.resolveInteraction;this.interactionPending=null;this.resolveInteraction=null;resolve?.();
        if(this.requestsDirty)this.refreshRequests();
        if(this.refreshDirty)this.refresh();
      },0);
    };
    const down=e=>{if(e.button===0&&e.target.closest?.(".dc-layout")){this.interactionPointer=e.pointerId;this.interactionTarget=e.target;begin();}};
    const up=e=>{if(!this.interactionDrag&&this.interactionPending&&e.pointerId===this.interactionPointer)finish();};
    const dragstart=e=>{if(startAlchemyDrag(this,e)||startFoundItemDrag(this,e)||startHuntActorDrag(e,{busy:this.busy})){this.interactionDrag=true;begin();}};
    const dragend=()=>{if(this.interactionDrag)finish();};
    const keydown=e=>{if(["Enter"," "].includes(e.key)&&e.target.closest?.(".dc-layout button,.dc-layout select,.dc-layout summary")){this.interactionTarget=e.target;begin();}};
    const keyup=e=>{if(this.interactionPending&&["Enter"," "].includes(e.key))finish();};
    const click=e=>{closeSourceActorMenus(this,e);if(this.interactionPending)finish();else if(this.requestsDirty)this.refreshRequests();};
    // Native select popups can consume pointerup instead of returning it to DOM.
    const change=e=>{if(e.target===this.interactionTarget&&e.target.matches("select"))finish();};
    const layout=()=>{positionAlchemy(this);positionSourceActorMenus(this);};root.addEventListener('scroll',layout,true);win.addEventListener('resize',layout);
    root.addEventListener("pointerdown",down,true);root.addEventListener("keydown",keydown,true);root.addEventListener("change",change,true);
    root.addEventListener("dragstart",dragstart);doc.addEventListener("dragend",dragend,true);doc.addEventListener("drop",dragend,true);
    doc.addEventListener("pointerup",up,true);doc.addEventListener("pointercancel",up,true);
    doc.addEventListener("keyup",keyup,true);doc.addEventListener("click",click,true);win.addEventListener("blur",finish);
    this.unbindInteractions=()=>{
      root.removeEventListener('scroll',layout,true);win.removeEventListener('resize',layout);
      root.removeEventListener("pointerdown",down,true);root.removeEventListener("keydown",keydown,true);root.removeEventListener("change",change,true);
      root.removeEventListener("dragstart",dragstart);doc.removeEventListener("dragend",dragend,true);doc.removeEventListener("drop",dragend,true);
      doc.removeEventListener("pointerup",up,true);doc.removeEventListener("pointercancel",up,true);
      doc.removeEventListener("keyup",keyup,true);doc.removeEventListener("click",click,true);win.removeEventListener("blur",finish);
      clearTimeout(this.interactionTimer);this.interactionDrag=false;this.interactionPending=null;this.resolveInteraction?.();this.resolveInteraction=null;this.interactionRoot=null;
    };
  }
  async waitForInteraction(){while(this.interactionPending)await this.interactionPending;}
  _replaceHTML(result,content){
    if(!content)return false;
    // Identical HTML only describes an unchanged view while its original DOM
    // is still mounted in the same content element. Foundry recreates the frame
    // on reopen; skipping that first write leaves an empty window.
    const mounted=content.querySelector?.('.dc-layout');
    if(mounted&&mounted===this.lastRenderRoot&&content===this.lastRenderContent&&this.lastRenderHTML===result&&this.displayedSection===this.section){applyOperationBusy(this);return false;}
    const viewTab=`${this.section}:${this.section==="hunt"?this.hunt.view:this.section==="gather"?this.gather.view:this.section==="alchemy"?this.alchemyView:this.tab}`;
    const view=captureView(this.element,this.displayedTab??viewTab),prior=view?.scroll.find(s=>s.name==='dc-work-body');
    if(prior)this.tabScrolls.set(view.tab,prior.top);
    const oldSection=view?.tab?.includes(":")?view.tab.split(":")[0]:"kitchen";if(view)this.sectionViews.set(oldSection,view);
    const stored=oldSection!==this.section?this.sectionViews.get(this.section):null;
    const previousStock=this.element.querySelector(".dc-stock-grid");
    if(previousStock)this.stockScrolls.set(previousStock.dataset.stockActor,[...previousStock.querySelectorAll(".dc-stock-list")].map(el=>el.scrollTop));
    content.innerHTML=result;
    this.lastRenderHTML=result;this.lastRenderContent=content;this.lastRenderRoot=content.querySelector?.('.dc-layout')??null;this.displayedSection=this.section;
    const restored=stored?{...stored,focus:view?.focus}:oldSection!==this.section?{...view,scroll:[],details:[]}:view;
    restoreView(this.element,restored,{sameTab:(stored??view)?.tab===viewTab,workScroll:this.tabScrolls.get(viewTab)??0});this.displayedTab=viewTab;
    const stock=this.element.querySelector(".dc-stock-grid");
    if(stock){const positions=this.stockScrolls.get(stock.dataset.stockActor);[...stock.querySelectorAll(".dc-stock-list")].forEach((el,i)=>el.scrollTop=positions?.[i]??0);}
  }
  syncReceiver(actor){this.rollerId=actorRoller(actor)?.id??game.user.id;}
  receiverHTML(){return '';}
  async selectReceiver(id){
    if(this.section==='gather'){
      if(id)await this.run(()=>setGatherRoller(this,null,id));
      await this.rerender();return;
    }
    const user=game.users.get(id);if(!game.user.isGM||user?.isGM&&user.id!==game.user.id)throw new Error("Выберите игрока или мастера.");
    this.rollerId=user?.id??"";this.operation=null;this.huntOperation=null;
    if(user&&!user.isGM){const actor=characterForPlayer(user);if(!actor)throw new Error('У игрока нет персонажа игрока с правами владельца.');this.actorUuid=actor.uuid;this.actorInitialized=true;this.actorQuery=null;this.actorSearchOpen=false;this.receiverActorUuid=actor.uuid;}
    await this.rerender();
  }
  pendingTasks(){return taskMessages().filter(m=>taskPending(taskData(m)));}
  refreshRequests(){
    if(!this.rendered||this.closingCrafts)return;this.requestsDirty=true;
    if(this.busy||this.interactionPending||this.pendingFullRenders||this.searchAssignee||this.minimized)return;
    clearTimeout(this.workflowRefreshTimer);this.workflowRefreshTimer=setTimeout(()=>this.refreshWorkflow().catch(e=>console.warn(ID,'Workflow refresh',e)),40);
  }
  async refreshWorkflow(){
    if(!this.rendered||this.closingCrafts||this.busy||this.interactionPending||this.pendingFullRenders||this.searchAssignee||this.minimized)return;
    if(this.workflowRefresh){this.requestsDirty=true;return this.workflowRefresh;}
    this.workflowRefresh=(async()=>{
      this.requestsDirty=false;const revision=this.renderRevision,section=this.section,actor=await this.actor();
      if(section==='hunt')await prepareSearchFindings(this);
      if(!this.rendered||this.closingCrafts||this.busy||this.interactionPending||this.searchAssignee||revision!==this.renderRevision||section!==this.section){this.requestsDirty=true;return;}
      this.regionHTML??=new WeakMap();const patch=(element,html)=>{if(!element||this.regionHTML.get(element)===html)return;element.innerHTML=html;this.regionHTML.set(element,html);this.lastRenderHTML=null;};
      if(section==='hunt'){
        const template=this.element.ownerDocument.createElement('template');template.innerHTML=huntingHTML(this,actor,{members:this.searchActors??[]});
        for(const selector of ['.dc-search-results','.dc-standalone-sources'])patch(this.element.querySelector(selector),template.content.querySelector(selector)?.innerHTML??'');
        this.bindActorControls(this.element.querySelector('.dc-layout'));
      }
      if(this.reference==='requests')patch(this.element.querySelector('.dc-reference-body'),requestPanelHTML(this));
      updateNotifications(this.element);this.scheduleHuntRefresh();positionAlchemy(this);if(this.reference==='requests')this.positionAttachments();applyOperationBusy(this);
    })().finally(()=>{this.workflowRefresh=null;if(this.requestsDirty)this.refreshRequests();});
    return this.workflowRefresh;
  }
  scheduleHuntRefresh(){clearTimeout(this.huntRefreshTimer);const leases=huntMessages().filter(m=>huntPending(huntData(m))).map(m=>huntData(m).leaseUntil).filter(n=>n>Date.now());if(leases.length)this.huntRefreshTimer=setTimeout(()=>this.refreshRequests(),Math.min(...leases)-Date.now()+20);}
  filtersHTML(){return `<details class="dc-filters" ${Object.values(this.filters).some(Boolean)?"open":""}><summary>Фильтры: тип, размер, ПО</summary><div class="dc-fields"><label>Тип<select data-filter="type"><option value="">Любой</option>${options(Object.entries(TYPES),this.filters.type)}</select></label><label>Размер<select data-filter="size"><option value="">Любой</option>${options(Object.entries(SIZES),this.filters.size)}</select></label></div><div class="dc-filter-cr"><label>ПО от<input data-filter="min" inputmode="decimal" value="${esc(this.filters.min)}" placeholder="0 / ¼"></label><label>до<input data-filter="max" inputmode="decimal" value="${esc(this.filters.max)}" placeholder="30"></label>${button("resetFilters","Сбросить")}</div><label>Среда обитания<select data-filter="biome"><option value="">Любая</option>${options(Object.entries(BIOMES).filter(([id])=>id!=="any"),this.filters.biome)}<option value="unknown" ${selected(this.filters.biome==="unknown")}>Среда не установлена</option></select></label><label>Тип записи<select data-filter="identity">${options([["","Виды, варианты и профили"],["species","Виды и варианты"],["named","Именные / уникальные профили"]],this.filters.identity??"")}</select></label></details>`;}
  filterSummaryHTML(){const parts=[TYPES[this.filters.type],SIZES[this.filters.size],this.filters.min?`ПО от ${this.filters.min}`:"",this.filters.max?`ПО до ${this.filters.max}`:"",this.filters.biome==="unknown"?"Среда не установлена":BIOMES[this.filters.biome],this.filters.identity==="named"?"Именные профили":this.filters.identity==="species"?"Виды и варианты":""].filter(Boolean);return parts.length?`${esc(parts.join(" · "))} ${button("resetFilters","×",'aria-label="Сбросить фильтры"')}`:"";}
  rulesHTML(){return kitchenRulesHTML();}
  requestsHTML({messages:input,cardsOnly=false}={}){
    if(!game.user.isGM)return "";
    clearTimeout(this.requestRefreshTimer);const leases=taskMessages().flatMap(m=>taskData(m).entries.filter(e=>e.status==="rolling"&&e.leaseUntil>Date.now()).map(e=>e.leaseUntil));
    if(leases.length)this.requestRefreshTimer=setTimeout(()=>this.refreshRequests(),Math.min(...leases)-Date.now()+20);
    const messages=input??taskMessages();const focused=taskMessages({includeArchived:true}).find(m=>m.uuid===this.focusedTask);if(!input&&focused&&!messages.some(m=>m.uuid===focused.uuid))messages.unshift(focused);
    const tools=game.user.isGM&&!cardsOnly?`<div class="dc-section-head"><h3>Сбор и разделка</h3>${clearControls(this,'tasks','clearHistory','Очистить историю запросов')}</div>`:"";
    const ordered=this.focusedTask?[...messages.filter(m=>m.uuid===this.focusedTask),...messages.filter(m=>m.uuid!==this.focusedTask)]:messages;
    if(!ordered.length)return tools+'<div class="dc-empty">Запросов разделки пока нет.</div>';
    return tools+ordered.map(message=>{
      const t=taskData(message),done=t.entries.filter(e=>e.result).length,active=taskPending(t),status=t.status==="cancelled"?"Отменено":t.status==="declined"?"Игрок отказался":!active?"Завершено":game.user.id===t.rollerId?"Ваш бросок":`Ожидает: ${t.actorName}`;
      return `<article class="dc-task"><div class="dc-section-head"><h3>Сбор · ${esc(t.actorName)}</h3><strong>${esc(status)} · ${done}/${t.entries.length}</strong></div><p class="dc-hint">Бросает: ${esc(t.actorName)} · ингредиенты → ${esc(t.actorName)}</p><div class="dc-checkline"><i class="fa-solid fa-dice-d20" aria-hidden="true"></i><span>Мудрость (Выживание)</span></div><p class="dc-checkhint">Один бросок на одну тушу</p>${t.entries.map(e=>{
        const c=creatures.get(e.creatureId),busy=this.taskBusy.has(`${message.uuid}:${e.id}`),rolling=e.status==="rolling"&&Date.now()<(e.leaseUntil??0),canRoll=active&&!e.result&&e.status!=="cancelled";
        return `<div class="dc-task-entry"><div class="dc-section-head"><strong>${esc(e.sourceName)}</strong>${e.result?rollBadge({total:e.total,dc:e.dc,faces:e.faces??20}):statValue("dc",e.dc)}</div><p class="dc-hint dc-task-meta"><span>${esc(c?.ru||c?.name||"")} · ${esc(c?.size||"")}</span><span class="dc-stats">${statValue("portions",e.base,"Базовый выход, порций")}${activityDurationHTML(this,{actorUuid:t.actorUuid,operationIds:[`${t.id}_${e.id}`],minutes:e.minutes,estimated:!e.result})}</span></p>${e.result?`<div class="dc-task-result">${e.result.portions!=null?`Выдано ${statValue("portions",e.result.portions,"Добавлено в запасы, порций")}`:compactLines(e.result.lines).map(esc).join("<br>")}${e.result.warning?`<p class="dc-warning">${esc(e.result.warning)}</p>`:""}</div>`:canRoll?button("taskRoll",busy?"Ожидает завершения…":e.rollUuid?"Применить результат":rolling?"Выполняется бросок…":game.user.isGM&&t.rollerId!==game.user.id?"Бросить мастером":"Бросить",`data-message="${esc(message.uuid)}" data-entry="${esc(e.id)}" ${busy||rolling?"disabled":""}`):'<small>Не выполнено</small>'}${e.error?`<p class="dc-warning">${esc(e.error)}. Бросок сохранён; повторять его не нужно.</p>`:""}</div>`;
      }).join("")}<p class="dc-hint">Длительность каждой выполненной туши записывается в журнал; время учитывает мастер.</p>${active?button("taskCancel",game.user.isGM?"Отменить оставшиеся броски":"Отказаться от оставшихся бросков",`data-message="${esc(message.uuid)}"`):""}</article>`;
    }).join("");
  }
  async rollTask(messageUuid,entryId){return rollHarvest(messageUuid,entryId,{onRefresh:()=>this.refreshRequests(),onResult:r=>this.log.push(...r.lines??[])});}
  actorMatches(actors=ownedActors()) {
    const q=normalize(this.actorQuery??"");
    return orderedActors(actors,{query:q});
  }
  actorResultsHTML(actors=ownedActors()) {
    const list=this.actorMatches(actors);this.actorIndex=Math.max(0,Math.min(this.actorIndex,list.length-1));
    return list.length?list.map((a,i)=>`<button type="button" id="dc-actor-option-${i}" role="option" aria-selected="${i===this.actorIndex}" data-cook="actor" data-uuid="${esc(a.uuid)}" class="${i===this.actorIndex?"active":""}"><strong>${esc(a.name)}</strong><small>${a.isToken?"Токен на сцене":a.type==="character"?"Персонаж":"НПС"}${a.uuid===game.user.character?.uuid?" · ваш персонаж":""}</small></button>`).join(""):'<div class="dc-empty">Нет доступных исполнителей с таким именем.</div>';
  }
  updateActorResults() {
    const input=this.element.querySelector('[data-field="actorQuery"]'),list=this.element.querySelector(".dc-actor-results");
    list.innerHTML=this.actorResultsHTML();list.hidden=!this.actorSearchOpen;
    input.setAttribute("aria-expanded",String(this.actorSearchOpen));
    const active=list.querySelector('[aria-selected="true"]');
    if(active&&this.actorSearchOpen)input.setAttribute("aria-activedescendant",active.id);else input.removeAttribute("aria-activedescendant");
  }
  resultWindow() {
    const catalog=["hunt","gather"].includes(this.section)?craftCatalog.creatures.map(c=>({...c,ru:c.name,habitat:{biomes:c.biomes,named:c.named},aliases:[c.en,c.book]})):database.creatures;const list=filterCreatures(search(catalog,this.query,this.aliases()),this.filters);if(!this.query)list.sort((a,b)=>(a.ru||a.name).localeCompare(b.ru||b.name,"ru"));const pages=Math.max(1,Math.ceil(list.length/PAGE_SIZE));
    this.page=Math.max(0,Math.min(this.page,pages-1));const start=this.page*PAGE_SIZE;
    return {list:list.slice(start,start+PAGE_SIZE),total:list.length,pages,start};
  }
  resultsInfoHTML() {
    const {list,total,start}=this.resultWindow();
    return `${total?`${start+1}–${start+list.length} из ${total}`:"Нет совпадений"}. ${this.query?"Точные и похожие совпадения, включая прежние названия.":"Все существа базы."}`;
  }
  paginationHTML() {
    const {pages}=this.resultWindow();if(pages<=1)return "";
    return `${button("page","Назад",`data-page="${this.page-1}" ${this.busy||this.page===0?"disabled":""}`)}<span>Страница ${this.page+1} / ${pages}</span>${button("page","Далее",`data-page="${this.page+1}" ${this.busy||this.page===pages-1?"disabled":""}`)}`;
  }
  updateResults() {
    const root=this.element;root.querySelector(".dc-results").innerHTML=this.resultsHTML();root.querySelector(".dc-results").scrollTop=0;
    root.querySelector(".dc-search-info").innerHTML=this.resultsInfoHTML();root.querySelector(".dc-pagination").innerHTML=this.paginationHTML();
    root.querySelector(".dc-active-filters").innerHTML=this.filterSummaryHTML();
  }
  resultsHTML() {
    const {list}=this.resultWindow();
    if(["hunt","gather"].includes(this.section))return list.map(c=>`<button type="button" class="dc-creature" data-cook="gatherAdd" data-id="${esc(c.id)}"><span class="dc-creature-info"><strong>${esc(c.name)}</strong><small>${esc(c.en)} · ${esc(c.book)} · ПО ${esc(c.cr)}</small><small>${c.pools.map(p=>({hunt:"Охота",alchemy:"Алхимия",loot:"Лут"}[p])).join(" / ")||"Находки ещё не размечены"}</small></span></button>`).join("")||"<p>Нет совпадений.</p>";
    return list.length?list.map(c=>`<button type="button" class="dc-creature ${BLOCKED.has(c.effect)?"muted":""}" data-cook="add" data-id="${esc(c.id)}" title="${esc(habitatLabel(c))}" ${this.busy?"disabled":""}><span class="dc-creature-info"><strong>${esc(c.ru||c.name)}</strong><small>${esc(c.en)}</small><small>${esc(c.type)} · ${esc(c.size)} · ПО ${esc(crRangeLabel(c))}${c.habitat?.dinosaur?" · динозавр":""}${c.habitat?.named?" · именной профиль":""}</small><span class="dc-tag">${esc(BLOCKED.has(c.effect)||game.user.isGM?effects.get(c.effect)?.name:"Особый ингредиент")}</span></span></button>`).join(""):'<div class="dc-empty">Ничего не найдено. Попробуйте русское или английское имя, либо сбросьте фильтры.</div>';
  }
  queueHTML() {
    if(!this.rows.length)return '<div class="dc-empty">Добавьте существ из списка или выберите токены на сцене.</div>';
    const ledger=game.settings.get(ID,"ledger");
    return this.rows.map(r=>{
      const c=creatures.get(r.creatureId),blocked=c&&BLOCKED.has(c.effect),taken=r.tokens.some(uuid=>ledger.harvested?.[uuid]);
      return `<article class="dc-selected" data-key="${r.key}"><div class="dc-carcass-main"><strong>${esc(r.tokenName||c?.ru||c?.name||"Выберите существо")}</strong><label>Туш<input type="number" data-row="count" data-key="${r.key}" min="1" max="50" value="${r.count}" ${r.tokens.length?"disabled":""}></label>${button("remove","×",`data-key="${r.key}" aria-label="Удалить тушу" ${this.busy?"disabled":""}`)}</div>
      ${c?`<small class="dc-selected-meta"><span>${esc(c.type)} · ${esc(c.size)} · ${esc(c.ingredient)}</span>${!blocked?`<span class="dc-stats"><span title="Формула выхода">${esc(c.harvest?.yield??"Выберите точный профиль")}</span>${statValue("dc",c.dc)}${statValue("time",taskDuration((c.harvest?.minutes??0)*r.count))}</span>`:""}</small>`:""}
      ${r.tokens.length?`<details class="dc-match" ${!c?"open":""}><summary>${c?`Соответствие: ${esc(c.ru||c.name)}`:"Выбрать вид существа"}</summary>${r.matchReasons?.length?`<small class="dc-match-reasons">Совпали: ${esc(r.matchReasons.join(", "))}</small>`:""}<label>Поиск<input data-row="matchQuery" data-key="${r.key}" value="${esc(r.matchQuery)}" placeholder="Поиск похожего имени"></label><select data-row="creatureId" data-key="${r.key}" aria-label="Вид существа"><option value="">— выбрать соответствие —</option>${options([...new Map([...(c?[c]:[]),...filterCreatures(search(database.creatures,r.matchQuery,this.aliases()),this.filters).slice(0,40)].map(x=>[x.id,x])).values()].map(x=>[x.id,`${x.ru||x.name} · ${x.type} · ${x.size} · ПО ${crRangeLabel(x)}`]),r.creatureId)}</select></details>`:""}
      ${blocked?`<p class="dc-warning">${esc(c.requiresSpecies?"Вид не указан. Для сбора выберите фактический вид существа: профессия и имя не определяют ингредиент.":EFFECT_TEXT[c.effect])}</p>`:""}${taken?'<p class="dc-warning">С этого существа ингредиент уже собран.</p>':""}
      ${!blocked&&c?`<details class="dc-carcass-options" ${r.storage!=="raw"||Number(r.ageHours)>0?"open":""}><summary>Состояние и хранение${r.storage==="cold"?" · охлаждены":""}${Number(r.ageHours)>0?` · ${esc(r.ageHours)} ч с гибели`:""}</summary><div class="dc-harvest-fields"><label>Часов с гибели<input type="number" data-row="ageHours" data-key="${r.key}" min="0" step="0.1" value="${r.ageHours}"></label><label>Хранение<select data-row="storage" data-key="${r.key}">${options([["raw","Обычное"],["cold","Холод"]],r.storage)}</select></label></div></details>${[c.effect,...c.alternatives].includes("WARD_SELECT")?`<label>Фактическая защита<select data-row="damage" data-key="${r.key}"><option value="">— выберите —</option>${options(Object.entries(DAMAGE),r.damage)}</select></label>`:""}`:""}</article>`;
    }).join("");
  }
  async confirmTask(title,content,minutes) {
    const choice=await foundry.applications.api.DialogV2.confirm({window:{title},rejectClose:false,content:`${content}<p class="dc-hint">Длительность ${taskDuration(minutes)} появится в журнале; время учитывает мастер.</p>`});
    return choice?{}:null;
  }
  async confirmPreservation(item){
    const salt=saltQuantity(await this.actor(),item.id),max=integer(Math.floor(foodPortions(item)),1,Number.MAX_SAFE_INTEGER);
    if(salt<1){ui.notifications.warn?.("Для засолки нужна 1 ед. соли на всю партию. Подойдут предметы со словом «соль» или «salt» в названии.");return null;}
    const choice=await foundry.applications.api.DialogV2.confirm({window:{title:"Засолить"},rejectClose:false,
      content:`<p>${esc(item.name)} · в запасе ${foodPortions(item)} порц.</p><div class="form-group"><label>Количество порций</label><div class="form-fields"><input name="count" type="number" min="1" max="${max}" step="1" value="${max}" required></div></div><p>1 час на каждые начатые 6 порций. Оставшийся срок ×5${game.user.isGM?`: ${duration(remaining(flag(item),game.time.worldTime))} → ${duration(remaining(flag(item),game.time.worldTime)*5)}`:""}.</p><p>Соль: в наличии ${salt} ед.; потребуется <strong>1</strong> ед. на всю партию.</p><p>Время работы: <strong data-preserve-duration>${taskDuration(preservationMinutes(max))}</strong></p><p class="dc-hint">Время учитывает мастер в журнале.</p>`,
      render:(_event,dialog)=>{
        const input=dialog.element.querySelector('[name="count"]');
        const update=()=>{let text="—";try{text=taskDuration(preservationMinutes(integer(input.value,1,max)));}catch{}for(const node of dialog.element.querySelectorAll('[data-preserve-duration]'))node.textContent=text;};
        input.addEventListener("input",update);update();
      },
      yes:{label:"Обработать",callback:(_event,button)=>({count:integer(button.form.elements.count.value,1,max)})}});
    if(!choice||typeof choice!=="object")return null;
    return {count:integer(choice.count,1,max)};
  }
  panelHTML(actor,now) {
    if(this.tab==="rules")return this.rulesHTML();
    if(this.tab==="inventory")return this.inventoryHTML(actor,now);
    if(this.tab==="effects")return this.mealEffectsHTML(actor);
    if(this.tab==="harvest"){
      const dcs=[...new Set(this.rows.map(r=>creatures.get(r.creatureId)?.dc).filter(v=>v!=null))];
      const choose=button("targets",'<i class="fa-solid fa-crosshairs" aria-hidden="true"></i> Выбрать цели','class="dc-text-action"');
      const rules=`<details class="dc-subtle dc-harvest-rules"><summary>Как считается выход ингредиентов</summary><div class="dc-quality dc-harvest-quality" aria-label="Выход ингредиентов по результату проверки"><div>Ниже Сл. <strong>½ выхода</strong></div><div>Успех <strong>Полный выход</strong></div><div>Сл. + 5 <strong>1½ выхода</strong></div></div><p>Повреждения уменьшают базовый выход вдвое. Дробную часть отбросьте; минимум — одна порция. Время от результата не меняется.</p></details>`;
      if(!this.rows.length)return `<div class="dc-empty dc-empty-operation"><strong>Добавьте туши для разделки</strong><p>${game.user.isGM?"Выберите цели на сцене или добавьте существ из каталога слева.":"Выберите останки на сцене. Мастер также может передать вам бросок в чат."}</p>${choose}</div>${rules}`;
      return `<div class="dc-section-head dc-operation-tools"><span>Туши для разделки</span><div>${choose}${button("clear","Очистить",`class="dc-text-action" ${this.busy?"disabled":""}`)}</div></div><div class="dc-checkline"><i class="fa-solid fa-dice-d20" aria-hidden="true"></i><span>Мудрость (Выживание)</span>${statValue("dc",dcs.length?dcs.join(" / "):"—")}<small>Один бросок на тушу</small></div><div class="dc-queue">${game.user.isGM?this.queueHTML():this.playerSourcesHTML()}</div>${rules}`;
    }
    const inventory=ingredientGroups(actor,now),group=cookingGroup(actor,this.cooking,now)??inventory[0];
    this.cooking.itemId=group?.item.id??"";this.cooking.ingredientKey=group?.key??"";
    const item=group?.item,f=flag(item),c=creatures.get(f?.creatureId),allowed=f?.effectIds||[];
    if(!allowed.includes(this.cooking.effectId))this.cooking.effectId=allowed[0]||"";
    if(!METHODS[this.cooking.method])this.cooking.method="stew";
    const max=clampCooking(this,actor),method=METHODS[this.cooking.method];
    return `<div class="dc-checkline dc-cook-check"><i class="fa-solid fa-dice-d20" aria-hidden="true"></i><span>Мудрость · инструменты повара</span><small>Один бросок на партию</small></div>${!item?'<div class="dc-empty">У персонажа нет ингредиентов. Соберите их или передайте из другого инвентаря.</div>':`
      <div class="dc-recipe-inputs"><label>Ингредиент<select data-cooking="itemId">${options(inventory.map(g=>[g.item.id,`${g.item.name} · ${g.quantity} порц.`]),item.id)}</select></label><label>Порции<span class="dc-count-limit"><input type="number" data-cooking="count" min="1" max="${max}" value="${this.cooking.count}"><span>/ ${max}</span></span></label></div>
      ${ingredientKnowledgeHTML(item,this.knowledgeUser(),game.user)}${f.culinaryPreparation?`<p class="dc-hint">${esc(f.culinaryPreparation)}</p>`:""}
      <div class="dc-methods" role="group" aria-label="Способ готовки">${Object.entries(METHODS).map(([id,m])=>button("method",`<span><i class="fa-solid ${id==="fry"?"fa-fire":"fa-fire-burner"}" aria-hidden="true"></i>${esc(m.name)}</span><small>${statValue("time",`${m.seconds/60} мин`)}</small>`,`${f.culinaryMethods&&!f.culinaryMethods.includes(id)?'disabled title="Этот компонент требует варки или тушения"':''} data-method="${id}" class="dc-method ${this.cooking.method===id?"active":""}" aria-pressed="${this.cooking.method===id}"`)).join("")}</div>
      ${cookingPreviewHTML(cookProficiency(actor))}
      <div class="dc-recipe-meta"><span>${this.freshness(item,now)}</span>${group.items.length>1?`<small>Всего ${group.quantity} порц. в ${group.items.length} партиях · сначала расходуются ближайшие к порче</small>`:""}</div>
`}`;
  }
  freshness(item,now) {
    const f=flag(item);if(!f||!game.user.isGM)return "";
    const seconds=remaining(f,now),paused=Number.isFinite(f.pausedAt),method=f.kind==="dish"?METHODS[f.method]?.name:null;
    if(f.spoiled||seconds<=0)return `<span class="dc-freshness dc-expired" title="${f.kind==='ingredient'?'Приготовленное из этого сырья блюдо вызывает пищевое отравление.':'Просроченное блюдо можно съесть, но оно вызывает пищевое отравление.'}">Срок истёк</span>`;
    const precise=seconds<60?"< 1 мин":duration(Math.floor(seconds/60)*60),hint=[method,`Осталось: ${precise}`,paused?"Магическое хранение: срок приостановлен":""].filter(Boolean).join(" · ");
    return `<span class="dc-freshness" title="${esc(hint)}">${paused?'<i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> ':""}Годен: ${expiryDuration(seconds)}</span>`;
  }
  foodPropertiesHTML(item,actor) {
    const f=flag(item),c=creatures.get(f.creatureId),ids=f.kind==="dish"?[f.effectId].filter(Boolean):f.effectIds??[];
    return ids.map((id,index)=>readableEffect(item,id)?effectDetails(effects.get(id),f.kind==="dish"?f.die:null,f.damage,c,{key:`stock:${actor.uuid}:${item.id}:${id}`,duration:f.kind==="dish"}):`<div class="dc-property-unknown"><i class="fa-solid fa-lock" aria-hidden="true"></i> Неизвестное свойство ${index+1}</div>`).join("");
  }
  inventoryHTML(actor,now) {
    const items=actor.items.filter(i=>flag(i)&&i.system.quantity>0),pending=actor.getFlag(ID,"eating");
    const column=(kind,label,empty)=>`<section class="dc-stock-column dc-${kind}-column" aria-label="${label}"><h3>${label}</h3><div class="dc-stock-list dc-${kind}-list">${items.filter(i=>flag(i).kind===kind).map(i=>this.stockItemHTML(i,actor,now,pending)).join("")||`<div class="dc-empty">${empty}</div>`}</div></section>`;
    return `<div class="dc-stock-notices">${pending?`<article class="dc-effect"><p>Приём пищи не завершён. Сохранённые броски будут использованы повторно.</p>${button("resumeEating","Завершить приём пищи",`data-item="${esc(pending.itemId)}" ${this.busy?"disabled":""}`)}${button("cancelEating","Отменить до бросков",this.busy?"disabled":"")}</article>`:""}
    ${actor.effects?.contents.some(e=>e.getFlag?.(ID,"mealPoison"))?'<p class="dc-warning">Пищевое отравление — до продолжительного отдыха.</p>':""}
</div><div class="dc-food-stock dc-stock-grid" data-stock-actor="${esc(actor.uuid)}">${column("ingredient","Ингредиенты","Ингредиентов пока нет.")}${column("dish","Блюда","Готовых блюд пока нет.")}</div>`;
  }
  stockItemHTML(i,actor,now,pending) {
    const f=flag(i),ok=!f.spoiled&&usable(f,now);return `<article class="dc-stock" data-stock-id="${esc(i.id)}"><div class="dc-stock-head"><strong>${esc(i.name)} <b class="dc-stock-count">× ${f.kind==="ingredient"?Number(foodPortions(i).toFixed(3)):i.system.quantity}</b></strong>${this.freshness(i,now)}</div>${this.foodPropertiesHTML(i,actor)}${f.kind==="dish"?`<div class="dc-stock-food">${!f.effectId?"Без свойства":""}<span>Лечение ${dieValue(f.die,`1d${f.die}`)}${Number(f.chefBonus)?` ${Number(f.chefBonus)>0?"+":"−"} ${Math.abs(Number(f.chefBonus))}`:""}</span></div>`:""}${game.user.isGM&&f.tainted?'<small class="dc-warning">Скрыто: пищевое отравление.</small>':""}<div class="dc-stock-actions">${button("sheet",'<i class="fa-solid fa-book-open" aria-hidden="true"></i>',`data-item="${i.id}" title="Описание" aria-label="Описание"`)}${f.kind==="dish"?button("eat","Съесть порцию",`data-item="${i.id}" ${this.busy||pending&&pending.itemId!==i.id?"disabled":""}`):button("useIngredient","Готовить",`data-item="${i.id}" ${this.busy?"disabled":""}`)}
    ${ok&&f.kind==="ingredient"?`<select data-storage="${i.id}" aria-label="Режим хранения">${options([["raw","Обычное хранение"],["cold","Непрерывный холод"],["preserved","Засолить"]],f.storage)}</select>`:""}${ok?button("pause",'<i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>',`data-item="${i.id}" title="${Number.isFinite(f.pausedAt)?"Снять магию хранения":"Магия хранения"}" aria-label="${Number.isFinite(f.pausedAt)?"Снять магию хранения":"Магия хранения"}" ${this.busy?"disabled":""}`):""}</div></article>`;
  }
  mealEffectsHTML(actor) {
    const meals=mealsOf(actor).filter(m=>mealActive(m)||m.activation?.complete===false);
    return `<section class="dc-meal-effects" aria-label="Эффекты блюд"><header class="dc-section-head"><h3><i class="fa-solid fa-star" aria-hidden="true"></i> Эффекты блюд</h3><span>${activeMeals(actor).length} / ${mealCapacity(actor)} бонусов</span></header>
    <p class="dc-hint">Бонусы от уже съеденных блюд: доступные для использования и действующие.</p>
    <div class="dc-meal-list">${meals.length?meals.map(meal=>`<article class="dc-effect dc-meal-stock"><details class="dc-meal-description" data-detail-key="meal:${esc(actor.uuid)}:${esc(meal.requestId)}"><summary><span class="dc-meal-title"><span class="dc-meal-name">${esc(effects.get(meal.effectId)?.name??meal.name)}</span><small class="dc-meal-source">${esc(meal.name)}</small></span><span class="dc-meal-state"><span class="dc-meal-status" data-state="${meal.activation?.complete===false?"pending":meal.used?"active":"ready"}">${meal.activation?.complete===false?"Нужно завершить":meal.used?"Действует":"Бонус доступен"}</span>${dieValue(meal.die,`1d${meal.die}`)}</span></summary><div class="dc-meal-copy">${effectHTML(effects.get(meal.effectId),meal.die,meal.damage,creatures.get(meal.creatureId),{heading:false})}</div></details><div class="dc-stock-actions">${!meal.used?button("applyMeal",mealActionLabel(meal),`data-meal-id="${esc(meal.requestId)}" ${this.busy?"disabled":""}`):meal.activation&&!meal.activation.complete?button("applyMeal","Завершить применение",`data-meal-id="${esc(meal.requestId)}"`):""}${meal.activation&&!meal.activation.ended?button("endMeal","Завершить действие",`data-meal-id="${esc(meal.requestId)}"`):""}</div></article>`).join(""):'<p class="dc-hint dc-meal-empty">Эффектов от еды пока нет.</p>'}</div>
    <details class="dc-subtle dc-meal-limit" data-detail-key="meal-limit"><summary>Лимит бонусов</summary><p>Без спасброска можно иметь ${mealCapacity(actor)} разных бонусов еды. Сверх лимита: Телосложение, Сл. 10 + новое число бонусов.</p></details>
    ${meals.length?`<details class="dc-subtle dc-meal-repair" data-detail-key="meal-repair:${esc(actor.uuid)}"><summary>Восстановление в листе</summary><p>Если из листа персонажа пропали способности или отметки бонусов еды, восстановите их здесь. Это не перебрасывает кость и не возвращает потраченные бонусы.</p>${button("repairMeal","Восстановить в листе",`data-meal-id="${esc(meals[0].requestId)}" ${this.busy?"disabled":""}`)}</details>`:""}</section>`;
  }
  bindActorControls(root){
    if(!root)return;
    bindActorPickers(root,{actors:ownedActors,onSelect:async(key,uuid)=>{
      if(key.startsWith('source:')){const picker=[...root.querySelectorAll('[data-actor-picker]')].find(p=>p.dataset.actorPicker===key),slot=picker?.closest('.dc-search-assignee')?.querySelector('.dc-search-actor-slot');if(slot)await this.action(slot.dataset.source?'gatherSourceActor':'searchFindActor',{...slot.dataset,actor:uuid});}
      else if(key==='global')await this.action('actor',{uuid});else {await this.run(()=>setGatherActor(this,key,uuid));await this.rerender();}
    },onRemove:async(_key,uuid)=>this.action('searchRemove',{uuid}),options:key=>({omit:key==='global'&&this.section==='hunt'?this.hunt.members:[]}),onError:e=>this.error(e)});
  }
  _onRender() {
    const root=this.element?.querySelector('.dc-layout');if(!root||this.closingCrafts)return;
    scheduleAlchemyAnimation(this);
    for(const input of this.element.querySelectorAll('[data-source-state="mixed"]')){input.indeterminate=true;input.checked=false;}
    this.bindInteractions();
    this.positionAttachments();
    positionAlchemy(this,{open:true});
    this.scheduleHuntRefresh();
    applyOperationBusy(this);if(root.dataset.dcAppBound)return;root.dataset.dcAppBound='true';
    root.addEventListener('toggle',e=>{if(e.target.matches?.('details[data-alchemy-description-profile]'))this.loadAlchemyDescription(e.target).catch(error=>this.error(error));},true);
    root.addEventListener("input",e=>{
      const t=e.target;
      if(t.dataset.field==="alchemyQuery"){this.alchemyQuery=t.value;this.rerender();return;}
      if(t.dataset.gatherQuantity){const job=gatherJobs().find(j=>j.id===t.dataset.job);if(job)gatherEdit(this,job).quantities[t.dataset.gatherQuantity]=Number(t.value);this.gather.quantities[t.dataset.gatherQuantity]=Number(t.value);return;}
      if(t.dataset.gatherJobMinutes){const job=gatherJobs().find(j=>j.id===t.dataset.gatherJobMinutes);if(job)gatherEdit(this,job).minutes=t.value;return;}
      if(t.hasAttribute("data-gather-minutes")){this.gather.minutes=t.value;return;}
      if(t.dataset.field==="knowledgeQuery"){this.knowledgeQuery=t.value;this.rerender();return;}
      if(t.dataset.hunt==="catalogQuery"){this.hunt.catalogQuery=t.value;this.hunt.catalogPage=0;this.rerender();return;}
      if(t.dataset.filter){this.filters[t.dataset.filter]=t.value;this.page=0;this.updateResults();return;}
      if(t.dataset.field==="query"){this.query=t.value;this.page=0;this.updateResults();return;}
      if(t.dataset.field==="actorQuery")return;
      if(t.dataset.cooking&&t.type!=="checkbox"){this.cooking[t.dataset.cooking]=t.type==="number"?Number(t.value):t.value;this.operation=null;if(t.dataset.cooking!=="dishName")this.updateActionDock();}
      if(t.dataset.hunt&&t.type!=="checkbox"){this.hunt[t.dataset.hunt]=t.type==="number"?Number(t.value):t.value;this.huntOperation=null;this.updateActionDock();}
      if(t.dataset.row){const r=this.rows.find(r=>r.key===t.dataset.key);if(r&&t.type!=="checkbox")r[t.dataset.row]=t.type==="number"?Number(t.value):t.value;this.operation=null;this.updateActionDock();if(t.dataset.row==="matchQuery")this.rerender();}
    });
    this.bindActorControls(root);
    positionSourceActorMenus(this);
    root.addEventListener("change",e=>{if(e.target.dataset.field!=="actorQuery")this.change(e).catch(err=>this.error(err));});
    root.addEventListener("click",e=>{const b=e.target.closest("[data-cook]");if(b&&!b.disabled)this.action(b.dataset.cook,b.dataset).catch(err=>this.error(err));});
    root.addEventListener('dragover',e=>{const slot=e.target.closest?.('[data-alchemy-clear]');if(this.section==='alchemy'&&slot&&!slot.disabled){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
    root.addEventListener('drop',e=>dropAlchemy(this,e).catch(err=>this.error(err)));
    root.addEventListener('contextmenu',e=>{const slot=e.target.closest('.dc-search-actor-slot');if(slot){e.preventDefault();e.stopPropagation();if(!slot.disabled&&!this.busy)this.action(slot.dataset.source?'gatherSourceActorClear':'searchFindActorClear',slot.dataset).catch(err=>this.error(err));return;}alchemyContext(this,e).catch(err=>this.error(err));});
  }
  async change(e) {
    if(this.busy)return;const t=e.target;
    if(t.hasAttribute?.('data-search-find-count')||t.dataset.searchFindPool){await craftAction(this,'searchFindChange',{message:t.dataset.message,find:t.dataset.find,...(t.dataset.searchFindPool?{pool:t.dataset.searchFindPool,checked:t.checked}:{count:Number(t.value)})});return;}
    if(await alchemyChange(this,t))return;
    if(t.dataset.clearAll){this.clearAll[t.dataset.clearAll]=t.checked;return;}
    if(t.dataset.gatherRoller){await this.run(()=>setGatherRoller(this,t.dataset.gatherRoller,t.value));await this.rerender();return;}
    if(t.dataset.gatherSourcePool){await this.run(()=>setGatherPool(this,t.dataset.gatherSource,t.dataset.gatherSourcePool,t.checked));await this.rerender();return;}
    if(t.dataset.gatherSourceCount){await this.run(()=>setGatherCount(this,t.dataset.gatherSourceCount,t.value));await this.rerender();return;}
    if(t.dataset.sourcePool){if(t.dataset.sourceWhere==="gather")await this.run(()=>setGatherPool(this,null,t.dataset.sourcePool));else this.hunt.sources[t.dataset.sourcePool]=t.checked;this.huntOperation=null;await this.rerender();return;}
    if(t.dataset.gatherOption){const job=gatherJobs().find(j=>j.id===t.dataset.job);if(job)gatherEdit(this,job).selected[t.dataset.gatherOption]=t.checked;this.gather.selected[t.dataset.gatherOption]=t.checked;return;}
    if(t.dataset.gatherQuantity){const job=gatherJobs().find(j=>j.id===t.dataset.job);if(job)gatherEdit(this,job).quantities[t.dataset.gatherQuantity]=Number(t.value);this.gather.quantities[t.dataset.gatherQuantity]=Number(t.value);return;}
    if(t.dataset.gatherJobMinutes){const job=gatherJobs().find(j=>j.id===t.dataset.gatherJobMinutes);if(job)gatherEdit(this,job).minutes=t.value;return;}
      if(t.hasAttribute("data-gather-minutes")){this.gather.minutes=t.value;return;}
    if(t.dataset.gatherCount){const row=this.gather.rows.find(r=>r.id===t.dataset.gatherCount);if(row)row.count=Math.max(1,Math.min(50,Math.floor(Number(t.value)||1)));invalidateGather(this);await this.rerender();return;}
    if(t.dataset.preyFilter){if(game.user.isGM)this.preyFilters.set(t.dataset.message,t.checked);return;}
    if(t.dataset.field==="knowledgeUserId"){if(game.user.isGM)this.knowledgeUserId=t.value;await this.rerender();return;}
    if(t.dataset.hunt){if(t.dataset.hunt==='noDinosaurs'&&game.user.isGM)await game.settings.set(ID,'noDinosaurs',t.checked);if(t.dataset.hunt==="catalogQuery")return;const catalog=t.dataset.hunt.startsWith("catalog");if(!game.user.isGM&&!catalog)return;this.hunt[t.dataset.hunt]=t.type==="checkbox"?t.checked:t.type==="number"?Number(t.value):t.value;if(catalog)this.hunt.catalogPage=0;else this.huntOperation=null;await this.rerender();return;}
    if(t.dataset.filter){if(this.filters[t.dataset.filter]===t.value)return;this.filters[t.dataset.filter]=t.value;this.page=0;this.updateResults();return;}
    if(t.dataset.field==="rollerId"){await this.selectReceiver(t.value);return;}
    if(t.dataset.field==="clearLogAll"){this.clearLogAll=t.checked;return;}
    if(t.dataset.field==="advanceTime"){this.advanceTime=t.checked;return;}
    if(t.dataset.cooking){this.cooking[t.dataset.cooking]=t.type==="checkbox"?t.checked:t.type==="number"?Number(t.value):t.value;clampCooking(this,await this.actor());if(t.dataset.cooking==="count")t.value=this.cooking.count;this.operation=null;if(t.dataset.cooking==="dishName")return;}
    if(t.dataset.row){const r=this.rows.find(r=>r.key===t.dataset.key);if(r){r[t.dataset.row]=t.type==="checkbox"?t.checked:t.type==="number"?Number(t.value):t.value;if(t.dataset.row==="creatureId"&&r.creatureId&&r.tokenName){const aliases={...this.aliases(),[normalize(r.tokenName)]:r.creatureId};await game.settings.set(ID,"aliases",aliases);}}this.operation=null;}
    if(t.dataset.storage){const actor=await this.actor(),preserving=t.value==="preserved",content=`<p>${t.value==="cold"?"Включить непрерывное охлаждение? Оно не восстанавливает испорченное сырьё.":"Прекратить охлаждение? Снова будет действовать срок 12 часов от гибели. Если он прошёл, сырьё считается испорченным, а приготовленное из него блюдо вызывает пищевое отравление."}</p>`;
      const item=actor?.items.get(t.dataset.storage);if(!item)throw new Error("Ингредиент отсутствует.");
      const answer=preserving?await this.confirmPreservation(item):await foundry.applications.api.DialogV2.confirm({window:{title:"Хранение"},content});
      if(answer){const payload={actorUuid:actor.uuid,itemId:item.id,mode:t.value,confirmed:true,...(preserving?answer:{advanceTime:false})},key=JSON.stringify(payload);
        if(!this.storageOperations.has(key))this.storageOperations.set(key,foundry.utils.randomID());
        const result=await this.run(()=>request("storage",payload,this.storageOperations.get(key)));if(result)this.storageOperations.delete(key);
      }}
    if(t.dataset.cooking||t.dataset.row||t.dataset.storage)this.rerender();
  }
  add(c,tokens=[],tokenName="",matchQuery="") {
    const prior=!tokens.length&&this.rows.find(r=>r.creatureId===c?.id&&!r.tokens.length);
    if(prior){prior.count=Math.min(50,prior.count+1);return;}
    this.rows.push({key:foundry.utils.randomID(),creatureId:c?.id||"",count:tokens.length||1,tokens,tokenName,matchQuery:matchQuery||tokenName,ageHours:0,storage:"raw",base:4,damage:""});this.operation=null;
  }
  importTokens(tokens) {
    let added=0,unmatched=0;
    for(const t of tokens){if(this.rows.some(r=>r.tokens.includes(t.document.uuid)))continue;
      const matched=matchToken(database.creatures,t,this.aliases());const c=matched.selected;this.add(c,[t.document.uuid],t.name,t.name);const row=this.rows.at(-1);row.matchReasons=matched.candidates.find(x=>x.creature.id===c?.id)?.reasons??[];added++;if(!c)unmatched++;
    }
    if(unmatched)ui.notifications.info?.(`Добавлено токенов: ${added}. Для ${unmatched} выберите вид существа в списке останков.`);
  }
  async run(fn) {
    if(this.busy)return;this.busy=true;applyOperationBusy(this);
    try{const result=await fn();if(result){this.log.push(...(result.lines||[]));this.log=this.log.slice(-100);if(result.warning){this.log.push(result.warning);ui.notifications.warn?.(result.warning);}this.operation=null;}return result;}
    finally{this.busy=false;applyOperationBusy(this);if(this.section==='hunt')this.refreshRequests();else this.rerender();}
  }
  error(e){console.error(ID,e);this.log.push(e.message);ui.notifications.error(e.message);this.rerender();}
  async action(action,data) {
    if(this.busy&&!navigationAction(action))return;
    if(!game.user.isGM&&(action.startsWith("hunt")||["openTask","clearHistory","clearHuntHistory"].includes(action)||action==="tab"&&data.tab==="requests"||action==="section"&&data.section==="hunt")){
      if(action==="openTask"||action==="huntOpen")ui.notifications.info?.("Проверка доступна в карточке чата.");return;
    }
    if(await craftAction(this,action,data))return;
    if(action==="settings"){await openCraftsSettings();return;}
    if(action==="toggleDrawer"){await this.toggleDrawer();return;}
    if(action==="toggleLog"){await this.toggleLog();return;}
    if(action==="clearLogHistory"){
      if(!game.user.isGM)return;
      const all=this.clearLogAll,activityIds=this.activities.filter(r=>all||r.status==="applied").map(r=>r.id);
      const yes=await foundry.applications.api.DialogV2.confirm({window:{title:"Очистить историю журнала"},content:`<p>${all?"Убрать все записи журнала, включая неучтённые длительности? Их кнопки добавления времени исчезнут.":"Убрать учтённые записи журнала? Неучтённые длительности и записи с неподтверждённым временем сохранятся."}</p><p>Часы мира, предметы и сообщения чата не изменятся.</p>`,rejectClose:false});
      if(!yes)return;
      this.busy=true;await this.refreshActivities();
      try{await request("activityArchiveHistory",{confirmed:true,all,activityIds});this.log=[];this.clearLogAll=false;}
      finally{this.busy=false;await this.refreshActivities();}return;
    }
    if(action==="activityTime"||action==="activityAcknowledge"||action==="activityTimeGroup"){
      if(!game.user.isGM)return;
      this.busy=true;await this.refreshActivities();
      try{const result=await request(action,action==='activityTimeGroup'?{activityIds:JSON.parse(data.activityIds??'[]')}:{activityId:data.activityId});if(result.warning)ui.notifications.warn?.(result.warning);}
      finally{this.busy=false;await this.refreshActivities();}return;
    }
    if(action==="huntView"){if(this.section!=="hunt")return;const view=["search","rules","catalog"].includes(data.view)?data.view:"results";if(this.hunt.view===view)return;this.hunt.view=view;await this.rerender();return;}
    if(action==="huntCatalogPage"){this.hunt.catalogPage=Number(data.page)||0;await this.rerender();return;}
    if(action==="huntOpen"){this.section="hunt";this.hunt.view="search";this.hunt.focused=data.message;this.reference="requests";await this.rerender();return;}
    if(action==="method"){if(!METHODS[data.method])return;this.cooking.method=data.method;clampCooking(this,await this.actor());this.operation=null;await this.rerender();return;}
    if(action==="huntRoll"){await this.rollHunt(data.message,data.actor);return;}
    if(action==="huntSelect"){
      if(!game.user.isGM)return;const t=huntData(await fromUuid(data.message)),noDinosaurs=this.preyFilters.get(data.message)??t?.selectionOptions?.noDinosaurs??t?.settings.noDinosaurs??false;
      const key=JSON.stringify([data.message,data.refresh,data.pool,noDinosaurs]);let operation=this.selectionOperations.get(key);
      if(!operation){operation=foundry.utils.randomID();this.selectionOperations.set(key,operation);}
      const result=await this.run(()=>request("huntSelect",{messageUuid:data.message,refresh:data.refresh==="true",pool:data.pool,noDinosaurs},operation));
      if(result){this.selectionOperations.delete(key);this.preyFilters.delete(data.message);await this.rerender();}return;
    }
    if(action==="clearHistory"){
      if(!game.user.isGM)return;const all=this.clearAll.tasks;
      const yes=await foundry.applications.api.DialogV2.confirm({window:{title:"Очистить список запросов"},content:all?"<p>Убрать все запросы разделки и заявки сбора из списка? Текущие действия останутся в чате; предметы, броски и резервы сохранятся.</p>":"<p>Убрать завершённые запросы разделки и заявки сбора из списка?</p>"});
      if(yes){await this.run(()=>request("gatherArchiveHistory",{confirmed:true,all}));this.focusedTask=null;if(all||this.gather.jobId&&!gatherJobs().some(j=>j.id===this.gather.jobId)){const sources=this.gather.sources;this.gather={...newGather(),sources};}this.clearAll.tasks=false;await this.rerender();}return;
    }
    if(action==="clearHuntHistory"){
      if(!game.user.isGM)return;const all=this.clearAll.hunt;
      const yes=await foundry.applications.api.DialogV2.confirm({window:{title:"Очистить список поиска"},content:all?"<p>Убрать все результаты и запросы поиска из списка? Карточки чата, броски и находки сохранятся.</p>":"<p>Убрать завершённые и отменённые поиски из списка?</p>"});
      if(yes){await this.run(()=>request("huntArchiveHistory",{confirmed:true,all}));this.hunt.focused=null;this.clearAll.hunt=false;await this.rerender();}return;
    }
    if(action==="resetKnowledge"){
      if(!game.user.isGM)return;const user=game.users.get(data.user),all=this.clearAll.knowledge;if(!user&&!all)return;
      const yes=await foundry.applications.api.DialogV2.confirm({window:{title:"Сбросить изученные свойства"},content:all?"<p>Сбросить изученные свойства для всех? Предметы в инвентарях сохранятся.</p>":`<p>Сбросить изученные свойства игрока <strong>${esc(characterLabel(user))}</strong>? Предметы в инвентаре сохранятся.</p>`});
      if(yes){await this.run(()=>request("knowledgeReset",{userId:user?.id,confirmed:true,all}));this.clearAll.knowledge=false;await this.rerender();}return;
    }
    if(action==="huntStatblock"){
      if(!game.user.isGM)return;const t=huntData(await fromUuid(data.message)),entry=t?.result?.selection?.entries.find(e=>e.creatureId===data.creature);
      const spec=entry?.craftId?craftCatalog.creatures.find(c=>c.id===entry.craftId):creatures.get(entry?.creatureId),document=spec?(await resolveCompendium("Actor",spec))?.document:null;
      if(!document?.sheet)throw new Error("Статблок не найден. Проверьте, установлен ли исходный компендиум.");document.sheet.render(true);return;
    }
    if(action==="huntHarvest"){
      if(!game.user.isGM)return;const t=huntData(await fromUuid(data.message)),selection=t?.result?.selection;
      if(selection?.status!=="selected")throw new Error("Нет подобранных туш.");
      const minutes=selection.entries.reduce((sum,e)=>sum+harvestMinutes(creatures.get(e.creatureId),e.base)*e.count,0);
      const choice=await this.confirmTask("Разделка добычи",`<p>${selection.requiresEncounter?"Подтвердите, что встреча завершена и вся указанная добыча получена.":"Подготовить броски разделки полученной добычи?"}</p><p>${selection.entries.map(e=>`${esc(e.name)} × ${e.count}`).join("<br>")}</p>`,minutes);
      if(!choice)return;
      const result=await this.run(()=>request("huntHarvest",{messageUuid:data.message,rollerId:data.roller==="gm"?game.user.id:data.receiver||undefined,confirmed:true,advanceTime:false}));
      if(result?.messageUuid){this.section="hunt";this.gather.view="search";this.tab="harvest";this.reference="requests";this.focusedTask=result.messageUuid;await this.rerender();if(data.roller==="gm")await this.rollTask(result.messageUuid);}return;
    }
    if(action==="huntCancel"){await request("huntCancel",{messageUuid:data.message});this.refreshRequests();return;}
    if(action==="huntOwn"||action==="huntSend"){
      const own=action==="huntOwn",actors=ownedActors().filter(a=>this.hunt.members.includes(a.uuid));
      if(!actors.length)throw Error("Добавьте участников поиска.");
      const participants=actors.map(actor=>({actorUuid:actor.uuid,rollerId:own?game.user.id:actorRoller(actor).id}));
      const key=JSON.stringify([participants,this.hunt]);if(this.huntOperation?.key!==key)this.huntOperation={id:foundry.utils.randomID(),key};
      const result=await this.run(()=>request("huntCreate",{...this.hunt,level:huntLevel(this,actors[0]),participants},this.huntOperation.id));
      if(result){this.huntOperation=null;this.hunt.focused=result.messageUuid;this.hunt.view="search";this.refreshRequests();if(own)for(const p of participants){const rolled=await this.rollHunt(result.messageUuid,p.actorUuid);if(!rolled)break;}}return;
    }
    if(action==="actor"){
      const actor=ownedActors().find(a=>a.uuid===data.uuid);if(!actor)throw new Error("Исполнитель недоступен: нужны права владельца.");
      if(this.section==='gather')await setGatherActor(this,null,actor.uuid);
      this.actorUuid=actor.uuid;this.actorInitialized=true;this.actorQuery=null;this.actorSearchOpen=false;this.operation=null;this.huntOperation=null;this.syncReceiver(actor);this.receiverActorUuid=actor.uuid;await this.rerender();return;
    }
    if(action==="resetFilters"){this.filters={type:"",size:"",min:"",max:""};this.page=0;this.rerender();return;}
    if(action==="openTask"){await restoreGatherTask(data.message);this.reference="requests";this.focusedTask=data.message;await this.rerender();return;}
    if(action==="taskRoll"){await this.rollTask(data.message,data.entry);return;}
    if(action==="taskCancel"){await request("taskCancel",{messageUuid:data.message});this.rerender();return;}
    if(action==="page"){this.page=Number(data.page)||0;this.updateResults();return;}
    if(action==="add"){this.add(creatures.get(data.id));this.rerender();return;}
    if(action==="remove"){this.rows=this.rows.filter(r=>r.key!==data.key);this.operation=null;this.rerender();return;}
    if(action==="clear"){this.rows=[];this.operation=null;this.rerender();return;}
    if(action==="targets"){await picker.start(this,tokens=>this.importTokens(tokens));return;}
    if(action==="tab"){if(this.section!=="kitchen"||!["harvest","cook","inventory","requests","rules","catalog","effects"].includes(data.tab))return;if(data.tab==='requests'){this.reference='requests';await this.rerender();return;}if(this.tab===data.tab)return;this.tab=data.tab;await this.rerender();return;}
    const actor=await this.actor();if(!actor?.isOwner)throw new Error("Выберите принадлежащего вам персонажа.");
    if(action==="sheet"){actor.items.get(data.item)?.sheet.render(true);return;}
    if(action==="useIngredient"){this.cooking.itemId=data.item;this.tab="cook";this.rerender();return;}
    if(action==="markUsed"){await this.run(()=>request("markUsed",{actorUuid:actor.uuid}));return;}
    if(action==="applyMeal"){await this.run(()=>activateMeal(actor,{mealId:data.mealId}));return;}
    if(action==="repairMeal"){await this.run(()=>request("mealRepair",{actorUuid:actor.uuid,mealId:data.mealId}));return;}
    if(action==="endMeal"){await this.run(()=>request("mealEnd",{actorUuid:actor.uuid,mealId:data.mealId}));return;}
    if(action==="pause"){const ok=await foundry.applications.api.DialogV2.confirm({window:{title:"Магическое хранение"},content:"<p>Изменить магическое хранение? Включайте его, только если подходящая магия уже действует.</p>"});if(ok)await this.run(()=>request("storage",{actorUuid:actor.uuid,itemId:data.item,mode:"pause",confirmed:true}));return;}
    if(action==="cancelEating"){await this.run(()=>request("eatCancel",{actorUuid:actor.uuid}));return;}
    if(action==="resumeEating"){await this.run(()=>consumeDish(actor,data.item));return;}
    if(action==="eat"){await this.eat(actor,data.item);return;}
    if(action==="harvest"||action==="sendTask"){
      if(!this.rows.length)throw new Error("Выберите туши.");
      if(this.operation?.kind!=="taskCreate")this.operation={kind:"taskCreate",id:foundry.utils.randomID()};
      const result=await this.run(()=>request("taskCreate",{actorUuid:actor.uuid,rollerId:action==="sendTask"?this.rollerId:game.user.id,rows:this.rows},this.operation.id));
      if(!result)return;this.rows=[];this.focusedTask=game.user.isGM?result.messageUuid:null;this.tab=game.user.isGM?"cook":"inventory";if(game.user.isGM)this.reference="requests";await this.rerender();
      if(action==="harvest")await this.rollTask(result.messageUuid);
      return;
    }

    if(action==="cook"){
      const c=this.cooking;integer(c.count,1,METHODS[c.method].max);
      const group=cookingGroup(actor,c);if(!group||group.quantity<c.count)throw new Error("Недостаточно ингредиента.");c.itemId=group.item.id;c.ingredientKey=group.key;
      if(this.operation?.kind!=="cook")this.operation=null;
      await this.run(async()=>{
        const op=this.operation??={id:foundry.utils.randomID(),kind:"cook",rolls:{}};
        if(!op.rolls.cook){const check=await nativeCheck(actor,"cook",op.id);if(!check)return null;op.rolls.cook=check;}
        const result=await request("cook",{actorUuid:actor.uuid,...c,randomEffect:true,learningUserId:game.user.isGM?this.rollerId||game.user.id:game.user.id,rollUuid:op.rolls.cook.uuid},op.id);this.tab="inventory";return result;
      });
    }
  }
  async eat(actor,itemId) {
    itemId=resolveFoodId(actor,itemId);
    const food=flag(actor.items.get(itemId)),hasEffect=effects.has(food?.effectId),current=activeMeals(actor),count=current.length,capacity=mealCapacity(actor),replaces=hasEffect&&current.some(m=>mealIdentity(m)===mealIdentity(food)),nextCount=count+(hasEffect&&!replaces?1:0),overflow=hasEffect&&nextCount>capacity;
    const choice=await this.confirmTask("Съесть порцию",`<p>Съесть одну порцию? ${hasEffect?`Блюдо восстановит хиты и даст своё свойство.${replaces?" Такое свойство уже есть: новое заменит его.":""}${overflow?` Потребуется спасбросок Телосложения Сл. ${10+nextCount}.`:""}`:"Блюдо без свойства: только лечение, без спасброска от переедания."}</p>`,10);
    if(!choice)return;
    return this.run(()=>consumeDish(actor,itemId));
  }
  async rollHunt(messageUuid,actorUuid){return rollHunting(messageUuid,{actorUuid,onRefresh:()=>this.refreshRequests()});}
  async close(options){
    this.closingCrafts=true;this.renderRevision++;
    this.lastRenderHTML=null;this.lastRenderContent=null;this.lastRenderRoot=null;
    try{
      clearTimeout(this.alchemyAnimationTimer);clearTimeout(this.requestRefreshTimer);clearTimeout(this.huntRefreshTimer);clearTimeout(this.activityRefreshTimer);clearTimeout(this.workflowRefreshTimer);
      await picker.stop(false);const result=await super.close(options);this.unbindInteractions?.();return result;
    }finally{this.closingCrafts=false;}
  }
  refresh(){
    this.refreshDirty=true;
    if(!this.rendered||this.closingCrafts||this.busy||this.minimized||this.interactionPending||!this.element?.querySelector('.dc-layout')||this.element.contains(document.activeElement))return;
    if(this.backgroundRefresh)return this.backgroundRefresh;
    this.backgroundRefresh=(async()=>{
      while(this.refreshDirty&&this.rendered&&!this.closingCrafts&&!this.busy&&!this.minimized&&!this.interactionPending&&this.element?.querySelector('.dc-layout')&&!this.element.contains(document.activeElement)){
        this.refreshDirty=false;const element=this.element,revision=this.renderRevision,context=await this._prepareContext(),html=await this._renderHTML(context);
        if(!this.rendered||this.closingCrafts||this.element!==element||!element.querySelector('.dc-layout')||this.busy||this.minimized||this.interactionPending||element.contains(document.activeElement)||revision!==this.renderRevision){this.refreshDirty=true;break;}
        const content=this.window?.content??element.querySelector('.window-content');if(!content)break;
        this._replaceHTML(html,content);this._onRender();
      }
    })().catch(e=>console.warn(ID,"Background refresh failed",e)).finally(()=>{this.backgroundRefresh=null;});
    return this.backgroundRefresh;
  }
}
let app;
export function getApp(){return app??=new CraftsApp();}
export async function openCrafts({actorUuid,itemId,token,taskUuid,huntUuid,section}={}) {
  await loadDatabase();const a=getApp(),opening=!a.rendered||a.minimized;
  if(!a.busy&&!taskUuid&&(actorUuid||!game.user.isGM)){a.actorUuid=actorUuid??defaultActor()?.uuid??null;a.actorInitialized=true;a.actorQuery=null;a.actorSearchOpen=false;a.operation=null;}
  if(["hunt","gather","kitchen","alchemy"].includes(section))a.section=section==='gather'?'hunt':section;
  if(itemId){a.section="kitchen";a.cooking.itemId=itemId;a.tab="cook";}
  if(token){if(a.busy)throw new Error("Дождитесь завершения текущей операции.");if(game.user.isGM)await importGatherTargets(a,[token]);else{a.section="kitchen";a.importTokens([token]);a.tab="harvest";}}
  if(taskUuid&&game.user.isGM){await restoreGatherTask(taskUuid);a.reference="requests";a.focusedTask=taskUuid;}
  if(huntUuid&&game.user.isGM){a.section="hunt";a.hunt.focused=huntUuid;a.hunt.view="search";a.reference="requests";}
  if(!game.user.isGM&&(taskUuid||huntUuid)){a.section="kitchen";a.tab="inventory";ui.notifications.info?.("Проверка доступна в карточке чата.");}
  await a.render({force:true});if(a.minimized)await a.maximize();if(opening)a.centerOnScreen();return a;
}
