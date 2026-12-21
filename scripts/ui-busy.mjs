// Operations lock mutations; navigation remains usable and keeps its own state.
const navigation=new Set(['section','tab','reference','closeReference','toggleLog','toggleDrawer','alchemyView','huntView']);
export const navigationAction=action=>navigation.has(action);
export function applyOperationBusy(app){
 const root=app.element;if(!root?.querySelectorAll)return;
 app.busyControls??=new Map();
 if(!app.busy){for(const [control,wasDisabled]of app.busyControls)if(control.isConnected!==false)control.disabled=wasDisabled;app.busyControls.clear();root.removeAttribute?.('aria-busy');return;}
 root.setAttribute?.('aria-busy','true');
 for(const control of root.querySelectorAll('input,select,button')){
  if(navigationAction(control.dataset?.cook)||control.closest?.('.window-header'))continue;
  if(!app.busyControls.has(control))app.busyControls.set(control,control.disabled);
  control.disabled=true;
 }
}
