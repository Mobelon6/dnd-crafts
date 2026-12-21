import {SIZE_HARVEST,SWARM_HARVEST,harvestSize} from './harvest-rules.mjs';
export const ID = "dio-crafts";
export const HOUR = 3600;
export const BLOCKED = new Set(["NONE", "EXCEPTION", "PENDING", "ORDINARY"]);
export const METHODS = Object.freeze({fry: {name:"Обжарка", seconds:1800, max:2}, stew:{name:"Варка / тушение", seconds:3600, max:6}});
export const STORAGE = Object.freeze({raw:12*HOUR, cold:72*HOUR, preserved:168*HOUR, dish:24*HOUR});
export const DAMAGE = {acid:"Кислота", cold:"Холод", fire:"Огонь", lightning:"Электричество", poison:"Яд"};
export const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const normalize = s => String(s ?? "").normalize("NFKC").toLowerCase().replace(/ё/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
// World timestamps may be negative. Absence of a job is not timestamp zero.
export function workRemaining(until, now) { return typeof until==="number"&&Number.isFinite(until)?Math.max(0,until-now):0; }
export function integer(n, min=1, max=999) { n=Number(n); if (!Number.isInteger(n)||n<min||n>max) throw new Error(`Ожидается целое число ${min}–${max}.`); return n; }
export const preservationMinutes=count=>Math.ceil(integer(count,1,Number.MAX_SAFE_INTEGER)/6)*60;
export const CULINARY_DICE=Object.freeze([4,6,8,10]);
export const COOK_TIERS=Object.freeze([{dc:11,die:4},{dc:14,die:6},{dc:17,die:8},{dc:20,die:10}].map(t=>Object.freeze({...t,hasProperty:true})));
export const UNTRAINED_COOK_TIERS=Object.freeze([{dc:11,die:4,hasProperty:false},{dc:14,die:4,hasProperty:true}].map(Object.freeze));
export const cookingTiers=proficiency=>Number(proficiency)>=0.5?COOK_TIERS.slice(0,Number(proficiency)>=2?4:Number(proficiency)>=1?3:2):UNTRAINED_COOK_TIERS;
export function cookingOutcome(total,proficiency=0){
  if(!Number.isFinite(total))throw new Error("Нет результата броска.");
  const tiers=cookingTiers(proficiency),tier=tiers.findLast(t=>total>=t.dc);
  return {success:tier?.hasProperty===true,produced:Number(proficiency)>=0.5||!!tier,die:tier?.die??4,dc:Number(proficiency)>=0.5?COOK_TIERS[0].dc:tier?.dc??tiers[0].dc};
}
export const culinaryDie=total=>cookingOutcome(total,2).die;
export function legacyHarvestYield(base,total,dc,damaged=false) {
  base=integer(base,1,1024); if(!Number.isFinite(total)||!Number.isFinite(dc))throw new Error("Нет результата броска или сложности проверки.");
  if(damaged)base=Math.max(1,Math.floor(base/2));
  return total<dc?Math.max(1,Math.floor(base/2)):total>=dc+5?base+Math.floor(base/2):base;
}
// One carcass, independent of damage, roll result and the current world clock.
export function legacyHarvestMinutes(creature,base=4) {return integer(Number(creature?.portions)>0?Number(creature.portions):Number(base),1,32)*2.5;}
export function harvestYield(rolled,total,dc){rolled=integer(rolled,1,1024);if(!Number.isFinite(total)||!Number.isFinite(dc))throw Error('Нет результата или сложности проверки.');return total<dc?0:rolled;}
export function harvestMinutes(creature){const size=harvestSize(creature?.size),swarm=harvestSize(creature?.swarmSize),rule=swarm?SWARM_HARVEST[size+':'+swarm]:SIZE_HARVEST[size];return rule?.minutes??0;}
export function taskDuration(minutes) {const seconds=Math.round(minutes*60),m=Math.floor(seconds/60),s=seconds%60;return `${m?`${m} мин`:""}${s?`${m?" ":""}${s} с`:!m?"0 мин":""}`;}
export function elapsed(f, now) { return Math.max(0, now-f.origin-(f.pausedSeconds||0)-(Number.isFinite(f.pausedAt)?Math.max(0,now-f.pausedAt):0)); }
export const shelfLife=f=>f.kind==="dish"?(f.method==="fry"?48:24)*HOUR:(STORAGE[f.storage]??STORAGE.raw);
export function remaining(f, now) { return f.storage==="preserved"&&Number.isFinite(f.preservedLife)?f.preservedLife-Math.max(0,elapsed(f,now)-(f.preservedAge||0)):shelfLife(f)-elapsed(f,now); }
// A successful operation is complete even if the world clock is later rewound.
export function usable(f, now) { return remaining(f,now)>0; }
export function setStorage(f,storage,now) {
  if(f.kind!=="ingredient"||!STORAGE[storage]||storage==="dish")throw new Error("Неверный режим хранения.");
  if(remaining(f,now)<=0||f.spoiled)throw new Error("Испорченный ингредиент нельзя восстановить обработкой.");
  if(storage==="preserved"){
    if(f.storage==="preserved"||f.preservedOnce)throw new Error("Эта партия уже была засолена. Повторная засолка не продлевает срок.");
    return {...f,storage,preservedOnce:true,preservedLife:remaining(f,now)*5,preservedAge:elapsed(f,now)};
  }
  const next={...f,storage,...(f.storage==="preserved"?{preservedOnce:true}:{})}; if(remaining(next,now)<=0)next.spoiled=true; return next;
}
export function pauseStorage(f,now) {
  if(remaining(f,now)<=0||f.spoiled)throw new Error("Срок хранения уже истёк.");
  return Number.isFinite(f.pausedAt)?{...f,pausedSeconds:(f.pausedSeconds||0)+Math.max(0,now-f.pausedAt),pausedAt:null}:{...f,pausedAt:now};
}
export function duration(seconds) { if(seconds<=0)return "истёк"; const m=Math.ceil(seconds/60),d=Math.floor(m/1440),h=Math.floor(m%1440/60); return [d?`${d} д`:"",h?`${h} ч`:"",m%60?`${m%60} мин`:""].filter(Boolean).join(" ")||"< 1 мин"; }
// A plus marks the remainder discarded from the largest visible unit.
export function expiryDuration(seconds) {
  if(seconds<=0)return "истёк";
  for(const [unit,label]of [[24*HOUR,"д"],[HOUR,"ч"],[60,"мин"]])if(seconds>=unit){
    const n=Math.floor(seconds/unit);return `${n}${seconds>n*unit?"+":""} ${label}`;
  }
  return "< 1 мин";
}
export function search(creatures, query, aliases={}, limit=Infinity) {
  const q=normalize(query); if(!q)return creatures.slice(0,limit);
  const words=q.split(" ");
  const bigrams=s=>new Set([...s].slice(0,-1).map((_,i)=>s.slice(i,i+2)));
  const qg=bigrams(q);
  return creatures.map(c=>{
    const names=[c.name,c.en,c.ru,...c.aliases??[]].filter(Boolean).map(normalize);
    let score=aliases[q]&&(aliases[q]===c.id||c.legacyIds?.includes(aliases[q]))?120:Math.max(...names.map(n=>{
      if(n===q)return 100;
      if(n.startsWith(q))return 80;
      if(n.includes(q))return 65;
      if(words.every(w=>n.includes(w)))return 55;
      const ng=bigrams(n), overlap=[...qg].filter(x=>ng.has(x)).length;
      return q.length>=3?40*(2*overlap/Math.max(1,qg.size+ng.size)):0;
    }));
    return {c,score};
  }).filter(x=>x.score>=18).sort((a,b)=>b.score-a.score||a.c.name.localeCompare(b.c.name)).slice(0,limit).map(x=>x.c);
}
export function exactMatches(creatures,names,aliases={}) {
  const ns=names.map(normalize).filter(Boolean);
  const alias=ns.map(n=>aliases[n]).find(Boolean);
  if(alias){const saved=creatures.filter(c=>c.id===alias||c.legacyIds?.includes(alias));if(saved.length)return saved;}
  return creatures.filter(c=>[c.name,c.en,c.ru,...c.aliases??[]].some(n=>n&&ns.includes(normalize(n))));
}
