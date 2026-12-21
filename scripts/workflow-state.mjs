import {ID} from "./rules.mjs";
const store=()=>[...game.journal??[]].find(j=>j.getFlag?.(ID,"workflowStore")===true&&j.ownership?.default===0&&Object.entries(j.ownership).every(([id,level])=>id==="default"||!level||game.users.get(id)?.isGM));
export function privateState(bucket,id){return game.user.isGM?store()?.getFlag(ID,bucket)?.[id]:null;}
export function privateRows(bucket){return game.user.isGM?Object.values(store()?.getFlag(ID,bucket)??{}):[];}
export async function savePrivateState(bucket,id,value){
 return savePrivateStates(bucket,{[id]:value});
}
export async function savePrivateStates(bucket,values){
 if(!game.user.isGM)throw Error("Служебные данные доступны мастеру.");
 let journal=store();if(!journal)journal=await JournalEntry.create({name:"DIO Crafts — служебные данные",ownership:{default:0},flags:{[ID]:{workflowStore:true}}});
 const rows=foundry.utils.deepClone(journal.getFlag(ID,bucket)??{});for(const [id,value]of Object.entries(values))rows[id]=foundry.utils.deepClone(value);await journal.setFlag(ID,bucket,rows);
}
