// These lists describe player characters, not every Actor a GM can access.
export const playerUsers=()=>[...game.users??[]].filter(u=>!u.isGM);
export function ownsCharacter(user,actor){return !!user&&!user.isGM&&actor?.type==='character'&&actor.testUserPermission?.(user,'OWNER')===true;}
export function playerCharacters(actors){
 const pool=actors??[...game.actors??[]],players=playerUsers(),unique=new Map();
 for(const actor of pool)if(actor.type==='character'&&players.some(u=>ownsCharacter(u,actor)))unique.set(actor.uuid,actor);
 return [...unique.values()].sort((a,b)=>a.name.localeCompare(b.name,'ru'));
}
export function characterForPlayer(user){
 if(ownsCharacter(user,user?.character))return user.character;
 return playerCharacters().find(a=>ownsCharacter(user,a))??null;
}
export function rollingPlayers(){const characters=playerCharacters();return playerUsers().map(user=>({user,actor:ownsCharacter(user,user.character)?user.character:characters.find(a=>ownsCharacter(user,a))})).filter(r=>r.actor).sort((a,b)=>Number(b.user.active)-Number(a.user.active)||a.actor.name.localeCompare(b.actor.name,'ru')).map(r=>r.user);}
export const rollingPlayerLabel=user=>characterForPlayer(user)?.name??'';
