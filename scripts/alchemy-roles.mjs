// Roles describe uses, not exclusive item classes. Share them between the
// catalogue and actor inventory; a base can also be a research reagent.
export const ALCHEMY_CATALOG_FILTERS=[
 ['unseen','Неизученные'],['primary','Первично изученные'],['full','Исследованные'],
 ['reagents','Реактивы'],['products','Продукты'],['bases','Основы']
];
export const validAlchemyFilter=id=>ALCHEMY_CATALOG_FILTERS.some(([key])=>key===id);
const memberships=new WeakMap(),key=p=>p.identity?.canonicalId??p.id;
export function alchemyProductRoles(index,profile){
 if(!index||!profile)return [];
 let groups=memberships.get(index);
 if(!groups){groups=Object.fromEntries(['products','reagents','bases'].map(k=>[k,new Set((index.db?.[k]??[]).map(key))]));memberships.set(index,groups);}
 const id=key(profile),roles=[];
 if(groups.products.has(id))roles.push('product');
 if(groups.reagents.has(id)||profile.research_compatibility)roles.push('reagent');
 if(groups.bases.has(id)||profile.family_id)roles.push('base');
 return roles.length?roles:['product'];
}
export const alchemyRoleFilter=role=>({product:'products',reagent:'reagents',base:'bases'})[role];
