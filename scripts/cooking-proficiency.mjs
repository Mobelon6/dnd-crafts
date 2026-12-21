import {normalize} from './rules.mjs';

// Match the feature itself, never a compendium UUID or a particular translation pack.
export function hasJackOfAllTrades(actor){
 if(actor?.getFlag?.('dnd5e','jackOfAllTrades')===true||actor?.flags?.dnd5e?.jackOfAllTrades===true)return true;
 return [...actor?.items??[]].some(item=>{
  if(item.type!=='feat'||item.disabled===true||item.isSuppressed===true||item.system?.disabled===true)return false;
  const identifier=normalize(item.system?.identifier).replaceAll(' ','');
  const name=normalize(item.name);
  return identifier==='jackofalltrades'||['мастер на все руки','jack of all trades'].some(label=>name===label||name.startsWith(label+' '));
 });
}
function nativeProficiency(actor){
 const common=globalThis.dnd5e?.dataModels?.actor?.CommonTemplate;
 return common?.calculateSkillToolProficiency?.(actor,'wis',{tool:'cook'});
}
export function nativeCookProficiency(actor){
 const tool=actor?.system?.tools?.cook;
 const value=Number(nativeProficiency(actor)?.multiplier??tool?.prof?.multiplier??tool?.value??0);
 return Number.isFinite(value)?Math.max(0,value):0;
}
export const cookProficiency=actor=>Math.max(nativeCookProficiency(actor),hasJackOfAllTrades(actor)?0.5:0);

// Keep the native tool roll (ability, effects, advantage, dialog, other modules).
// Add only the missing half proficiency; a system-provided bonus is not added twice.
export function cookingRollBonus(actor){
 const native=nativeCookProficiency(actor),target=cookProficiency(actor);
 return target>native?Math.floor(Number(actor?.system?.attributes?.prof||0)*target)-Math.floor(Number(actor?.system?.attributes?.prof||0)*native):0;
}
