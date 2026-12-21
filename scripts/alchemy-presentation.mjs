import {ID} from './rules.mjs';
import {identityNames} from './identity.mjs';
import {matchingNameIndex,profileItemScore,recognizedProfiles} from './item-recognition.mjs';
import {availableItemEntries,clearCompendiumCache} from './compendium-resolver.mjs';
import {alchemyMaterialImage} from './alchemy-icons.mjs';
import {itemDescription,profileDescription,alchemyDescriptionHTML,enrichAlchemyDescription,legacyAlchemyDescription,automaticAlchemyDescription,authoredAlchemyDescription} from './alchemy-descriptions.mjs';

let revision=0,version=0,states=new WeakMap();
const values=c=>c?.contents??[...c??[]];
const itemNames=i=>[i.name,i.flags?.babele?.originalName];
const currentUser=()=>[globalThis.game?.user?.id,!!globalThis.game?.user?.isGM].join(':');
const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
const current=state=>state&&state.revision===revision&&state.world===globalThis.game?.items&&state.userKey===currentUser()&&(!state.errors.length||Date.now()-state.at<10000);
export const isAlchemyPlaceholder=img=>!img||img===`modules/${ID}/assets/ingredient.svg`||img.startsWith(`modules/${ID}/assets/alchemy/`)||/^icons\/svg\/(?:item-bag|mystery-man)\.svg$/.test(img);
export function invalidateAlchemyPresentation(){revision++;clearCompendiumCache();}
export const alchemyPresentationState=index=>{const state=states.get(index);return current(state)?state:{ready:false,version:-revision-1,profiles:new Map(),errors:state?.errors??[]};};
export function alchemyProfilePresentation(index,profile,item=null){
 const state=alchemyPresentationState(index),own=item&&!item.flags?.[ID]?.alchemy?.virtualTest;
 if(!own&&state.views?.has(profile.id))return state.views.get(profile.id);
 const found=state.profiles.get(profile.id),preview=found??state.previews?.get(profile.id);
 const img=own&&!isAlchemyPlaceholder(item.img)?item.img:preview?.img;
 const text=profileDescription(index,profile,own?item:null,found?.text);
 const ownText=own&&!authoredAlchemyDescription(profile)&&itemDescription(item)&&!legacyAlchemyDescription(index,profile,item)&&(!automaticAlchemyDescription(index,profile,item)||!found?.text),descriptionKey=(ownText?'own:'+(item.uuid??item.id):'profile:'+profile.id)+':'+text;
 const view={name:own?item.name:preview?.name??profile.name,img:!isAlchemyPlaceholder(img)?img:alchemyMaterialImage(profile.family_id?{kind:'fluid'}:profile.research_compatibility?{kind:'powder'}:profile),text,descriptionKey,sourceText:found?.text??'',html:state.html?.get(descriptionKey)??alchemyDescriptionHTML(text),found:!!found||!!own};
 if(!own)state.views?.set(profile.id,view);return view;
}
export function alchemyProfileAvailable(index,profile){
 if(!profile?.identity?.native)return true;const state=alchemyPresentationState(index);
 return !state.ready||state.profiles.has(profile.id)||!state.resolved?.has(profile.id)&&state.ranked?.has(profile.id);
}
async function parallel(tasks,limit=4){
 let cursor=0,last=Date.now();await Promise.all(Array.from({length:Math.min(limit,tasks.length)},async()=>{while(cursor<tasks.length){await tasks[cursor++]();if(Date.now()-last>=8){last=Date.now();await yieldUI();}}}));
}
async function prepareOwned(index,state,actor){
 if(!actor)return;
 const texts=new Map();
 for(const item of actor.items??[]){const f=item.flags?.[ID]?.alchemy,ids=f?.materialId||f?.productId?[f.materialId??f.productId]:[...recognizedProfiles(index.materials.values(),item,index.materialNames),...recognizedProfiles(index.products.values(),item,index.productNames)];for(const id of new Set(ids)){const p=index.materials.get(id)??index.products.get(id);if(!p)continue;const view=alchemyProfilePresentation(index,p,item);if(view.text&&!state.html.has(view.descriptionKey))texts.set(view.descriptionKey,{text:view.text,item});}}
 await parallel([...texts].map(([key,{text,item}])=>async()=>{state.html.set(key,await enrichAlchemyDescription(text,item));}));
}
async function buildIndex(index,state){
 const profiles=[...new Map([...index.materials.values(),...index.products.values()].map(p=>[p.id,p])).values()],byName=matchingNameIndex(profiles);
 state.allProfiles=profiles;
 const add=(item,pack=null)=>{
  const candidates=new Set(identityNames(itemNames(item)).flatMap(n=>byName.get(n)??[]));
  for(const p of candidates){const score=profileItemScore(p,item,{index:!!pack});if(score===null)continue;const rows=state.ranked.get(p.id)??[];rows.push({item,pack,score,priority:pack?1:item.flags?.[ID]?.alchemy?2:0});state.ranked.set(p.id,rows);}
 };
 for(const i of values(state.world))add(i);
 const scan=await availableItemEntries();state.errors.push(...scan.errors);
 await parallel(scan.rows.map(({entry,pack})=>async()=>add(entry,pack)));
 for(const [id,rows]of state.ranked){rows.sort((a,b)=>a.priority-b.priority||b.score-a.score||String(a.pack?.collection??'').localeCompare(String(b.pack?.collection??''))||String(a.item._id??a.item.id).localeCompare(String(b.item._id??b.item.id)));const item=rows[0].item;state.previews.set(id,{name:item.name,img:item.img});}
 state.ready=true;state.version=++version;state.views.clear();return state;
}
async function resolveProfiles(index,state,profiles){
 const positions=new Map(profiles.map(p=>[p.id,0])),contexts=new Map();let pending=profiles;
 while(pending.length){
  const wanted=new Map();
  for(const p of pending){const c=state.ranked.get(p.id)?.[positions.get(p.id)];if(!c?.pack)continue;const id=c.item._id??c.item.id,key=c.pack.collection+':'+id;if(state.documents.has(key))continue;const ids=wanted.get(c.pack)??new Set();ids.add(id);wanted.set(c.pack,ids);}
  const reads=[];
  for(const [pack,ids]of wanted)for(let at=0;at<ids.size;at+=32){const batch=[...ids].slice(at,at+32);reads.push(async()=>{
   let loaded=null;
   if(typeof pack.getDocuments==='function')try{state.metrics.batchReads++;loaded=await pack.getDocuments({_id__in:batch});}catch{/* Fall back to selected IDs on older adapters. */}
   if(loaded){const byId=new Map(loaded.map(d=>[d.id??d._id,d]));for(const id of batch)state.documents.set(pack.collection+':'+id,byId.get(id)??null);}
   else await parallel(batch.map(id=>async()=>{try{state.metrics.documentReads++;state.documents.set(pack.collection+':'+id,await pack.getDocument(id));}catch(error){state.documents.set(pack.collection+':'+id,null);state.errors.push(`${pack.collection}: ${error.message}`);}}));
  });}
  await parallel(reads);const retry=[];
  for(const p of pending){const c=state.ranked.get(p.id)?.[positions.get(p.id)];if(!c)continue;const item=c.pack?state.documents.get(c.pack.collection+':'+(c.item._id??c.item.id)):c.item;
   if(!item||profileItemScore(p,item.toObject?.()??item)===null){positions.set(p.id,positions.get(p.id)+1);retry.push(p);continue;}
   state.profiles.set(p.id,{name:item.name,img:!isAlchemyPlaceholder(item.img)?item.img:c.item.img,text:legacyAlchemyDescription(index,p,item)?'':itemDescription(item)});contexts.set(p.id,item);
  }
  pending=retry;if(pending.length)await yieldUI();
 }
 await parallel(profiles.map(p=>async()=>{const text=profileDescription(index,p,null,state.profiles.get(p.id)?.text),key='profile:'+p.id+':'+text;if(text&&!state.html.has(key))state.html.set(key,await enrichAlchemyDescription(text,contexts.get(p.id)));state.resolved.add(p.id);}));
 // Keep presentation data, never an extra cache of full native Item documents.
 state.documents.clear();if(profiles.length){state.views.clear();state.version=++version;}return state;
}
// With profiles=[] only names/art are indexed. Full documents/descriptions are
// resolved on demand by the UI; the default remains a complete preparation for
// callers that explicitly need the entire catalogue.
export async function prepareAlchemyPresentation(index,{actor=null,profiles=null}={}){
 if(!index)return;
 const packs=values(globalThis.game?.packs).filter(p=>p.documentName==='Item'&&p.visible!==false),world=globalThis.game?.items,userKey=currentUser();let state=states.get(index);
 if(!current(state)||state.packs.length!==packs.length||!state.packs.every((p,n)=>p===packs[n])){
  state={ready:false,version:++version,revision,world,packs,userKey,at:Date.now(),profiles:new Map(),previews:new Map(),ranked:new Map(),resolved:new Set(),documents:new Map(),views:new Map(),html:new Map(),errors:[],metrics:{batchReads:0,documentReads:0},queue:Promise.resolve()};states.set(index,state);
  state.promise=buildIndex(index,state).catch(error=>{state.errors.push(error.message);state.ready=true;return state;});
 }
 await state.promise;
 const work=state.queue.then(async()=>{const wanted=profiles===null?state.allProfiles??[]:[...new Set(profiles)].map(id=>index.materials.get(id)??index.products.get(id)).filter(Boolean);await resolveProfiles(index,state,wanted.filter(p=>!state.resolved.has(p.id)));await prepareOwned(index,state,actor);return state;});
 state.queue=work.catch(()=>{});return work;
}
