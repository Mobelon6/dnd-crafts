import {AlchemySettings} from './alchemy-settings.mjs';
import {ID,esc} from './rules.mjs';
import {ownedActors} from './data.mjs';
import {actorPickerHTML,bindActorPickers} from './actor-picker.mjs';
import {ROLL_KINDS,VISIBILITY_CHOICES} from './visibility.mjs';
export class CraftsSettings extends foundry.applications.api.ApplicationV2 {
 static DEFAULT_OPTIONS={id:'dio-crafts-settings',classes:['dio-crafts','dc-settings-window'],tag:'section',window:{title:'DIO Crafts · настройки',icon:'fa-solid fa-gear',resizable:true},position:{width:540,height:650}};
 constructor(options={}){super(options);this.excluded=[...(game.settings.get(ID,'excludedPriorityActors')??[])];}
 async _prepareContext(){return {};}
 async _renderHTML(){
  const actors=ownedActors(),selected=this.excluded.map(id=>actors.find(a=>a.uuid===id)).filter(Boolean),disabled=!game.user.isGM;
  return `<form class="dc-settings-form"><h3>Список исполнителей</h3>${actorPickerHTML({key:'excluded',label:'Исключить из верхнего списка',selected,multiple:true,disabled,placeholder:'Выберите актёра'})}<p class="dc-hint">Актёры с владельцами-игроками идут первыми. Выбранные здесь переходят в нижнюю группу и остаются доступны.</p><h3>Алхимия</h3><button type="button" data-settings-alchemy ${disabled?'disabled':''}>Проверки, время и сохранность</button><h3>Видимость бросков</h3><div class="dc-visibility-settings">${Object.entries(ROLL_KINDS).map(([kind,[label,initial]])=>`<label><span>${esc(label)}</span><select name="rollVisibility_${kind}" ${disabled?'disabled':''}>${Object.entries(VISIBILITY_CHOICES).map(([value,name])=>`<option value="${value}" ${value===(game.settings.get(ID,'rollVisibility_'+kind)??initial)?'selected':''}>${esc(name)}</option>`).join('')}</select></label>`).join('')}</div><footer><button type="submit" ${disabled?'disabled':''}>Сохранить</button><button type="button" data-settings-close>Закрыть</button></footer></form>`;
 }
 _replaceHTML(html,content){content.innerHTML=html;}
 _onRender(){
  const root=this.element;bindActorPickers(root,{actors:ownedActors,onSelect:async(_key,id)=>{if(game.user.isGM&&!this.excluded.includes(id)){this.excluded.push(id);await this.render({force:true});}},onRemove:async(_key,id)=>{if(game.user.isGM){this.excluded=this.excluded.filter(x=>x!==id);await this.render({force:true});}},options:()=>({excluded:this.excluded,omit:this.excluded}),onError:e=>ui.notifications.error(e.message)});
  root.querySelector('[data-settings-alchemy]')?.addEventListener('click',()=>{if(game.user.isGM)new AlchemySettings().render({force:true});});
  root.querySelector('[data-settings-close]').addEventListener('click',()=>this.close());
  root.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();if(!game.user.isGM)return;const form=e.currentTarget;try{for(const kind of Object.keys(ROLL_KINDS))await game.settings.set(ID,'rollVisibility_'+kind,form.elements['rollVisibility_'+kind].value);await game.settings.set(ID,'excludedPriorityActors',[...this.excluded]);await this.close();}catch(error){ui.notifications.error(error.message);}});
 }
}
export function registerCraftsSettings(){
 game.settings.register(ID,'noDinosaurs',{scope:'client',config:false,type:Boolean,default:false});
 game.settings.register(ID,'excludedPriorityActors',{scope:'world',config:false,type:Array,default:[]});
 game.settings.registerMenu(ID,'craftsSettings',{name:'Настройки DIO Crafts',label:'Открыть настройки',hint:'Список исполнителей и видимость бросков.',icon:'fa-solid fa-gear',type:CraftsSettings,restricted:false});
}
export const openCraftsSettings=()=>new CraftsSettings().render({force:true});
