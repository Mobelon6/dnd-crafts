let materialAliasGroups=new Map();
export function configureMaterialAliases(materials){
 materialAliasGroups=new Map();const groups=new Map();for(const m of materials){const id=m.identity?.canonicalId;if(!id)continue;const list=groups.get(id)??[];list.push(m.id);groups.set(id,list);}for(const list of groups.values())for(const id of list)materialAliasGroups.set(id,list);
}
import {ID} from './rules.mjs';

export const ALCHEMY_KNOWLEDGE_SCHEMA=4;
const rawKnowledge=actor=>actor?.getFlag?.(ID,'alchemyKnowledge')??actor?.flags?.[ID]?.alchemyKnowledge??{};
const stage=n=>Math.max(0,Math.min(2,Math.trunc(Number(n)||0)));
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);

// Old flags may have either literal dotted IDs or Foundry-expanded ID paths.
// IDs are values in schema 2, so document expansion can never split them again.
function readRecords(raw,kind){
 const out={};
 const add=(id,row)=>{
  if(!id||!object(row)||['__proto__','constructor','prototype'].includes(id))return;
  const old=out[id],next={...row};delete next.id;
  if(kind==='materials')next.stage=stage(next.stage);
  if(!old||kind==='materials'&&next.stage>old.stage||next.stage===old.stage&&Number(next.at??0)>Number(old.at??0)||kind==='recipes'&&Number(next.at??0)>=Number(old.at??0))out[id]=next;
 };
 const walk=(row,path=[])=>{
  if(!object(row))return;
  if(kind==='materials'&&Object.hasOwn(row,'stage')||kind==='reagents'&&Object.hasOwn(row,'at')||kind==='recipes'&&(Object.hasOwn(row,'at')||Array.isArray(row.signature)||Array.isArray(row.choices))){add(path.join('.'),row);return;}
  for(const [key,value]of Object.entries(row))if(!['__proto__','constructor','prototype'].includes(key))walk(value,[...path,key]);
 };
 if(Array.isArray(raw)){for(const row of raw)add(row?.id,row);}else walk(raw);
 return out;
}
export function normalizeAlchemyKnowledge(raw={}){return {materials:readRecords(raw.materials,'materials'),recipes:readRecords(raw.recipes,'recipes'),reagents:readRecords(raw.reagents,'reagents'),resetOperations:Array.isArray(raw.resetOperations)?raw.resetOperations.filter(x=>typeof x==='string'):[],starterGrants:Array.isArray(raw.starterGrants)?raw.starterGrants.filter(x=>typeof x==='string'):[]};}
export const knowledgeOf=actor=>normalizeAlchemyKnowledge(rawKnowledge(actor));
export const materialAliases=id=>materialAliasGroups.get(id)??[id];
// One read per UI operation, without a persistent cache of mutable Actor flags.
export function materialStageReader(knowledge){const records=knowledge.materials;return id=>Math.max(...materialAliases(id).map(key=>stage(records[key]?.stage)));}
export function materialStage(actor,id){return Math.max(...materialAliases(id).map(key=>singleStage(actor,key)));}
function singleStage(actor,id){
 const rows=rawKnowledge(actor).materials;
 if(Array.isArray(rows))return rows.reduce((n,row)=>row?.id===id?Math.max(n,stage(row.stage)):n,0);
 const flat=rows?.[id],nested=String(id).split('.').reduce((o,k)=>o?.[k],rows);
 if(flat||nested)return Math.max(stage(flat?.stage),stage(nested?.stage));
 return stage(readRecords(rows,'materials')[id]?.stage);
}
export const knownRecipeIds=actor=>Object.entries(knowledgeOf(actor).recipes).filter(([,r])=>r.partial!==true).map(([id])=>id);
export function serializeAlchemyKnowledge(knowledge){
 const k=normalizeAlchemyKnowledge(knowledge),rows=map=>Object.entries(map).sort(([a],[b])=>a.localeCompare(b)).map(([id,row])=>({...row,id}));
 return {schema:ALCHEMY_KNOWLEDGE_SCHEMA,materials:rows(k.materials),recipes:rows(k.recipes),reagents:rows(k.reagents),resetOperations:k.resetOperations,starterGrants:k.starterGrants};
}
export function learnAlchemyRecipe(knowledge,recipeId,signature,extra={}){
 const old=knowledge.recipes[recipeId]??{},key=s=>JSON.stringify(s.map(x=>({materialId:x.materialId,requiredForm:x.requiredForm??null,variant:x.variant??null})).sort((a,b)=>a.materialId.localeCompare(b.materialId))),paths=[];
 for(const candidate of [...old.signatures??[],...(old.signature?.length?[old.signature]:[]),signature])if(!paths.some(s=>key(s)===key(candidate)))paths.push(structuredClone(candidate));
 knowledge.recipes[recipeId]={...old,...extra,partial:false,at:globalThis.game?.time?.worldTime??0,signature:structuredClone(signature),signatures:paths};
}
export const needsAlchemyKnowledgeMigration=actor=>rawKnowledge(actor).schema!==ALCHEMY_KNOWLEDGE_SCHEMA;
