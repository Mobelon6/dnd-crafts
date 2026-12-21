import {esc,COOK_TIERS,cookingTiers,cookingOutcome,METHODS,STORAGE,HOUR,taskDuration} from "./rules.mjs";
import {SIZE_HARVEST,SWARM_HARVEST} from './harvest-rules.mjs';
import {RULES,RULE_GROUPS} from "./texts.mjs";
import {dieIcon} from "./visibility.mjs";

const icon=name=>`<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
const chip=(name,text)=>`<span class="dc-rule-chip">${icon(name)}<span>${esc(text)}</span></span>`;
export const ruleChips=items=>`<div class="dc-rule-chips">${items.map(([i,t])=>chip(i,t)).join("")}</div>`;
export const ruleFlow=items=>`<ol class="dc-rule-flow">${items.map(([i,t])=>`<li>${icon(i)}<span>${esc(t)}</span></li>`).join("")}</ol>`;
export const ruleTable=(headers,rows)=>`<div class="dc-rule-table"><table><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map((c,i)=>i?`<td>${c}</td>`:`<th scope="row">${c}</th>`).join("")}</tr>`).join("")}</tbody></table></div>`;
export const trainingLabel=p=>p>=2?"Экспертиза":p>=1?"Владение":p>=0.5?"Половина бонуса мастерства":"Без владения";
export const dieValue=(faces,value=faces)=>`<span class="dc-rule-die">${dieIcon(faces)}<strong>${esc(value)}</strong></span>`;
const failureHTML=(proficiency=1)=>`<div class="dc-cook-failure">${dieValue(20,`< ${COOK_TIERS[0].dc}`)}<span aria-hidden="true">→</span>${proficiency>=0.5?`${dieValue(4)}<span>Без свойства <small>только лечение</small></span>`:'<span>Провал <small>блюдо не создаётся</small></span>'}</div>`;
export function cookingPreviewHTML(proficiency){
 const tiers=cookingTiers(proficiency);
 return `<section class="dc-cooking-preview" aria-label="Результаты готовки"><div class="dc-training-note">${icon(proficiency>=1?"utensils":proficiency>=0.5?"circle-half-stroke":"user")}<strong>${trainingLabel(proficiency)}</strong><small>определено по персонажу</small></div><div class="dc-quality" style="--dc-tier-count:${tiers.length}">${tiers.map(t=>`<div class="dc-cook-tier" data-die="${t.die}" data-has-property="${t.hasProperty}" title="Итог проверки от ${t.dc}: кулинарная кость d${t.die} ${t.hasProperty?"со свойством":"без свойства, только лечение"}"><span class="dc-cook-tier-roll">${dieValue(20,`≥ ${t.dc}`)}<span class="dc-rule-arrow" aria-hidden="true">→</span>${dieValue(t.die)}</span>${proficiency<0.5?`<small>${t.hasProperty?"Со свойством":"Только лечение"}</small>`:""}</div>`).join("")}</div>${failureHTML(proficiency)}<p class="dc-hint dc-cook-healing">${proficiency>=0.5?"Лечение: кулинарная кость + сохранённая постоянная добавка проверки повара.":"Лечение от 11: 1d4, без добавки повара. Свойство — от 14."}</p></section>`;
}
function cookingMatrixHTML(){
 return ruleTable(["Подготовка",...COOK_TIERS.map(t=>`От ${t.dc}`)],[[0,"Без владения"],[0.5,"Половина"],[1,"Владение"],[2,"Экспертиза"]].map(([p,label])=>[esc(label),...COOK_TIERS.map(t=>{const r=cookingOutcome(t.dc,p);return `${dieValue(r.die)}${!r.success?'<small class="dc-rule-result-note">Только лечение</small>':""}`;})]))+`<p class="dc-hint">Во всех ячейках без подписи «Только лечение» блюдо получает свойство. Ниже 11: без владения блюдо не создаётся; при любой подготовке от половины бонуса остаётся лечение 1d4 + добавка повара. Выше последнего доступного порога сохраняется лучшая доступная кость.</p>`;
}
const sizes=["Крошечный","Маленький","Средний","Большой","Огромный","Громадный"];
const sizeRows=()=>Object.values(SIZE_HARVEST).map((r,i)=>[sizes[i],r.yield,taskDuration(r.minutes)]);
const method=id=>ruleChips([[id==="fry"?"fire":"fire-burner",METHODS[id].name],["clock",`${METHODS[id].seconds/60} мин`],["bowl-food",`до ${METHODS[id].max} порций`]]);
const visuals={
 0:()=>ruleChips([["book","Особые ингредиенты"],["paw","Особый ингредиент"],["utensils","Свойство при успехе"]]),
 1:()=>ruleFlow([["paw","Охота"],["cutlery","Разделка"],["fire-burner","Готовка"],["bowl-food","Еда"],["wand-magic-sparkles","Свойство"]]),
 2:()=>ruleChips([["droplet","Вода"],["mortar-pestle","Приправы"],["basket-shopping","Простые продукты без учёта"]]),
 3:()=>ruleFlow([["bowl-food","Одна партия"],["list-check","Одно случайное свойство"],["check","Свойство: от 11 с подготовкой / от 14 без неё"]]),
 4:()=>`<div class="dc-rule-formula">${dieValue(20,"d20")} + Мудрость + Выживание <span aria-hidden="true">→</span> <strong>Сл. 10 + ⌊ПО / 2⌋</strong></div>`+ruleChips([["paw","Один компонент — один бросок"],["box","Успех — бросок количества"]]),
 5:()=>ruleTable(["Размер","Порции","Разделка"],sizeRows()),
 6:()=>ruleTable(["Проверка","Выход"],[[`${dieValue(20,"< Сл.")}`,"0 порций · время потрачено"],[`${dieValue(20,"≥ Сл.")}`,"Бросок выхода по размеру"],[`${dieValue(20,"≥ Сл. + 5")}`,"Тот же бросок выхода"]]),
 7:()=>ruleTable(['Рой','Порции','Время'],Object.values(SWARM_HARVEST).map((r,i)=>[['Маленький крохотных','Средний крохотных','Большой крохотных','Большой маленьких','Большой средних'][i],r.yield,taskDuration(r.minutes)])),
 8:()=>ruleFlow([["box","1 ед. ингредиента"],["bowl-food","1 порция"],["weight-hanging","1 фунт за единицу"]]),
 9:()=>method("fry"),10:()=>method("stew"),
 11:()=>ruleFlow([["list-check","Условия ингредиента"],["fire","Огонь и посуда"],["dice-d20","Проверка партии"]]),
 12:()=>`<div class="dc-rule-formula">${dieValue(20,"d20")} + Мудрость + инструменты</div>`+ruleChips([["user-check","Подготовка из листа"],["dice","Штатные модификаторы"]]),
 13:cookingMatrixHTML,
 14:()=>`<div class="dc-rule-formula">${COOK_TIERS.map(t=>dieValue(t.die)).join(" / ")} <span aria-hidden="true">→</span> <strong>один результат свойства</strong></div>`,
 15:()=>ruleChips([["clock","10 минут"],["heart","Кулинарная кость + добавка повара"],["heart-circle-check","До максимума HP"]]),
 16:()=>`<div class="dc-rule-formula"><strong>Запас = ⌊Телосложение / 4⌋</strong></div>`+ruleTable(["Порция","Проверка"],[["Новый бонус в пределах запаса","Без спасброска"],["Итог N бонусов сверх запаса",`${dieValue(20,"CON")} · Сл. 10 + N`],["Без свойства","Только лечение, без спасброска"]]),
 17:()=>ruleChips([["bed","До продолжительного отдыха"],["check","Разовый бонус — один раз"],["skull-crossbones","Отравление — до отдыха"]]),
 18:()=>ruleTable(["Способ","Результат"],[["Галочка в штатной проверке","Одна кулинарная кость в общий бросок"],["Способность «Еда · …»","Отдельная кость, добавить вручную"]])+ruleChips([["check-double","Примените бонус один раз"]]),
 19:()=>ruleFlow([["bowl-food","Порция со свойством"],["bolt","Способность на листе"],["dice","Бросок и расход"]]),
 20:()=>`<div class="dc-rule-formula">${icon("shield-heart")} <strong>Временные HP = max(текущие, кость)</strong></div>`,
 21:()=>ruleFlow([["shield-halved","Сопротивления"],["dice","Минус кулинарная кость"],["heart","Минимум 0 · HP вручную"]]),
 22:()=>ruleTable(["Режим","Срок"],[[`${icon("box")} Обычно`,`${STORAGE.raw/HOUR} ч от гибели`],[`${icon("snowflake")} Непрерывный холод`,`${STORAGE.cold/(24*HOUR)} суток от гибели`],[`${icon("jar")} Засолка`,"Оставшийся срок ×5"]])+ruleChips([["cubes","1 соль на всю партию"],["clock","⌈порции / 6⌉ × 1 час"],["ban","Повторно срок не продлевается"]]),
 23:()=>ruleFlow([["snowflake","Холод прерван"],["clock",`${STORAGE.raw/HOUR} часов от гибели`],["triangle-exclamation","Исходный срок не обновляется"]]),
 24:()=>ruleTable(["Блюдо","После приготовления"],[[`${icon("fire")} Жареное`,"2 суток"],[`${icon("fire-burner")} Варёное / тушёное`,"1 сутки"]])+ruleChips([["bowl-food","10 минут еды"]]),
 25:()=>ruleFlow([["wand-magic-sparkles","Магия хранения"],["pause","Отсчёт приостановлен"],["play","Остаток срока продолжается"]]),
 26:()=>ruleChips([["wand-magic-sparkles","Созданная магией пища"],["ban","Без ингредиента существа"]]),
 27:()=>ruleChips([["paw","Повторный сбор разрешён"],["rotate","Общий компонент — один запас"],["ghost","Исчезнувшее тело — без сырья"]]),
 28:()=>ruleTable(["Источник","Свойство ингредиента"],[["Природа тела / врождённая магия","Подходит"],["Профессия / снаряжение / выученные заклинания","Не создают свойство сами по себе"]]),
 29:()=>ruleChips([["ban","Непригодный источник — без сбора"],["bowl-food","Без владения: лечебное блюдо от 11"]]),
 30:()=>ruleChips([["utensils","Подготовка в данных персонажа"],["star","Черта — по своему описанию"],["check","Каждый бонус один раз"]]),
 31:()=>ruleTable(["Описание","Содержимое"],[["Неопределённое","Внешний вид"],["Опознанное / изученное","Свойства и обработка"],["Запасы","Количество, сроки для мастера, готовые способности"]]),
 32:()=>ruleChips([["feather-pointed","Свои названия"],["user-shield","Новые свойства с мастером"],["book-open","Исследование рецепта необязательно"]]),
 33:()=>ruleChips([["wand-magic-sparkles","Обнаружение / рассеивание"],["user-shield","Единый подход мастера"]]),
 34:()=>`<div class="dc-rule-formula"><strong>Время по размеру × число проверок</strong></div>`+ruleChips([["clock","Провал тоже расходует время"],["clock","Нажмите время в запросах или журнале"]]),
 35:()=>ruleFlow([["user-shield","Выбор исполнителя"],["comment-dots","Игрок бросает в чате"],["list-check","Результат исполнителя"]]),
 36:()=>ruleTable(["Режим","Игрок в чате"],[[`${icon("eye")} Открытый`,"Итоговое число"],[`${icon("lock")} Закрытый`,"Карточка с «?»"],[`${icon("eye-slash")} Скрытый`,"Без результата; кнопка до выполнения"]]),
 37:()=>ruleChips([["angles-down","Кнопка «Журнал» снизу"],["scroll","Своя прокрутка"],["window-minimize","Результаты и длительности"]]),
 38:()=>ruleFlow([["check","Успешная готовка"],["book-open","Личное изученное свойство"],["rotate-left","Открытие остаётся в каталоге"]]),
 39:()=>ruleChips([["clock","Время учитывает мастер"],["rotate-right","Записанная длительность"],["check","Длительность учитывается один раз"]])
};
export const ruleVisual=index=>visuals[index]?.()??"";
export function kitchenRulesHTML(){
 return RULE_GROUPS.map(g=>`<section class="dc-rule-stage"><h3><i class="${g.icon}" aria-hidden="true"></i> ${esc(g.title)}</h3>${g.rules.map((index,i)=>{const [title,text]=RULES[index],visual=ruleVisual(index),body=`${visual}<p>${esc(text)}</p>`;return i<g.main?`<article class="dc-rule dc-rule-main" data-rule="${index}"><h4>${esc(title)}</h4>${visual}${text.length>320?`<details class="dc-rule-explanation"><summary>Пояснение</summary><p>${esc(text)}</p></details>`:`<p>${esc(text)}</p>`}</article>`:`<details class="dc-rule dc-rule-detail" data-rule="${index}"><summary>${esc(title)}</summary>${body}</details>`;}).join("")}</section>`).join("");
}
