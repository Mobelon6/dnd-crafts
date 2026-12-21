import {ID} from "./rules.mjs";
import {visibilitySnapshot,publicRoll,ROLL_KINDS} from "./visibility.mjs";

const store=()=>[...game.journal??[]].find(j=>j.getFlag?.(ID,"huntStore")===true&&j.ownership?.default===0&&Object.entries(j.ownership).every(([id,level])=>id==="default"||!level||game.users.get(id)?.isGM));
export function privateHunt(id){return game.user.isGM?store()?.getFlag(ID,"hunts")?.[id]:null;}
export async function savePrivateHunt(t){
 if(!game.user.isGM)throw new Error("Внутренние расчёты охоты доступны мастеру.");
 let journal=store();
 if(!journal)journal=await JournalEntry.create({name:"DIO Crafts — данные охоты",ownership:{default:0},flags:{[ID]:{huntStore:true,hunts:{}}}});
 const hunts=foundry.utils.deepClone(journal.getFlag(ID,"hunts")??{});hunts[t.id]=foundry.utils.deepClone(t);
 await journal.setFlag(ID,"hunts",hunts);
}
export function publicHuntResult(r,visibility={hunt:"open"}){
 if(!r)return r;
 const open=visibility.hunt==="open",hidden=visibility.hunt==="hidden";
 return {type:"hunt",success:hidden?null:r.success,total:open?r.total:null,dc:r.dc,minutes:r.minutes,timeStatus:r.timeStatus,...(r.journalVersion===1?{journalVersion:1,activityUserId:r.activityUserId,activityLabel:r.activityLabel}:{}),
  ...(r.warning?{warning:r.warning}:{}),lines:hidden?[]:[r.success?"Поиск завершён. Находку определяет мастер.":"Добыча не найдена."]};
}
export function huntRollRecords(t,gm=false){
 const v=t.visibility??visibilitySnapshot(),rows=[];
 if(t.result)rows.push({kind:"hunt",label:"Выживание",mode:gm?"open":v.hunt,total:t.result.total,dc:t.result.dc,faces:20});
 for(const [key,kind,faces]of [["food","huntYield",6],["kind","huntKind",20],["special","huntSpecial",6]])if(t.dice?.[key]!=null)rows.push({kind,label:ROLL_KINDS[kind][0],mode:gm?"open":v[kind],total:t.dice[key],dc:null,faces});
 return gm?rows:rows.map(publicRoll).filter(Boolean);
}
export function publicHunt(t){
 const s=t.settings,v=t.visibility??visibilitySnapshot();return {id:t.id,visibility:v,displayRolls:huntRollRecords(t),createdBy:t.createdBy,createdAt:t.createdAt,actorUuid:t.actorUuid,actorName:t.actorName,actorImg:t.actorImg,
  rollerId:t.rollerId,rollerName:t.rollerName,status:t.status,rollUuid:t.rollUuid,leaseUntil:t.leaseUntil,
  settings:{biome:s.biome,plane:s.plane,dc:s.dc,level:s.level,advanceTime:s.advanceTime,sources:s.sources,partyLevels:s.partyLevels},
  ...(t.participants?{participants:t.participants.map(p=>({actorUuid:p.actorUuid,name:p.name,img:p.img,rollerId:p.rollerId,total:v.hunt==='open'?p.total:null,complete:Number.isFinite(p.total),rollUuid:p.rollUuid,leaseUntil:p.leaseUntil}))}:{}),
  ...(t.historyArchived?{historyArchived:true}:{}),...(t.result?{result:publicHuntResult(t.result,v)}:{}),...(t.error?{error:"Результат ещё не применён. Повторите применение сохранённого броска."}:{})};
}
