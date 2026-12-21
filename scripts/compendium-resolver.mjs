import {ID} from './rules.mjs';
import {identityNames,sameNames} from './identity.mjs';
import {typeKeys,sizeKey,parseCR,crValues} from './matching.mjs';

const fields=['system.details.type','system.details.cr','system.traits.size','system.identifier','system.type','system.rarity','system.rarities','system.price',`flags.${ID}.material`,'flags.babele.originalName'];
let indexes=new WeakMap();
export function clearCompendiumCache(){indexes=new WeakMap();}
const names=x=>[x.name,x.en,x.ru,x.nameRu,x.nameEn,x.flags?.babele?.originalName,...x.aliases??[]];
const values=c=>c?.contents??[...c??[]];
const props=x=>x.properties??x.flags?.[ID]?.material?.properties??{};
const itemType=x=>x.itemType??x.type;
const rarity=x=>x.rarity??x.system?.rarity;
const price=x=>{const p=x.price??x.system?.price;return p&&Number(p.value)*({cp:.01,sp:.1,ep:.5,gp:1,pp:10}[p.denomination]??1);};
const text=x=>identityNames(names(x)).join(' ');
export function giantKind(x){
 if(props(x).giantKind)return props(x).giantKind;
 const s=text(x);if(!/giant|великан/u.test(s))return null;
 return Object.entries({cloud:/cloud|облачн/u,fire:/fire|огнен/u,frost:/frost|ледян|морозн/u,stone:/stone|каменн/u,storm:/storm|шторм|бурев/u,hill:/hill|холмов/u}).find(([,r])=>r.test(s))?.[0]??null;
}
export function materialForm(x){
 const s=text(x);
 if(/potion|elixir|зелье|эликсир/u.test(s))return 'product';
 if(/bone meal|костная мука|костной муки/u.test(s))return 'bone-meal';
 if(/ingot|слиток/u.test(s))return 'ingot';
 if(/extract|essence|salt|вытяжк|экстракт|эссенц|соли|солей/u.test(s))return 'prepared';
 if(/blood|кров/u.test(s))return 'blood';
 if(/fingernail|toenail|nail|ногот|ногт/u.test(s))return 'nail';
 if(/finger|toe|палец|пальц/u.test(s))return 'finger';
 if(/bone|кост[ьи]|кости/u.test(s))return 'bone';
 if(/ore|руда|руды/u.test(s))return 'ore';
 return null;
}
export function actorScore(spec,entry){
 if(!sameNames(names(spec),names(entry)))return null;
 const a=spec.system??{},b=entry.system??{},at=typeKeys(a.details?.type??spec.creatureType??spec.type),bt=typeKeys(b.details?.type??entry.creatureType??entry.type);
 const az=sizeKey(a.traits?.size??spec.size),bz=sizeKey(b.traits?.size??entry.size),ac=crValues(spec.system?{cr:a.details?.cr}:spec),bc=parseCR(b.details?.cr??entry.cr);
 if(at.length&&bt.length&&!at.some(t=>bt.includes(t))||az&&bz&&az!==bz||ac.length&&bc!==null&&!ac.includes(bc))return null;
 return 100+(at.length&&bt.length?20:0)+(az&&bz?15:0)+(ac.length&&bc!==null?10:0);
}
export function itemScore(spec,entry){
 const a=itemType(spec),b=itemType(entry),material=spec.kind==='component'||spec.materialRole==='raw';
 const at=spec.systemType?.value??spec.system?.type?.value,bt=entry.systemType?.value??entry.system?.type?.value;
 if(a&&b&&a!==b&&!(material&&[a,b].every(t=>['loot','consumable'].includes(t))))return null;
 if(at&&bt&&at!==bt)return null;
 const targetProps=props(spec),candidateProps=props(entry),g=giantKind(spec),h=giantKind(entry),form=materialForm(spec),other=materialForm(entry);
 for(const [k,v]of Object.entries(targetProps))if(k!=='giantKind'&&candidateProps[k]!==v)return null;
 if(g&&g!==h)return null;
 const identical=sameNames(names(spec),names(entry));
 // Any bodily material of the required giant species can serve as its key.
 const body=['blood','finger','nail'],equivalent=g&&h===g&&body.includes(form)&&body.includes(other)&&spec.pool==='alchemy';
 if(!identical&&!equivalent)return null;
 const marked=entry.flags?.[ID]?.material;
 if(spec.needsProcessing&&(['product','prepared','bone-meal','ingot'].includes(other)||marked?.needsProcessing===false&&other===form))return null;
 if(!spec.needsProcessing&&marked?.needsProcessing===true)return null;
 if(!equivalent&&form!==other&&(form||other))return null;
 const ar=rarity(spec),br=rarity(entry);if(ar&&br&&ar!==br)return null;
 const ap=price(spec),bp=price(entry);
 // Keep valuable grades distinct even when a source reused an unsuffixed name.
 if(ap>0&&bp>0&&(bp/ap>2||ap/bp>2))return null;
 return (identical?200:100)+(ar&&br?10:0)+(ap>0&&bp===ap?10:0)+(form===other?5:0);
}
async function scan(type,force=false){
 const rows=[],errors=[];
 for(const pack of values(globalThis.game?.packs)){
  if(pack.documentName!==type||pack.visible===false)continue;
  try{
   let cached=indexes.get(pack);
   if(force||!cached||Date.now()-cached.at>30000){cached={at:Date.now(),promise:pack.getIndex({fields})};indexes.set(pack,cached);}
   const index=await cached.promise;
   for(const entry of values(index))rows.push({pack,entry});
  }catch(e){indexes.delete(pack);errors.push(`${pack.collection}: ${e.message}`);}
 }
 return {rows,errors};
}
// Shared indexed inventory for presentation; callers still verify full documents
// when an ambiguous source has semantic constraints beyond its index fields.
export const availableItemEntries=()=>scan('Item');
export async function resolveCompendium(type,spec,{score=type==='Actor'?actorScore:itemScore}={}){
 for(const force of [false,true]){
  const {rows,errors}=await scan(type,force),ranked=rows.map(r=>({...r,score:score(spec,r.entry,{index:true})})).filter(r=>r.score!==null).sort((a,b)=>b.score-a.score||String(a.pack.collection).localeCompare(String(b.pack.collection))||String(a.entry._id).localeCompare(String(b.entry._id)));
  for(const r of ranked){
   let doc;try{doc=await r.pack.getDocument(r.entry._id);}catch{continue;}
   if(doc?.documentName!==type||score(spec,doc.toObject?.()??doc)===null)continue;
   return {document:doc,uuid:doc.uuid??`Compendium.${r.pack.collection}.${type}.${r.entry._id}`,score:r.score};
  }
  if(force&&errors.length)throw Error(`Не удалось проверить компендиумы: ${errors.join('; ').slice(0,240)}`);
 }
 return null;
}
export async function availableActorProfiles(catalog){
 const {rows,errors}=await scan('Actor'),byName=new Map();
 if(errors.length)throw Error(`Не удалось проверить бестиарий: ${errors.join('; ').slice(0,240)}`);
 for(const r of rows)for(const name of identityNames(names(r.entry))){if(!byName.has(name))byName.set(name,[]);byName.get(name).push(r);}
 return catalog.flatMap(c=>{
  const candidates=[...new Set(identityNames(names(c)).flatMap(n=>byName.get(n)??[]))].map(r=>({...r,score:actorScore(c,r.entry)})).filter(r=>r.score!==null).sort((a,b)=>b.score-a.score||a.pack.collection.localeCompare(b.pack.collection));
  const r=candidates[0];return r?[{...c,uuid:`Compendium.${r.pack.collection}.Actor.${r.entry._id}`}]:[];
 });
}
export function matchGatherProfile(catalog,token,sources={}){
 const actor=token.actor??token.document?.actor,spec={name:actor?.name,aliases:[token.name],system:actor?.system};
 const candidates=catalog.map(c=>({creature:c,score:actorScore(spec,c)})).filter(r=>r.score!==null).sort((a,b)=>b.score-a.score||a.creature.name.localeCompare(b.creature.name,'ru'));
 if(!candidates.length)return {selected:null,candidates:[]};
 const best=candidates.filter(r=>r.score===candidates[0].score),signature=c=>JSON.stringify({cookeryId:sources.hunt?c.cookeryId:null,options:c.options.filter(o=>sources[o.pool]).map(o=>({pool:o.pool,name:o.name,properties:o.properties,needsProcessing:o.needsProcessing})).sort((a,b)=>a.name.localeCompare(b.name))});
 // Editions can share a harvest profile without merging their statblocks.
 return {selected:new Set(best.map(r=>signature(r.creature))).size===1?best[0].creature:null,candidates:candidates.slice(0,30).map(r=>r.creature)};
}
