import {ID,esc} from './rules.mjs';

export function alchemyDescriptionHash(value){
 let hash=2166136261;for(const ch of String(value??'')){hash^=ch.codePointAt(0);hash=Math.imul(hash,16777619);}return (hash>>>0).toString(16);
}
export const itemDescription=item=>String(item?.system?.description?.value??'');
export const authoredAlchemyDescription=p=>!!p&&(!p.identity?.native||!!p.working_parameters||p.description_mode==='authored');
export const legacyAlchemyDescription=(index,p,item)=>(index.db.item_presentation?.legacy_description_hashes?.[p.id]??[]).includes(alchemyDescriptionHash(itemDescription(item)));
export function automaticAlchemyDescription(index,p,item){
 const text=itemDescription(item),f=item?.getFlag?.(ID,'alchemy')??item?.flags?.[ID]?.alchemy;
 if(!f||!text)return false;
 const hash=alchemyDescriptionHash(text);
 return f.descriptionHash===hash||legacyAlchemyDescription(index,p,item);
}
export function profileDescription(index,p,item=null,sourceText=''){
 if(!p)return '';
 if(authoredAlchemyDescription(p))return p.description??p.sensory_text??'';
 const own=itemDescription(item);
 if(own&&!legacyAlchemyDescription(index,p,item))return sourceText&&automaticAlchemyDescription(index,p,item)?sourceText:own;
 return sourceText||p.sensory_text||'';
}
export function alchemyDescriptionHTML(text){
 text=String(text??'');
 if(!text.trim())return '<p>Описание исходного предмета сейчас недоступно.</p>';
 if(!/<[a-z][\s\S]*>/i.test(text))return `<p>${esc(text)}</p>`;
 if(typeof globalThis.DOMParser!=='function')return `<p>${esc(text.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim())}</p>`;
 const doc=new DOMParser().parseFromString(text,'text/html');
 doc.querySelectorAll('script,style,iframe,object,embed,base,meta,link,form').forEach(e=>e.remove());
 if(!globalThis.game?.user?.isGM)doc.querySelectorAll('section.secret:not(.revealed)').forEach(e=>e.remove());
 for(const e of doc.body.querySelectorAll('*'))for(const a of [...e.attributes]){
  if(/^on/i.test(a.name)||a.name==='srcdoc'||['href','src','xlink:href'].includes(a.name)&&/^\s*(?:javascript|vbscript|data:text\/html):/i.test(a.value))e.removeAttribute(a.name);
 }
 return doc.body.innerHTML;
}
export async function enrichAlchemyDescription(text,relativeTo=null){
 const html=alchemyDescriptionHTML(text),base=globalThis.foundry?.applications?.ux?.TextEditor??globalThis.TextEditor,editor=base?.implementation??base;
 if(!editor?.enrichHTML)return html;
 try{return alchemyDescriptionHTML(await editor.enrichHTML(html,{secrets:!!globalThis.game?.user?.isGM,relativeTo,embeds:false}));}
 catch{return html;}
}
export function applyAlchemyDescription(index,profile,data){
 const current=itemDescription(data),description=profileDescription(index,profile,null,current);
 if(authoredAlchemyDescription(profile)||!current){data.system??={};data.system.description??={};data.system.description.value=alchemyDescriptionHTML(description);}
 if(authoredAlchemyDescription(profile)&&data.system.unidentified){
  data.system.unidentified.description=alchemyDescriptionHTML(String(description).split(/<hr\s*\/?\s*>/i)[0]);
  if(profile.identity?.names?.includes(data.system.unidentified.name))data.system.unidentified.name=profile.name;
 }
 data.flags??={};data.flags[ID]??={};data.flags[ID].alchemy??={};
 data.flags[ID].alchemy.descriptionVersion=1;
 data.flags[ID].alchemy.descriptionHash=alchemyDescriptionHash(itemDescription(data));
 return data;
}
