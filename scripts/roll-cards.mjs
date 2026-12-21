import {ID,esc} from "./rules.mjs";
import {privateState,savePrivateState} from "./workflow-state.mjs";
import {gmIds,rollAudience,publicRoll,rollBadge,chatHeading,cardCheckType} from "./visibility.mjs";

export function rollCardHTML(card){return `<section class="dio-crafts-chat dc-roll-card">${chatHeading(card.title,cardCheckType(card.records))}${card.actorName?`<div class="dc-chat-actor"><strong>${esc(card.actorName)}</strong></div>`:""}${card.records.map(r=>`<div class="dc-roll-row"><span>${esc(r.label)}</span>${rollBadge(r)}</div>`).join("")}${card.body?`<div class="dc-roll-outcome">${card.body}</div>`:""}</section>`;}
// Proof messages remain durable for retries and verification, but never add a
// visible roll card. Presentation is an idempotent GM-owned message per action.
export async function publishRollCard({id,messageUuid=null,actor,user,title,records,body="",closedBody="Действие выполнено."}){
 const full={id,title,actorName:actor.name,records,body,closedBody};
 await savePrivateState("rollCards",id,full);
 const visible=records.map(publicRoll).filter(Boolean),hidden=visible.length===0;
 const projected={id,title,actorName:actor.name,records:visible,body:records.every(r=>r.mode==="open")?body:visible.length?`<p>${esc(closedBody)}</p>`:""};
 const data={content:rollCardHTML(projected),whisper:hidden?gmIds():rollAudience(user),speaker:ChatMessage.getSpeaker({actor}),flags:{[ID]:{rollCard:projected}}};
 const old=[...game.messages??[]].find(m=>m.author?.isGM&&m.getFlag?.(ID,"rollCard")?.id===id);
 const candidate=messageUuid?await fromUuid(messageUuid):null,reuse=candidate?.author?.isGM&&id==='alchemy:'+candidate.getFlag?.(ID,'alchemyTask')?.id?candidate:null;
 if(old||reuse)await (old||reuse).update(data);else await ChatMessage.create(data);
}
export async function republishRollCard(id,actor,user){const card=privateState("rollCards",id);if(card)await publishRollCard({...card,actor,user});}
export function renderRollPresentation(message,html){
 const root=html?.querySelector?html:html?.[0];if(!root)return;
 if(message.getFlag?.(ID,"rollProof")){const element=root.closest?.(".chat-message")??root;element.hidden=true;element.style.display="none";return;}
 if(root.querySelector(".dio-crafts-chat"))(root.closest?.(".chat-message")??root).classList.add("dc-cookery-message");
 const card=message.getFlag?.(ID,"rollCard");if(!card)return;
 const full=game.user.isGM?privateState("rollCards",card.id):null,section=root.querySelector(".dc-roll-card");if(section)section.outerHTML=rollCardHTML(full??card);
}
