import {esc} from './rules.mjs';
import {actorGroups} from './actor-selection.mjs';
export function actorPickerHTML({key='global',label='Исполнитель',actor=null,selected=[],multiple=false,disabled=false,placeholder='Имя актёра',global=false,open=false,portraits=false}={}){
 const id='dc-picker-'+encodeURIComponent(key).replaceAll('%','_');
 return `<div class="dc-actor-picker ${multiple?'dc-multiple-picker':''}" data-actor-picker="${esc(key)}" ${open?'data-actor-open="true"':''} ${portraits?'data-actor-portraits="true"':''}><label for="${id}">${esc(label)}</label>${multiple?`<div class="dc-search-members">${selected.map(a=>`<span><span class="dc-search-member-name" title="${esc(a.name)}">${esc(a.name)}</span><button type="button" data-actor-remove="${esc(a.uuid)}" aria-label="Убрать ${esc(a.name)}" ${disabled?'disabled':''}>×</button></span>`).join('')}</div>`:''}<input id="${id}" data-actor-input ${global?'data-field="actorQuery"':''} role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-list" autocomplete="off" placeholder="${esc(placeholder)}" value="${esc(multiple?'':actor?.name??'')}" ${disabled?'disabled':''}><div id="${id}-list" class="dc-actor-results" role="listbox" hidden></div></div>`;
}
export function actorPortraitsHTML({key='global',selected=[],disabled=false,results={}}={}){
 return `<div class="dc-actor-portraits" data-actor-selection="${esc(key)}" role="group" aria-label="Участники поиска">${selected.map(a=>`<span class="dc-search-participant"><button type="button" data-actor-remove="${esc(a.uuid)}" title="${esc(a.name)} · Убрать из поиска" aria-label="Убрать ${esc(a.name)} из поиска" ${disabled?'disabled':''}><img src="${esc(a.img||'icons/svg/mystery-man.svg')}" alt="${esc(a.name)}" draggable="false"></button><small class="dc-participant-roll" aria-label="Результат поиска">${Number.isFinite(results[a.uuid])?esc(new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(results[a.uuid])):'—'}</small></span>`).join('')}</div>`;
}
export function bindActorPickers(root,{actors,onSelect,onRemove,options=()=>({}),onError=console.error}={}){
 for(const picker of root.querySelectorAll('[data-actor-picker]')){
  if(picker.dataset.bound==='true')continue;picker.dataset.bound='true';
  const input=picker.querySelector('[data-actor-input]'),selectedValue=input.value,list=picker.querySelector('.dc-actor-results'),key=picker.dataset.actorPicker;let matches=[],index=0,currentQuery='';
  const close=()=>{list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');};
  const show=(query='')=>{
   if(input.disabled)return;currentQuery=query;const {priority,other}=actorGroups(typeof actors==='function'?actors():actors,{...options(key),query});matches=[...priority,...other];index=Math.max(0,Math.min(index,matches.length-1));
   const render=(actor,i)=>`<button type="button" id="${input.id}-option-${i}" data-actor-option="${esc(actor.uuid)}" role="option" aria-selected="${i===index}" class="${i===index?'active':''}">${picker.dataset.actorPortraits==='true'?`<img src="${esc(actor.img||'icons/svg/mystery-man.svg')}" alt="">`:''}<span><strong>${esc(actor.name)}</strong><small>${actor.type==='character'?'Персонаж':'НПС'}</small></span></button>`;
   list.innerHTML=priority.map(render).join('')+(priority.length&&other.length?'<hr class="dc-actor-divider" role="separator" aria-label="Остальные актёры">':'')+other.map((a,i)=>render(a,i+priority.length)).join('')||'<div class="dc-empty">Нет подходящих актёров.</div>';
   list.hidden=false;input.setAttribute('aria-expanded','true');if(matches.length)input.setAttribute('aria-activedescendant',`${input.id}-option-${index}`);
  };
  const choose=uuid=>{close();Promise.resolve(onSelect(key,uuid)).then(()=>{
    const next=root.ownerDocument.getElementById(input.id);if(!next||next.disabled)return;
    next.focus({preventScroll:true});next.setAttribute('aria-expanded','false');next.removeAttribute('aria-activedescendant');const menu=next.closest('[data-actor-picker]')?.querySelector('.dc-actor-results');if(menu)menu.hidden=true;
   }).catch(onError);};
  input.addEventListener('focus',()=>{index=0;show();input.select();});
  // A click opens the list even when the input already owns focus.
  input.addEventListener('click',()=>{index=0;show();});
  input.addEventListener('input',()=>{index=0;show(input.value);});
  input.addEventListener('keydown',e=>{
   if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();index+=list.hidden?0:e.key==='ArrowDown'?1:-1;show(currentQuery);list.querySelector('[aria-selected="true"]')?.scrollIntoView?.({block:'nearest'});}
   else if(e.key==='Enter'&&!list.hidden){e.preventDefault();if(matches[index])choose(matches[index].uuid);}
   else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
  });
  list.addEventListener('pointerdown',e=>{if(e.target.closest('[data-actor-option]'))e.preventDefault();});
  list.addEventListener('click',e=>{const button=e.target.closest('[data-actor-option]');if(button)choose(button.dataset.actorOption);});
  picker.addEventListener('focusout',e=>{if(!e.relatedTarget||!picker.contains(e.relatedTarget)){close();input.value=selectedValue;}});
  picker.addEventListener('click',e=>{const button=e.target.closest('[data-actor-remove]');if(button){e.preventDefault();Promise.resolve(onRemove?.(key,button.dataset.actorRemove)).catch(onError);}});
  if(picker.dataset.actorOpen==='true')show();
 }
 for(const selection of root.querySelectorAll('[data-actor-selection]')){
  if(selection.dataset.bound==='true')continue;selection.dataset.bound='true';
  selection.addEventListener('click',e=>{const button=e.target.closest('[data-actor-remove]');if(button&&!button.disabled){e.preventDefault();Promise.resolve(onRemove?.(selection.dataset.actorSelection,button.dataset.actorRemove)).catch(onError);}});
 }
}
