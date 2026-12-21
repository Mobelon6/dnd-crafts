import {ID,esc} from "./rules.mjs";

export const ROLL_KINDS={
 alchemy:['Алхимия · проверка инструментов','open'],alchemyKeep:['Алхимия · сохранность (к10)','closed'],
 harvest:["Разделка · Выживание","open"],cook:["Готовка · инструменты повара","open"],hunt:["Охота · Выживание","open"],
 huntYield:["Охота · количество добычи (к6)","hidden"],huntKind:["Охота · характер добычи (к20)","hidden"],huntSpecial:["Охота · особая добыча (к6)","hidden"],
 eatingHeal:["Еда · восстановление хитов","open"],overeat:["Еда · спасбросок от переедания","open"],
 mealTemp:["Свойство еды · временные хиты","open"],mealHeal:["Свойство еды · лечение","open"],mealReduction:["Свойство еды · снижение урона","open"],mealDamage:["Свойство еды · ответный урон","open"],mealUtility:["Свойство еды · чувства, движение и прочее","open"],mealManual:["Свойство еды · отдельная кость к проверке","open"],mealBonus:["Бонус еды в системной проверке","open"]
};
export const VISIBILITY_CHOICES={open:"Открытый",closed:"Закрытый",hidden:"Скрытый"};
export function rollVisibility(kind){let value;try{value=game.settings.get(ID,`rollVisibility_${kind}`);}catch{}return Object.hasOwn(VISIBILITY_CHOICES,value)?value:ROLL_KINDS[kind]?.[1]??"open";}
export const visibilitySnapshot=()=>Object.fromEntries(Object.keys(ROLL_KINDS).map(k=>[k,rollVisibility(k)]));
export const gmIds=()=>[...game.users].filter(u=>u.isGM).map(u=>u.id);
export const rollAudience=user=>[...new Set([user?.id,...gmIds()].filter(Boolean))];
export function registerRollVisibility(){
 for(const [kind,[name,initial]]of Object.entries(ROLL_KINDS))game.settings.register(ID,`rollVisibility_${kind}`,{name:`Видимость: ${name}`,hint:kind==="mealBonus"?"Влияет на итоговый системный бросок с бонусом еды. Открытый — виден итог; закрытый — сообщение без числа; скрытый — результат только мастеру.":"Открытый — получатель видит итог; закрытый — сообщение без итога; скрытый — результат только мастеру. Кнопка назначенного броска доступна до выполнения.",scope:"world",config:true,type:String,choices:VISIBILITY_CHOICES,default:initial});
}
export function proofData(kind,data={}){
 return {...data,whisper:gmIds(),blind:true,flags:{...data.flags,[ID]:{...data.flags?.[ID],rollProof:{kind,visibility:rollVisibility(kind)}}}};
}
// Foundry 14 takes messageMode in the second toMessage argument. Message data
// alone is insufficient: a global public mode could otherwise replace whisper.
export const postProof=(roll,kind,data)=>roll.toMessage(proofData(kind,data),{messageMode:"blind",rollMode:"blind"});
export function mealRollKind(rule){return {temp:"mealTemp",heal:"mealHeal",reduction:"mealReduction",damage:"mealDamage",roll:"mealManual"}[rule.kind]??"mealUtility";}
export function rollRecord(kind,message,{dc=null,label=ROLL_KINDS[kind]?.[0],mode}={}){
 const roll=message?.rolls?.[0],dice=roll?.dice??[];
 return {kind,label,mode:mode??rollVisibility(kind),total:Number(roll?.total),dc,faces:dice[0]?.faces??20,dice:dice.map(d=>({faces:d.faces,number:d.number??1,total:d.total})),rollUuid:message?.uuid};
}
export function publicRoll(record){return record.mode==="hidden"?null:{kind:record.kind,label:record.label,mode:record.mode,faces:record.faces,dc:record.revealDC===false?null:record.dc,total:record.mode==="closed"?null:record.total};}
export function dieIcon(faces=20){const f=[4,6,8,10,12,20].includes(Number(faces))?Number(faces):20;return `<span class="dc-die-icon dc-die-${f}" role="img" aria-label="к${f}" title="к${f}"></span>`;}
export function statValue(kind,value,label){
 const name={portions:"Порции",dc:"Сложность",time:"Длительность"}[kind];if(!name)return "";
 const hint=`${label??name}: ${value}`,icon=kind==="dc"?dieIcon(20):kind==="portions"?'<span class="dc-stat-steak"></span>':'<i class="fa-solid fa-clock"></i>';
 return `<span class="dc-stat" data-stat="${kind}" role="img" aria-label="${esc(hint)}" title="${esc(hint)}"><span class="dc-stat-icon" aria-hidden="true">${icon}</span><span class="dc-stat-value">${esc(value)}</span></span>`;
}
export function chatHeading(activity,checkType="",icon=""){return `<h3>${icon?`<i class="fa-solid ${esc(icon)}" aria-hidden="true"></i> `:""}${esc(activity)}${checkType?`<span class="dc-chat-check-type">${esc(checkType)}</span>`:""}</h3>`;}
export function cardCheckType(records){return [...new Set(records.map(r=>({harvest:"Мудрость (Выживание)",hunt:"Мудрость (Выживание)",cook:"Мудрость (инструменты повара)",overeat:"Телосложение (спасбросок)",eatingHeal:"Лечение",mealBonus:"Системная проверка с бонусом еды"}[r.kind]??"Кулинарная кость")))].join(" · ");}

export function rollBadge(record){
 const total=Number.isFinite(record.total)?record.total:"?",hasDC=Number.isFinite(record.dc),state=hasDC&&Number.isFinite(record.total)?record.total>=record.dc?"success":"failure":"";
 return `<span class="dc-roll-badge ${hasDC?"dc-roll-fraction":""} ${state}" aria-label="${esc(`${hasDC?`Сложность ${record.dc}; `:""}к${record.faces??20}; результат ${total}`)}">${hasDC?`<span class="dc-roll-dc">${record.dc}</span>`:""}<span class="dc-roll-value">${dieIcon(record.faces)}<strong>${total}</strong></span></span>`;
}
export const compactLines=lines=>(lines??[]).filter(line=>!/(?:против Сл\.?|Выживание:|Кулинарная кость:)/i.test(line));
