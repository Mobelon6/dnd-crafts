import {ID,integer} from "./rules.mjs";

const skill=(ability,...skills)=>({ability,skills});
const roll=(condition,filter,phase="before")=>({kind:"roll",phase,condition,...filter});
const save=()=>({type:"save"});
const check=filter=>({type:"check",...filter});
export const MEAL_RULES={
 HEAR_SMELL:roll("Внимательность использует слух или обоняние.",check(skill("wis","prc"))),
 SIGHT:roll("Внимательность использует зрение.",check(skill("wis","prc"))),
 SMELL:roll("Внимательность использует обоняние.",check(skill("wis","prc"))),
 HEARING:roll("Внимательность использует слух.",check(skill("wis","prc"))),
 HEAR_SIGHT:roll("Внимательность использует слух или зрение.",check(skill("wis","prc"))),
 SIGHT_SMELL:roll("Внимательность использует зрение или обоняние.",check(skill("wis","prc"))),
 STEALTH:roll("Проверка Скрытности; соблюдены условия свойства ингредиента.",check(skill("dex","ste"))),
 TRACKING:roll("Выживание для выслеживания.",check(skill("wis","sur"))),
 INSIGHT:roll("Проницательность при общении.",check(skill("wis","ins"))),
 VOICE:roll("Выступление или Обман основаны на голосе.",check(skill("cha","prf","dec"))),
 ATHLETICS:roll("Сдвинуть, поднять, удержать или сломать предмет либо груз; не атака и не захват.",check({ability:"str"})),
 CLIMB:roll("Атлетика для лазания.",check(skill("str","ath"))),
 SWIM:roll("Атлетика для плавания.",check(skill("str","ath"))),
 JUMP:roll("Атлетика для прыжка, когда мастер требует проверку.",check(skill("str","ath"))),
 GRIP:roll("Атлетика для захвата или удержания захваченного существа.",check(skill("str","ath"))),
 ESCAPE:roll("Атлетика или Акробатика для освобождения из захвата.",{pairs:["str:ath","dex:acr"],type:"check"}),
 PRONE_SAVE:roll("Избежать сбивания с ног; не собственный толчок.",{saveOrPairs:["str:ath","dex:acr"]}),
 POISON_SAVE:roll("Спасбросок против яда или состояния «отравлен».",save()),
 FEAR_SAVE:roll("Избежать или прекратить состояние «испуган».",save()),
 CHARM_SAVE:roll("Избежать или прекратить состояние «очарован».",save()),
 PETRIFY_SAVE:roll("Спасбросок против окаменения, включая начальную стадию.",save()),
 PARALYSIS_SAVE:roll("Избежать или прекратить состояние «парализован».",save()),
 DEX_SAVE:roll("Спасбросок Ловкости против видимого эффекта.",{...save(),ability:"dex"}),
 MENTAL_WARD:roll("Спасбросок против заклинания или другого магического эффекта.",{...save(),abilities:["int","wis","cha"]}),
 ILLUSION_DISCERN:roll("Расследование, разрешённое правилами зрительной иллюзии.",check(skill("int","inv"))),
 SHOVE:roll("Атлетика для собственного толчка. Решите до определения исхода.",check(skill("str","ath")),"after"),
 DISEASE_SAVE:roll("Спасбросок против болезни. Решите до определения исхода.",save(),"after"),
 LUCK_RESCUE:roll("Проверка характеристики с действующей помехой. Решите до определения исхода.",check({disadvantage:true}),"after"),
 THP:{kind:"temp",label:"Получить временные хиты",immediate:true},
 RECOVERY:{kind:"heal",label:"Восстановить хиты",condition:"Завершён короткий отдых, на котором потрачена хотя бы одна кость хитов."},
 DARK_ADAPT:{kind:"vision",label:"Получить тёмное зрение",minutes:true},
 ILLUMINATION:{kind:"light",label:"Зажечь свечение",minutes:true},
 WATER_BREATH:{kind:"narrative",label:"Дышать под водой",minutes:true},
 BREATH_HOLD:{kind:"narrative",label:"Увеличить задержку дыхания",minutes:true},
 BEAR_LOAD:{kind:"narrative",label:"Увеличить переносимый вес",minutes:true},
 TRACKLESS_STEP:{kind:"narrative",label:"Идти без отпечатков",minutes:true},
 PICTOGRAPH:{kind:"narrative",label:"Показать образы",fixedMinutes:1},
 WALL_STEP:{kind:"narrative",label:"Пройти по стене",turn:"end"},
 WEB_STRIDE:{kind:"narrative",label:"Пройти по паутине",turn:"end"},
 SQUEEZE:{kind:"narrative",label:"Протиснуться",turn:"end"},
 BURST_STEP:{kind:"narrative",label:"Получить дополнительное перемещение",turn:"end"},
 NIMBLE_WITHDRAWAL:{kind:"narrative",label:"Отойти без провоцирования",turn:"end"},
 SLIP_PAST:{kind:"narrative",label:"Пройти через пространство врага",turn:"end"},
 EARTH_STRIDE:{kind:"narrative",label:"Пройти по земле и камням",turn:"end"},
 TREMOR_PULSE:{kind:"narrative",label:"Почувствовать вибрации",turn:"start"},
 LEAP_DISTANCE:{kind:"narrative",label:"Усилить один прыжок"},
 ECHO_PULSE:{kind:"narrative",label:"Издать эхолокационный щелчок"},
 EMPATHIC_SIGNAL:{kind:"narrative",label:"Передать чувство или образ"},
 IRON_SCENT:{kind:"narrative",label:"Почувствовать железо"},
 PATH_MEMORY:{kind:"narrative",label:"Вспомнить маршрут"},
 PORTAL_SENSE:{kind:"narrative",label:"Почувствовать портал"},
 TELEKINETIC_NUDGE:{kind:"narrative",label:"Переместить предмет"},
 THORN_REBUFF:{kind:"damage",label:"Нанести колющий урон",condition:"Атакующий в пределах 5 футов попал рукопашной атакой; её урон уже получен. Требуется реакция."},
 FALL_BUFFER:{kind:"reduction",label:"Смягчить падение",condition:"Дробящий урон одного падения после сопротивлений; требуется реакция."},
 HIDE_BUFFER:{kind:"reduction",label:"Уменьшить урон атаки",condition:"Один физический компонент урона атаки после сопротивлений; требуется реакция."},
 LAST_STAND:{kind:"reduction",label:"Уменьшить добивающий урон",condition:"Урон этого источника должен снизить положительные хиты до 0; один компонент после сопротивлений."},
 WARD_SELECT:{kind:"reduction",label:"Применить защиту",condition:"Один компонент выбранного при готовке типа урона после сопротивлений."}
};
for(const type of ["ACID","COLD","FIRE","FORCE","LIGHTNING","NECROTIC","POISON","PSYCHIC","RADIANT","THUNDER"])
 MEAL_RULES[`WARD_${type}`]={kind:"reduction",label:"Применить защиту",damage:type.toLowerCase(),condition:"Один компонент соответствующего типа урона после сопротивлений и множителей."};
