import {statValue} from "./visibility.mjs";
import {cookingGroup} from "./food-stacks.mjs";
import {donorTimeMultiplier} from './donor-work.mjs';
import {ID,BLOCKED,METHODS,esc,taskDuration} from "./rules.mjs";
import {creatures,flag,characterLabel} from "./data.mjs";
import {huntSettings,hunterLevel} from "./hunting-rules.mjs";

export const activityIcon=mode=>`<span class="dc-activity-icon dc-activity-${mode}" aria-hidden="true"></span>`;

// UI readiness mirrors the fields that the service validates. The service
// remains authoritative; elapsed time never makes an old task ready again.
export function actionState(app,actor,now,gm){
 const mode=app.section==="hunt"?"hunt":app.tab;
 if(mode==="hunt"?app.hunt.view!=="search":!["cook","harvest"].includes(mode))return null;
 let reason=app.busy?"Выполняется операция…":!gm?"Нужен подключённый мастер":!actor?.isOwner?"Выберите исполнителя из подсказок":"";
 let minutes=0;
 if(mode==="cook"){
  const c=app.cooking,group=actor?cookingGroup(actor,c,now):null,item=group?.item,f=flag(item),method=METHODS[c.method];minutes=(method?.seconds??0)/60;
  if(!reason)reason=!item||f?.kind!=="ingredient"?"Выберите ингредиент":!Number.isInteger(c.count)||c.count<1?"Укажите целое число порций":!method||c.count>method.max?"Уменьшите партию или смените способ":c.count>group.quantity?"Недостаточно ингредиента":!f.effectIds?.some(id=>!BLOCKED.has(id))?"У ингредиента нет доступных свойств":"";
 }else if(mode==="harvest"){
  minutes=app.rows.reduce((n,r)=>n+(creatures.get(r.creatureId)?.harvest?.minutes??0)*donorTimeMultiplier(actor)*Number(r.count||0),0);
  const ledger=game.settings.get(ID,"ledger");
  if(!reason)reason=!app.rows.length?"Выберите туши для разделки":app.rows.some(r=>!creatures.has(r.creatureId))?"Укажите вид каждой туши":app.rows.some(r=>BLOCKED.has(creatures.get(r.creatureId)?.effect))?"В очереди есть непригодное существо":app.rows.some(r=>!Number.isInteger(r.count)||r.count<1||r.count>50)?"Укажите количество туш от 1 до 50":app.rows.some(r=>!Number.isFinite(Number(r.ageHours))||Number(r.ageHours)<0)?"Проверьте возраст останков":app.rows.some(r=>r.tokens.some(id=>ledger?.harvested?.[id]))?"Эти останки уже разделаны":"";
 }else{
  minutes=60;
  if(!reason&&Array.isArray(app.hunt.members)){if(!app.hunt.members.length)reason='Добавьте участников поиска';else if(!Object.values(app.hunt.sources??{}).some(Boolean))reason='Выберите цели поиска';}
  if(!reason)try{huntSettings({...app.hunt,level:hunterLevel(actor)??app.hunt.level});}catch(e){reason=e.message;}
 }
 let primaryReason=reason;
 if(!primaryReason&&["harvest","hunt"].includes(mode)&&game.user.isGM&&!(mode==='hunt'&&Array.isArray(app.hunt.members))){
  const player=game.users.get(app.rollerId);
  primaryReason=!player||player.isGM?"Выберите игрока или бросьте мастером":!player.active?"Игрок не в сети · доступен бросок мастером":!actor.testUserPermission(player,"OWNER")?"У игрока нет прав на исполнителя":"";
 }
 return {mode,minutes,reason,primaryReason,action:mode==="hunt"?"huntSend":mode==="cook"?"cook":game.user.isGM?"sendTask":"harvest",label:mode==="hunt"?"Передать броски":mode==="cook"?"Приготовить":game.user.isGM?"Отправить броски":"Разделать",gmAction:game.user.isGM&&mode!=="hunt"?(mode==="cook"?"cook":"harvest"):null};
}
export function searchActionHTML(app,actor,now,gm){
 const s=actionState(app,actor,now,gm),reason=s?.primaryReason||(!s?'Поиск недоступен':'');
 return `<button type="button" class="dc-search-d20" data-cook="huntSend" aria-label="Передать броски поиска" title="${esc(reason||'Передать броски Выживания участникам поиска')}" ${reason?'disabled':''}><i class="fa-solid fa-dice-d20" aria-hidden="true"></i></button>`;
}
export function actionDockHTML(app,actor,now,gm){
 const s=actionState(app,actor,now,gm);if(!s)return "";
 const group=s.mode==="hunt"&&Array.isArray(app.hunt.members);
 const hint=s.primaryReason||(group?`Участников: ${app.hunt.members.length} · среднее итоговых бросков`:s.mode==="cook"?"Мудрость · инструменты повара":game.user.isGM?`Игроку: ${characterLabel(game.users.get(app.rollerId))}`:"Мудрость (Выживание)");
 const title=s.primaryReason||(s.mode==="hunt"?"Передать проверку Выживания в чат игроку":s.mode==="cook"?"Бросить и приготовить блюдо":game.user.isGM?"Отправить броски разделки в чат игроку":"Бросить и разделать туши");
 const count=s.mode==="harvest"?app.rows.reduce((n,r)=>n+Number(r.count||0),0):s.mode==="cook"?app.cooking.count:0;
 const hasWork=s.mode==="hunt"||s.mode==="harvest"&&app.rows.length>0||s.mode==="cook"&&!!actor?.items.get(app.cooking.itemId);
 const summary=hasWork?`${s.mode==="harvest"?`<span>Туш: ${count}</span>`:s.mode==="cook"?statValue("portions",count):""}${statValue("time",taskDuration(s.minutes))}${group?`<small>${app.hunt.members.length} уч.</small>`:""}`:"";
 if(s.mode==='cook')return `<footer class="dc-action-dock dc-cook-dock" data-activity="cook"><label class="dc-dock-name"><input data-cooking="dishName" aria-label="Название блюда" maxlength="100" value="${esc(app.cooking.dishName)}" placeholder="Название блюда" title="Свое название; пустое поле — случайное"></label><div class="dc-cook-rail" aria-live="polite">${statValue('portions',count)}${statValue('time',taskDuration(s.minutes))}</div><div class="dc-action-orbit" data-ready="${!s.primaryReason}"><button type="button" class="dc-action-main" data-cook="cook" aria-label="${esc(title)}" title="${esc(title)}" ${s.primaryReason?'disabled':''}>${activityIcon('cook')}</button></div></footer>`;
 return `<footer class="dc-action-dock dc-footer" data-activity="${s.mode}"><div class="dc-action-caption" aria-live="polite"><strong>${s.label}</strong>${summary?`<span class="dc-action-summary dc-stats">${summary}</span>`:""}${s.mode==="hunt"?"":`<small>${esc(hint)}</small>`}</div><div class="dc-action-orbit" data-ready="${!s.primaryReason}"><button type="button" class="dc-action-main" data-cook="${s.action}" aria-label="${esc(title)}" title="${esc(title)}" ${s.primaryReason?"disabled":""}>${s.mode==="hunt"?'<i class="fa-solid fa-dice-d20" aria-hidden="true"></i>':activityIcon(s.mode)}</button>${s.gmAction?`<button type="button" class="dc-action-gm" data-cook="${s.gmAction}" aria-label="Бросить мастером" title="Бросить мастером" ${s.reason?"disabled":""}><i class="fa-solid fa-dice-d20" aria-hidden="true"></i></button>`:""}</div></footer>`;
}
