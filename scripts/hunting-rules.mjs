// Hunt DCs describe access to prey, independently of the size of the catalogue.
export const BIOMES={any:"Любая",arctic:"Приполярье",coast:"Побережье",desert:"Пустыня",forest:"Лес",grassland:"Степь",hill:"Холмы",mountain:"Горы",planar:"План бытия",swamp:"Болото",underdark:"Подземье",underwater:"Подводные глубины",urban:"Город"};
// Module defaults interpolate the foraging abundance anchors from 10 to 20.
// This is an authored biome table, not an official D&D biome assignment.
// `any` is a catalogue filter, never a place in which a hunt can be assigned.
export const BIOME_HUNT={
 arctic:{dc:19,reason:"Суровый климат, добыча встречается редко."},
 coast:{dc:11,reason:"Много прибрежных животных и птиц."},
 desert:{dc:20,reason:"Мало воды и растительности, добыча редка."},
 forest:{dc:10,reason:"Много укрытий и корма для животных."},
 grassland:{dc:13,reason:"Пастбища привлекают травоядных и мелкую дичь."},
 hill:{dc:14,reason:"Добыча рассредоточена по склонам и зарослям."},
 mountain:{dc:17,reason:"Пригодные для охоты участки разобщены рельефом."},
 planar:{dc:15,reason:"Базовая доступность для охоты на иных планах."},
 swamp:{dc:12,reason:"Вода и растительность привлекают много животных."},
 underdark:{dc:18,reason:"Пригодная добыча редка и скрывается в отдельных очагах жизни."},
 underwater:{dc:15,reason:"Поиск добычи под водой ограничен видимостью и доступом."},
 urban:{dc:16,reason:"Дикая добыча ограничена городскими условиями."}
};
export const HUNT_BIOMES=Object.fromEntries(Object.keys(BIOME_HUNT).map(id=>[id,BIOMES[id]]));
export function biomeHunt(biome){if(!Object.hasOwn(BIOME_HUNT,biome))throw new Error("Выберите конкретную среду обитания.");return BIOME_HUNT[biome];}
export const HUNT_KINDS={easy:"Простая добыча",complex:"Сложная добыча",special:"Особая добыча"};
export const SPECIAL_KINDS={large:"Крупная добыча",rare:"Редкий обитатель",situation:"Особая ситуация"};
// D&D Basic Rules (2014), Chapter 13, XP Thresholds by Character Level.
// https://www.dndbeyond.com/sources/dnd/basic-rules-2014/building-combat-encounters
const THRESHOLDS=[null,[25,50,75,100],[50,100,150,200],[75,150,225,400],[125,250,375,500],[250,500,750,1100],[300,600,900,1400],[350,750,1100,1700],[450,900,1400,2100],[550,1100,1600,2400],[600,1200,1900,2800],[800,1600,2400,3600],[1000,2000,3000,4500],[1100,2200,3400,5100],[1250,2500,3800,5700],[1400,2800,4300,6400],[1600,3200,4800,7200],[2000,3900,5900,8800],[2100,4200,6300,9500],[2400,4900,7300,10900],[2800,5700,8500,12700]];
export function hunterLevel(actor){const n=Number(actor?.system?.details?.level);return actor?.type==="character"&&Number.isInteger(n)&&n>=1&&n<=20?n:null;}
export function hunterWisdom(actor){const n=Number(actor?.system?.abilities?.wis?.mod);if(!Number.isFinite(n)||!Number.isInteger(n))throw new Error("Не найден модификатор Мудрости охотника.");return n;}
export function thresholds(level){const t=THRESHOLDS[level];if(!t)throw new Error("Укажите уровень от 1 до 20.");return {easy:t[0],medium:t[1],hard:t[2],deadly:t[3]};}
export function huntSettings(p){
 const n=(v,min,max,label)=>{const x=Number(v);if(!Number.isInteger(x)||x<min||x>max)throw new Error(label);return x;};
 const {dc}=biomeHunt(p.biome);
 const level=n(p.level,1,20,"Укажите уровень охотника от 1 до 20."),easyMax=n(p.easyMax,1,18,"Простая добыча: верхняя граница от 1 до 18."),complexMax=n(p.complexMax,easyMax+1,19,"Сложная добыча: граница выше простой и не больше 19.");
 const plane=String(p.plane??"").trim().slice(0,80);if(p.biome==="planar"&&!plane)throw new Error("Укажите план бытия.");
 return {biome:p.biome,plane:p.biome==="planar"?plane:"",dc,level,easyMax,complexMax,advanceTime:false,noDinosaurs:p.noDinosaurs===true};
}
export function partyEncounterMultiplier(count,partySize=1){if(!Number.isInteger(count)||count<1)throw new Error("Укажите число противников.");const i=count===1?1:count===2?2:count<=6?3:count<=10?4:count<=14?5:6;return [.5,1,1.5,2,2.5,3,4,5][i+(partySize<3?1:partySize>5?-1:0)];}

export function encounterMultiplier(count){return partyEncounterMultiplier(count,1);}

export function huntOutcome(settings,total,wis,dice={}){
 const t=thresholds(settings.level),success=total>=settings.dc,margin=total-settings.dc;
 if(!success)return {success:false,total,margin,dc:settings.dc,level:settings.level,wis,minutes:60,pounds:0,kind:null,lines:[`Выживание: ${total} против Сл. ${settings.dc} — добыча не найдена.`]};
 if(!Number.isInteger(dice.food)||dice.food<1||dice.food>6||!Number.isInteger(dice.kind)||dice.kind<1||dice.kind>20)throw new Error("Не завершены броски добычи.");
 const pounds=Math.max(0,dice.food+wis),kind=dice.kind<=settings.easyMax?"easy":dice.kind<=settings.complexMax?"complex":"special";
 let special=null;if(kind==="special"){if(!Number.isInteger(dice.special)||dice.special<1||dice.special>6)throw new Error("Не завершён бросок особой добычи.");special=dice.special<=2?"large":dice.special<=4?"rare":"situation";}
 // Homebrew: every 5 points over the DC advances the target from medium
 // towards hard. The ceiling remains below deadly for a single hunter.
 const band=Math.min(2,Math.floor(margin/5)),targetXP=kind==="easy"?Math.floor(t.easy*(.4+.2*band)):Math.floor(t.medium+(t.hard-t.medium)*band/2);
 const maxAdjustedXP=kind==="easy"?t.easy-1:t.deadly-1;
 const maxPounds=kind==="special"?pounds*2:pounds;
 return {success:true,total,margin,dc:settings.dc,level:settings.level,wis,minutes:60,pounds,maxPounds,kind,special,dice:{...dice},targetXP,maxAdjustedXP,minAdjustedXP:kind==="easy"?0:t.medium,thresholds:t,selectionPending:true,
 lines:[`Выживание: ${total} против Сл. ${settings.dc} — успех (+${margin}).`,`Добыча: 1к6 (${dice.food}) + Мудрость (${wis}) = ${pounds} фнт.`,`Характер охоты: к20 (${dice.kind}) — ${HUNT_KINDS[kind]}.`,...(special?[`Особая находка: к6 (${dice.special}) — ${SPECIAL_KINDS[special]}; предел выхода ${maxPounds} фнт.`]:[]),`Ориентир встречи: ${targetXP} скорректированного опыта; предел ${maxAdjustedXP}.`,"Выход указан до проверки разделки; её бонусы считаются отдельно."]};
}
