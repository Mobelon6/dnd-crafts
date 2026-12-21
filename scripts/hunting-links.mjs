// Native Actor drag data. Legacy compendium UUIDs omit the document type.
// No Actor import, token creation or inventory operation happens at dragstart.
export function huntActorDragData(uuid){
 if(typeof uuid!=="string")return null;
 const parts=uuid.split(".");
 if(parts[0]!=="Compendium"||![4,5].includes(parts.length)||parts.some(p=>!p||/\s/.test(p)))return null;
 if(parts.length===5&&parts[3]!=="Actor")return null;
 if(parts.length===4)parts.splice(3,0,"Actor");
 return {type:"Actor",uuid:parts.join(".")};
}

export function startHuntActorDrag(event,{isGM=globalThis.game?.user?.isGM,busy=false}={}){
 const source=event.target.closest?.("[data-hunt-actor-uuid]");if(!source)return null;
 const control=event.target.closest?.("button,input,select,a");
 const data=huntActorDragData(source.dataset.huntActorUuid);
 if(!isGM||busy||!event.dataTransfer||!data||control&&!control.matches(".dc-hunt-actor-link")){
  event.preventDefault();return null;
 }
 event.dataTransfer.setData("text/plain",JSON.stringify(data));
 event.dataTransfer.effectAllowed="copy";
 event.stopPropagation();return data;
}
