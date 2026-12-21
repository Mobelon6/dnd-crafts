import {ID,normalize} from './rules.mjs';
export const actorOwners=actor=>[...game.users??[]].filter(u=>!u.isGM&&actor?.testUserPermission?.(u,'OWNER')===true);
export function actorRoller(actor){
 if(!game.user.isGM&&actor?.testUserPermission?.(game.user,'OWNER'))return game.user;
 const owners=actorOwners(actor).sort((a,b)=>Number(b.active)-Number(a.active)||Number(b.character?.uuid===actor?.uuid)-Number(a.character?.uuid===actor?.uuid)||a.id.localeCompare(b.id));
 return owners[0]??[...game.users??[]].filter(u=>u.isGM&&u.active).sort((a,b)=>a.id.localeCompare(b.id))[0]??game.user;
}
export function priorityExclusions(){try{return game.settings.get(ID,'excludedPriorityActors')??[];}catch{return [];}}
export function actorGroups(actors,{query='',excluded=priorityExclusions(),omit=[]}={}){
 const q=normalize(query),skip=new Set(omit),demoted=new Set(excluded),unique=new Map();
 for(const actor of actors??[])if(['character','npc'].includes(actor.type)&&actor.isOwner!==false&&!skip.has(actor.uuid)&&(!q||normalize(actor.name).includes(q)))unique.set(actor.uuid,actor);
 const sorted=[...unique.values()].sort((a,b)=>a.name.localeCompare(b.name,'ru')||a.uuid.localeCompare(b.uuid));
 const priority=[],other=[];for(const actor of sorted)(!demoted.has(actor.uuid)&&actorOwners(actor).length?priority:other).push(actor);
 return {priority,other};
}
export const orderedActors=(actors,options)=>{const {priority,other}=actorGroups(actors,options);return [...priority,...other];};
