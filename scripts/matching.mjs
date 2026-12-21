import {normalize,search} from "./rules.mjs";
import {matchesHabitat,matchesHuntGroup,matchesIdentity} from "./habitats.mjs";
import {identityNames} from './identity.mjs';

export const TYPES={aberration:"Аберрация",beast:"Зверь",celestial:"Небожитель",construct:"Конструкт",dragon:"Дракон",elemental:"Элементаль",fey:"Фея",fiend:"Исчадие",giant:"Великан",humanoid:"Гуманоид",monstrosity:"Чудовище",ooze:"Слизь",plant:"Растение",undead:"Нежить"};
export const SIZES={tiny:"Крошечный",sm:"Маленький",med:"Средний",lg:"Большой",huge:"Огромный",grg:"Громадный"};
export function typeKeys(value){const n=normalize(typeof value==="object"?value?.value:value);return Object.entries(TYPES).filter(([key,label])=>n.includes(key)||n.includes(normalize(label))||(key==="monstrosity"&&n.includes("монстр"))).map(([key])=>key);}
export function sizeKey(value){const n=normalize(value);return Object.entries(SIZES).find(([key,label])=>n===key||n===normalize(label))?.[0]??({small:"sm",medium:"med",large:"lg",gargantuan:"grg"}[n]??null);}
export function parseCR(value){if(value===null||value===undefined||String(value).trim()==="")return null;const s=String(value).trim().replace(",",".").replace("¼","1/4").replace("½","1/2").replace("⅛","1/8"),parts=s.split("/");const n=parts.length===2?Number(parts[0])/Number(parts[1]):Number(s);return Number.isFinite(n)&&n>=0?n:null;}
export const crLabel=n=>n===.125?"⅛":n===.25?"¼":n===.5?"½":n===null||n===undefined?"?":String(n);
export function crValues(c){return [...new Set([c.cr,...c.crValues??[]].map(parseCR).filter(n=>n!==null))];}
export function crRangeLabel(c){const v=crValues(c).sort((a,b)=>a-b);return !v.length?"?":v.length===1?crLabel(v[0]):`${crLabel(v[0])}–${crLabel(v.at(-1))}`;}
export function filterCreatures(list,filters={}){
 const min=parseCR(filters.min),max=parseCR(filters.max);
 if((String(filters.min??"").trim()&&min===null)||(String(filters.max??"").trim()&&max===null)||(min!==null&&max!==null&&min>max))return [];
 return list.filter(c=>(!filters.type||typeKeys(c.type).includes(filters.type))&&(!filters.size||sizeKey(c.size)===filters.size)&&matchesHabitat(c,filters.biome)&&matchesHuntGroup(c,filters.huntGroup)&&matchesIdentity(c,filters.identity)&&((min===null&&max===null)||crValues(c).some(v=>(min===null||v>=min)&&(max===null||v<=max))));
}
export function tokenFacts(token){
 const actor=token?.actor,known=!!(game.user.isGM||actor?.isOwner||actor?.testUserPermission?.(game.user,"OBSERVER"));
 const sourceIds=known?[actor?._stats?.compendiumSource,actor?._source?._stats?.compendiumSource,actor?.getFlag?.("core","sourceId")].filter(Boolean):[];
 return {sourceIds,names:[token?.name,known?actor?.name:null].filter(Boolean),type:known?typeKeys(actor?.system?.details?.type):[],size:known?sizeKey(actor?.system?.traits?.size):null,cr:known?parseCR(actor?.system?.details?.cr):null};
}
export function matchToken(list,token,aliases={}){
 const facts=tokenFacts(token),names=identityNames(facts.names),saved=names.map(n=>aliases[n]).find(Boolean);
 const fuzzy=new Map();for(const name of facts.names)search(list,name,{},30).forEach((c,i)=>fuzzy.set(c.id,Math.max(fuzzy.get(c.id)??0,60-i)));
 const rank=list.map(c=>{
  const exact=identityNames([c.name,c.en,c.ru,...c.aliases??[]]).some(n=>names.includes(n)),explicit=saved&&(saved===c.id||c.legacyIds?.includes(saved));
  const source=false; // Source UUIDs are provenance, never a suitability rule.
  const conflicts=[],reasons=[];let score=explicit?1000:exact?200:fuzzy.get(c.id)??0;
  if(exact)reasons.push("имя");
  if(facts.type.length){if(facts.type.some(t=>typeKeys(c.type).includes(t))){score+=25;reasons.push("тип");}else conflicts.push("тип");}
  if(facts.size){if(sizeKey(c.size)===facts.size){score+=20;reasons.push("размер");}else conflicts.push("размер");}
  if(facts.cr!==null){if(crValues(c).includes(facts.cr)){score+=15;reasons.push("ПО");}else if(crValues(c).length)conflicts.push("ПО");}
  return {creature:c,exact,explicit,source,score:score-conflicts.length*50,reasons,conflicts};
 });
 const exact=rank.filter(x=>x.exact&&!x.conflicts.length),pinned=rank.filter(x=>x.explicit),sourced=rank.filter(x=>x.source);
 const selected=pinned.length===1?pinned[0].creature:sourced.length===1?sourced[0].creature:exact.length===1?exact[0].creature:null;
 const namesQuery=facts.names.join(" "),similar=new Set(facts.names.flatMap(n=>search(list,n,{},30)).map(c=>c.id));
 const candidates=rank.filter(x=>x.exact||x.explicit||x.source||similar.has(x.creature.id)||(facts.type.length&&facts.size&&!x.conflicts.length)).sort((a,b)=>b.score-a.score).slice(0,15);
 return {selected,candidates,facts,query:namesQuery};
}
