// Native controls stay with TokenHUD's own layout engine. A player-only corpse
// action reuses its live radial CSS without binding or gaining access to TokenHUD.
let lastSize=36;
export function rememberTokenMenuStyle(root){
 if(!root?.classList?.contains('dio-token-hud-radial'))return lastSize;
 const style=root.ownerDocument.defaultView.getComputedStyle(root),size=parseFloat(style.getPropertyValue('--dio-token-hud-base-item-size'));
 if(Number.isFinite(size)&&size>=20&&size<=64)lastSize=size;
 return lastSize;
}
export function styleCorpseMenu(root,button){
 const native=document.querySelector('#token-hud.dio-token-hud-radial');
 if(native)rememberTokenMenuStyle(native);
 let radial=false;try{radial=game.modules?.get('dio-combat-hud')?.active===true&&game.settings.get('dio-combat-hud','replaceTokenHud')===true;}catch{}
 root.className=`token-hud dc-corpse-menu${radial?' dio-token-hud-radial':''}`;
 button.classList.toggle('dio-token-hud-ring-sized',radial);
 if(radial)button.dataset.dioTokenHudRingItem='true';else delete button.dataset.dioTokenHudRingItem;
 for(const [key,value]of Object.entries({'ring-radius':'0px','base-item-size':`${lastSize}px`,'item-width':`${lastSize}px`,'item-height':`${lastSize}px`,'icon-size':`${Math.max(16,lastSize*.53)}px`,'angle':'0deg','counter-angle':'0deg'}))root.style.setProperty('--dio-token-hud-'+key,value);
 return lastSize;
}
export function tokenScreenBounds(token){
 const b=token.bounds,view=canvas.app?.canvas??canvas.app?.view,rect=view?.getBoundingClientRect?.(),screen=canvas.app?.renderer?.screen;
 if(!b||!rect||!canvas.stage?.toGlobal)return null;
 const point=(x,y)=>canvas.stage.toGlobal(globalThis.PIXI?.Point?new PIXI.Point(x,y):{x,y});
 const a=point(b.x,b.y),z=point(b.x+b.width,b.y+b.height),sx=rect.width/(screen?.width||rect.width||1),sy=rect.height/(screen?.height||rect.height||1);
 return {left:rect.left+Math.min(a.x,z.x)*sx,top:rect.top+Math.min(a.y,z.y)*sy,width:Math.abs(z.x-a.x)*sx,height:Math.abs(z.y-a.y)*sy};
}
export function positionCorpseMenu(root,token,event,size=36){
 const b=tokenScreenBounds(token),w=globalThis.innerWidth??1024,h=globalThis.innerHeight??768;
 // One available control sits just outside the token's lower-left edge.
 const x=b?b.left+b.width*.15:event.clientX+12,y=b?b.top+b.height+size*.3:event.clientY;
 root.style.left=`${Math.max(size/2+8,Math.min(w-size/2-8,x))}px`;
 root.style.top=`${Math.max(size/2+8,Math.min(h-size/2-8,y))}px`;
}
