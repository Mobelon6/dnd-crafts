import {BIOMES} from "./hunting-rules.mjs";

export const HUNT_GROUPS={beast:"Обычная звериная добыча",monster:"Монстры",rare:"Особая добыча",manual:"По решению мастера",excluded:"Нет пригодного ингредиента",review:"Требует уточнения"};
export const HABITAT_BASIS={compendium:"Поле среды в компендиуме",index:"Исходный индекс",mixed:"Индекс и планарное происхождение",family:"По семейству",'compendium-text':"Разметка по описанию компендиума",project:"Разметка модуля",unknown:"Среда не установлена"};
export const PLANES={abyss:"Бездна",'nine-hells':"Девять Преисподних",gehenna:"Геенна",hades:"Серые Пустоши",carceri:"Карцери",limbo:"Лимбо",mechanus:"Механус",outlands:"Внешние Земли",elysium:"Элизиум",'mount-celestia':"Гора Целестия",sigil:"Сигил",ethereal:"Эфирный план",shadowfell:"Царство Теней",feywild:"Страна Фей",astral:"Астральный план",wildspace:"Дикий космос",'far-realm':"Дальний предел",air:"План Воздуха",earth:"План Земли",fire:"План Огня",water:"План Воды",ysgard:"Исгард",'upper-planes':"Верхние планы",'lower-planes':"Нижние планы",'outer-planes':"Внешние планы",multiverse:"Различные планы (дракон времени)"};
export function decorateCatalog(catalog,overlay){
 if(overlay?.schema!==1||!Array.isArray(overlay.records))throw new Error("Неверный формат каталога охоты.");
 const map=new Map(overlay.records.map(r=>[r.id,r]));
 if(map.size!==catalog.length||overlay.records.length!==map.size||catalog.some(c=>!map.has(c.id)))throw new Error("Каталог охоты не соответствует базе существ.");
 for(const c of catalog){const h=map.get(c.id);c.habitat=h;if(!c.ru&&h.ru)c.ru=h.ru;c.aliases=[...new Set([...c.aliases??[],...h.ruAliases??[],...h.compendium?.map(r=>r.name)??[]])];}
 return catalog;
}
export function habitatLabel(c){const h=c.habitat;if(!h?.biomes?.length)return "Среда не установлена";return h.biomes.map(b=>b==="planar"&&h.planes?.length?`Планы: ${h.planes.map(p=>PLANES[p]??p).join(", ")}`:BIOMES[b]??b).join(" · ");}
export function matchesHabitat(c,biome){if(!biome||biome==="any")return true;if(biome==="unknown")return !c.habitat?.biomes?.length;return c.habitat?.biomes?.includes(biome)===true;}
export function matchesHuntGroup(c,group){return !group||group==="all"||(group==="eligible"?c.habitat?.eligible===true:c.habitat?.group===group);}
export function matchesIdentity(c,kind){return !kind||kind==="all"||(kind==="named"?c.habitat?.named===true:c.habitat?.named===false);}
