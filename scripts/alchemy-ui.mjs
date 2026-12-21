import {clippedLabel} from './ui-labels.mjs';
import {materialStageReader} from './alchemy-knowledge.mjs';
import {alchemyTestEnabled,alchemyInputItem} from './alchemy-test-mode.mjs';
import {alchemyMaterialImage,alchemyRoleIcon} from './alchemy-icons.mjs';
import {ALCHEMY_CATALOG_FILTERS,alchemyProductRoles,alchemyRoleFilter} from './alchemy-roles.mjs';
import {alchemyProfilePresentation,alchemyPresentationState} from './alchemy-presentation.mjs';
import {knownRecipeComponents,productAnalysisTool} from './alchemy-discovery.mjs';
import {productAnalysisRecipes,productResearchCompatible} from './alchemy-progression.mjs';
import {clearControls} from './clear-controls.mjs';
import {ID,esc} from './rules.mjs';
import {alchemy,alchemySettings,knowledgeOf,materialStage,knownRecipeIds} from './alchemy-data.mjs';
import {alchemyTools,compatibleRecipes,matchRecipe,allowedTool,numberOf,researchCompatible} from './alchemy-engine.mjs';
import {pooledIngredientStock as ingredientStock,supportingStock,productStock,stockMatches,alchemyFlag,productId,materialIds,itemQuantity} from './alchemy-inventory.mjs';
const b=(action,label,extra='')=>`<button type="button" data-cook="${action}" ${extra}>${label}</button>`;
const quantityFormat=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}),quantity=x=>quantityFormat.format(numberOf(x));
const stockAmount=x=>x.infinite?'∞':quantity(x.quantity);
const nativeValue=p=>p?.identity?.price?Number(p.identity.price.value)*({cp:.01,sp:.1,ep:.5,gp:1,pp:10}[p.identity.price.denomination]??1):null;
function gradeNames(rows){
 const names=new Map();for(const row of rows){const key=normalizeQuery(row.name),xs=names.get(key)??[];xs.push(row);names.set(key,xs);}
 for(const xs of names.values())if(xs.length>1&&new Set(xs.map(x=>x.nativeValue)).size>1)for(const row of xs)if(row.nativeValue>0)row.name+=` (${quantity(row.nativeValue)} зм за исходную фасовку)`;
 return rows;
}
const option=(v,name,selected)=>`<option value="${esc(v)}" ${v===selected?'selected':''}>${esc(name)}</option>`;
const icon=n=>`<i class="fa-solid ${n}" aria-hidden="true"></i>`;
export const alchemyState=app=>app.alchemy??={selected:[],baseKey:'',recipeId:'',studyKey:'',reagentKey:'',filters:ALCHEMY_CATALOG_FILTERS.map(([id])=>id),pendingId:null};
export const splitStock=key=>{const at=(key??'').lastIndexOf('::');return at<0?null:{materialId:key.slice(0,at),itemId:key.slice(at+2)};};
export function alchemySelection(app,actor){
 const s=alchemyState(app),stock=ingredientStock(alchemy,actor),selected=s.selected.map(splitStock).filter(Boolean),base=s.baseKey?splitStock(s.baseKey):null;
 const choiceMatches=(id,slot)=>stockMatches(alchemyInputItem(alchemy,actor,selected.find(x=>x.materialId===id)?.itemId),{requiredForm:slot.required_form,variant:slot.variant_constraints});
 const opts={baseId:base?.materialId??null,choiceMatches},ids=selected.map(x=>x.materialId),tools=alchemyTools(actor),usable=r=>allowedTool(alchemy,actor,r,ids,undefined,tools);
 return {s,stock,selected,base,ids,partial:compatibleRecipes(alchemy,ids,{...opts,partial:true}).filter(usable),complete:compatibleRecipes(alchemy,ids,opts).filter(usable),opts};
}
function toolsHTML(actor){
 const ts=alchemyTools(actor),names={alchemist:['Алхимик','Инструменты алхимика','fa-flask'],poisoner:['Отравитель','Набор отравителя','fa-skull-crossbones'],herbalist:['Травник','Набор травника','fa-leaf']};
 const pills=Object.entries(ts).filter(([,t])=>t.proficiency>0||t.present).map(([k,t])=>{const [name,full,i]=names[k],status=t.proficiency>=2?'экспертиза':t.proficient?'владение':t.half?'Мастер на все руки / половина бонуса мастерства':'нет владения',tip=`${full}: ${status}; ${t.present?'набор в инвентаре':'нет набора в инвентаре'}`;
  return `<span class="dc-alchemy-tool ${t.available?'is-available':'is-unavailable'}" title="${esc(tip)}">${icon(i)}${esc(name)}${t.half?'<small>½</small>':''}</span>`;}).join('');
 return `<div class="dc-alchemy-tools" aria-label="Инструменты персонажа">${pills||'<span class="dc-hint">Нет подходящих инструментов.</span>'}</div>${Object.values(ts).some(t=>t.available)?'':'<p class="dc-hint">Нужны подходящее владение или «Мастер на все руки» и набор в инвентаре.</p>'}`;
}
const sensory=(m,_known,item=null)=>alchemyProfilePresentation(alchemy,m,item).html;
export function alchemyGeometry(count){
 if(![2,3,4,5].includes(count))return {points:[],edges:[],center:[50,50],radius:42};
 const radius=42,start=count===2?-135:-90-180/count,step=count===2?90:360/count;
 const regular=Array.from({length:count},(_,n)=>{const a=(start+n*step)*Math.PI/180;return [50+radius*Math.cos(a),50+radius*Math.sin(a)];});
 const order=count===5?[0,1,2,4,3]:regular.map((_,n)=>n),points=order.map(n=>regular[n]),perimeter=count===5?[0,1,2,4,3]:points.map((_,n)=>n);
 const edges=count===2?[[0,1]]:perimeter.map((n,i)=>[n,perimeter[(i+1)%count]]);
 return {points,edges,center:[50,50],radius};
}
function roundCell({item,slot,disabled=false,base=false,x,y,open=false}){
 const title=item?item.name:disabled?'Основа не требуется для выбранного состава':`Выбрать ${base?'основу':'ингредиент'}`;
 return b('alchemyPicker',item?.img?`<img src="${esc(item.img)}" alt="" draggable="false">`:icon(base?'fa-droplet':'fa-plus'),`data-slot="${slot}" class="dc-alchemy-cell ${base?'dc-alchemy-base':'dc-alchemy-slot'} ${item?'is-filled':''} ${disabled?'is-disabled':''}" data-alchemy-clear="${base?'base':'ingredient'}" ${base?'':`data-slot-index="${slot.split(':')[1]}"`} style="--slot-x:${x}%;--slot-y:${y}%" title="${esc(title)}" aria-label="${esc(title)}" aria-haspopup="dialog" aria-expanded="${open}" ${disabled?'disabled':''}`);
}
// Draw the numeral above the lens with paths so small icons do not depend on fonts.
const researchStageIcon=stage=>`<span class="dc-research-stage-icon ${stage===2?'dc-researched-icon':''}" data-research-stage="${stage}" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false"><g class="dc-stage-lens"><circle cx="13" cy="13" r="9"/><path d="M20 20 L28 28"/></g><path class="dc-stage-number" d="${stage===2?'M9 8 H12 M10.5 8 V18 M9 18 H12 M14 8 H17 M15.5 8 V18 M14 18 H17':'M11 8 H15 M13 8 V18 M11 18 H15'}"/></svg></span>`;
export const primaryResearchIcon=()=>researchStageIcon(1);
export const fullResearchIcon=()=>researchStageIcon(2);
export const catalogFilters=app=>{
 const s=alchemyState(app);return s.filters??(s.filters=s.catalog?[s.catalog]:ALCHEMY_CATALOG_FILTERS.map(([id])=>id));
};
const categoryIcon=k=>k==='full'?fullResearchIcon():k==='primary'?primaryResearchIcon():k==='unseen'?icon('fa-question'):alchemyRoleIcon({products:'product',reagents:'reagent',bases:'base'}[k]);
const materialImage=alchemyMaterialImage;
export const ALCHEMY_TRANSFER_MS=700;
export const ALCHEMY_FEEDBACK_MS=1500;
const copyText=(p,item)=>alchemyProfilePresentation(alchemy,p,item).html;
const description=(name,text,rarity,key,profileId='',itemId='')=>`<details class="dc-alchemy-description" data-detail-key="${esc(key)}" ${profileId?`data-alchemy-description-profile="${esc(profileId)}" data-alchemy-description-item="${esc(itemId??'')}"`:''}><summary><span class="dc-alchemy-name ${rarity?'rarity-'+rarity:''}">${esc(name)}</span></summary><div class="dc-alchemy-copy">${text}</div></details>`;
export function researchSelection(app,actor){
 const s=alchemyState(app),knowledge=knowledgeOf(actor),stageOf=materialStageReader(knowledge),resetToken=knowledge.resetOperations.at(-1)??'',initial=s.researchActor!==actor.uuid,modeKey=alchemyTestEnabled(actor),reset=!initial&&(s.resetToken!==resetToken||s.modeKey!==modeKey);
 const tools=alchemyTools(actor),stock=ingredientStock(alchemy,actor),products=productStock(alchemy,actor).filter(x=>productAnalysisRecipes(alchemy,actor,x.profile.id,tools).length).map(x=>({...x,key:'product@'+x.profile.id+'::'+x.item.id,isProduct:true,material:x.profile})),recent=Object.values(actor.getFlag?.(ID,'receipts')??actor.flags?.[ID]?.receipts??{}).filter(r=>r.type==='alchemy'&&['study','research','analysis'].includes(r.mode)&&r.operationId&&r.completedAt).sort((a,b)=>a.completedAt-b.completedAt);
 if(initial||reset){
  const changed=!!s.researchActor,old=!changed&&!reset?splitStock(s.studyKey):null,stage=old?stageOf(old.materialId):0;
  s.studyKey=!changed&&stage===0?s.studyKey??'':'';s.primaryKey=changed||reset?'':s.primaryKey??(stage===1?s.studyKey:'');
  if(old&&stage===1)s.primaryKey=old.materialId+'::'+old.itemId;
  s.fullMaterialId='';s.fullKey='';s.reagentKey=changed||reset?'':s.reagentKey??'';s.picker=null;s.researchActor=actor.uuid;s.resetToken=resetToken;s.modeKey=modeKey;
  s.seenResults=recent.map(r=>r.operationId);s.lastStudy=null;s.lastResearch=null;s.transfers=[];
  if(changed||reset){s.selected=[];s.baseKey='';s.recipeId='';s.pendingId=null;}
 }
 const remaining=(id,itemId,product=false)=>{const rows=product?products:stock,canonical=mid=>alchemy.materials.get(mid)?.identity?.canonicalId??mid,same=x=>(product?x.material.id===id:canonical(x.material.id)===canonical(id))&&numberOf(x.quantity)>=1;return rows.find(x=>same(x)&&x.item.id===itemId)??rows.find(same);};
 for(const r of recent){
  if(s.seenResults.includes(r.operationId))continue;s.seenResults.push(r.operationId);
  s[r.mode==='study'?'lastStudy':'lastResearch']={...r,feedbackAt:Date.now()};
  if(r.success&&(r.mode==='analysis'||stageOf(r.materialId)===(r.mode==='study'?1:2))){
   const key=(r.mode==='analysis'?'product@'+r.productId:r.materialId)+'::'+r.sampleItemId,target=remaining(r.productId??r.materialId,r.sampleItemId,r.mode==='analysis');
   if(target)s.transfers.push({...r,key,targetKey:target.key,at:Date.now(),endsAt:Date.now()+ALCHEMY_TRANSFER_MS});
   else if(r.mode==='study'){if(s.studyKey===key)s.studyKey='';}
   else{if(s.primaryKey===key){s.primaryKey='';s.reagentKey='';}s.fullKey='';s.fullMaterialId='';}
  }
 }
 for(const t of s.transfers.filter(t=>t.endsAt<=Date.now())){
  const stage=t.mode==='study'?1:2,target=t.mode==='analysis'?remaining(t.productId,t.sampleItemId,true):stageOf(t.materialId)===stage?remaining(t.materialId,t.sampleItemId):null;
  if(t.mode==='study'){if(s.studyKey===t.key)s.studyKey='';s.primaryKey=target?.key??'';s.reagentKey='';}
  else{if(s.primaryKey===t.key){s.primaryKey='';s.reagentKey='';}s.fullKey=target?.key??'';s.fullMaterialId=target?.material.id??'';}
 }
 s.transfers=s.transfers.filter(t=>t.endsAt>Date.now());
 const valid=(key,stage)=>stock.find(x=>x.key===key&&stageOf(x.material.id)===stage&&numberOf(x.quantity)>=1),moving=mode=>s.transfers.findLast(t=>t.mode===mode||mode==='research'&&t.mode==='analysis');
 const snapshot=t=>{const material=(t.productId?alchemy.products:alchemy.materials).get(t.productId??t.materialId),view=material&&alchemyProfilePresentation(alchemy,material);return material?{key:t.key,material,profile:t.productId?material:null,isProduct:!!t.productId,item:{id:t.sampleItemId,name:view.name,img:view.img},moving:true}:undefined;};
 const study=valid(s.studyKey,0)??(moving('study')?snapshot(moving('study')):undefined),primary=moving('research')?snapshot(moving('research')):valid(s.primaryKey,1)??products.find(x=>x.key===s.primaryKey);
 if(!study)s.studyKey='';if(!primary){s.primaryKey='';s.reagentKey='';if(s.picker==='reagent')s.picker=null;}
 const canUse=m=>!!m&&(tools.alchemist.available||tools.poisoner.available||m.herbalism_safe&&tools.herbalist.available);
 const compatible=id=>primary?.isProduct?productResearchCompatible(alchemy,id,primary.profile):researchCompatible(alchemy,id,primary?.material??{});
 const available=primary&&!primary.moving?supportingStock(alchemy,actor,'reagent').filter(x=>numberOf(x.quantity)>=1&&compatible(x.profile.id)):[];
 const reagents=available.map(x=>({...x,key:x.profile.id+'::'+x.item.id,held:true}));
 if(primary&&!primary.moving)for(const id of Object.keys(knowledge.reagents))if(!available.some(x=>x.profile.id===id)&&compatible(id)){const profile=alchemy.products.get(id);reagents.push({key:id+'::',profile,quantity:0,held:false});}
 reagents.sort((a,b)=>Number(b.held)-Number(a.held)||a.profile.name.localeCompare(b.profile.name,'ru')||a.key.localeCompare(b.key));
 const reagent=reagents.find(x=>x.key===s.reagentKey&&x.held);if(!reagent)s.reagentKey='';
 const knownProducts=new Set(Object.keys(knowledge.recipes).map(id=>alchemy.recipes.get(id)?.product_id)),fullStock=valid(s.fullKey,2)??products.find(x=>x.key===s.fullKey&&knownProducts.has(x.profile.id)),full=fullStock?.material??null;if(!full){s.fullKey='';s.fullMaterialId='';}
 return {actor,s,stock,products,knownProducts,knowledge,stageOf,study,primary,reagents,reagent,full,fullStock,canStudy:canUse(study?.material)&&!study?.moving,canResearch:(primary?.isProduct?!!productAnalysisTool(alchemy,actor,primary.profile.id,{ability:alchemySettings().ability}):canUse(primary?.material))&&!primary?.moving};
}
export function scheduleAlchemyAnimation(app){
 clearTimeout(app.alchemyAnimationTimer);
 const s=alchemyState(app),now=Date.now(),ends=[...s.transfers?.map(t=>t.endsAt)??[],...[s.lastStudy,s.lastResearch].filter(r=>Number.isFinite(r?.feedbackAt)).map(r=>r.feedbackAt+ALCHEMY_FEEDBACK_MS).filter(t=>t>now)];
 if(app.section==='alchemy'&&ends.length)app.alchemyAnimationTimer=setTimeout(()=>{if(app.rendered)app.rerender().catch(e=>console.warn(ID,e));},Math.max(0,Math.min(...ends)-Date.now())+5);
}
export function pickResearch(app,actor,slot,key){
 const r=researchSelection(app,actor),s=r.s;
 if(slot==='study'||slot==='primary'){
  const stage=slot==='study'?0:1,x=r.stock.find(x=>x.key===key&&materialStage(actor,x.material.id)===stage&&numberOf(x.quantity)>=1)??(slot==='primary'?r.products.find(x=>x.key===key):null);
  if(key&&!x)throw Error('Этот образец больше не подходит выбранной стадии.');
  s[slot==='study'?'studyKey':'primaryKey']=key;if(slot==='primary')s.reagentKey='';
  s[slot==='study'?'lastStudy':'lastResearch']=null;
 }else if(slot==='full'){
  const product=r.products.find(x=>x.key===key&&r.knownProducts.has(x.profile.id));if(product){s.fullMaterialId=product.profile.id;s.fullKey=product.key;}
  else{const m=alchemy.materials.get(key);if(key&&(!m||materialStage(actor,key)!==2))throw Error('Материал ещё не исследован.');const stock=r.stock.find(x=>x.material.id===key&&numberOf(x.quantity)>=1);if(key&&!stock)throw Error('Образец отсутствует.');s.fullMaterialId=key;s.fullKey=stock?.key??'';}
 }else if(slot==='reagent'){
  if(!r.primary||key&&!r.reagents.some(x=>x.key===key&&x.held))throw Error('Подходящий реагент отсутствует.');s.reagentKey=key;
 }else return;
 s.transfers=s.transfers.filter(t=>slot==='study'?t.mode!=='study':slot==='primary'?false:slot==='full'?t.mode!=='research':true);s.picker=null;s.pendingId=null;
}
const mark=ok=>`<i class="fa-solid ${ok?'fa-check':'fa-xmark'}" aria-hidden="true"></i>`;
function researchSlot(r,slot,{name,img,disabled=false,ghost=false,background,result}={}){
 const age=Number.isFinite(result?.feedbackAt)?Date.now()-result.feedbackAt:Infinity,flash=age>=0&&age<ALCHEMY_FEEDBACK_MS&&typeof result.samplePreserved==='boolean';
 return `<div class="dc-research-position dc-research-${slot}">${b('alchemyPicker',`${background??''}${img?`<img src="${esc(img)}" alt="" draggable="false">`:''}${flash?`<span class="dc-research-flash ${result.samplePreserved?'is-success':'is-failure'}" style="animation-delay:-${Math.floor(age)}ms" role="status" aria-label="${result.samplePreserved?'Образец сохранился':'Образец израсходован'}">${mark(result.samplePreserved)}</span>`:''}`,`data-slot="${slot}" data-alchemy-clear="${slot}" class="dc-research-result-target dc-research-cell ${img?'is-filled':''}" title="${esc(name??{study:'Выбрать неизученный образец',primary:'Выбрать образец с известной редкостью',full:'Выбрать исследованный ингредиент',reagent:'Выбрать подходящий реагент'}[slot])}" aria-label="${esc(name??'Выбрать образец')}" aria-expanded="${r.s.picker===slot}" ${disabled?'disabled':''}`)}</div>`;
}
function researchRoll(app,r,mode,gm){
 const research=mode==='research',sample=research?r.primary:r.study,canUse=research?r.canResearch:r.canStudy,ready=!!sample&&canUse&&!sample.moving&&(!research||!!r.reagent)&&gm&&!app.busy;
 const result=research?r.s.lastResearch:r.s.lastStudy,resultAge=Number.isFinite(result?.feedbackAt)?Date.now()-result.feedbackAt:Infinity,shown=result&&resultAge>=0&&resultAge<ALCHEMY_FEEDBACK_MS&&(!sample||sample.material.id===(result.productId??result.materialId)),label=research?(sample?.isProduct?'Разобрать продукт':'Полное исследование'):'Первичное изучение',hint=!gm?'Нужен подключённый мастер':app.busy?'Выполняется операция…':!sample?'Выберите образец':sample.moving?'Перенос образца…':!canUse?'Нет подходящих инструментов':research&&!r.reagent?'Выберите подходящий реагент':label;
 const transfer=r.s.transfers.findLast(t=>t.mode===mode||mode==='research'&&t.mode==='analysis'),age=transfer?Date.now()-transfer.at:0,path='M12 1 V68 M8 64 L12 68 L16 64';
 return `<div class="dc-research-arrow dc-research-${mode}"><svg class="dc-research-arrow-line" viewBox="0 0 24 72" aria-hidden="true"><path d="${path}" class="dc-research-arrow-base"/>${transfer?`<path d="${path}" pathLength="1" class="dc-research-arrow-flow" style="animation-delay:-${Math.floor(age)}ms;animation-duration:${ALCHEMY_TRANSFER_MS}ms"/>`:''}</svg>${b(research?'alchemyResearch':'alchemyStudy',icon('fa-dice-d20'),`class="dc-research-d20" title="${esc(hint)}" aria-label="${label}" ${ready?'':'disabled'}`)}${shown?`<span data-alchemy-feedback="${mode}" style="animation-delay:-${Math.floor(resultAge)}ms" class="dc-research-check ${result.success?'is-success':'is-failure'}" role="status" aria-label="${result.success?'Проверка успешна':'Проверка провалена'}">${mark(result.success)}</span>`:''}</div>`;
}
export function creationChoices(app,actor,slot){
 const s=alchemyState(app);
 if(slot==='base'){const x=alchemySelection(app,actor);return supportingStock(alchemy,actor,'base').filter(a=>x.partial.some(r=>r.base.required&&a.profile.id===r.base.family_id+'.'+r.base.rarity)).map(a=>({...a,key:a.profile.id+'::'+a.item.id}));}
 const j=Number(slot.split(':')[1]);if(!Number.isInteger(j)||j<0||j>4)return [];
 const without=s.selected.filter((_,n)=>n!==j).map(splitStock).filter(Boolean),ids=without.map(z=>z.materialId),tools=alchemyTools(actor),stageOf=materialStageReader(knowledgeOf(actor));
 const viable=new Set(compatibleRecipes(alchemy,ids,{partial:true}));
 return ingredientStock(alchemy,actor).filter(a=>stageOf(a.material.id)===2&&numberOf(a.quantity)>=1&&!without.some(z=>z.itemId===a.item.id)).filter(a=>{
  const chosen=[...without,{materialId:a.material.id,itemId:a.item.id}],mids=chosen.map(z=>z.materialId),choiceMatches=(id,required)=>stockMatches(alchemyInputItem(alchemy,actor,chosen.find(z=>z.materialId===id)?.itemId),{requiredForm:required.required_form,variant:required.variant_constraints});
  const recipes=alchemy.recipesByMaterial.get(a.material.identity?.canonicalId??a.material.id)??[];
  return recipes.some(r=>viable.has(r)&&matchRecipe(alchemy,r,mids,{partial:true,choiceMatches})&&allowedTool(alchemy,actor,r,mids,undefined,tools));
 });
}
export function alchemyPickerRows(app,actor,slot,r=researchSelection(app,actor)){
 let rows;
 const materialRow=x=>({key:slot==='full'?x.material.id:x.key,name:x.item.name,img:x.item.img,rarity:slot==='study'?null:x.material.rarity,text:sensory(x.material,slot==='full',x.item),profileId:x.material.id,itemId:x.item.id,held:true,quantity:x.quantity,infinite:x.infinite,nativeValue:nativeValue(x.material),group:JSON.stringify([x.material.identity?.canonicalId??x.material.id,alchemyFlag(x.item).form,alchemyFlag(x.item).variant])});
 const productRow=x=>({key:x.key,name:x.item.name,img:x.item.img,rarity:x.profile.rarity,text:copyText(x.profile,x.item),profileId:x.profile.id,itemId:x.item?.id,held:true,quantity:x.quantity,infinite:x.infinite,group:x.profile.id,isProduct:true});
 if(slot==='base'||slot?.startsWith('ingredient:'))rows=creationChoices(app,actor,slot).map(x=>x.material?materialRow(x):productRow(x));
 else if(slot==='reagent')rows=r.reagents.map(x=>{const view=alchemyProfilePresentation(alchemy,x.profile,x.item);return {key:x.key,name:view.name,img:view.img,rarity:x.profile.rarity,text:copyText(x.profile,x.item),profileId:x.profile.id,itemId:x.item?.id,held:x.held,quantity:x.quantity,infinite:x.infinite,group:x.profile.id};});
 else if(slot==='full')rows=[...r.stock.filter(x=>r.stageOf(x.material.id)===2&&numberOf(x.quantity)>=1).map(materialRow),...r.products.filter(x=>r.knownProducts.has(x.profile.id)).map(productRow)];
 else rows=[...r.stock.filter(x=>r.stageOf(x.material.id)===(slot==='study'?0:1)&&numberOf(x.quantity)>=1).map(materialRow),...(slot==='primary'?r.products.map(productRow):[])];
 const unique=new Map();for(const row of rows){const prior=unique.get(row.group);if(!prior)unique.set(row.group,row);else if(row.held){prior.held=true;prior.quantity=numberOf(prior.quantity)+numberOf(row.quantity);prior.infinite||=row.infinite;}}
 return gradeNames([...unique.values()]);
}
export function alchemyPickerHTML(app,actor,r){
 const slot=r.s.picker;if(!slot)return '';const rows=alchemyPickerRows(app,actor,slot,r).sort((a,b)=>Number(b.held)-Number(a.held)||a.name.localeCompare(b.name,'ru'));
 const title=slot.startsWith('ingredient:')?'Ингредиенты':{base:'Подходящие основы',study:'Неизученные',primary:'Первично изученные и готовые продукты',reagent:'Подходящие реагенты',full:'Исследованные'}[slot];
 return `<section class="dc-research-menu dc-alchemy-picker" popover="auto" role="dialog" aria-label="${esc(title)}" data-picker-slot="${slot}"><header><strong>${esc(title)}</strong>${b('alchemyPicker',icon('fa-xmark'),`data-slot="${slot}" title="Закрыть выбор" aria-label="Закрыть выбор"`)}</header><div class="dc-research-options">${rows.map(x=>`<article class="dc-research-option ${x.held?'':'is-missing'}" data-research-option="${esc(x.key)}">${b('alchemyPick',`<img src="${esc(x.img??`modules/${ID}/assets/ingredient.svg`)}" alt="">`,`data-slot="${slot}" data-key="${esc(x.key)}" class="dc-research-choose" title="${esc(x.held?'Выбрать: '+x.name:'Нет в наличии: '+x.name)}" aria-label="${esc('Выбрать: '+x.name)}" ${x.held?'':'disabled'}`)}${description(x.name,x.text,x.rarity,'picker:'+actor.uuid+':'+slot+':'+x.key,x.profileId,x.itemId)}<small>${x.held?stockAmount(x):'Нет в наличии'}${slot==='primary'&&x.isProduct?' · разбор продукта':''}</small></article>`).join('')||'<p class="dc-hint">Подходящих образцов нет.</p>'}</div></section>`;
}
function researchHTML(app,actor,r){
 r.actor=actor;
 const gm=[...game.users??[]].some(u=>u.active&&u.isGM),watermark=k=>`<span class="dc-research-watermark" aria-hidden="true">${k==='full'?fullResearchIcon():k==='primary'?primaryResearchIcon():icon(k==='study'?'fa-question':'fa-flask')}</span>`;
 return `<div class="dc-alchemy-research"><div class="dc-research-chain">${researchSlot(r,'study',{name:r.study?.item.name,img:r.study?.item.img??(r.study?materialImage(r.study.material):null),background:watermark('study'),result:r.s.lastStudy})}${researchRoll(app,r,'study',gm)}${researchSlot(r,'primary',{name:r.primary?.item.name,img:r.primary?.item.img??(r.primary?materialImage(r.primary.material):null),background:watermark('primary'),result:r.s.lastResearch})}<span class="dc-research-reagent-link" aria-hidden="true"></span>${researchSlot(r,'reagent',{name:r.reagent?.item.name,img:r.reagent?.item.img,disabled:!r.primary||r.primary.moving,background:watermark('reagent')})}${researchRoll(app,r,'research',gm)}${researchSlot(r,'full',{name:r.full?.name,img:r.fullStock?.item.img??(r.full?materialImage(r.full):null),background:watermark('full')})}</div></div>`;
}
function craftingHTML(app,actor){
 const s=alchemyState(app),stock=ingredientStock(alchemy,actor);
  const x=alchemySelection(app,actor),max=Math.max(2,Math.min(5,x.partial.length?Math.max(...x.partial.map(r=>r.ingredients.length)):2)),slots=Math.min(max,Math.max(2,s.selected.length,x.selected.length+1)),known=new Set(knownRecipeIds(actor)),g=alchemyGeometry(slots);
  const input=j=>roundCell({item:stock.find(a=>a.key===s.selected[j])?.item,slot:'ingredient:'+j,open:s.picker==='ingredient:'+j,x:g.points[j][0],y:g.points[j][1]});
  const bases=supportingStock(alchemy,actor,'base').filter(a=>x.partial.some(r=>r.base.required&&a.profile.id===r.base.family_id+'.'+r.base.rarity)),needBase=x.partial.some(r=>r.base.required);
  const inputValue=x.selected.reduce((n,z)=>n+alchemy.materials.get(z.materialId).unit_value_gp,0),baseValue=x.base?alchemy.products.get(x.base.materialId)?.unit_value_gp??0:0,knownRecipe=x.complete.find(r=>r.id===s.recipeId&&known.has(r.id));
  const lines=g.edges.map(([a,b])=>`<line x1="${g.points[a][0]}" y1="${g.points[a][1]}" x2="${g.points[b][0]}" y2="${g.points[b][1]}"/>`).join(''),rays=g.points.map(([a,b])=>`<line class="dc-alchemy-ray" x1="${a}" y1="${b}" x2="${g.center[0]}" y2="${g.center[1]}"/>`).join('');
  return `<div class="dc-alchemy-figure" data-slots="${slots}">${b('alchemyClear',icon('fa-rotate-left'),'class="dc-alchemy-reset-composition" title="Очистить состав" aria-label="Очистить состав"')}<svg class="dc-alchemy-sigil" viewBox="0 0 100 100" aria-hidden="true"><circle class="dc-alchemy-ring" cx="50" cy="50" r="${g.radius}"/><circle class="dc-alchemy-ring inner" cx="${g.center[0]}" cy="${g.center[1]}" r="16"/>${lines}${rays}</svg>${Array.from({length:slots},(_,j)=>input(j)).join('')}${roundCell({item:bases.find(a=>a.profile.id+'::'+a.item.id===s.baseKey)?.item,slot:'base',open:s.picker==='base',disabled:!needBase,base:true,x:g.center[0],y:g.center[1]})}</div><div class="dc-alchemy-result"><label>Результат<select data-alchemy-field="recipeId">${option('','???',s.recipeId)}${x.complete.filter(r=>known.has(r.id)).map(r=>option(r.id,r.product_name+(r.variant?.dragon_species?' — '+r.variant.dragon_species:''),s.recipeId)).join('')}</select></label><p class="dc-hint">${(s.recipeId?x.complete.some(r=>r.id===s.recipeId):x.complete.length)?'Полный совместимый состав выбран.':'Добавляйте совместимые исследованные ингредиенты и подходящую основу.'}</p><p>Ингредиенты: ${quantity(inputValue)} зм · основа: ${quantity(baseValue)} зм · все входы партии: <strong>${quantity(inputValue+baseValue)} зм</strong>.</p>${knownRecipe?`<div class="dc-alchemy-copy">${copyText(alchemy.products.get(knownRecipe.product_id),[...actor.items].find(i=>productId(alchemy,i)===knownRecipe.product_id))}</div><small>Выход партии: ${knownRecipe.output.quantity} · применений в фасовке: ${knownRecipe.output.uses_per_item} · стоимость всей партии: ${quantity(knownRecipe.economy.output_value_gp_exact)} зм.</small>`:''}</div>`;
}
export function pendingAlchemyTasks(actor,{visibleOnly=true}={}){
 const rows=new Map(),mirror=actor?.getFlag?.(ID,'alchemyTasks')??actor?.flags?.[ID]?.alchemyTasks;
 const add=t=>{if(t?.actorUuid===actor?.uuid&&typeof t.id==='string'&&['pending','committing'].includes(t.status)&&(!visibleOnly||game.user.isGM||t.rollerId===game.user.id))rows.set(t.id,t);};
 if(Array.isArray(mirror))for(const t of mirror)add(t);
 for(const m of game.messages??[])add(m.getFlag?.(ID,'alchemyTask'));
 return [...rows.values()];
}
export function renderAlchemy(app,actor,tools=''){
 if(!actor)return '<div class="dc-empty">Выберите исполнителя.</div>';
 const s=alchemyState(app),r=researchSelection(app,actor),chain=researchHTML(app,actor,r);
 const content=`<div class="dc-alchemy-workbench"><section class="dc-research-work" aria-label="Исследование">${chain}</section><section class="dc-creation-work" aria-label="Создание">${craftingHTML(app,actor)}</section></div>${alchemyPickerHTML(app,actor,r)}`;
 const pending=pendingAlchemyTasks(actor);
 const barrels=[...actor.items].filter(i=>i.system.quantity>1&&materialIds(alchemy,i).some(id=>alchemy.materials.get(id).container_capacity_portions));
 return `<div class="dc-columns"><section class="dc-work"><div class="dc-work-body dc-alchemy-body"><div class="dc-alchemy-topline">${toolsHTML(actor)}${tools}</div><p class="dc-hint dc-alchemy-entry-hint">Составы — в каталоге (колба). Продукт изучается во второй позиции цепочки.</p>${alchemyPresentationState(alchemy).errors.length?'<p class="dc-hint">Не все компендиумы доступны. Проверьте права и повторите открытие окна.</p>':''}${content}${barrels.length?`<section><h4>Бочки в общей стопке</h4><p>Для независимого расхода каждой бочке нужен собственный счётчик.</p>${barrels.map(i=>b('alchemySplit',esc(i.name)+' × '+i.system.quantity+' · разделить',`data-item="${esc(i.id)}"`)).join('')}</section>`:''}${pending.length?`<section class="dc-alchemy-pending"><h4>Незавершённые действия</h4>${pending.map(t=>b('alchemyResume',esc(t.description),`data-job="${esc(t.id)}"`)+(t.phase==='check'?b('alchemyCancel','Отменить до броска',`data-job="${esc(t.id)}"`):'')+(game.user.isGM?b('alchemyCancel','Аннулировать при утрате входов',`data-job="${esc(t.id)}" data-invalid="true"`):'')).join('')}</section>`:''}</div></section></div>`;
}
export function alchemyDock(app,actor,gm){
 let action='alchemyCreate',title='Создать',ready=false,hint='',glyph='fa-flask';
 if(!actor)hint='Выберите исполнителя';
 else{
  const x=alchemySelection(app,actor);ready=x.s.recipeId?x.complete.some(r=>r.id===x.s.recipeId):x.complete.length>0;hint=ready?'Состав готов':'Выберите совместимый состав';
 }
 ready=!!ready&&!!gm&&!app.busy;if(!gm)hint='Нужен подключённый мастер';if(app.busy)hint='Выполняется операция…';
 const pending=actor&&pendingAlchemyTasks(actor,{visibleOnly:false}).length>0;
 const testControl=game.user.isGM&&actor?`<label class="dc-alchemy-test-toggle" title="${pending?'Завершите или отмените текущие опыты перед переключением':'Бесконечные ингредиенты, основы и реагенты для выбранного персонажа'}"><input type="checkbox" data-alchemy-test-mode="true" ${alchemyTestEnabled(actor)?'checked':''} ${app.busy||pending?'disabled':''}>Тест</label>`:'';
 return `<footer class="dc-action-dock dc-alchemy-dock" data-activity="alchemy"><div class="dc-action-caption"><small>${esc(hint)}</small></div><div class="dc-action-orbit" data-ready="${ready}">${b(action,icon(glyph),`class="dc-action-main" aria-label="${esc(title)}" title="${esc(ready?title:hint)}" ${ready?'':'disabled'}`)}</div>${testControl}</footer>`;
}
const catalogIdentity=p=>p?.identity?.canonicalId??p?.id;
const sumStock=rows=>rows.some(x=>x.infinite)?Infinity:rows.reduce((n,x)=>n+numberOf(x.quantity),0);
const catalogQuantity=n=>n===Infinity?'∞':quantity(n);
export function alchemyCatalogContext(actor){
 const knowledge=knowledgeOf(actor),stock=ingredientStock(alchemy,actor),products=productStock(alchemy,actor),materials=new Map(),productRows=new Map(),inventory=new Map();
 for(const row of stock){const key=catalogIdentity(row.material),rows=materials.get(key)??[];rows.push(row);materials.set(key,rows);}
 for(const row of products){const key=catalogIdentity(row.profile),rows=productRows.get(key)??[];rows.push(row);productRows.set(key,rows);}
 // Header quantities count physical packages once, even when one Item has
 // multiple alchemical roles. Recipe quantities below count usable portions.
 for(const item of actor.items){
  const keys=new Set([...materialIds(alchemy,item).map(id=>catalogIdentity(alchemy.materials.get(id))),catalogIdentity(alchemy.products.get(productId(alchemy,item)))].filter(Boolean));
  for(const key of keys)inventory.set(key,(inventory.get(key)??0)+Math.max(0,numberOf(itemQuantity(item))));
 }
 if(alchemyTestEnabled(actor))for(const row of [...stock,...products])if(row.infinite)inventory.set(catalogIdentity(row.material??row.profile),Infinity);
 return {knowledge,stageOf:materialStageReader(knowledge),stock,products,materials,productRows,inventory};
}
export function alchemyCatalogRows(app,actor,context=alchemyCatalogContext(actor)){
 const {knowledge,stageOf,stock,products:productStockRows,inventory}=context,filters=catalogFilters(app),q=normalizeQuery(app.alchemyQuery),rows=new Map();
 for(const m of alchemy.materials.values()){
  const key=catalogIdentity(m),amount=inventory.get(key)??0,stage=stageOf(m.id);if(!stage&&amount<=0)continue;
  const previous=rows.get(key);if(previous)continue;
  const item=stock.find(x=>catalogIdentity(x.material)===key)?.item,view=alchemyProfilePresentation(alchemy,m,item);
  rows.set(key,{id:m.id,name:view.name,img:view.img,nativeValue:nativeValue(m),rarity:stage?m.rarity:null,held:amount>0,quantity:amount,material:m,itemId:item?.id,text:view.html,categories:[['unseen','primary','full'][stage]]});
 }
 const products=new Map(),productItems=new Map();
 for(const id of Object.keys(knowledge.recipes)){const recipe=alchemy.recipes.get(id),p=recipe&&alchemy.products.get(recipe.product_id);if(p)products.set(p.id,p);}
 for(const row of productStockRows){products.set(row.profile.id,row.profile);if(!productItems.has(row.profile.id))productItems.set(row.profile.id,row.item);}
 for(const id of Object.keys(knowledge.reagents)){const p=alchemy.products.get(id);if(p)products.set(id,p);}
 for(const p of products.values()){
  if(!p)continue;const key=catalogIdentity(p),row=rows.get(key),amount=inventory.get(key)??0,categories=alchemyProductRoles(alchemy,p).map(alchemyRoleFilter);
  if(row){row.categories=[...new Set([...row.categories,...categories])];row.rarity??=p.rarity;row.product=p;}
  else{const view=alchemyProfilePresentation(alchemy,p,productItems.get(p.id));rows.set(key,{id:p.id,name:view.name,img:view.img,rarity:p.rarity,held:amount>0,quantity:amount,product:p,itemId:productItems.get(p.id)?.id,text:view.html,categories});}
 }
 return gradeNames([...rows.values()]).filter(r=>r.categories.some(k=>filters.includes(k))&&(!q||normalizeQuery(r.name).includes(q))).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
}
const clippedName=(name,rarity)=>clippedLabel(name,'dc-alchemy-name '+(rarity?'rarity-'+rarity:''));
function recipeComponentHTML(actor,{profile,amount,required,known=2,base=false,key,tip='',item}){
 const view=alchemyProfilePresentation(alchemy,profile,item),held=amount>=1,canDrag=held&&known===2&&!base;
 const label=`В наличии: ${catalogQuantity(amount)} порц.; требуется: ${quantity(required)} порц.${tip?'; '+tip:''}${known<2?'; образец ещё не исследован полностью':''}`;
 return `<div class="${base?'dc-alchemy-known-base':'dc-alchemy-known-input'} ${held?'is-held':'is-missing'}" ${base?`data-recipe-base="${esc(profile.id)}"`:`data-alchemy-material="${esc(profile.id)}"`} data-available="${esc(amount)}" data-required="${esc(numberOf(required))}" ${canDrag?`draggable="true" data-alchemy-drag-actor="${esc(actor.uuid)}"`:'draggable="false"'}><details class="dc-alchemy-description dc-component-description" data-detail-key="${esc(key)}" data-alchemy-description-profile="${esc(profile.id)}" data-alchemy-description-item="${esc(item?.id??'')}"><summary class="dc-component-heading" title="${esc(label)}"><span class="dc-component-stock">(${catalogQuantity(amount)})</span><img src="${esc(view.img)}" alt="" draggable="false">${clippedName(view.name,known?profile.rarity:null)}<span class="dc-component-required">× ${quantity(required)}</span></summary><div class="dc-alchemy-copy">${view.html}</div></details></div>`;
}
export function knownProductRecipesHTML(actor,productId,context=alchemyCatalogContext(actor)){
 context??=alchemyCatalogContext(actor);
 const {knowledge,stageOf,materials,productRows}=context,paths=[],seen=new Set();
 for(const [id,record]of Object.entries(knowledge.recipes)){
  const r=alchemy.recipes.get(id);if(r?.product_id!==productId)continue;
  const fragments=knownRecipeComponents(record,r),signatures=record.signatures?.length?record.signatures:record.signature?.length?[record.signature]:record.components?.length?[r.ingredients.map((slot,n)=>fragments.find(x=>x.slot===n)??{slot:n,unknown:true})]:[];
  for(const signature of signatures){
   const entries=signature.map((x,n)=>{const slot=r.ingredients[x.slot??n];return {profile:alchemy.materials.get(x.materialId),unknown:x.unknown,slot,form:x.requiredForm??slot?.required_form,variant:x.variant??slot?.variant_constraints,n:x.slot??n};}).filter(x=>x.profile||x.unknown);
   const base=r.base.required?alchemy.products.get(r.base.family_id+'.'+r.base.rarity):null;
   const signatureKey=JSON.stringify([record.partial?id:null,entries.map(x=>[x.unknown?'unknown:'+x.n:catalogIdentity(x.profile),numberOf(x.slot?.quantity_recipe_units??1),x.form??null,x.variant??null]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),base?.id??null,r.base.quantity_recipe_units??null,r.output]);
   if(seen.has(signatureKey))continue;seen.add(signatureKey);
   const inputs=entries.map(({profile,unknown,slot,form,variant,n})=>{
    if(unknown)return `<div class="dc-alchemy-unknown-component" data-unknown-slot="${n}" aria-label="Неизвестный ингредиент"><span aria-hidden="true">?</span><strong>???</strong></div>`;
    const rows=(materials.get(catalogIdentity(profile))??[]).filter(x=>stockMatches(x.item,{requiredForm:form,variant})),alternatives=[...new Set(fragments.filter(x=>x.slot===n).map(x=>alchemy.materials.get(x.materialId)?.name).filter(Boolean))];
    return recipeComponentHTML(actor,{profile,amount:sumStock(rows),required:slot?.quantity_recipe_units??1,known:stageOf(profile.id),key:'recipe:'+actor.uuid+':'+id+':'+n+':'+profile.id,item:rows[0]?.item,tip:[form,...Object.values(variant??{}),alternatives.length?'Подходящие варианты: '+alternatives.join(', '):''].filter(Boolean).join('; ')});
   }).join('');
   const baseRows=base?productRows.get(catalogIdentity(base))??[]:[],baseHTML=base?recipeComponentHTML(actor,{profile:base,amount:sumStock(baseRows),required:r.base.quantity_recipe_units,base:true,key:'recipe-base:'+actor.uuid+':'+id,item:baseRows[0]?.item}):'';
   const noBase=base?'':`<span class="dc-recipe-no-base" title="Без основы" aria-label="Без основы">${alchemyRoleIcon('base')}</span>`;
   paths.push(`<div class="dc-alchemy-known-path" data-known-recipe="${esc(id)}">${inputs}${baseHTML}${noBase?`<div class="dc-recipe-output">${noBase}</div>`:''}</div>`);
  }
 }
 return paths.length?`<div class="dc-alchemy-known-recipes" aria-label="Известные составы">${paths.join('')}</div>`:'';
}
function catalogCardHTML(actor,row,context){
 const known=(alchemy.recipesByProduct.get(row.product?.id)??[]).filter(r=>context.knowledge.recipes[r.id]),recipes=known.length?known:alchemy.recipesByProduct.get(row.product?.id)??[],outputs=[...new Set(recipes.map(r=>quantity(r.output.quantity)))],output=outputs.length?`<span class="dc-catalog-output" title="Выход готовых единиц${outputs.length>1?' · зависит от состава':''}">× ${esc(outputs.join(' / '))}</span>`:'';
 const badges=row.categories.map(k=>{const label=ALCHEMY_CATALOG_FILTERS.find(([id])=>id===k)?.[1]??k;return `<span title="${esc(label)}" aria-label="${esc(label)}">${categoryIcon(k)}</span>`;}).join('');
 return `<article class="dc-alchemy-card ${row.held?'is-held':'is-missing'}" ${row.held?`draggable="true" data-alchemy-drag-actor="${esc(actor.uuid)}"`:''} ${row.material?`data-alchemy-material="${esc(row.material.id)}"`:''} ${row.product?`data-alchemy-product="${esc(row.product.id)}"`:''}><details class="dc-alchemy-description dc-catalog-description" data-detail-key="alchemy:${esc(actor.uuid)}:${esc(row.id)}" data-alchemy-description-profile="${esc(row.material?.id??row.product?.id)}" data-alchemy-description-item="${esc(row.itemId??'')}"><summary class="dc-catalog-heading">${row.held?`<span class="dc-catalog-stock" title="В снаряжении: ${esc(catalogQuantity(row.quantity))}">${catalogQuantity(row.quantity)}</span>`:''}<img class="dc-alchemy-catalog-image" src="${esc(row.img)}" alt="" draggable="false">${clippedName(row.name,row.rarity)}<span class="dc-alchemy-categories">${badges}</span>${output}</summary><div class="dc-alchemy-copy">${row.text}</div></details>${row.product?knownProductRecipesHTML(actor,row.product.id,context):''}</article>`;
}
export function alchemyCatalogHTML(app,actor){
 if(!actor)return '<p>Выберите исполнителя.</p>';
 const context=alchemyCatalogContext(actor),entries=alchemyCatalogRows(app,actor,context),filters=catalogFilters(app);
 return `<div class="dc-alchemy-catalog-toolbar"><nav class="dc-alchemy-catalog-tabs" aria-label="Фильтры алхимического каталога">${ALCHEMY_CATALOG_FILTERS.map(([id,n])=>b('alchemyCatalog',categoryIcon(id),`data-view="${id}" aria-label="${n}" title="${n}" aria-pressed="${filters.includes(id)}" class="${filters.includes(id)?'active':''}"`)).join('')}${game.user.isGM?clearControls(app,'alchemyCatalog','alchemyResetCatalog','Сбросить видимые знания; с галочкой — все. Стартовые знания по владениям сохраняются и восстанавливаются'):''}</nav><input type="search" data-field="alchemyQuery" value="${esc(app.alchemyQuery)}" placeholder="Название"><p class="dc-alchemy-catalog-count">${entries.length} записей</p></div><div class="dc-alchemy-catalog-list">${entries.map(row=>catalogCardHTML(actor,row,context)).join('')||'<p class="dc-hint">Нет записей по выбранным фильтрам.</p>'}</div>`;
}
const normalizeQuery=s=>String(s??'').toLocaleLowerCase('ru').replaceAll('ё','е');
export function alchemyEffectsHTML(actor){
 if(!actor)return '<p>Выберите исполнителя.</p>';
 const rows=[...actor.items].filter(i=>{const f=alchemyFlag(i);const id=productId(alchemy,i),p=alchemy.products.get(id);return !!p&&!p.family_id&&!p.research_compatibility&&Number(i.system.quantity)>0&&!f.transactionPending;});
 return rows.map(i=>{const p=alchemy.products.get(productId(alchemy,i));return `<article class="dc-craft-entry"><div class="dc-alchemy-effect-heading"><img class="dc-alchemy-catalog-image" src="${esc(alchemyProfilePresentation(alchemy,p,i).img)}" alt="">${description(i.name,copyText(p,i),p?.rarity,'alchemy-effect:'+actor.uuid+':'+i.id,p.id,i.id)}</div>${b('alchemySheet','Открыть / применить',`data-item="${esc(i.id)}"`)}</article>`;}).join('')||'<p>Готовые изделия и их эффекты появятся после изготовления.</p>';
}
