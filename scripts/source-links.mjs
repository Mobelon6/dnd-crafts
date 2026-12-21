import {privateState,privateRows} from './workflow-state.mjs';
// IDs contain dots; encode map keys so flag update paths cannot split them.
export const sourceMapKey=key=>'src-'+encodeURIComponent(key).replaceAll('.','%2E');
export function sourceMapValue(map,key){
 if(!map)return undefined;const encoded=sourceMapKey(key);if(Object.hasOwn(map,encoded))return map[encoded];if(Object.hasOwn(map,key))return map[key];
 let value=map;for(const part of key.split('.')){if(!value||typeof value!=='object'||!Object.hasOwn(value,part))return undefined;value=value[part];}return value;
}
export function setSourceMapValue(map,key,value){map[sourceMapKey(key)]=value;return value;}
export function sourceMapEntries(map){
 const entries=[];const visit=(value,path)=>{if(typeof value==='string'){let key=path;try{if(key.startsWith('src-'))key=decodeURIComponent(key.slice(4));}catch{}entries.push([key,value]);}else if(value&&typeof value==='object'&&!Array.isArray(value))for(const[k,v]of Object.entries(value))visit(v,path?path+'.'+k:k);};visit(map,'');return entries;
}
export function sourceGatherJob(t,key){
 const id=sourceMapValue(t?.collectionGatherIds,key);if(typeof id==='string'){const found=privateState('gatherJobs',id);if(found)return found;}
 return privateRows('gatherJobs').find(j=>j.huntId===t?.id&&j.huntSourceKey===key)??null;
}
export function huntGatherJobIds(t){return new Set([...sourceMapEntries(t.collectionGatherIds).map(([,id])=>id),t.collectionGatherId,...privateRows('gatherJobs').filter(j=>j.huntId===t.id).map(j=>j.id)].filter(x=>typeof x==='string'));}
export function sourceFindEdit(t,key){const edit=sourceMapValue(t.findEdits,key);return edit&&typeof edit==='object'&&(edit.revision??0)===(t.findEditRevision??0)?edit:{};}
