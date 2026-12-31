import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EventEmitter} from 'node:events';
const src=readFileSync('src/client/bot/util/Path.js','utf8');
const {default:Path}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const route=Object.values(JSON.parse(readFileSync('Rutas/Combates/Cañón Salvaje.json','utf8')))[0];
const maps=[37229056,37227520,37224448,37225984,37224448,37227520];
const doors=[24,40,265,266,542,536];
const engine=new EventEmitter();
engine.mapRenderer={mapId:maps[0]};
const parsePosition=str=>{const [x,y]=str.split(',').map(Number);return {x,y}};
let walked;
const mover={parsePosition,getMapCoordinates:()=>parsePosition(route[maps.indexOf(engine.mapRenderer.mapId)]),
 getDirection:(a,b)=>a.x!==b.x?a.x>b.x?'right':'left':a.y>b.y?'bottom':'top',
 getIndoorCells:()=>doors,goToCell:(cell,cb)=>{walked=cell;cb(null,cell)}};
const path=new Path({isoEngine:engine,Dofucks:{Mover:mover}});
path.setPath(route);
for(let i=0;i<12;i++){
 let done=false;
 path.goToNextMap(err=>{assert.ifError(err);done=true});
 assert.equal(walked,doors[i%6]);assert.equal(done,false);
 engine.mapRenderer.mapId=maps[(i+1)%6];engine.emit('mapLoaded');assert.equal(done,true);
}
path.goToNextMap(()=>assert.fail());path.cancel();assert.equal(engine.listenerCount('mapLoaded'),0);
let reason;
path.goToNextMap(e=>reason=e);engine.mapRenderer.mapId=123;engine.emit('mapLoaded');
assert.match(reason,/123/);
console.log('OK flores, dos vueltas, cancelación y destino inesperado');
