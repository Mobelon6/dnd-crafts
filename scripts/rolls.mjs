import {nativeCheck,request} from "./service.mjs";
import {huntData} from "./hunting.mjs";
import {taskData} from "./requests.mjs";

// Chat and the application share one lock and the same claim/apply protocol.
// No window is created or opened to perform a chat roll.
export const rollBusy=new Set();
export async function rollGather(jobId,messageUuid,{onRefresh=()=>{},entryId,...options}={}){
 const key=`gather:${jobId}:${entryId||"next"}`;if(rollBusy.has(key))return;rollBusy.add(key);let claimed=false,check;
 try{
  const claim=await request('gatherCheckClaim',{jobId,messageUuid,entryId});if(claim.result)return claim.result;claimed=true;entryId=claim.entryId;
  const actor=await fromUuid(claim.actorUuid);check=claim.rollUuid?{uuid:claim.rollUuid}:await nativeCheck(actor,'gather',claim.checkId,options);
  if(!check){await request('gatherCheckRelease',{jobId,messageUuid,entryId});claimed=false;return;}
  return await request('gatherCheckApply',{jobId,messageUuid,entryId,rollUuid:check.uuid});
 }catch(e){if(claimed&&!check)await request('gatherCheckRelease',{jobId,messageUuid,entryId}).catch(()=>{});throw e;}
 finally{rollBusy.delete(key);onRefresh();}
}
export async function rollHarvest(messageUuid,entryId,{onRefresh=()=>{},onResult=()=>{},...options}={}){
 const t=taskData(await fromUuid(messageUuid));if(!t)throw new Error("Запрос не найден.");
 const entry=entryId?t.entries.find(e=>e.id===entryId):t.entries.find(e=>!e.result&&e.status!=="cancelled");if(!entry)return;
 const key=`${messageUuid}:${entry.id}`;if(rollBusy.has(key))return;
 rollBusy.add(key);onRefresh();let claimed=false,check;
 try{
  const claim=await request("taskClaim",{messageUuid,entryId:entry.id});claimed=true;if(claim.result)return claim.result;
  const actor=await fromUuid(claim.actorUuid);options.whisper=[...new Set([t.rollerId,...game.users.filter(u=>u.isGM).map(u=>u.id)])];
  check=claim.rollUuid?{uuid:claim.rollUuid}:await nativeCheck(actor,claim.purpose,claim.checkId,options);
  if(!check){await request("taskRelease",{messageUuid,entryId:entry.id});claimed=false;return;}
  const result=await request("taskApply",{messageUuid,entryId:entry.id,rollUuid:check.uuid});onResult(result);if(result.warning)ui.notifications.warn(result.warning);return result;
 }catch(e){if(claimed&&!check)await request("taskRelease",{messageUuid,entryId:entry.id}).catch(()=>{});throw e;}
 finally{rollBusy.delete(key);onRefresh();}
}
export async function rollHunting(messageUuid,{onRefresh=()=>{},actorUuid,...options}={}){
 const key=actorUuid?`${messageUuid}:${actorUuid}`:messageUuid;if(rollBusy.has(key))return;rollBusy.add(key);onRefresh();let claimed=false,check;
 try{
  const t=huntData(await fromUuid(messageUuid));
  options.whisper=[...new Set([t.rollerId,...t.participants?.map(p=>p.rollerId)??[],...game.users.filter(u=>u.isGM).map(u=>u.id)])];
  const claim=await request("huntClaim",{messageUuid,actorUuid});if(claim.type==="hunt")return claim;claimed=true;actorUuid=claim.actorUuid;
  const actor=await fromUuid(claim.actorUuid);
  check=claim.rollUuid?{uuid:claim.rollUuid}:await nativeCheck(actor,"hunt",claim.checkId,options);
  if(!check){await request("huntRelease",{messageUuid,actorUuid});claimed=false;return;}
  const result=await request("huntApply",{messageUuid,actorUuid,rollUuid:check.uuid});if(result.warning)ui.notifications.warn(result.warning);return result;
 }catch(e){if(claimed&&!check)await request("huntRelease",{messageUuid,actorUuid}).catch(()=>{});throw e;}
 finally{rollBusy.delete(key);onRefresh();}
}
