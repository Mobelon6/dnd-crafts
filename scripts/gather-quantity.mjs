import {esc} from './rules.mjs';
import {alchemyRoleIcon} from './alchemy-icons.mjs';
import {alchemyProductRoles} from './alchemy-roles.mjs';

const labels={culinary:'Кулинарные порции',plant:'Растительный ингредиент',animal:'Животный ингредиент',other:'Минеральный или элементный ингредиент',base:'Алхимическая основа',reagent:'Алхимический реактив',product:'Алхимический продукт'};
const shared=new WeakMap();
export function gatheringQuantityRoles(index,{pool,materialId,alchemyMaterialId,productId}={}){
 const roles=[],m=index?.materials.get(materialId??alchemyMaterialId),p=index?.products.get(productId??materialId??alchemyMaterialId);
 if(index&&!shared.has(index))shared.set(index,new Set((index.db?.culinary_links??[]).map(x=>x.material_id)));
 if(['hunt','shared'].includes(pool)||m&&shared.get(index)?.has(m.id))roles.push('culinary');
 if(m)roles.push(['plant','fungal','wood'].includes(m.kind)?'plant':m.animal_origin||['biological','compound_biological'].includes(m.kind)?'animal':'other');
 if(p)roles.push(...alchemyProductRoles(index,p));
 if(pool==='alchemy'&&!m&&!p)roles.push('other');
 return [...new Set(roles)];
}
export function gatheringQuantityHTML(value,roles=[]){
 const icons=roles.map(role=>{
  const icon=role==='culinary'?'<span class="dc-stat-steak" aria-hidden="true"></span>':['base','reagent','product'].includes(role)?alchemyRoleIcon(role):`<i class="fa-solid ${{plant:'fa-leaf',animal:'fa-paw',other:'fa-gem'}[role]}" aria-hidden="true"></i>`;
  return labels[role]?`<span data-quantity-role="${role}" title="${labels[role]}" aria-label="${labels[role]}">${icon}</span>`:'';
 }).join('');
 return `<span class="dc-gather-quantity" data-quantity="${esc(value??'')}" title="Количество: ${esc(value??'—')}">${icons||'<span aria-hidden="true">×</span>'}<span class="dc-gather-quantity-value">${esc(value??'—')}</span></span>`;
}
