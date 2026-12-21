// Donor collection only. Field gathering and carried loot have their own rules.
export const HARVEST_VERSION=2;
export const SIZE_HARVEST={tiny:{yield:'1',minutes:1},sm:{yield:'1d2',minutes:2},med:{yield:'1d4',minutes:5},lg:{yield:'1d6',minutes:10},huge:{yield:'1d8',minutes:15},grg:{yield:'1d12',minutes:20}};
export const SWARM_HARVEST={'sm:tiny':{yield:'1d2',minutes:5},'med:tiny':{yield:'2d2',minutes:5},'lg:tiny':{yield:'3d2',minutes:5},'lg:sm':{yield:'4d2',minutes:10},'lg:med':{yield:'2d4',minutes:15}};
export function harvestDC(cr){const n=Number(cr);if(cr==null||!Number.isFinite(n)||n<0)throw Error('Для донора не указан ПО.');return 10+Math.floor(n/2);}
const SIZE_NAMES={'крохотный':'tiny','крошечный':'tiny','маленький':'sm','средний':'med','большой':'lg','огромный':'huge','громадный':'grg',small:'sm',medium:'med',large:'lg',gargantuan:'grg'};
export const harvestSize=size=>SIZE_NAMES[String(size).toLowerCase()]??size;
export function donorHarvestRule(creature){
 const size=harvestSize(creature?.size),swarm=harvestSize(creature?.swarmSize),rule=swarm?SWARM_HARVEST[size+':'+swarm]:SIZE_HARVEST[size];
 if(!rule)throw Error('Для этого размера или состава роя не задано правило сбора.');
 return {version:HARVEST_VERSION,dc:harvestDC(creature.cr),size,...(swarm?{swarmSize:swarm}:{}),...rule};
}
export function yieldBounds(formula){if(formula==='1')return {min:1,max:1};const m=/^(\d+)d(\d+)$/.exec(formula);if(!m)throw Error('Неизвестная формула выхода.');return {min:Number(m[1]),max:Number(m[1])*Number(m[2])};}
export function checkedYield(formula,amount){const {min,max}=yieldBounds(formula);if(!Number.isInteger(amount)||amount<min||amount>max)throw Error('Выход не соответствует формуле донора.');return amount;}
