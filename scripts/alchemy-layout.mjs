import {alchemyState,alchemyPickerHTML} from './alchemy-ui.mjs';
import {fitClippedLabels} from './ui-labels.mjs';

export function renderAlchemyPicker(app,actor,research){
 const root=app.element,body=root?.querySelector?.('.dc-alchemy-body');if(!body)return false;
 root.querySelector('.dc-alchemy-picker')?.remove();
 if(alchemyState(app).picker)body.insertAdjacentHTML('beforeend',alchemyPickerHTML(app,actor,research));
 for(const anchor of root.querySelectorAll('[data-cook="alchemyPicker"]'))if(!anchor.closest('.dc-alchemy-picker'))anchor.setAttribute('aria-expanded',String(anchor.dataset.slot===alchemyState(app).picker));
 positionAlchemy(app,{open:true});return true;
}

export function pickerPosition(anchor,viewport,{width=350,height=340,gap=5}={}){
 const w=Math.min(width,viewport.width-16),below=viewport.height-anchor.bottom-gap-8,above=anchor.top-gap-8,useBelow=below>=Math.min(height,180)||below>=above;
 const h=Math.max(40,Math.min(height,useBelow?below:above));
 return {left:Math.max(8,Math.min(anchor.left,viewport.width-w-8)),top:Math.max(8,useBelow?anchor.bottom+gap:anchor.top-gap-h),width:w,maxHeight:h};
}
export function positionAlchemy(app,{open=false}={}){
 fitClippedLabels(app.element);
 if(app.section!=='alchemy'||!app.element)return;
 const root=app.element,figure=root.querySelector('.dc-alchemy-figure'),dock=root.querySelector('.dc-alchemy-dock');
 if(figure&&dock){const f=figure.getBoundingClientRect(),d=dock.getBoundingClientRect();if(f.width&&d.width)dock.style.setProperty('--dc-alchemy-action-x',`${f.left+f.width/2-d.left}px`);}
 const menu=root.querySelector('.dc-alchemy-picker');if(!menu)return;
 const slot=menu.dataset.pickerSlot,anchor=[...root.querySelectorAll('[data-cook="alchemyPicker"]')].find(e=>e.dataset.slot===slot&&!menu.contains(e));
 if(!anchor){alchemyState(app).picker=null;menu.hidePopover?.();return;}
 const view=root.ownerDocument.defaultView,p=pickerPosition(anchor.getBoundingClientRect(),{width:view.innerWidth,height:view.innerHeight});
 for(const [k,v]of Object.entries(p))menu.style[k]=`${v}px`;
 if(open){
  if(menu.showPopover)menu.showPopover();else menu.classList.add('dc-popover-fallback');
  menu.addEventListener('toggle',e=>{if(root.contains(menu)&&e.newState==='closed'&&alchemyState(app).picker===slot){alchemyState(app).picker=null;anchor.setAttribute('aria-expanded','false');}},{once:false});
 }
}
