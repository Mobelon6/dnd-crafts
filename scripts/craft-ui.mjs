import {alchemyRulesHTML,gatheringRulesHTML} from './alchemy-rules-ui.mjs';
import {renderAlchemy,alchemyDock,alchemyCatalogHTML,alchemyEffectsHTML} from './alchemy-ui.mjs';
import {actorPickerHTML} from './actor-picker.mjs';
import {esc} from './rules.mjs';
import {huntingHTML,huntingRulesHTML} from './hunting-ui.mjs';
import {SOURCE_LABELS,SOURCE_ICONS} from './search-rules.mjs';
import {actionDockHTML} from './action-ui.mjs';
import {notificationDot} from './notifications.mjs';
import {aggregateSources} from './gather-selection.mjs';
import {requestPanelHTML} from './request-panel.mjs';
const button=(action,label,extra='')=>`<button type="button" data-cook="${action}" ${extra}>${label}</button>`;
export const newGather=()=>({view:'search',sources:{hunt:false,alchemy:false,loot:false},rows:[],resources:[],resourceSources:{},resourceAssignments:{},jobId:null,operation:null,selected:{},quantities:{},minutes:''});
export function sourceControls(s,where,records=null){
 const states=records?aggregateSources(records.filter(r=>!r.locked),s):null;
 return `<div class="dc-source-pools" role="group" aria-label="Виды ${where==='hunt'?'поиска':'сбора для всех'}">${Object.entries(SOURCE_LABELS).map(([key,name])=>{const state=states?.[key]??(s[key]?'checked':'empty');return `<label class="dc-check ${state==='mixed'?'dc-source-mixed':''}" title="${state==='mixed'?'Выбрано для части источников; нажмите, чтобы снять у всех':name}"><input type="checkbox" aria-label="${name}" data-source-pool="${key}" data-source-where="${where}" data-source-state="${state}" aria-checked="${state==='mixed'?'mixed':state==='checked'}" ${state==='checked'?'checked':''}><i class="fa-solid ${SOURCE_ICONS[key]}" aria-hidden="true"></i>${where==='hunt'?'':name}</label>`;}).join('')}</div>`;
}
export function referenceButton(app,view,icon,label){return button('reference',`<i class="fa-solid ${icon}" aria-hidden="true"></i>${view==='requests'?notificationDot('requests'):''}`,`data-view="${view}" ${view==='requests'?'data-notification-key="requests" data-notification-label="Все запросы"':''} class="dc-reference-button ${app.reference===view?'active':''}" aria-label="${esc(label)}" title="${esc(label)}" aria-expanded="${app.reference===view}" aria-controls="dc-reference-panel"`);}
export function sectionTools(app){return ['kitchen','alchemy'].includes(app.section)?`<span class="dc-section-tools">${referenceButton(app,'catalog','fa-book-open',app.section==='kitchen'?'Каталог ингредиентов':'Алхимический каталог')}${referenceButton(app,'effects','fa-star',app.section==='kitchen'?'Эффекты блюд':'Алхимические эффекты')}</span>`:'';}
function rules(app){
 if(app.section==='hunt')return huntingRulesHTML(app.hunt)+gatheringRulesHTML();
 if(app.section==='kitchen')return app.rulesHTML();
 return alchemyRulesHTML();
}
function alchemyCatalog(app,actor){return alchemyCatalogHTML(app,actor);}
export function referenceHTML(app,actor){
 const names={requests:'Все запросы',rules:'Правила',catalog:app.section==='kitchen'?'Кулинарный каталог':'Алхимический каталог',effects:app.section==='kitchen'?'Эффекты блюд':'Алхимические эффекты'};
 let body='';
 if(app.reference==='requests')body=requestPanelHTML(app);
 else if(app.reference==='rules')body=rules(app);
 else if(app.reference==='catalog')body=app.section==='alchemy'?alchemyCatalog(app,actor):app.personalCatalogHTML();
 else if(app.reference==='effects')body=app.section==='kitchen'&&actor?app.mealEffectsHTML(actor):alchemyEffectsHTML(actor);
 return `<aside class="dc-reference-drawer ${app.reference?'is-open':'is-closed'}" aria-label="Правая справочная панель"><div class="dc-reference-clip" ${app.reference?'':'inert'}><section id="dc-reference-panel" class="dc-reference-panel"><header><strong>${esc(names[app.reference]||'Справка')}</strong>${button('closeReference','<i class="fa-solid fa-xmark" aria-hidden="true"></i>','aria-label="Закрыть правую панель"')}</header><div class="dc-reference-body">${body}</div></section></div></aside>`;
}
export function gatherSourceHTML(app){return `<section class="dc-source"><div class="dc-source-controls"><h3>Бестиарий</h3><input type="search" data-field="query" value="${esc(app.query)}" placeholder="Русское / английское имя" aria-label="Найти существо">${app.filtersHTML()}<div class="dc-active-filters">${app.filterSummaryHTML()}</div><div class="dc-search-info">${app.resultsInfoHTML()}</div></div><div class="dc-results">${app.resultsHTML()}</div><div class="dc-pagination">${app.paginationHTML()}</div></section>`;}
export function alchemyHTML(app,actor){return renderAlchemy(app,actor,sectionTools(app));}
export function craftDockHTML(app,actor,now,gm){
 if(app.section==='hunt')return '';
 if(app.section==='alchemy')return alchemyDock(app,actor,gm);
 return actionDockHTML(app,actor,now,gm);
}
export async function craftAppHTML(app,{actors,actor,now}){
 if(app.section==='gather')app.section='hunt';
 const master=game.user.isGM,gm=[...game.users].some(u=>u.active&&u.isGM),names={hunt:'Поиск и сбор',gather:'Сбор',kitchen:'Кухня',alchemy:'Алхимия'};
 const modes=`<nav class="dc-mode-tabs" aria-label="Разделы ремёсел">${[['hunt','fa-dice-d20'],['kitchen','fa-utensils'],['alchemy','fa-flask']].filter(([id])=>master||['kitchen','alchemy'].includes(id)).map(([id,icon])=>button('section',`<i class="fa-solid ${icon}" aria-hidden="true"></i>${['hunt','gather'].includes(id)?notificationDot(id==='hunt'?'requests':id):''}`,`data-section="${id}" ${['hunt','gather'].includes(id)?`data-notification-key="${id==='hunt'?'requests':id}" data-notification-label="${names[id]}"`:''} class="${app.section===id?'active':''}" aria-pressed="${app.section===id}" aria-label="${names[id]}" title="${names[id]}"`)).join('')}<span class="dc-section-tools">${master?referenceButton(app,'requests','fa-question','Все запросы'):''}${referenceButton(app,'rules','fa-book','Правила: '+names[app.section])}</span></nav>`;
 const group=app.section==='hunt',members=actors.filter(a=>app.hunt.members.includes(a.uuid));
 const picker=actorPickerHTML({key:'global',label:group?'Участники поиска':'Исполнитель',actor,selected:[],multiple:group,disabled:group&&app.busy,global:true,placeholder:'Имя актёра'});
 const drawer=master&&app.section==='hunt'?`<div class="dc-gm-drawer ${app.gmDrawerOpen?'is-open':'is-closed'}"><div id="dc-gm-panel" class="dc-gm-panel-clip" ${app.gmDrawerOpen?'':'inert'}><aside class="dc-gm-sidebar">${gatherSourceHTML(app)}</aside></div></div>`:'';
 const bestiary=master&&app.section==='hunt'?button('toggleDrawer','<i class="fa-solid fa-dragon" aria-hidden="true"></i>',`class="dc-bestiary-toggle ${app.gmDrawerOpen?'active':''}" aria-controls="dc-gm-panel" aria-expanded="${app.gmDrawerOpen}" title="Бестиарий" aria-label="Бестиарий"`):'';
 let workspace;
 if(group)workspace=huntingHTML(app,actor,{picker,members});
 else if(app.section==='alchemy')workspace=alchemyHTML(app,actor);
 else workspace=`<div class="dc-columns"><section class="dc-work"><nav class="dc-tabs">${[['cook','Готовка'],['inventory','Запасы']].map(([id,name])=>button('tab',name,`data-tab="${id}" class="${app.tab===id?'active':''}" aria-pressed="${app.tab===id}"`)).join('')}${sectionTools(app)}</nav><div class="dc-work-body ${app.tab==='inventory'?'dc-inventory-body':''}">${!actor?'<div class="dc-empty">Выберите исполнителя.</div>':app.panelHTML(actor,now)}</div></section></div>`;
 return `<div class="dc-layout ${master?'dc-with-gm':'dc-player'}">${drawer}${bestiary}<div class="dc-shell"><header class="dc-top">${modes}</header>${group?'':`<div class="dc-assignees">${picker}</div>`}${!gm?'<div class="dc-warning">Нужен подключённый мастер.</div>':''}<div class="dc-workspace">${workspace}</div><div class="dc-dock-slot">${craftDockHTML(app,actor,now,gm)}</div></div>${referenceHTML(app,actor)}${app.logDrawerHTML()}</div>`;
}