export const mealRule=meal=>MEAL_RULES[meal?.effectId]??null;
export const mealActionLabel=meal=>meal.activation?.complete===false?"Завершить применение":"Использовать бонус";
export const mealReady=meal=>!!meal&&!meal.used&&!!mealRule(meal);
export function rollContext(process,roll){
 const names=(process.hookNames??[]).map(n=>n.toLowerCase()),o=roll?.options??{};
 return {type:names.includes("savingthrow")?"save":names.some(n=>["skill","abilitycheck","tool","toolcheck"].includes(n))?"check":"other",
  skill:process.skill??o.skill,ability:o.ability??process.ability,disadvantage:o.advantageMode===-1};
}
export function matchesMealRoll(meal,context,{before=false}={}){
 const r=mealRule(meal);if(!mealReady(meal)||r?.kind!=="roll"||!["check","save"].includes(context.type))return false;
 const pair=`${context.ability}:${context.skill}`;
 if(r.type&&r.type!==context.type||r.ability&&r.ability!==context.ability||r.abilities&&!r.abilities.includes(context.ability)||r.skills&&!r.skills.includes(context.skill)||r.pairs&&!r.pairs.includes(pair))return false;
 if(r.saveOrPairs&&context.type!=="save"&&!r.saveOrPairs.includes(pair))return false;
 return !r.disadvantage||before||context.disadvantage===true;
}
export function mealOutcome(meal,bonus,amount){
 bonus=integer(bonus,1,meal.die);const r=mealRule(meal),feet=5*bonus,radius=Math.min(30,feet);
 if(r.kind==="reduction"){
  if(amount===undefined)return {reduction:bonus,text:`Снижение урона: ${bonus}, минимум до 0. Примените к одному подходящему компоненту после сопротивлений и других множителей. Хиты изменяются вручную.`};
  const incoming=integer(amount,0,Number.MAX_SAFE_INTEGER);return {reduction:Math.min(incoming,bonus),remaining:Math.max(0,incoming-bonus),text:`Снижение: ${Math.min(incoming,bonus)}. Остаток указанного компонента урона: ${Math.max(0,incoming-bonus)}. Примените его вместо исходного значения.`};
 }
 const text={
  WATER_BREATH:`Дыхание водой и воздухом: ${bonus} мин.`,BREATH_HOLD:`К задержке дыхания: +${bonus} мин.`,
  BEAR_LOAD:`На ${bonus} мин. размер для переносимого веса считается на категорию больше; с «Мощным телосложением» не складывается.`,
  TRACKLESS_STEP:`Шаги без отпечатков: ${bonus} мин.; шум и запах сохраняются.`,PICTOGRAPH:`До ${bonus} светящихся значков на 1 минуту.`,
  WALL_STEP:`До ${feet} футов по вертикальной стене до конца хода.`,WEB_STRIDE:`Следующие ${feet} футов по немагической паутине до конца хода.`,
  SQUEEZE:`Следующие ${feet} футов протискивания без дополнительной цены движения до конца хода.`,BURST_STEP:`+${feet} футов перемещения по земле до конца хода; скорость не меняется.`,
  NIMBLE_WITHDRAWAL:`Первые ${feet} футов обычного перемещения до конца хода не провоцируют атаки по возможности.`,SLIP_PAST:`Следующие ${feet} футов можно проходить через пространство более крупного врага до конца хода.`,
  EARTH_STRIDE:`Первые ${feet} футов до конца хода игнорируют труднопроходимость обычной земли и камней.`,
  TREMOR_PULSE:`Радиус ${radius} футов до начала следующего вашего хода. Положение целей сообщает мастер.`,LEAP_DISTANCE:`+${bonus} футов длины или высоты одного прыжка.`,
  ECHO_PULSE:`Радиус ${radius} футов. Положение целей сообщает мастер; видимость не появляется.`,EMPATHIC_SIGNAL:`До ${bonus} согласных существ в пределах 30 футов.`,
  IRON_SCENT:`Радиус ${radius} футов. Направление и расстояние до железа сообщает мастер.`,PATH_MEMORY:`Можно вспомнить маршрут, пройденный не более ${bonus} ч. назад.`,
  PORTAL_SENSE:`Радиус ${radius} футов. Направление портала сообщает мастер.`,TELEKINETIC_NUDGE:`Предмет до 5 фунтов: перемещение до ${feet} футов в пределах 30 футов.`,
  THORN_REBUFF:`${bonus} колющего урона атакующему. Урон применяется отдельно.`,DARK_ADAPT:`Тёмное зрение 30 футов на ${bonus} мин.; более дальнее сохраняется.`,ILLUMINATION:`Яркий свет 5 футов и тусклый до 10 футов на ${bonus} мин.`
 }[meal.effectId];
 return {text:text??`Результат кулинарной кости: ${bonus}.`,minutes:r.minutes?bonus:r.fixedMinutes??null};
}
export function mealEffectData(meal,name){
 const active=meal.activation&&!meal.activation.ended;
 return {name:`${name} · ${meal.used?active?"действует":"использовано":"готово"}`,img:`modules/${ID}/assets/meal.svg`,disabled:false,transfer:false,
  description:meal.description??"",changes:active&&meal.effectId==="DARK_ADAPT"?[{key:"system.attributes.senses.darkvision",mode:4,value:"30",priority:20}]:[],
  flags:{[ID]:{mealEffect:meal.requestId}},...(active&&Number.isFinite(meal.activation.expiresAt)?{duration:{startTime:meal.activation.at,seconds:meal.activation.expiresAt-meal.activation.at}}:{})};
}
