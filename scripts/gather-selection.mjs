export const GATHER_POOLS=['hunt','alchemy','loot'];
export const gatherSources=value=>Object.fromEntries(GATHER_POOLS.map(k=>[k,value?.[k]===true]));
export const rowSources=(row,fallback)=>gatherSources(row?.sources??fallback);
export function aggregateSources(rows,fallback={}){
 return Object.fromEntries(GATHER_POOLS.map(key=>{
  const count=rows.filter(r=>r.sources?.[key]===true).length;
  return [key,rows.length?count===rows.length?'checked':count?'mixed':'empty':fallback[key]?'checked':'empty'];
 }));
}
// A mixed checkbox clears its column first; the following click selects all.
export const nextSourceState=state=>state==='empty';
export const unionSources=rows=>Object.fromEntries(GATHER_POOLS.map(k=>[k,rows.some(r=>r.sources?.[k]===true)]));
export function commonGatherRoller(rows,fallback=''){
 if(!rows.length)return fallback||'';
 const ids=new Set(rows.map(r=>r.rollerId||''));return ids.size===1?[...ids][0]:'';
}
