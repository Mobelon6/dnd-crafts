import {BLOCKED,normalize} from "./rules.mjs";
import {parseCR} from "./matching.mjs";
import {PLANES} from "./habitats.mjs";
import {partyEncounterMultiplier} from "./hunting-rules.mjs";

// Basic Rules 2014, Monsters: Experience Points by Challenge Rating.
// https://www.dndbeyond.com/sources/dnd/basic-rules-2014/monsters
// CR 0 is conservatively budgeted at 10 XP; this does not award XP.
const XP=new Map([[0,10],[.125,25],[.25,50],[.5,100],...[200,450,700,1100,1800,2300,2900,3900,5000,5900,7200,8400,10000,11500,13000,15000,18000,20000,22000,25000,33000,41000,50000,62000,75000,90000,105000,120000,135000,155000].map((xp,i)=>[i+1,xp])]);
export const challengeXP=cr=>XP.get(parseCR(cr))??null;
export function planeKey(value){const q=normalize(value);return Object.entries(PLANES).find(([id,name])=>q===normalize(id)||q===normalize(name))?.[0]??({"feywild":"feywild","shadowfell":"shadowfell","astral plane":"astral","ethereal plane":"ethereal","nine hells":"nine-hells","страна феи":"feywild"}[q]??null);}
export function randomFrom(seed){let n=2166136261;for(const ch of String(seed)){n^=ch.codePointAt(0);n=Math.imul(n,16777619);}return ()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
const SCENES={
 forest:["Следы ведут к старому святилищу. Вокруг него звери не боятся людей; причина остаётся неизвестной.","В переплетении корней спрятана охотничья сумка с картой троп. Мастер определяет её владельца и содержимое."],
 coast:["Отлив открыл вход в затопленный грот. Внутри виден свежий свет.","В водорослях застрял запечатанный сосуд с незнакомым знаком."],
 swamp:["Цепочка огней выводит к настилу над трясиной. На нём оставлена свежая подношенная еда.","Следы внезапно обрываются у круга сухой земли посреди болота."],
 grassland:["Стадо обходит одинокий курган. На его вершине колышется лента без ветра.","В высокой траве обнаружен покинутый лагерь. Костёр ещё тёплый."],
 hill:["Звериная тропа приводит к каменной двери, которую недавно расчистили.","Среди следов добычи видны отпечатки необычных сапог. Они ведут к укрытию."],
 mountain:["В расселине лежит альпинистское снаряжение. Откуда-то снизу слышен стук.","Следы заканчиваются у гнезда с необычным светящимся камнем. Кто его оставил — решает мастер."],
 underdark:["В пещере растёт светящийся сад, за которым явно кто-то ухаживает.","Следы ведут к подземному озеру. На дальнем берегу видна лодка без гребца."],
 underwater:["Течение открыло заросший вход в затонувшее сооружение.","Между камнями застрял закрытый ларец. Неподалёку видны свежие следы его поисков."],
 arctic:["Во льду проступает силуэт старой стоянки, которую недавно раскапывали.","Звериная тропа приводит к тёплой расселине. Из глубины доносится незнакомый запах."],
 desert:["Следы приводят к оазису, которого нет на карте. На берегу лежит свежая одежда.","Ветер обнажил каменные ступени под песком. Внизу слышна вода."],
 urban:["Следы выводят к тайному зверинцу. Клетки пусты, но смотритель оставил записи.","В заброшенном дворе кто-то регулярно кормит необычное животное. Сегодня корм ещё не тронут."],
 planar:["Следы добычи пересекают тонкую границу между двумя необычными местами. Мастер определяет, куда ведёт переход.","В укрытии найдена чужая метка и следы недавнего привала. Их происхождение связано с выбранным планом."]
};
const empty=(reason)=>({version:1,status:"empty",reason,entries:[],pounds:0,adjustedXP:0});
export function selectHuntPrey(catalog,settings,outcome,seed,options={}){
 if(!outcome?.success)return empty("Поиск не удался.");
 const plane=settings.biome==="planar"?planeKey(settings.plane):null;
 if(settings.biome==="planar"&&!plane)return empty("План не распознан. Выберите известный план из подсказок для следующей охоты.");
 const random=randomFrom(seed);
 if(outcome.kind==="special"&&outcome.special==="situation"){
  let scenes=SCENES[settings.biome];if(!scenes)return empty("Для этой среды нет особых ситуаций.");
  const alternatives=scenes.filter(text=>text!==options.previous?.text);if(alternatives.length)scenes=alternatives;
  return {version:1,status:"situation",title:"Необычная находка",text:scenes[Math.floor(random()*scenes.length)],entries:[],pounds:0,adjustedXP:0};
 }
 const cap=outcome.maxPounds;
 if(!Number.isSafeInteger(cap)||cap<=0)return empty("Результат количества не позволяет получить целую тушу.");
 const candidates=[];
 for(const c of [...catalog].sort((a,b)=>a.id.localeCompare(b.id))){
  const h=c.habitat,cr=parseCR(c.cr),xp=challengeXP(cr),base=Number(c.portions);
  if(!h?.eligible||h.named!==false||h.review||!h.pools?.includes(outcome.kind)||!h.biomes?.includes(settings.biome)||BLOCKED.has(c.effect)||xp===null||!Number.isSafeInteger(base)||base<=0)continue;
  if(plane&&!h.planes?.includes(plane))continue;
  if((options.noDinosaurs??settings.noDinosaurs)&&h.dinosaur)continue;
  if(outcome.special==="rare"&&h.group!=="rare")continue;
  for(let count=1;count<=Math.min(50,Math.floor(cap/base));count++){
   const pounds=base*count,adjustedXP=xp*count*partyEncounterMultiplier(count,settings.partyLevels?.length??1);
   const min=outcome.kind==="complex"?outcome.minAdjustedXP:0;
   if(adjustedXP<min||adjustedXP>outcome.maxAdjustedXP)continue;
   candidates.push({c,cr,xp,base,count,pounds,adjustedXP});
  }
 }
 if(!candidates.length)return empty("Нет целых туш, одновременно подходящих по среде, характеру добычи, выходу и опасности. Ограничения сохранены.");
 let pool=candidates;
 if(outcome.special==="large"){
  const larger=pool.filter(c=>c.pounds>outcome.pounds);if(larger.length)pool=larger;
 }
 const previous=options.previous?.entries;
 if(previous?.length===1){const alternatives=pool.filter(c=>c.c.id!==previous[0].creatureId||c.count!==previous[0].count);if(alternatives.length)pool=alternatives;}
 // The roll sets the desired danger band; species remain random inside a nearby
 // band. Do not force the very same nearest species on every successful hunt.
 const distance=c=>Math.abs(c.adjustedXP-outcome.targetXP);
 const nearest=Math.min(...pool.map(distance)),width=Math.max(15,outcome.targetXP*.25);
 pool=pool.filter(c=>distance(c)<=nearest+width);
 const weights=pool.map(c=>1/(1+distance(c)/Math.max(25,outcome.targetXP))*(.5+.5*c.pounds/cap));
 let draw=random()*weights.reduce((n,w)=>n+w,0),chosen=pool.at(-1);
 for(let i=0;i<pool.length;i++){draw-=weights[i];if(draw<=0){chosen=pool[i];break;}}
 const {c,cr,xp,base,count,pounds,adjustedXP}=chosen;
 // CR values of merged rank/edition aliases are search data, not interchangeable
 // stat blocks. Use only the canonical profile's CR and a matching reference.
 const names=[normalize(c.en),normalize(c.ru)].filter(Boolean);
 const ref=c.habitat.compendium?.find(r=>r.exact&&parseCR(r.cr)===cr&&String(r.name).split("/").some(name=>names.includes(normalize(name))));
 return {version:1,status:"selected",pounds,adjustedXP,count,requiresEncounter:outcome.kind==="complex",
  note:outcome.special==="large"&&pounds<=outcome.pounds?"Крупнее обычного предела подходящих туш нет; выбрана добыча в обычном пределе.":null,
  entries:[{creatureId:c.id,name:c.ru||c.name,count,base,cr,xp,size:c.size,group:c.habitat.group,compendiumUuid:ref?.uuid??null}]};
}
