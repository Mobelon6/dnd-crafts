import {ID} from './rules.mjs';
export function mealsOf(actor){
 const rows=actor?.getFlag?.(ID,'meals');if(Array.isArray(rows))return rows;
 const old=actor?.getFlag?.(ID,'meal');return old?[{...old,requestId:old.requestId??`legacyMeal_${actor.id}`}]:[];
}
export const mealOf=(actor,id)=>id?mealsOf(actor).find(m=>m.requestId===id):mealsOf(actor).find(m=>!m.used)??mealsOf(actor)[0];
export const mealActive=m=>!m.used||!!m.activation&&!m.activation.ended;
export const mealIdentity=meal=>meal.effectId==="WARD_SELECT"&&meal.damage?`WARD_${meal.damage.toUpperCase()}`:meal.effectId;
export const activeMeals=actor=>[...new Map(mealsOf(actor).filter(mealActive).map(m=>[mealIdentity(m),m])).values()];
export const mealCapacity=actor=>Math.max(0,Math.floor((Number(actor?.system?.abilities?.con?.value)||0)/4));
export async function storeMeals(actor,rows){
 await actor.setFlag(ID,'meals',rows);
 if(actor.getFlag(ID,'meal'))await actor.setFlag(ID,'meal',null);
}
export async function saveMeal(actor,meal){
 const rows=mealsOf(actor).map(m=>m.requestId===meal.requestId?meal:m);
 if(!rows.some(m=>m.requestId===meal.requestId))throw Error('Свойство еды уже завершено.');
 await storeMeals(actor,rows);
}
