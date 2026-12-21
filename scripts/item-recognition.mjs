import {ID,normalize} from './rules.mjs';
import {identityNames,sameNames} from './identity.mjs';
import {resolveCompendium} from './compendium-resolver.mjs';

const money=p=>p&&Number(p.value)*({cp:.01,sp:.1,ep:.5,gp:1,pp:10}[p.denomination]??1);
const names=x=>[x?.name,x?.flags?.babele?.originalName,...x?.aliases??[]];
export const itemIdentity=profile=>profile?.identity??{names:[profile?.name],native:false};
// A source UUID is neither a match nor a prerequisite. Working alchemy rarity
// and price are not the original item's identity and cannot veto a match.
export function profileItemScore(profile,item,{index=false}={}){
 if(!profile||!item)return null;
 const f=item.getFlag?.(ID,'alchemy')??item.flags?.[ID]?.alchemy??{};
 if(f.transactionPending)return null;
 const p=itemIdentity(profile),identical=sameNames(p.names??[profile.name],names(item));
 if(!identical)return null;
 const a=p.type,b=item.type;
 if(a&&b&&a!==b&&!([a,b].every(t=>['loot','consumable'].includes(t))&&p.material))return null;
 const subtype=item.system?.type?.value;
 if(p.systemType&&subtype&&p.systemType!==subtype)return null;
 const identifier=item.system?.identifier;
 let score=200+(a&&a===b?10:0)+(p.systemType&&p.systemType===subtype?5:0);
 if(p.identifier&&identifier===p.identifier)score+=30;
 const price=money(item.system?.price),original=money(p.price);
 const distinctName=identityNames(names(item)).some(n=>p.uniqueNames?.includes(n));
 if(p.descriptionHints?.length&&!index){
  const description=normalize(String(item.system?.description?.value??'').replace(/@UUID\[[^\]]*\]\{([^}]*)\}/g,'$1').replace(/<[^>]*>/g,' '));
  const hinted=p.descriptionHints.some(s=>description.includes(s));if(!hinted&&!distinctName)return null;if(hinted)score+=50;
 }
 if(p.priceDisambiguates&&original!=null&&Math.abs((price??NaN)-original)>1e-7&&!identityNames(names(item)).some(n=>p.uniqueNames?.includes(n)))return null;
 if(p.priceDisambiguates&&price==null&&!identityNames(names(item)).some(n=>p.uniqueNames?.includes(n)))return null;
 if(original!=null&&price!=null&&Math.abs(original-price)<1e-7)score+=20;
 return score;
}
export function recognizedProfiles(profiles,item,byName=null){
 const candidates=byName?[...new Set(identityNames(names(item)).flatMap(n=>byName.get(n)??[]))]:[...profiles];
 const ranked=candidates.map(p=>({p,score:profileItemScore(p,item)})).filter(x=>x.score!==null).sort((a,b)=>b.score-a.score);
 return ranked.length?[...new Set(ranked.filter(x=>x.score===ranked[0].score).map(x=>x.p.identity?.canonicalId??x.p.id))]:[];
}
const contents=c=>c?.contents??[...c??[]];
export async function resolveProfileItem(profile){
 const spec={name:profile.name,aliases:itemIdentity(profile).names,profile};
 return resolveWorldItem(spec,(s,item,options)=>profileItemScore(s.profile,item,options));
}
// World-directory items take precedence. Compendium documents are read only
// after semantic selection; neither path addresses an old fixed UUID.
export async function resolveWorldItem(spec,score){
 const ranked=contents(globalThis.game?.items).map(document=>({document,score:score(spec,document)})).filter(x=>x.score!==null).sort((a,b)=>b.score-a.score||String(a.document.id).localeCompare(String(b.document.id)));
 const original=ranked.find(r=>!r.document.flags?.[ID]?.alchemy);
 if(original)return {...original,uuid:original.document.uuid};
 const native=await resolveCompendium('Item',spec,{score});if(native)return native;
 return ranked.length?{...ranked[0],uuid:ranked[0].document.uuid}:null;
}
export function requireNativeItem(profile,found){
 if(itemIdentity(profile).native&&!found?.document)throw Error(`Не найден предмет «${profile.name}» в мире или доступных компендиумах. Добавьте исходный предмет и продолжите действие; ингредиенты ещё не израсходованы.`);
 return found?.document?.toObject?.()??found?.document??null;
}
export function matchingNameIndex(profiles){
 const map=new Map();for(const p of profiles)for(const n of identityNames(itemIdentity(p).names??[p.name])){const xs=map.get(n)??[];xs.push(p);map.set(n,xs);}return map;
}
