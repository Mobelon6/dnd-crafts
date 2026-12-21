import {ID} from './rules.mjs';
import {alchemy} from './alchemy-data.mjs';
import {craftCatalog} from './data.mjs';
import {sharedFoodFlag} from './shared-ingredients.mjs';
import {materialIds,productId,alchemyFlag} from './alchemy-inventory.mjs';
import {alchemyProductRoles} from './alchemy-roles.mjs';
import {alchemyRoleIcon} from './alchemy-icons.mjs';
import {itemScore} from './compendium-resolver.mjs';
import {identityNames} from './identity.mjs';

const roles={hunt:['fa-paw','Кулинарный ингредиент'],alchemy:[null,'Алхимический ингредиент'],product:[null,'Алхимический продукт'],reagent:[null,'Алхимический реактив'],base:[null,'Алхимическая основа'],loot:['fa-gem','Находка при обыске']};
let previousCatalog,optionsByName=new Map();
const names=x=>[x.name,x.en,x.ru,x.nameRu,x.nameEn,x.flags?.babele?.originalName,...x.aliases??[]];
export function inventoryItemRoles(item,{index=alchemy,catalog=craftCatalog}={}){
 if(alchemyFlag(item).transactionPending)return [];
 const found=new Set(),food=sharedFoodFlag(index,item),material=item.getFlag?.(ID,'material')??item.flags?.[ID]?.material;
 if(food?.kind==='ingredient')found.add('hunt');
 if(index){
  if(materialIds(index,item).length)found.add('alchemy');
  for(const role of alchemyProductRoles(index,index.products.get(productId(index,item))))found.add(role);
 }
 // Acquisition and culinary uses are independent of alchemy. Read existing
 // accepted flags/options; candidate loot routes alone do not grant a role.
 if(['hunt','loot'].includes(material?.pool))found.add(material.pool);
 if(material?.pool==='alchemy'&&!found.size)found.add('alchemy');
 if(material&&!material.pool&&!found.size)found.add('loot');
 if(catalog!==previousCatalog){
  previousCatalog=catalog;optionsByName=new Map();
  for(const source of [...catalog?.creatures??[],...catalog?.resources??[]])for(const option of source.options??[]){
   if(!['hunt','loot'].includes(option.pool))continue;
   for(const name of identityNames(names(option))){const xs=optionsByName.get(name)??[];xs.push(option);optionsByName.set(name,xs);}
  }
 }
 const candidates=new Set(identityNames(names(item)).flatMap(name=>optionsByName.get(name)??[]));
 for(const option of candidates)if(!found.has(option.pool)&&itemScore(option,item)!==null)found.add(option.pool);
 return Object.keys(roles).filter(role=>found.has(role));
}
export function renderInventoryBadges(app,html){
 const root=html?.querySelector?html:html?.[0],owner=app.inventorySource??app.actor??app.document??app.object;
 if(!root||!owner?.items)return;
 // v6 character/NPC inventory rows use .item-row and a price column. Keep
 // badges inside the existing name cell at its right edge, immediately before
 // price, so no additional column shifts weight/quantity/charges.
 for(const row of root.querySelectorAll('[data-item-id]')){
  for(const old of row.querySelectorAll('.dc-inventory-badges'))if(old.closest('[data-item-id]')===row)old.remove();
  const item=owner.items.get?.(row.dataset.itemId);if(!item)continue;
  const content=row.querySelector('.item-row')??row,price=content.querySelector('.item-price,[data-column-id="price"]'),name=content.querySelector('.item-name');
  if(!price||!name||name.closest('[data-item-id]')!==row)continue;
  const categories=inventoryItemRoles(item);if(!categories.length)continue;
  const badge=root.ownerDocument.createElement('span');badge.className='dc-inventory-badges';
  for(const category of categories){const [glyph,label]=roles[category],i=root.ownerDocument.createElement('span');i.title=label;i.setAttribute('aria-label',label);i.setAttribute('role','img');i.dataset.craftRole=category;i.innerHTML=glyph?`<i class="fa-solid ${glyph}" aria-hidden="true"></i>`:alchemyRoleIcon(category);badge.append(i);}
  name.append(badge);
 }
}
