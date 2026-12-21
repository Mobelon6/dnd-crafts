import {ID,remaining} from './rules.mjs';
import {creatures,itemData} from './data.mjs';
import {alchemy} from './alchemy-data.mjs';
import {resolveProfileItem,requireNativeItem} from './item-recognition.mjs';
import {harvestedAlchemyItem} from './alchemy-inventory.mjs';
import {culinaryFlag} from './shared-ingredients.mjs';
import {checkedYield} from './harvest-rules.mjs';
export async function donorOutput(work,quantity,{origin,storage='raw',damage=null,requestId}={}){
 if(!quantity)return [];
 checkedYield(work.yield,quantity);
 let data;
 if(work.materialId){
  const m=alchemy.materials.get(work.materialId);if(!m)throw Error('Материал донора отсутствует в базе.');
  data=harvestedAlchemyItem(alchemy,requireNativeItem(m,await resolveProfileItem(m)),{alchemyMaterialId:m.id,donorId:work.donorId,...work.option},quantity);
  // A portion rolled for a shared item is one stock unit in both crafts.
  data.flags[ID].alchemy.portionsPerItemExact={numerator:1,denominator:1};
  data.flags[ID].alchemy.collectedAt=origin;
 }
 if(work.cookeryId){
  const c=creatures.get(work.cookeryId),f={schema:2,kind:'ingredient',creatureId:c.id,effectIds:[c.effect,...c.alternatives],origin,storage,readyAt:game.time.worldTime,pausedSeconds:0,pausedAt:null,requestId,damage};
  if(remaining(f,game.time.worldTime)<=0)throw Error('Срок пригодности сырья уже истёк.');
  if(work.shared)Object.assign(f,culinaryFlag(work.shared,{...f,servingsPerItemExact:{numerator:1,denominator:1}}));
  if(data)data.flags[ID].food=f;else data=itemData(f,quantity);
 }
 return data?[data]:[];
}
