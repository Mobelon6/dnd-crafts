import {normalize} from './rules.mjs';
// Edition labels and token counters are presentation, while species modifiers,
// potion grades and gem values remain part of the identity.
const books='PHB|MPMM|MM|DMG|VGM|MTF|FTD|MOT|BAM|VRGR|ERLW|TCE|XGE|SRD';
export function identityNames(value){
 const names=Array.isArray(value)?value:[value];
 return [...new Set(names.filter(n=>typeof n==='string'&&n.trim()).flatMap(n=>{
  const base=n.replace(/\s*(?:[#№]\s*\d+|\(\d+\)|\s+\d+)\s*$/u,'').trim();
  return [n,base,...base.split(/\s*[\/|]\s*/u)].flatMap(s=>[s,s.replace(new RegExp(`\\s*(?:[\\[(](?:${books})(?:[ :–-]*20(?:14|24))?[\\])]|(?:${books})(?:[ :–-]*20(?:14|24))?)\\s*$`,'i'),'')]);
 }).map(normalize).filter(Boolean))];
}
export function sameNames(a,b){const right=new Set(identityNames(b));return identityNames(a).some(n=>right.has(n));}
