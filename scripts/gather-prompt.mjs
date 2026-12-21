import {esc} from './rules.mjs';
import {craftCatalog,ownedActors} from './data.mjs';
import {donorWorks,donorTool} from './donor-work.mjs';
import {alchemy} from './alchemy-data.mjs';
import {matchGatherProfile} from './compendium-resolver.mjs';
import {request} from './service.mjs';
import {SOURCE_LABELS,SOURCE_ICONS} from './search-rules.mjs';

let lastToken=null,current=null;
export const canExtract=actor=>!!donorTool(actor);
const ownedCharacter=actor=>actor?.type==='character'&&(game.user.isGM?actor.isOwner:actor.testUserPermission?.(game.user,'OWNER')===true);
export function rememberGatherToken(token,controlled){if(controlled&&ownedCharacter(token?.actor))lastToken=token;}
export function clearGatherToken(){lastToken=null;closeGatherPrompt();}
export function selectedGatherActor(){
 const chosen=[...canvas.tokens?.controlled??[]].reverse().find(t=>ownedCharacter(t.actor));
 if(chosen){lastToken=chosen;return chosen.actor;}
 if(lastToken&&(canvas.tokens?.placeables??[]).includes(lastToken)&&ownedCharacter(lastToken.actor))return lastToken.actor;
 if(ownedCharacter(game.user.character))return game.user.character;
 const actors=ownedActors().filter(ownedCharacter);return actors.length===1?actors[0]:null;
}
export const gatherPromptContains=target=>!!current?.element.contains(target);
export function closeGatherPrompt(){const old=current;if(!old)return;current=null;old.dispose();old.element.remove();old.anchor?.setAttribute('aria-expanded','false');}
function placePrompt(state){
 const {anchor,element}=state;if(!anchor?.isConnected){closeGatherPrompt();return;}
 const b=anchor.getBoundingClientRect(),r=b.width/2,w=globalThis.innerWidth??1024,h=globalThis.innerHeight??768;
 element.style.setProperty('--dc-gather-anchor-radius',`${r}px`);
 element.style.setProperty('--dc-gather-menu-height',`${Math.max(34,b.height)}px`);
 const width=element.getBoundingClientRect().width,height=element.getBoundingClientRect().height,cx=b.left+r,cy=b.top+b.height/2,leftward=cx+width>w-8;
 element.classList.toggle('dc-flyout-left',leftward);
 element.style.left=`${Math.max(8,Math.min(w-width-8,leftward?cx-width:cx))}px`;
 element.style.top=`${Math.max(8,Math.min(h-height-8,cy-height/2))}px`;
 const style=anchor.ownerDocument.defaultView.getComputedStyle(anchor);
 element.style.setProperty('--dc-gather-menu-bg',style.backgroundColor);
 element.style.setProperty('--dc-gather-menu-color',style.color);
 element.style.setProperty('--dc-gather-menu-border',style.borderTopColor);
 element.style.visibility='visible';
}
export async function promptTokenGather(token,open,{anchor,onClose}={}){
 if(game.user.isGM)return open(token);
 if(current?.anchor===anchor){closeGatherPrompt();return;}
 closeGatherPrompt();
 const actor=selectedGatherActor();if(!actor)throw Error('Выберите свой токен персонажа перед сбором.');
 if(!anchor?.isConnected)throw Error('Откройте кнопку сбора у токена.');
 const doc=token.document??token,match=matchGatherProfile(craftCatalog.creatures,doc,{hunt:true,alchemy:true,loot:false}),spec=match.selected;
 let extract=canExtract(actor);try{if(spec)extract=donorWorks(alchemy,spec,{alchemy:true},actor).length>0;}catch{}
 const element=document.createElement('div');element.id='dio-crafts-gather-flyout';element.dataset.dcGatherFlyout='true';element.setAttribute('role','group');element.setAttribute('aria-label',`Сбор: ${actor.name}`);
 // Position out of flow before append, even when a running world has not
 // refreshed its stylesheet list. Measuring must never move Foundry's sidebar.
 Object.assign(element.style,{position:'fixed',inset:'auto',left:'0px',top:'0px',visibility:'hidden',display:'flex',boxSizing:'border-box',maxWidth:'calc(100vw - 16px)',margin:'0',zIndex:'10000'});
 element.innerHTML=Object.entries(SOURCE_LABELS).map(([id,label])=>`<label title="${esc(label)}${id==='alchemy'&&!extract?' — нужны инструменты алхимика или набор отравителя':''}"><input type="checkbox" name="${id}" aria-label="${label}" ${(id==='alchemy'?extract:true)?'checked':''} ${id==='alchemy'&&!extract?'disabled':''}><i class="fa-solid ${SOURCE_ICONS[id]}" aria-hidden="true"></i></label>`).join('')+`<button type="button" data-gather-submit title="Передать запрос мастеру: ${esc(actor.name)}" aria-label="Передать запрос мастеру: ${esc(actor.name)}"><i class="fa-solid fa-dice-d20" aria-hidden="true"></i></button>`;
 const submit=element.querySelector('[data-gather-submit]');let sending=false;
 const enabled=()=>{submit.disabled=sending||![...element.querySelectorAll('input')].some(i=>i.checked&&!i.disabled);};
 element.addEventListener('change',enabled);
 element.addEventListener('pointerdown',e=>e.stopPropagation());element.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();});
 element.addEventListener('click',e=>e.stopPropagation());
 const outside=e=>{if(!element.contains(e.target)&&!anchor.contains(e.target))closeGatherPrompt();};
 const keydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeGatherPrompt();anchor.focus?.();}};
 const resize=()=>placePrompt(state);
 const state={element,anchor,dispose(){document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',keydown,true);globalThis.window?.removeEventListener('resize',resize);}};
 current=state;document.body.append(element);anchor.setAttribute('aria-expanded','true');
 document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',keydown,true);globalThis.window?.addEventListener('resize',resize);
 submit.addEventListener('click',async()=>{
  if(sending)return;sending=true;enabled();
  try{
   if(!ownedCharacter(actor))throw Error('Нет прав на выбранного исполнителя.');
   const sources=Object.fromEntries([...element.querySelectorAll('input')].map(i=>[i.name,i.checked&&!i.disabled]));
   await request('gatherRequest',{actorUuid:actor.uuid,sources,tokenUuid:doc.uuid});
   if(current===state){closeGatherPrompt();onClose?.();}ui.notifications.info('Заявка сбора передана мастеру.');
  }catch(error){ui.notifications.error(error.message);}finally{sending=false;enabled();}
 });
 placePrompt(state);enabled();
}
