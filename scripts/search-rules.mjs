import {huntOutcome,thresholds,encounterMultiplier} from './hunting-rules.mjs';
import {selectHuntPrey,challengeXP,randomFrom,planeKey} from './hunt-selection.mjs';
export const SOURCE_LABELS={hunt:'Охота',alchemy:'Алхимия',loot:'Лут'};
export const SOURCE_ICONS={hunt:'fa-paw',alchemy:'fa-flask',loot:'fa-gem'};
export function sourceKeys(s={hunt:true}){return Object.keys(SOURCE_LABELS).filter(k=>s[k]===true);}
export function groupAverage(participants){return participants?.length&&participants.every(p=>Number.isFinite(p.total))?participants.reduce((n,p)=>n+p.total,0)/participants.length:null;}
export function partyMultiplier(count,size=1){const normal=count===1?1:count===2?1.5:count<=6?2:count<=10?2.5:count<=14?3:4;return size<3?encounterMultiplier(count):size>5?({1:.5,1.5:1,2:1.5,2.5:2,3:2.5,4:3}[normal]):normal;}
export function searchOutcome(settings,total,wis,dice){
 const r=huntOutcome(settings,total,wis,dice);if(!r.success)return r;
 const levels=settings.partyLevels?.length?settings.partyLevels:[settings.level];
 const t=levels.reduce((a,l)=>{for(const[k,v]of Object.entries(thresholds(l)))a[k]+=v;return a;},{easy:0,medium:0,hard:0,deadly:0});
 const band=Math.min(2,Math.floor(r.margin/5));
 return {...r,thresholds:t,targetXP:r.kind==='easy'?Math.floor(t.easy*(.4+.2*band)):Math.floor(t.medium+(t.hard-t.medium)*band/2),maxAdjustedXP:r.kind==='easy'?t.easy-1:t.deadly-1,minAdjustedXP:r.kind==='easy'?0:t.medium,lines:r.lines.filter(x=>!x.startsWith('Ориентир встречи:')).concat(`Группа: ${levels.length} · ориентир ПО рассчитан по сумме порогов опыта участников.`)};
}
export function resourcePool(catalog,settings){
 if(!settings.sources?.alchemy)return [];
 return catalog.resources.filter(r=>{
  if(r.legacyAlias)return false;
  if(!r.biomes?.includes(settings.biome))return false;
  if(settings.biome==='planar'&&r.planes?.length&&!r.planes.includes(planeKey(settings.plane))&&!r.planes.includes('multiverse'))return false;
  return true;
 });
}
export function selectSearchFinds(oldCatalog,catalog,settings,result,seed,options={}){
 if(!settings.sources)return selectHuntPrey(oldCatalog,settings,result,seed,options);
 if(!result.success)return {status:'empty',entries:[],resources:[],reason:'Поиск не удался.'};
 const keys=sourceKeys(settings.sources),random=randomFrom(seed);
 if(keys.length===1&&keys[0]==='hunt'){
  const selection=selectHuntPrey(oldCatalog,settings,result,seed,options);
  return {...selection,version:2,resources:[],entries:selection.entries.map(e=>({...e,craftId:catalog.creatures.find(c=>c.cookeryId===e.creatureId&&c.cr===e.cr)?.id??catalog.creatures.find(c=>c.cookeryId===e.creatureId)?.id}))};
 }

 const entries=[];
 const candidates=catalog.creatures.filter(c=>!c.named&&c.biomes.includes(settings.biome)&&c.pools.some(k=>keys.includes(k))&&(!settings.noDinosaurs||!c.dinosaur)&&(settings.biome!=='planar'||c.planes?.includes(planeKey(settings.plane))));
 let budgeted=candidates.map(c=>({c,xp:challengeXP(c.cr)})).filter(({c,xp})=>xp!==null&&xp*partyMultiplier(1,settings.partyLevels?.length??1)<=result.maxAdjustedXP&&(result.kind==='easy'||xp*partyMultiplier(1,settings.partyLevels?.length??1)>=result.minAdjustedXP));
 const prior=new Set(options.previous?.entries?.map(e=>e.craftId)),other=budgeted.filter(x=>!prior.has(x.c.id));if(other.length)budgeted=other;
 if(budgeted.length){
  budgeted.sort((a,b)=>Math.abs(a.xp-result.targetXP)-Math.abs(b.xp-result.targetXP));
  const near=budgeted.slice(0,Math.max(1,Math.min(10,budgeted.length))),{c,xp}=near[Math.floor(random()*near.length)],legacy=oldCatalog.find(x=>x.id===c.cookeryId);
  entries.push({creatureId:c.cookeryId,craftId:c.id,name:c.name,count:1,base:legacy?.portions??0,cr:c.cr,xp,size:c.size,group:c.type,compendiumUuid:c.uuid});
 }
 const all=resourcePool(catalog,settings),fresh=all.filter(r=>!options.previous?.resources?.includes(r.id)),pool=fresh.length?fresh:all,resources=pool.length?[pool[Math.floor(random()*pool.length)].id]:[];
 return {version:2,status:entries.length||resources.length?'selected':'empty',entries,resources,pounds:entries.reduce((n,e)=>n+e.base,0),adjustedXP:entries.reduce((n,e)=>n+e.xp*partyMultiplier(1,settings.partyLevels?.length??1),0),requiresEncounter:entries.length>0&&result.kind!=='easy',reason:'Для выбранных целей, места и опасности подходящих находок пока нет. Часть бестиария ещё не размечена.'};
}
