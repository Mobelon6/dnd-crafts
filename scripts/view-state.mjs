const SCROLL=".dc-reference-body,.dc-results,.dc-queue,.dc-work-body,.dc-log,.dc-source,.dc-source-controls,.dc-hunt-settings,.dc-actor-results,.dc-ingredient-list,.dc-dish-list";
function key(node){return JSON.stringify([node.tagName,node.id||"",...Object.entries(node.dataset??{}).sort(([a],[b])=>a.localeCompare(b))]);}
function detailKey(node){return node.dataset.detailKey??`${node.className}:${node.closest('[data-key]')?.dataset.key??node.querySelector('summary')?.textContent??""}`;}
export function captureView(root,tab){
 if(!root)return null;const active=root.ownerDocument.activeElement,focused=root.contains(active)&&active.matches?.('input,select,textarea,button');
 return {tab,scroll:[...root.querySelectorAll(SCROLL)].map(el=>({name:[...el.classList].find(c=>SCROLL.includes('.'+c)),top:el.scrollTop,left:el.scrollLeft})),details:[...root.querySelectorAll('details')].map(el=>({key:detailKey(el),open:el.open})),focus:focused?{key:key(active),start:active.selectionStart,end:active.selectionEnd}:null};
}
export function restoreView(root,view,{sameTab=true,workScroll}={}){
 if(!root||!view)return;
 for(const el of root.querySelectorAll('details')){const state=view.details.find(s=>s.key===detailKey(el));if(state&&(sameTab||el.closest('.dc-source')))el.open=state.open;}
 for(const state of view.scroll){const el=root.querySelector('.'+state.name);if(!el)continue;el.scrollLeft=state.left;el.scrollTop=state.name==='dc-work-body'&&!sameTab?(workScroll??0):state.top;}
 if(view.focus){const node=[...root.querySelectorAll('input,select,textarea,button')].find(n=>key(n)===view.focus.key);if(node&&!node.disabled){node.focus({preventScroll:true});if(view.focus.start!=null&&typeof node.setSelectionRange==='function'){try{node.setSelectionRange(view.focus.start,view.focus.end);}catch{}}}}
}
