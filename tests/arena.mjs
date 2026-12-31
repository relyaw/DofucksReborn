import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=name=>readFileSync(new URL('../src/client/bot/util/'+name+'.js',import.meta.url),'utf8');
const url=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const {default:Arena}=await import(url(source('PigArena').replace('./AbrakLoop',url(source('AbrakLoop')))));
const actor={actorId:7,cellId:260},calls=[],groups=[];
const rock=261, cells=Array(560).fill(true);
const grid={getNeighbourCells(c,all){
 const d=Math.floor(c/14)%2;
 return [c-14+d,c-15+d,c+14+d,c+13+d,...(all?[c-1,c+1,c-28,c+28]:[])];
}};
let arrive;
const stone={objectUID:33,objectGID:7010,position:63,quantity:3,effects:[{effectId:623,value:113}]};
const win={gui:{playerData:{id:7,inventory:{objects:{33:stone}}}},utils:{mapPoint:grid},
 isoEngine:{actorManager:{actors:{7:actor},userActor:actor},mapRenderer:{mapId:4980736,map:{cells},isWalkable:c=>c!==rock},
 _getAllInteractives:()=>groups,attackActor:id=>calls.push(id)},
 dofus:{sendMessage:type=>calls.push(type)},
 Dofucks:{profileId:7,Fighter:{configured:true,spellsToUse:[1]},Farmer:{routeRunning:true},Path:{action:'arena-dragocerdo'},
 Mover:{isCellFree:()=>true,goToCell:(cell,cb)=>{calls.push('move');arrive=()=>{actor.cellId=cell;cb(null,cell);};}}}};
const a=new Arena(win,()=>{});
win.Dofucks.Farmer.abrak=a;
Object.assign(a,{phase:'ready',map:4980736,profile:7,centerMoves:0,triedCenters:new Set(),initialTurquoise:0,deadline:Date.now()+20000});
a.step();a.step();assert.deepEqual(calls,['move']);
arrive();a.notBefore=0;win.isoEngine.isMovementWaitingForConfirmation=true;a.step();assert.equal(calls.length,1);
win.isoEngine.isMovementWaitingForConfirmation=false;a.step();a.step();
assert.deepEqual(calls,['move','ObjectUseMessage']);
stone.quantity--;a.step();assert.equal(calls.length,2);
groups.push({actorId:-9,data:{staticInfos:{mainCreatureLightInfos:{creatureGenericId:113}}}});
a.step();a.step();assert.deepEqual(calls,['move','ObjectUseMessage',-9]);
a.phase='ready';a.step();assert.equal(a.phase,null);assert.equal(calls.length,3);
console.log('Arena OK: movimiento, llegada, consumo único, aparición tardía y grupo existente');
