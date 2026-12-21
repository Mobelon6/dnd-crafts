import {ID,esc,METHODS,DAMAGE} from "./rules.mjs";
import {database,creatures,legacyCreatures,flag,itemData,textHash,randomDishName,effects} from "./data.mjs";

// Recognize exact 0.1.0/0.1.1 auto-generated text. Edited descriptions are preserved.
function legacyDescription(f) {
  const c=legacyCreatures.get(f.creatureId)??creatures.get(f.creatureId),original=new Map(database.effects.map(e=>[e.id,e]));
  const effect=(e,die,damage)=>e?`<h3>${esc(e.name)}</h3><p>${esc(e.text)}</p>${die?`<p><strong>Кулинарная кость: d${die}.</strong> К — результат броска, а не число граней.</p>`:""}${damage?`<p>Выбранная защита: <strong>${esc(DAMAGE[damage]??damage)}</strong>.</p>`:""}<p>${esc(e.duration)}</p>`:"";
  const details=f.kind==="ingredient"
    ? `<p><strong>Ингредиент.</strong> Одна единица — одна порция будущего блюда.</p><p>${esc(c.conditions)}</p><p>${esc(c.notes)}</p>${[c.effect,...c.alternatives].map(id=>effect(original.get(id))).join("")}`
    : `<p><strong>Готовое блюдо.</strong> ${esc(METHODS[f.method]?.name??(f.method==="special"?"Особая обработка":""))}. Одна порция требует 10 минут еды.</p>${effect(original.get(f.effectId),f.die,f.damage)}<p>Одна особая порция между завершёнными долгими отдыхами. Бонус применяется игроком вручную; модуль не изменяет броски, хиты или эффекты других модулей.</p>`;
  return `<section class="dio-crafts-description">${details}<p>Источник: ${esc(c.en)} · ${esc(c.source)}${c.page?`, стр. ${esc(c.page)}`:""}. База ${esc(database.legacyVersion??database.version)}.</p><p>Срок и готовность видны в окне «Полевая кухня» и на таймере HUD. Магическое хранение и холод задаются там же.</p></section>`;
}
export function ingredientNameUpdate(item,f,presentation=item.getFlag?.(ID,'presentation')??item.flags?.[ID]?.presentation) {
  if(f.kind!=="ingredient")return null;
  const c=creatures.get(f.creatureId);
  const current=item._source?.name??item.name,unknown=item.system.unidentified?.name||current;
  let name=current,unidentified=unknown;
  if(c?.ingredient==="Мясо"&&["Wolf","Dire Wolf","Winter Wolf","Young Winter Wolf"].includes(c.en)){
    const oldName=`Мякоть — ${c.ru||c.name}`,newName=`Мясо — ${c.ru||c.name}`;
    if(current===oldName&&(!presentation?.nameHash||presentation.nameHash===textHash(oldName))){name=newName;if(unknown===oldName)unidentified=newName;}
  }
  if(f.storage==='preserved'||f.preservedOnce){
    const marked=value=>String(value).trimStart().startsWith('🧂')?value:`🧂 ${value}`;
    name=marked(name);unidentified=marked(unidentified);
  }
  const patch={_id:item.id};
  if(name!==current){patch.name=name;if(presentation?.version>=1)patch[`flags.${ID}.presentation.nameHash`]=textHash(name);}
  if(unidentified!==unknown)patch['system.unidentified.name']=unidentified;
  return Object.keys(patch).length>1?patch:null;
}
export function presentationUpdate(item) {
  const f=flag(item),old=item.getFlag(ID,"presentation");
  if(!f||!creatures.has(f.creatureId))return null;
  // Shared native items retain their own descriptions, actions and art.
  if(f.alchemyMaterialId)return ingredientNameUpdate(item,f,old);
  const nameCorrection=ingredientNameUpdate(item,f,old);
  const weight=item._source?.system?.weight??item.system.weight;
  const weightCorrection=["ingredient","dish"].includes(f.kind)&&(weight==null||weight===0||typeof weight==="object"&&(weight.value==null||Number(weight.value)===0))?{_id:item.id,"system.weight":{value:1,units:"lb"}}:null;
  if(old?.version>=1){
    const patch={...nameCorrection,...weightCorrection};
    if(old.version<6){
      const generated=itemData(f,item.system.quantity),current=item.system.description?.value??"";
      const auto=!!old.descriptionHash&&textHash(current)===old.descriptionHash;
      if(auto)patch["system.description.value"]=generated.system.description.value;
      patch._id=item.id;patch[`flags.${ID}.presentation`]={...old,version:6,
        descriptionHash:auto?generated.flags[ID].presentation.descriptionHash:null,
        ...(nameCorrection?.name?{nameHash:textHash(nameCorrection.name)}:{})};
    }
    return Object.keys(patch).length?patch:null;
  }
  const c=legacyCreatures.get(f.creatureId)??creatures.get(f.creatureId),e=effects.get(f.effectId),sourceName=item._source?.name??item.name;
  if(f.kind!=="ingredient"&&(f.kind!=="dish"||!e))return null;
  const patch={_id:item.id,...nameCorrection,...weightCorrection},next={...f};
  const legacyName=f.kind==="ingredient"?`${c.ingredient} — ${c.ru||c.name}`:`${f.dishName||e.name} — ${c.ru||c.name}`;
  const generatedName=sourceName===legacyName||!!nameCorrection?.name;
  if(generatedName&&f.kind==="dish"){
    next.dishName=f.dishName||randomDishName(c,e,f.method);patch.name=next.dishName;
    patch[`flags.${ID}.food.dishName`]=next.dishName;
  }
  const generated=itemData(next,item.system.quantity),desc=generated.system.description.value;
  const current=item.system.description?.value??"",unidentified=item.system.unidentified??{};
  const autoDescription=old?.descriptionHash?textHash(current)===old.descriptionHash:current===legacyDescription(f);
  if(autoDescription)patch["system.description.value"]=desc;
  if(!unidentified.description)patch["system.unidentified.description"]=generated.system.unidentified.description;
  if(!unidentified.name||generatedName&&unidentified.name===legacyName)patch["system.unidentified.name"]=patch.name??sourceName;
  if(item.system.activities?.get?.("cookeryUse000001")??item.system.activities?.cookeryUse000001)patch["system.activities.cookeryUse000001.visibility.requireIdentification"]=false;
  patch[`flags.${ID}.presentation`]={...generated.flags[ID].presentation,
    descriptionHash:autoDescription?textHash(desc):null,
    unidentifiedHash:!unidentified.description?generated.flags[ID].presentation.unidentifiedHash:null,
    nameHash:generatedName?textHash(patch.name??sourceName):null};
  // Existing identification choices, quantities, effect IDs and all timestamps survive.
  return patch;
}
