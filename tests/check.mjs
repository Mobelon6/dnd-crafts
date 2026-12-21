// Run from the repository root with Node 22+.
import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {compatibleRecipes,matchRecipe,numberOf} from "../scripts/alchemy-engine.mjs";
const json=async path=>JSON.parse(await readFile(path,"utf8"));
const manifest=await json("module.json");
const hooks=new Map(),settings=new Set();
function register(name,fn){const group=hooks.get(name)??[];group.push(fn);hooks.set(name,group);}
globalThis.Hooks={on:register,once:register};
globalThis.foundry={applications:{api:{ApplicationV2:class{}}},utils:{deepClone:structuredClone}};
const gm={id:"gm",isGM:true,active:true};
globalThis.game={system:{id:"dnd5e",version:"6.1.2"},user:gm,users:[gm],settings:{
 register:(id,key)=>settings.add(key),registerMenu(){},get(){return undefined;}},keybindings:{register(){}}};
globalThis.fetch=async path=>({ok:true,json:()=>json(path.replace("modules/dio-crafts/",""))});
await import("../scripts/main.mjs");
for(const fn of hooks.get("init"))fn();
assert(settings.has("ledger"));
for(const name of ["dnd5e.preRoll","dnd5e.preUseActivity","dnd5e.restCompleted"])assert(hooks.has(name));
for(const file of await readdir("data"))if(file.endsWith(".json"))await json("data/"+file);
const data=await import("../scripts/data.mjs");
await Promise.all([data.loadDatabase(),data.loadDatabase()]);
const {alchemy:x}=await import("../scripts/alchemy-data.mjs");
assert.equal(x.recipes.size,350);
assert(data.creatures.size>0&&data.effects.size>0);
console.log("Loaded",manifest.version,settings.size,"settings",data.creatures.size,"creatures",x.materials.size,"materials");
const recipes=[...x.recipes.values()];
const all=(ids,opts)=>recipes.filter(r=>matchRecipe(x,r,ids,opts));
let checked=0;
function compare(ids,opts){
 assert.deepEqual(compatibleRecipes(x,ids,opts).map(r=>r.id),all(ids,opts).map(r=>r.id));checked++;
}
for(const id of x.materials.keys())for(const opts of [{partial:true},{partial:true,herbal:true},{}])compare([id],opts);
for(const r of recipes){
 const ids=r.ingredients.map(i=>i.ingredient_id);
 const baseId=r.base.required?r.base.family_id+"."+r.base.rarity:null;
 compare(ids,{baseId});compare(ids.slice(0,-1),{partial:true,baseId});
 compare(r.ingredients.map(i=>i.alternatives[0]?.ingredient_id??i.ingredient_id),{baseId});
 compare(ids,{partial:true,choiceMatches:()=>false});
}
compare([],{});compare([],{partial:true});compare(["invalid"],{partial:true});
console.log("Equivalent to full scan:",checked,"cases");
for(const [name,fn] of [["scan",ids=>all(ids,{partial:true})],["indexed",ids=>compatibleRecipes(x,ids,{partial:true})]]){
 const start=performance.now();let count=0;
 for(const id of x.materials.keys())count+=fn([id]).length;
 console.log(name,Math.round(performance.now()-start),"ms",count,"matches");
}
const {itemQuantity}=await import("../scripts/alchemy-inventory.mjs");
assert.equal(numberOf(itemQuantity({system:{quantity:2,uses:{max:"4",spent:1}}})),1.75);
const {syncCorpseEligibility,nativeCheck}=await import("../scripts/service.mjs");
const updates=[];
const world={id:"a",uuid:"Actor.a",system:{attributes:{hp:{max:10,value:0}}}};
function scene(id){
 const tokens=[],s={id,tokens,async updateEmbeddedDocuments(type,rows){updates.push(...rows)}};
 tokens.get=k=>tokens.find(t=>t.id===k);
 return s;
}
const a=scene("A"),b=scene("B");
game.scenes=[a,b];game.scenes.get=k=>game.scenes.find(s=>s.id===k);
function token(s,id,actor){
 const t={parent:s,id,actor,actorId:actor.id,getFlag:()=>false};
 s.tokens.push(t);return t;
}
const linked=token(a,"first",world);token(b,"second",world);
const synthetic={...world,uuid:"Scene.B.Token.third.Actor.a",isToken:true};
synthetic.token=token(b,"third",synthetic);
const unrelated=token(b,"fourth",{id:"b"});
Object.defineProperty(unrelated,"actor",{get(){throw Error("Unrelated actor read");}});
await syncCorpseEligibility(world);
assert.deepEqual(updates.splice(0).map(t=>t._id),["first","second"]);
await syncCorpseEligibility(synthetic);
assert.deepEqual(updates.splice(0).map(t=>t._id),["third"]);
await syncCorpseEligibility(null,linked);
assert.deepEqual(updates.splice(0).map(t=>t._id),["first"]);
a.tokens.pop();await syncCorpseEligibility(null,linked);assert.equal(updates.length,0);
globalThis.ChatMessage={getSpeaker:()=>({})};
const roll={total:19,toMessage(data,options){assert.equal(data.blind,true);assert.deepEqual(data.whisper,["gm"]);return {uuid:"ChatMessage.m"};}};
for(const version of ["6.0.5","6.1.2"]){
 game.system.version=version;
 for(const purpose of ["cook","hunt","gather","harvest"]){
  const cook=purpose==="cook";
  const actor={uuid:"Actor.a",items:[],system:{},[cook?"rollToolCheck":"rollSkill"](cfg,dlg,msg){
   assert.equal(cfg.ability,"wis");assert.equal(cook?cfg.tool:cfg.skill,cook?"cook":"sur");
   assert.equal(msg.create,false);return [roll];
  }};
  assert.equal((await nativeCheck(actor,purpose,"req")).total,19);
  actor[cook?"rollToolCheck":"rollSkill"]=()=>null;
  assert.equal(await nativeCheck(actor,purpose,"req"),null);
 }
}
console.log("PASS quantity, tokens and modeled native checks");
const {spendIngredients}=await import("../scripts/food-stacks.mjs");
const group={items:[2,4].map((quantity,i)=>({id:String(i),system:{quantity},flags:{"dio-crafts":{food:{}}}}))};
assert.deepEqual(spendIngredients(group,3),[{"_id":"0","system.quantity":0},{"_id":"1","system.quantity":3}]);
assert.throws(()=>spendIngredients(group,7),/Недостаточно/);
const {setupMealRolls}=await import("../scripts/meal-rolls.mjs");
const calls=[];
class BasicRoll{
 static async buildEvaluate(rolls,cfg,msg){calls.push("evaluate");return rolls;}
 static async buildPost(rolls,cfg,msg){calls.push("post");return msg;}
}
globalThis.CONFIG={Dice:{BasicRoll}};
assert.equal(setupMealRolls(),true);assert.equal(setupMealRolls(),false);
const rolls=[{options:{}}],msg={create:false};
assert.equal(await BasicRoll.buildEvaluate(rolls,{},msg),rolls);
assert.equal(await BasicRoll.buildPost(rolls,{},msg),msg);
assert.deepEqual(calls,["evaluate","post"]);
console.log("PASS ingredient costs, insufficient stock, meal wrapper installation and pass-through");
