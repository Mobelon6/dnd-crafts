import {orderedActors} from './actor-selection.mjs';
import {initializeAlchemy,alchemy} from './alchemy-data.mjs';
import {sharedFoodFlag} from './shared-ingredients.mjs';
import {ID,esc,DAMAGE} from "./rules.mjs";
import {effectText,EFFECT_DURATION,preparationText,ingredientNarrative,ingredientKind} from "./texts.mjs";
import {decorateCatalog} from "./habitats.mjs";
import {dieIcon} from "./visibility.mjs";
export let database;
export let creatures=new Map(), legacyCreatures=new Map(), effects=new Map();
export let dishNames;
export let huntingCatalog;
export let craftCatalog;
let loading;
export function loadDatabase() {
  return loading??=(async()=>{
    const read=async file=>{
      const path=`modules/${ID}/data/${file}`,response=await fetch(foundry.utils.getRoute?.(path)??path);
      if(!response.ok)throw new Error(`Не удалось загрузить данные (${response.status}).`);
      return response.json();
    };
    let alchemyDatabase;
    [database,dishNames,huntingCatalog,craftCatalog,alchemyDatabase]=await Promise.all([read("database.json"),read("dish-names.json"),read("hunting-catalog.json"),read("craft-catalog.json"),read('alchemy-database.json')]);
    initializeAlchemy(alchemyDatabase,craftCatalog);
    decorateCatalog(database.creatures,huntingCatalog);
    const catalog=new Map(database.creatures.map(c=>[c.id,c]));
    if(catalog.size!==database.creatures.length)throw new Error("Повторяющиеся ID в базе.");
    legacyCreatures=new Map((database.legacyCreatures??[]).map(c=>[c.id,c]));
    creatures=new Map([...legacyCreatures,...catalog]); effects=new Map(database.effects.map(e=>[e.id,e]));
    return database;
  })().catch(e=>{loading=null;throw e;});
}
export const flag = item => sharedFoodFlag(alchemy,item);
export function ownedActors() {
  const map=new Map();
  for(const a of game.actors??[])if(a.isOwner&&["character","npc"].includes(a.type))map.set(a.uuid,a);
  for(const t of canvas.tokens?.placeables??[])if(t.actor?.isOwner&&["character","npc"].includes(t.actor.type))map.set(t.actor.uuid,t.actor);
  return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
export function defaultActor(actors=ownedActors()) {
  return actors.find(a=>a.uuid===game.user.character?.uuid)??orderedActors(actors)[0]??null;
}
export const characterLabel=user=>user?.character?.name||(user?.isGM?"Мастер":"Персонаж не назначен");
export {cookProficiency} from './cooking-proficiency.mjs';
export const canReadEffects=item=>game.user.isGM||item?.system.identified!==false;
export const effectName=(e,damage)=>e?.id==="WARD_SELECT"&&DAMAGE[damage]?`${e.name}: ${DAMAGE[damage].toLowerCase()}`:e?.name??"Особое свойство";
export function effectHTML(e, die, damage, creature, {duration=true,heading=true}={}) {
  if(!e)return "";
  let text=effectText(e,die,creature),name=e.name;
  if(e.id==="WARD_SELECT"&&DAMAGE[damage]){
    name=`${e.name}: ${DAMAGE[damage].toLowerCase()}`;
    text=text.replace("выбранного типа",`типа «${DAMAGE[damage].toLowerCase()}»`);
    if(die)text=text.replace(" Тип защиты выбирается до готовки и затем не меняется.","");
  }
  const display=esc(text).replace(/1d(10|[468])\b/g,(_m,n)=>`<span class="dc-inline-die">${dieIcon(Number(n))}1d${n}</span>`);
  return `${heading?`<h3>${esc(name)}</h3>`:""}<p>${display}</p>${duration?`<p>${esc(EFFECT_DURATION)}</p>`:""}`;
}
export function effectDetails(e,die,damage,creature,{key,duration=true}={}) {
  if(!e)return "";
  return `<details class="dc-property" data-detail-key="${esc(key)}"><summary>${esc(effectName(e,damage))}</summary><div class="dc-effect">${effectHTML(e,die,damage,creature,{duration,heading:false})}</div></details>`;
}
export function randomDishName(c,e,method,random=Math.random) {
  const table=dishNames[method]??dishNames.stew,group=ingredientKind(c)==="meat"?"meat":"other",list=table[group];
  const base=list[Math.min(list.length-1,Math.max(0,Math.floor(random()*list.length)))];
  const title=e?(dishNames.titles?.[c.en]?.[e.id]??e.name):null;
  return title?`${base} «${title}»`:base;
}
export function descriptions(f) {
  const c=creatures.get(f.creatureId),e=effects.get(f.effectId),ingredient=f.kind==="ingredient";
  const details=ingredient
    ? `<p>Одна единица даёт одну порцию блюда. При готовке одно свойство случайно выбирается на всю партию.</p><p>${esc(preparationText(c))}</p>${[c.effect,...c.alternatives].map(id=>effectHTML(effects.get(id),null,f.damage,c,{duration:false})).join("")}`
    : `${e?effectHTML(e,f.die,f.damage,c):'<h3>Без особого свойства</h3><p>Блюдо только восстанавливает хиты. Оно не добавляет и не заменяет бонусы еды и не вызывает спасбросок от переедания.</p>'}<p><strong>Употребление:</strong> 10 минут. Лечение: 1d${f.die}${Number(f.chefBonus)?`${Number(f.chefBonus)>0?" + ":" − "}${Math.abs(Number(f.chefBonus))}`:""} хитов, до максимума.${e?" Повторное свойство заменяет прежнее. После превышения запаса разных бонусов (Телосложение / 4, округляя вниз) нужен спасбросок от переедания. После еды появится способность «Еда · название свойства» с готовым броском. Бонус можно применить в окне проверки или бросить отдельно и учесть вручную.":""}</p>`;
  const narrative=ingredient?ingredientNarrative(c):"Походное блюдо с насыщенным ароматом. Его подают небольшими сытными порциями.";
  return {value:`<section class="dio-crafts-description">${details}</section>`,unidentified:`<section class="dio-crafts-description"><p>${esc(narrative)}</p></section>`};
}
export function textHash(value) {
  let hash=2166136261;for(const ch of String(value??"")){hash^=ch.codePointAt(0);hash=Math.imul(hash,16777619);}return (hash>>>0).toString(16);
}
export function itemData(f,quantity) {
  const c=creatures.get(f.creatureId),e=effects.get(f.effectId),ingredient=f.kind==="ingredient",description=descriptions(f);
  const name=ingredient?`${c.ingredient} — ${c.ru||c.name}`:f.dishName||e?.name||"Походное блюдо";
  const activityId="cookeryUse000001";
  return {
    name,type:"consumable",img:`modules/${ID}/assets/${f.kind==="ingredient"?"ingredient":"meal"}.svg`,
    system:{quantity,weight:{value:1,units:"lb"},type:{value:"food"},identified:!ingredient,unidentified:{name,description:description.unidentified},description:{value:description.value,chat:""},
      uses:{spent:0,max:"",recovery:[],autoDestroy:false},
      activities:{[activityId]:{_id:activityId,type:"utility",name:f.kind==="dish"?"Съесть порцию":"Приготовить",visibility:{requireIdentification:false},activation:{type:"minute",value:f.kind==="dish"?10:1,override:true},consumption:{spellSlot:false,targets:[]},target:{override:true,prompt:false},description:{chatFlavor:"Полевая кухня"}}}},
    flags:{[ID]:{food:f,presentation:{version:6,descriptionHash:textHash(description.value),unidentifiedHash:textHash(description.unidentified),nameHash:textHash(name)}}},effects:[]
  };
}
