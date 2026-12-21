import {ID,BLOCKED,DAMAGE,integer} from './rules.mjs';
import {creatures,craftCatalog} from './data.mjs';
import {alchemy} from './alchemy-data.mjs';
import {donorWorks,donorTimeMultiplier} from './donor-work.mjs';
import {donorHarvestRule,checkedYield} from './harvest-rules.mjs';
import {sharedCulinaryLink} from './shared-ingredients.mjs';
const copy=x=>foundry.utils.deepClone(x);
export async function donorTaskEntries(rows,actor,user,huntSource){
 const entries=[],seen=new Set(),ledger=game.settings.get(ID,'ledger')??{};
 for(const row of rows){
  const c=creatures.get(row.creatureId),spec=row.donorId?craftCatalog.creatures.find(d=>d.id===row.donorId):null;
  if(row.donorId&&!spec)throw Error('Донор отсутствует в бестиарии.');
  if(!spec&&(!c||BLOCKED.has(c.effect)))throw Error('Для выбранного существа нет доступного ингредиента.');
  const count=integer(row.count,1,50),tokens=Array.isArray(row.tokens)?row.tokens:[],age=Number(row.ageHours);
  if(tokens.length&&tokens.length!==count)throw Error('Количество туш не совпадает с токенами.');
  if(!Number.isFinite(age)||age<0||age>87600)throw Error('Укажите возраст останков.');
  let works;
  if(spec)works=donorWorks(alchemy,spec,row.sources??{hunt:true},actor,{optionId:row.donorOptionId,strict:true});
  else {
   const rule=donorHarvestRule(c),shared=row.sharedDonorId?sharedCulinaryLink(alchemy,{donorId:row.sharedDonorId,cookeryId:c.id,materialId:row.sharedMaterialId,primary:true}):null;
   if((row.sharedDonorId||row.sharedMaterialId)&&!shared)throw Error('Общий компонент не соответствует донору.');
   const mult=donorTimeMultiplier(actor);works=[{pool:shared?'shared':'hunt',cookeryId:c.id,materialId:shared?.material_id??null,shared,donorId:row.sharedDonorId??null,dc:rule.dc,yield:rule.yield,minutes:rule.minutes*mult,timeMultiplier:mult}];
  }
  if(!works.length)throw Error('Нет доступного компонента для выбранных видов сбора и владений.');
  for(let n=0;n<count;n++){
   let origin=huntSource?.origin??game.time.worldTime-age*3600,name=String(row.tokenName||spec?.name||c.ru||c.name).slice(0,180);
   const sourceTokens=tokens.length?[tokens[n]]:[],keys=[];
   for(const uuid of sourceTokens){const token=await fromUuid(uuid);if(token?.documentName!=='Token'||token.hidden&&!user.isGM)throw Error('Исходный токен недоступен.');const key=token.actorLink&&token.actor?.uuid?token.actor.uuid:uuid;if(seen.has(key))throw Error('Одни останки указаны несколько раз.');seen.add(key);keys.push(key);name=token.name||name;if(Number.isFinite(ledger.deaths?.[uuid]))origin=Math.min(origin,ledger.deaths[uuid]);}
   for(const work of works){
    if(entries.length>=100)throw Error('В одном запросе может быть не более 100 проверок.');
    const food=work.cookeryId&&creatures.get(work.cookeryId);
    if(food&&[food.effect,...food.alternatives].includes('WARD_SELECT')&&!DAMAGE[row.damage])throw Error('Укажите тип защиты существа.');
    const id=foundry.utils.randomID(),component=work.materialId??work.cookeryId,sourceKeys=keys.map(k=>k+'|donor:'+component);
    if(huntSource)sourceKeys.push(`hunt:${huntSource.id}:${spec?.id??c.id}:${n}:${component}`);
    const data={key:id,creatureId:work.cookeryId,donorWork:copy(work),count:1,tokens:sourceTokens,storage:['raw','cold'].includes(row.storage)?row.storage:'raw',damage:DAMAGE[row.damage]?row.damage:null};
    entries.push({id,status:'waiting',donorHarvestVersion:2,creatureId:work.cookeryId,work:copy(work),sourceName:count>1&&!tokens.length?`${name} · ${n+1}`:name,dc:work.dc,minutes:work.minutes,yieldFormula:work.yield,origin,sourceKeys,row:data});
   }
  }
 }
 return entries;
}
export async function freezeDonorYield(entry){
 if(entry.donorHarvestVersion!==2||entry.quantityFrozen)return;
 if(entry.total<entry.dc){entry.quantity=0;entry.quantityRoll=null;}
 else {
  const roll=await new Roll(entry.yieldFormula,{}, {dioCraftsDonorYield:true}).evaluate();
  entry.quantity=checkedYield(entry.yieldFormula,roll.total);entry.quantityRoll=roll.toJSON?.()??{formula:entry.yieldFormula,total:roll.total};
 }
 entry.quantityFrozen=true;entry.row.donorQuantity=entry.quantity;
}
export async function markDonorAttempt(entry,actor,requestId){
 const ledger=copy(game.settings.get(ID,'ledger')??{});ledger.donorAttempts??={};
 for(const key of entry.sourceKeys)ledger.donorAttempts[key]={requestId,actorUuid:actor.uuid,at:game.time.worldTime,total:entry.total,dc:entry.dc,quantity:entry.quantity};
 await game.settings.set(ID,'ledger',ledger);
}
