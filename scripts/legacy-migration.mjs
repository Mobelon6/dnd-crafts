import {ID} from './rules.mjs';
import {textHash} from './data.mjs';
export const LEGACY_ID='dio-cookery';
export let migrationRunning=false;
export function rewriteLegacy(value){
 if(typeof value==='string')return value.replaceAll(LEGACY_ID,ID);
 if(Array.isArray(value))return value.map(rewriteLegacy);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,v])=>[key===LEGACY_ID?ID:key,rewriteLegacy(v)]));
 return value;
}
export function legacyPatch(doc){
 const source=doc.toObject?.()??doc,legacy=source.flags?.[LEGACY_ID],current=source.flags?.[ID],patch={};
 if(legacy){const merged={...rewriteLegacy(legacy),...current};if(JSON.stringify(merged)!==JSON.stringify(current))patch[`flags.${ID}`]=merged;}
 for(const key of ['img','content','description','system']){
  if(source[key]===undefined)continue;const next=rewriteLegacy(source[key]);if(JSON.stringify(next)!==JSON.stringify(source[key]))patch[key]=next;
 }
 // Updating an automatically generated description must preserve its ownership
 // hash. A user's edited description keeps its existing migration protection.
 const presentation=patch[`flags.${ID}`]?.presentation??current?.presentation;
 if(presentation&&patch.system){
  const next={...presentation};
  for(const [key,path]of [['descriptionHash',['description','value']],['unidentifiedHash',['unidentified','description']]]){
   const old=path.reduce((v,k)=>v?.[k],source.system),changed=path.reduce((v,k)=>v?.[k],patch.system);
   if(old!==changed&&next[key]===textHash(old))next[key]=textHash(changed);
  }
  if(patch[`flags.${ID}`])patch[`flags.${ID}`].presentation=next;else if(JSON.stringify(next)!==JSON.stringify(presentation))patch[`flags.${ID}.presentation`]=next;
 }
 return Object.keys(patch).length?patch:null;
}
function rawSetting(scope,key){return game.settings.storage?.get(scope)?.getItem(`${LEGACY_ID}.${key}`);}
async function copySettings(scope,keys){
 const storage=game.settings.storage?.get(scope);if(!storage)return;
 for(const key of keys){
  const old=rawSetting(scope,key);if(old==null||storage.getItem(`${ID}.${key}`)!=null)continue;
  let value=old;try{value=JSON.parse(old);}catch{}
  await game.settings.set(ID,key,rewriteLegacy(value));
 }
}
export async function migrateLegacy(){
 if(game.modules?.get(LEGACY_ID)?.active)throw Error('Перед запуском DIO Crafts отключите DIO Cookery, чтобы два модуля не обрабатывали одни и те же действия.');
 migrationRunning=true;try{
 await copySettings('client',['gmDrawerOpen','aliases','logDrawerOpen']);
 const gm=[...game.users??[]].filter(u=>u.isGM&&u.active).sort((a,b)=>a.id.localeCompare(b.id))[0];
 if(gm?.id!==game.user.id||game.settings.get(ID,'legacyMigration')>=1)return;
 const worldKeys=[...game.settings.settings?.values?.()??[]].filter(s=>s.namespace===ID&&s.scope==='world'&&s.key!=='legacyMigration').map(s=>s.key);
 await copySettings('world',worldKeys);
 const seen=new Set();let count=0;
 async function visit(doc){
  if(!doc||seen.has(doc))return;seen.add(doc);
  const patch=legacyPatch(doc);if(patch){await doc.update(patch);count++;}
  for(const key of ['items','effects','pages','tokens','regions'])for(const child of doc[key]??[])await visit(child);
  if(doc.documentName==='Token'&&!doc.actorLink&&doc.actor)await visit(doc.actor);
 }
 for(const collection of [game.actors,game.items,game.messages,game.journal,game.scenes,game.users])for(const doc of collection??[])await visit(doc);
 await game.settings.set(ID,'legacyMigration',1);return {documents:count};
 }finally{migrationRunning=false;}
}
