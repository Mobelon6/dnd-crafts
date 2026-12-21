import {METHODS,esc,BLOCKED} from './rules.mjs';
import {flag,creatures,effects,effectDetails} from './data.mjs';
import {cookingGroup} from './food-stacks.mjs';
import {readableEffect} from './knowledge.mjs';
import {alchemy} from './alchemy-data.mjs';
import {alchemyProfilePresentation} from './alchemy-presentation.mjs';
export function clampCooking(app,actor){
 const group=actor&&cookingGroup(actor,app.cooking),f=flag(group?.item);if(f?.culinaryMethods&&!f.culinaryMethods.includes(app.cooking.method))app.cooking.method=f.culinaryMethods[0];
 const method=METHODS[app.cooking.method]??METHODS.stew,max=Math.max(1,Math.floor(Math.min(method.max,group?.quantity??method.max)));
 app.cooking.count=Math.max(1,Math.min(max,Math.floor(Number(app.cooking.count)||1)));return max;
}
export function ingredientKnowledgeHTML(item,user=game.user,viewer=user){
 const f=flag(item),c=creatures.get(f?.creatureId),ids=(f?.effectIds??[]).filter(id=>effects.has(id)&&!BLOCKED.has(id));
 const material=alchemy?.materials.get(f?.alchemyMaterialId),view=material&&alchemyProfilePresentation(alchemy,material,item),shared=view?`<details class="dc-alchemy-description dc-shared-ingredient-description" data-detail-key="shared-ingredient:${esc(item.id)}"><summary><img class="dc-alchemy-catalog-image" src="${esc(view.img)}" alt=""><span class="dc-alchemy-name">${esc(view.name)}</span></summary><div class="dc-alchemy-copy">${view.html}</div></details>`:'';
 return `<section class="dc-ingredient-knowledge" aria-label="Известные свойства">${shared}${ids.map((id,i)=>readableEffect(item,id,user)||viewer?.isGM?`<div class="${!readableEffect(item,id,user)?'dc-property-unlearned':''}" ${!readableEffect(item,id,user)?'title="Неизвестно выбранному игроку"':''}>${effectDetails(effects.get(id),null,f.damage,c,{key:`ingredient:${item.id}:${id}`})}</div>`:`<div class="dc-unknown-property" title="Свойство откроется после успешной готовки"><i class="fa-solid fa-lock" aria-hidden="true"></i> Неизвестное свойство ${i+1}</div>`).join('')}<small>Свойство партии выбирается случайно.</small></section>`;
}
