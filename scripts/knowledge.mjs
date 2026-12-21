import {ID,esc,normalize} from "./rules.mjs";
import {database,creatures,effects,flag,effectDetails} from "./data.mjs";

export function speciesId(id){return database.creatures.find(c=>c.id===id||c.legacyIds?.includes(id))?.id??id;}
export const discoveries=user=>user?.getFlag?.(ID,"discoveries")??user?.flags?.[ID]?.discoveries??{};
export const knowledgeEpoch=user=>discoveries(user).__epoch??0;
export async function resetKnowledge(user,operationId){
 const records=discoveries(user),operations=records.__resetOperations??[];
 if(knowledgeEpoch(user)===operationId||operations.includes(operationId))return;
 const changes={__epoch:operationId,__resetOperations:[...operations,operationId].slice(-100)};
 // Foundry merges object-valued flags. Remove each old record explicitly in
 // the same update as the epoch, so delayed cooking receipts stay invalid.
 for(const key of Object.keys(records))if(!["__epoch","__resetOperations"].includes(key))changes[`-=${key}`]=null;
 await user.setFlag(ID,"discoveries",changes);
}
export function knowsEffect(user,creatureId,effectId){return !!discoveries(user)[speciesId(creatureId)]?.effects?.[effectId];}
export function readableEffect(item,effectId,user=game.user){return user?.isGM||item?.system.identified!==false||knowsEffect(user,flag(item)?.creatureId,effectId);}
// Called by the GM after the dish and its receipt have been committed. Replays
// use the receipt's grant; client-supplied knowledge is never accepted.
export async function learnProperty(grant){
 if(!grant)return;
 const user=game.users.get(grant.userId),c=creatures.get(grant.creatureId);
 if(!user||!c||![c.effect,...c.alternatives].includes(grant.effectId))throw new Error("Не найден получатель или свойство для каталога.");
 if((grant.epoch??0)!==knowledgeEpoch(user)||knowsEffect(user,c.id,grant.effectId))return;
 const records=foundry.utils.deepClone(discoveries(user)),id=speciesId(c.id);
 records[id]??={effects:{}};records[id].effects??={};
 records[id].effects[grant.effectId]={at:grant.at,profileId:c.id,damage:grant.damage??null};
 await user.setFlag(ID,"discoveries",records);
}
export function knowledgeRows(user,query=""){
 const q=normalize(query),rows=[];
 for(const [id,record]of Object.entries(discoveries(user))){
  const c=creatures.get(id);if(!c)continue;
  const learned=Object.entries(record.effects??{}).filter(([effect])=>effects.has(effect));if(!learned.length)continue;
  const allowed=[...new Set([c.effect,...c.alternatives,...learned.map(([effect])=>effect)])];
  const text=[c.ru,c.name,c.en,...learned.map(([effect])=>effects.get(effect)?.name)].map(normalize).join(" ");
  if(q&&!text.includes(q))continue;
  rows.push({creature:c,record,allowed});
 }
 return rows.sort((a,b)=>(a.creature.ru||a.creature.name).localeCompare(b.creature.ru||b.creature.name,"ru"));
}
export function knowledgeHTML(user,query=""){
 const rows=knowledgeRows(user,query);
 return `<h3><i class="fa-solid fa-book-open"></i> Изученные свойства</h3><p class="dc-hint">Успешно приготовьте блюдо, чтобы изучить случайно полученное свойство его ингредиента. Другие свойства открываются отдельно.</p><label>Поиск<input type="search" data-field="knowledgeQuery" value="${esc(query)}" placeholder="Существо или изученное свойство"></label>${rows.map(({creature:c,record,allowed})=>`<article class="dc-knowledge-record"><div class="dc-section-head"><h4>${esc(c.ru||c.name)}</h4><small>${allowed.filter(id=>record.effects?.[id]).length} / ${allowed.length}</small></div>${allowed.map((id,i)=>{
  const known=record.effects?.[id];if(!known)return `<div class="dc-knowledge-unknown"><i class="fa-solid fa-lock" aria-hidden="true"></i> Неизвестное свойство ${i+1}</div>`;
  const profile=creatures.get(known.profileId)??c;return effectDetails(effects.get(id),null,known.damage,profile,{key:`catalog:${user.id}:${c.id}:${id}`});
 }).join("")}</article>`).join("")||`<div class="dc-empty">${query?"Ничего не найдено.":"Изученных свойств пока нет. Первое появится после успешной готовки."}</div>`}`;
}
