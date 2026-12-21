import {actorRoller} from './actor-selection.mjs';
import {ownedActors} from './data.mjs';
import {rollingPlayers,rollingPlayerLabel} from './participants.mjs';
export function defaultGatherAssignment(app){
 const actorUuid=app.gather?.actorMixed?null:app.actorUuid??null,actor=ownedActors().find(a=>a.uuid===actorUuid);
 return {actorUuid,rollerId:actorRoller(actor).id};
}
export function gatherRollerChoices(current){
 const choices=[[game.user.id,'Мастер'],...rollingPlayers().map(u=>[u.id,`${rollingPlayerLabel(u)} · ${u.active?'в сети':'не в сети'}`])];
 const selected=game.users.get(current);if(selected?.isGM&&!choices.some(([id])=>id===current))choices.unshift([current,`${selected.name||'Мастер'} · мастер`]);
 return choices;
}
