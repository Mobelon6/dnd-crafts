import {closeGatherPrompt,gatherPromptContains,rememberGatherToken,clearGatherToken} from './gather-prompt.mjs';
import {styleCorpseMenu,positionCorpseMenu,rememberTokenMenuStyle} from './token-menu-style.mjs';
import {ID} from "./rules.mjs";

export const CRAFTS_ICON="fa-solid fa-dice-d20 dc-crafts-logo";
export const GATHER_ICON="fa-solid fa-magnifying-glass";
export const corpseHP=hp=>typeof hp?.value==="number"&&typeof hp?.max==="number"&&Number.isFinite(hp.value)&&Number.isFinite(hp.max)&&hp.value===0&&hp.max>0;
export function canHarvestToken(token,user=game.user){
 const doc=token?.document??token,hp=token?.actor?.system?.attributes?.hp??doc?.actor?.system?.attributes?.hp;
 if(!doc?.actor&&!token?.actor&&!(doc?.actorId&&doc.getFlag?.(ID,"corpseEligible")===true))return false;
 if(doc.hidden&&!user?.isGM)return false;
 if(!user?.isGM&&(token?.visible===false||token?.isVisible===false))return false;
 const known=typeof hp?.value==="number"&&typeof hp?.max==="number"&&Number.isFinite(hp.value)&&Number.isFinite(hp.max);
 if(known?(!corpseHP(hp)):doc.getFlag?.(ID,"corpseEligible")!==true)return false;
 return true; // Prior attempts are marked, never a permanent collection gate.
}
export function canGatherToken(token,user=game.user){
 const doc=token?.document??token,hp=token?.actor?.system?.attributes?.hp??doc?.actor?.system?.attributes?.hp;
 if(doc?.hidden&&!user?.isGM||!user?.isGM&&(token?.visible===false||token?.isVisible===false))return false;
 return hp&&typeof hp.value==='number'?corpseHP(hp):doc?.getFlag?.(ID,'corpseEligible')===true;
}
const foreign=token=>!game.user.isGM&&!token.isOwner;
function reserved(token){const doc=token.document??token,key=doc.actorLink?token.actor?.uuid:doc.uuid;return !!game.settings.get(ID,"ledger")?.reservations?.[key];}
function makeButton(token,open){
 const button=document.createElement("button");button.type="button";button.className="control-icon dc-harvest-token";
 button.dataset.dioTokenHudCompatControl="true";button.dataset.dioTokenHudCompatModule=ID;
 button.dataset.tooltip="Сбор — выбрать работы";button.setAttribute("aria-label",button.dataset.tooltip);
 button.innerHTML=`<i class="${GATHER_ICON}" aria-hidden="true"></i>`;
 
 button.addEventListener("pointerdown",e=>e.stopPropagation());
 button.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();if(!canGatherToken(token))return;Promise.resolve(open(token,{anchor:button,onClose:hideCorpseAction})).catch(error=>ui.notifications.error(error.message));});
 return button;
}
export function decorateTokenHUD(app,html,open){
 const root=html?.querySelector?html:html?.[0]??app?.element,token=app?.object;if(!root||!token)return;
 root.querySelectorAll(".dc-harvest-token").forEach(n=>n.remove());
 if(!canGatherToken(token)||foreign(token))return;
 (root.querySelector(".col.right")??root).append(makeButton(token,open));
 globalThis.requestAnimationFrame?.(()=>globalThis.requestAnimationFrame?.(()=>rememberTokenMenuStyle(root)));
}

