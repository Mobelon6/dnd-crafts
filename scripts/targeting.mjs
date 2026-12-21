export class TargetPicker {
  constructor(){this.active=false;}
  async start(app,finish) {
    if(this.active)return;
    if(!canvas.ready)throw new Error("Откройте сцену.");
    this.active=true;this.app=app;this.finish=finish;this.original=[...game.user.targets].map(t=>t.id);
    await app.minimize();
    const banner=document.createElement("div");banner.id="dio-crafts-targeting";
    banner.innerHTML='<strong>Выбор добычи</strong><span>ЛКМ — цель · Shift + ЛКМ — добавить или убрать</span><button type="button" data-done>Готово</button><button type="button" data-cancel>Отмена</button>';
    document.body.append(banner);this.banner=banner;
    banner.querySelector("[data-done]").onclick=()=>this.stop(true).catch(e=>ui.notifications.error(e.message));
    banner.querySelector("[data-cancel]").onclick=()=>this.stop(false).catch(e=>ui.notifications.error(e.message));
    this.key=e=>{if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();this.stop(false);}};
    this.pointer=e=>{
      if(e.button!==0)return;
      e.preventDefault();e.stopImmediatePropagation();
      const point=new PIXI.Point();
      canvas.app.renderer.events.mapPositionToPoint(point,e.clientX,e.clientY);
      const world=canvas.stage.toLocal(point);
      const tokens=(canvas.tokens.placeables??[]).filter(t=>t.visible&&t.bounds.contains(world.x,world.y));
      const token=tokens.sort((a,b)=>(b.document.sort??0)-(a.document.sort??0)||(b.document.elevation??0)-(a.document.elevation??0))[0];
      if(token)token.setTarget(!game.user.targets.has(token),{releaseOthers:!e.shiftKey,groupSelection:true});
      else if(!e.shiftKey)game.user.updateTokenTargets([]);
    };
    this.view=canvas.app.canvas??canvas.app.view;
    this.view.addEventListener("pointerdown",this.pointer,true);document.addEventListener("keydown",this.key,true);
  }
  async stop(accept=false) {
    if(!this.active)return;this.active=false;
    this.view?.removeEventListener("pointerdown",this.pointer,true);document.removeEventListener("keydown",this.key,true);this.banner?.remove();
    if(!accept)game.user.updateTokenTargets(this.original);
    try{if(accept)await this.finish([...game.user.targets]);}
    finally{if(this.app.rendered){await this.app.rerender();await this.app.maximize();}}
  }
}
export const picker=new TargetPicker();
