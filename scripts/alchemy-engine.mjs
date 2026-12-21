import {normalize} from './rules.mjs';
import {matchingNameIndex} from './item-recognition.mjs';
import {hasJackOfAllTrades} from './cooking-proficiency.mjs';
export const ALCHEMY_GRADES=['common','uncommon','rare','veryRare','legendary'];
export const ALCHEMY_LABELS={common:'Обычная',uncommon:'Необычная',rare:'Редкая',veryRare:'Очень редкая',legendary:'Легендарная'};
// DCs follow the agreed formulas. The GM can adjust durations, ability and
// the existing preservation rule for failed creation without changing recipes.
export const ALCHEMY_DEFAULTS={rulesVersion:2,ability:'int',studyMinutes:[10,20,30,60,120],researchMinutes:[30,60,120,240,480],craftMinutes:[30,60,120,240,480],harvestMinutes:10,keepFailedInputAt:6,consumeFailedBase:true,unknownPool:'all'};
export function alchemyDC(mode,rarity,componentCount=0){
 const level=ALCHEMY_GRADES.indexOf(rarity)+1;
 if(!level)throw Error('Неизвестная редкость алхимии.');
 if(mode==='craft'){if(!Number.isInteger(componentCount)||componentCount<2||componentCount>6)throw Error('Неверное число компонентов.');return 12+componentCount;}
 if(mode==='study')return 8+level;
 if(mode==='analysis')return 11;
 if(mode==='research')return 10+level;
 throw Error('Неизвестная проверка алхимии.');
}
export const numberOf=x=>x&&typeof x==='object'?x.numerator/x.denominator:Number(x);
export function fraction(x){
 if(x&&Number.isSafeInteger(x.numerator)&&Number.isSafeInteger(x.denominator)&&x.denominator>0)return reduce(x.numerator,x.denominator);
 if(!Number.isFinite(Number(x)))throw Error('Неверное количество.');
 const s=String(x),places=(s.split('.')[1]||'').length;return reduce(Math.round(Number(x)*10**places),10**places);
}
function reduce(n,d){const gcd=(a,b)=>b?gcd(b,a%b):Math.abs(a)||1,g=gcd(n,d);return {numerator:n/g,denominator:d/g};}
export const addFraction=(a,b)=>{a=fraction(a);b=fraction(b);return reduce(a.numerator*b.denominator+b.numerator*a.denominator,a.denominator*b.denominator);};
export const multiplyFraction=(a,b)=>{a=fraction(a);b=fraction(b);return reduce(a.numerator*b.numerator,a.denominator*b.denominator);};
export const divideFraction=(a,b)=>{a=fraction(a);b=fraction(b);if(!b.numerator)throw Error('Деление на ноль.');return reduce(a.numerator*b.denominator,a.denominator*b.numerator);};
export const subtractFraction=(a,b)=>addFraction(a,multiplyFraction(b,-1));
export function indexAlchemy(db){
 if(db?.schema!=='alchemy-game-database-v1')throw Error('Неизвестная схема базы алхимии.');
 const map=(xs,name)=>{const m=new Map((xs??[]).map(x=>[x.id,x]));if(m.size!==(xs??[]).length)throw Error('Повтор ID: '+name);return m;};
 const x={db,materials:map(db.materials,'материалы'),products:map([...db.products,...db.reagents,...db.bases],'результаты'),recipes:map(db.recipes,'рецепты'),nativeNames:new Map()};
 for(const m of x.materials.values()){
  for(const name of new Set([m.name,...m.identity?.names??[]].filter(Boolean).flatMap(s=>[s,...s.split(' / ')]).map(normalize))){const ids=x.nativeNames.get(name)??[];ids.push(m.id);x.nativeNames.set(name,ids);}
 }
 for(const r of x.recipes.values()){
  if(!x.products.has(r.product_id)||!r.content_complete||r.missing_slots)throw Error('Неполный рецепт: '+r.id);
  for(const i of r.ingredients)for(const id of [i.ingredient_id,...i.alternatives.map(a=>a.ingredient_id)])if(!x.materials.has(id))throw Error('Неизвестный ингредиент: '+id);
  if(r.base.required&&!x.products.has(r.base.family_id+'.'+r.base.rarity))throw Error('Неизвестная основа: '+r.id);
 }
 x.materialNames=matchingNameIndex(x.materials.values());x.productNames=matchingNameIndex(x.products.values());
 x.recipesByMaterial=new Map();
 x.recipesByProduct=new Map();for(const r of x.recipes.values()){const rows=x.recipesByProduct.get(r.product_id)??[];rows.push(r);x.recipesByProduct.set(r.product_id,rows);}
 for(const r of x.recipes.values())for(const id of new Set(r.ingredients.flatMap(s=>[s.ingredient_id,...s.alternatives.map(a=>a.ingredient_id)]).map(id=>x.materials.get(id)?.identity?.canonicalId??id))){const recipes=x.recipesByMaterial.get(id)??[];recipes.push(r);x.recipesByMaterial.set(id,recipes);}
 return x;
}
const TOOL_IDS={alchemist:['alch','alc','alchemist','alchemy'],poisoner:['pois','poisoner'],herbalist:['herb','herbalism','herbalist']};
const TOOL_NAMES={alchemist:/alchemist|алхимическ|алхимика/u,poisoner:/poisoner|отравителя/u,herbalist:/herbalism|herbalist|травника/u};
export function nativeAlchemyProficiency(actor,key,ability='int'){
 let native;try{native=globalThis.dnd5e?.dataModels?.actor?.CommonTemplate?.calculateSkillToolProficiency?.(actor,ability,{tool:key})?.multiplier;}catch{}
 const n=Number(native??actor?.system?.tools?.[key]?.prof?.multiplier??actor?.system?.tools?.[key]?.value??0);return Number.isFinite(n)?Math.max(0,n):0;
}
export function alchemyRollBonus(actor,key,ability='int'){
 const native=nativeAlchemyProficiency(actor,key,ability),target=Math.max(native,hasJackOfAllTrades(actor)?0.5:0),pb=Number(actor?.system?.attributes?.prof)||0;
 return Math.floor(pb*target)-Math.floor(pb*native);
}
export function alchemyTools(actor,ability='int'){
 const out={};for(const [kind,keys] of Object.entries(TOOL_IDS)){
  const key=keys.toSorted((a,b)=>nativeAlchemyProficiency(actor,b)-nativeAlchemyProficiency(actor,a))[0],native=nativeAlchemyProficiency(actor,key),proficiency=Math.max(native,hasJackOfAllTrades(actor)?0.5:0),items=[...actor?.items??[]];
  const present=items.some(i=>i.type==='tool'&&Number(i.system?.quantity??1)>0&&(keys.includes(i.system?.type?.baseItem)||keys.includes(i.system?.identifier)||TOOL_NAMES[kind].test(normalize(i.name))));
  const data=actor?.system?.tools?.[key],mod=Number(actor?.system?.abilities?.[ability]?.mod)||0,pb=Number(actor?.system?.attributes?.prof)||0,raw=Number(data?.total),bonus=Number.isFinite(raw)?raw+alchemyRollBonus(actor,key,ability)+(Number(actor?.system?.abilities?.[ability]?.mod)||0)-(Number(actor?.system?.abilities?.[data?.ability??ability]?.mod)||0):mod+Math.floor(pb*proficiency)+(Number(data?.bonus)||0);
  out[kind]={key,bonus,proficient:proficiency>=1,proficiency,half:proficiency===0.5,present,available:proficiency>0&&present};
 }return out;
}
export function isPoisonProduct(p){
 const type=p?.identity?.systemType;if(type)return type==='poison';
 const name=normalize(p?.name);if(/противояд|antidote|antitoxin|resistance|устойчивост|сопротивлен/.test(name))return false;
 return /(?:^|[\s/])яд(?:$|[а-яё\s/—-])|токсин|poison|toxin|бледная настойка|эссенция эфира|масло таггита|ступор|полночные сл[её]з|дыхание бизы|злоба|ш[её]пот иваны/u.test(name);
}
export function allowedTool(index,actor,r,selected,requested,tools=alchemyTools(actor)){
 const choices=selected??r.ingredients.map(i=>i.ingredient_id),herbal=tools.herbalist.available&&r.herbalist_compatible&&!isPoisonProduct(index.products.get(r.product_id))&&choices.every(id=>index.materials.get(id)?.herbalism_safe&&!index.materials.get(id)?.animal_origin&&!(index.materials.get(id)?.routes??[]).some(r=>r.kind==='donor'))&&!!matchRecipe(index,r,choices,{partial:true,herbal:true});
 const allowed=['alchemist',...(isPoisonProduct(index.products.get(r.product_id))||r.tool_permissions?.includes('poisoner')?['poisoner']:[]),...(herbal?['herbalist']:[])];
 if(requested&&!allowed.includes(requested))return null;
 return allowed.filter(t=>(!requested||requested===t)&&tools[t].available&&(!r.tool_permissions||r.tool_permissions.includes(t))).sort((a,b)=>tools[b].bonus-tools[a].bonus||tools[b].proficiency-tools[a].proficiency)[0]??null;
}
export function matchRecipe(index,r,selected,{baseId=null,partial=false,herbal=false,choiceMatches=()=>true}={}){
 const ids=selected.filter(Boolean);if(ids.length>r.ingredients.length||new Set(ids).size!==ids.length)return null;
 const mats=ids.map(id=>index.materials.get(id));if(mats.some(m=>!m))return null;
 if(new Set(mats.map(m=>m.identity?.canonicalId??m.id)).size!==mats.length)return null;
 const families=mats.map(m=>m.stock_family??m.family);if(new Set(families).size!==families.length||herbal&&(!r.herbalist_compatible||mats.some(m=>!m.herbalism_safe)))return null;
 if(baseId&&(!r.base.required||baseId!==r.base.family_id+'.'+r.base.rarity))return null;
 if(!partial&&(ids.length!==r.ingredients.length||!!baseId!==r.base.required))return null;
 const visit=(at,used,assignment)=>{
  if(at===ids.length)return assignment;
  const id=ids[at];for(let j=0;j<r.ingredients.length;j++)if(!used.has(j)){
   const slot=r.ingredients[j],same=other=>other===id||index.materials.get(other)?.identity?.canonicalId&&index.materials.get(other).identity.canonicalId===index.materials.get(id)?.identity?.canonicalId,choice=same(slot.ingredient_id)?slot:slot.alternatives.find(a=>same(a.ingredient_id));
   if(!choice||herbal&&choice.herbalism_safe===false||!choiceMatches(id,slot))continue;
   const result=visit(at+1,new Set([...used,j]),[...assignment,{materialId:id,slot:j,quantity:slot.quantity_portions_exact,requiredForm:slot.required_form,variant:slot.variant_constraints}]);if(result)return result;
  }return null;
 };return visit(0,new Set(),[]);
}
export function compatibleRecipes(index,selected,options={}){
 // Every valid recipe must contain each selected material. Buckets include
 // alternatives and canonical aliases and preserve the original recipe order.
 let candidates;
 if(index.recipesByMaterial)for(const id of selected){
  if(!id)continue;
  const key=index.materials.get(id)?.identity?.canonicalId??id;
  const rows=index.recipesByMaterial.get(key);
  if(!rows)return [];
  if(!candidates||rows.length<candidates.length)candidates=rows;
 }
 return (candidates??[...index.recipes.values()]).filter(r=>matchRecipe(index,r,selected,options));
}
export function nextIngredients(index,selected,options={}){
 const set=new Set();for(const r of compatibleRecipes(index,selected,{...options,partial:true}))for(const i of r.ingredients)for(const id of [i.ingredient_id,...i.alternatives.map(a=>a.ingredient_id)])if(!selected.includes(id)&&matchRecipe(index,r,[...selected,id],{...options,partial:true})&&(!options.accepts||options.accepts(r,id))){set.add(id);const canonical=index.materials.get(id)?.identity?.canonicalId;if(canonical)set.add(canonical);}return set;
}
export function chooseUnknown(recipes,known=[],pool='all',random=Math.random){
 let rs=pool==='unknown'?recipes.filter(r=>!known.includes(r.id)):recipes;if(!rs.length)rs=recipes;
 const groups=new Map();for(const r of rs){const k=r.random_result_group_id??r.product_id;if(!groups.has(k))groups.set(k,r);}
 const choices=[...groups.values()];return choices.length?choices[Math.min(choices.length-1,Math.floor(random()*choices.length))]:null;
}
export function researchCompatible(index,reagentId,material){
 const p=index.products.get(reagentId),c=p?.research_compatibility;if(!c||!c.material_rarities.includes(material.rarity))return false;
 return c.material_families.includes('any')||c.material_families.some(f=>f===material.family||f===material.kind||material.properties?.includes(f)||f==='plant'&&material.kind==='wood'||f==='creature_or_biological'&&(material.animal_origin||['biological','compound_biological','ooze'].includes(material.kind))||f==='mineral_or_elemental'&&['gem','gem-powder','metal','mineral','elemental','chemical','fluid'].includes(material.kind)||f==='uncertain_material'&&['mechanical','magic-material','base-material','prepared_arcane','explosive'].includes(material.kind)||f==='toxin'&&/яд|venom|токс/u.test(normalize(material.name)));
}
export function normalSettings(raw={}){
 const out={...ALCHEMY_DEFAULTS,...raw,rulesVersion:2};delete out.dc;delete out.keepSampleAt;
 for(const k of ['studyMinutes','researchMinutes','craftMinutes'])if(!Array.isArray(out[k])||out[k].length!==5||out[k].some(n=>!Number.isFinite(n)||n<1||n>10080))throw Error('Неверная шкала алхимии: '+k);
 if(!Number.isInteger(out.keepFailedInputAt)||out.keepFailedInputAt<1||out.keepFailedInputAt>11)throw Error('Порог d10 должен быть от 1 до 11.');
 if(!['int','wis'].includes(out.ability)||!['all','unknown'].includes(out.unknownPool))throw Error('Неверные настройки алхимии.');return out;
}