// Foreign corpses never bind TokenHUD or change its permission gates. A single
// kitchen button is shown after a genuine RMB click on the visible canvas token.
let quickToken=null,quickButton=null,detachView=null,installed=false;
export function hideCorpseAction(){closeGatherPrompt();quickButton?.remove();quickButton=null;quickToken=null;}
export function showCorpseAction(token,event,open){
 hideCorpseAction();if(!foreign(token)||!canGatherToken(token))return null;
 const root=document.createElement('div');root.id='dio-crafts-corpse-action';
 const button=makeButton(token,open);root.append(button);document.body.append(root);
 const size=styleCorpseMenu(root,button);positionCorpseMenu(root,token,event,size);
 quickButton=root;quickToken=token;return button;
}
export function tokenAtPointer(event){
 if(canvas.tokens?.active===false)return null;
 const point=globalThis.PIXI?.Point?new PIXI.Point():{x:event.clientX,y:event.clientY};
 if(canvas.app?.renderer?.events?.mapPositionToPoint)canvas.app.renderer.events.mapPositionToPoint(point,event.clientX,event.clientY);
 const world=canvas.stage?.toLocal?.(point)??point;
 return (canvas.tokens?.placeables??[]).filter(t=>t.visible!==false&&t.isVisible!==false&&(!t.document?.hidden||game.user.isGM)&&t.bounds?.contains(world.x,world.y)).sort((a,b)=>(b.document?.sort??0)-(a.document?.sort??0)||(b.document?.elevation??0)-(a.document?.elevation??0))[0]??null;
}
function attachCanvas(open){
 detachView?.();detachView=null;hideCorpseAction();
 const view=canvas.app?.canvas??canvas.app?.view;if(!view?.addEventListener)return;
 let down=null,last=null;
 const start=e=>{if(e.button!==2)return;const token=tokenAtPointer(e);down=token&&foreign(token)&&canGatherToken(token)?{token,x:e.clientX,y:e.clientY,moved:false}:null;last=null;};
 const move=e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>6){down.moved=true;hideCorpseAction();}};
 const end=e=>{if(e.button!==2||!down)return;last={...down,until:Date.now()+500};down=null;
  if(!last.moved&&Math.hypot(e.clientX-last.x,e.clientY-last.y)<=6&&tokenAtPointer(e)===last.token)showCorpseAction(last.token,e,open);
 };
 const context=e=>{const gesture=down??(last?.until>Date.now()?last:null);if(gesture&&!gesture.moved&&tokenAtPointer(e)===gesture.token&&canGatherToken(gesture.token)){e.preventDefault();e.stopPropagation();showCorpseAction(gesture.token,e,open);}};
 const outside=e=>{if(quickButton&&!quickButton.contains(e.target)&&!gatherPromptContains(e.target))hideCorpseAction();};
 const key=e=>{if(e.key==="Escape"&&quickButton){hideCorpseAction();e.preventDefault();e.stopImmediatePropagation();}};
 view.addEventListener("pointerdown",start,true);view.addEventListener("pointermove",move,true);view.addEventListener("contextmenu",context,true);view.addEventListener("wheel",hideCorpseAction,{passive:true});
 document.addEventListener("pointerdown",outside,true);document.addEventListener("pointerup",end,true);document.addEventListener("keydown",key,true);
 detachView=()=>{view.removeEventListener("pointerdown",start,true);view.removeEventListener("pointermove",move,true);view.removeEventListener("contextmenu",context,true);view.removeEventListener("wheel",hideCorpseAction);document.removeEventListener("pointerdown",outside,true);document.removeEventListener("pointerup",end,true);document.removeEventListener("keydown",key,true);};
}
export function setupTokenHUD(open){
 if(installed)return;installed=true;
 for(const token of canvas.tokens?.controlled??[])rememberGatherToken(token,true);
 Hooks.on("renderTokenHUD",(app,html)=>decorateTokenHUD(app,html,open));
 Hooks.on("canvasReady",()=>attachCanvas(open));
 Hooks.on("canvasTearDown",()=>{detachView?.();detachView=null;hideCorpseAction();clearGatherToken();});
 Hooks.on("controlToken",rememberGatherToken);
 Hooks.on("closeTokenHUD",closeGatherPrompt);
 Hooks.on("canvasPan",hideCorpseAction);
 const refreshBound=()=>{const hud=canvas.hud?.token;if(hud?.object&&hud.element)decorateTokenHUD(hud,hud.element,open);};
 Hooks.on("updateActor",()=>{refreshBound();if(quickToken&&!canGatherToken(quickToken))hideCorpseAction();});
 Hooks.on("updateToken",(token,change)=>{refreshBound();if(quickToken?.document?.uuid===token.uuid&&(!canGatherToken(quickToken)||["x","y","hidden"].some(k=>Object.hasOwn(change,k))))hideCorpseAction();});
 Hooks.on("deleteToken",token=>{if(quickToken?.document?.uuid===token.uuid)hideCorpseAction();});
 Hooks.on("updateSetting",()=>{if(quickButton){if(!canGatherToken(quickToken))hideCorpseAction();else{styleCorpseMenu(quickButton,quickButton.querySelector("button"));quickButton.querySelector("button").disabled=false;}}});
 attachCanvas(open);
}
