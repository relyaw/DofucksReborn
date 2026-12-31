import FusionPlanner,{resistance} from './FusionPlanner';

// Effect, label, weight per point, minimum rune size, normal/Pa/Ra item IDs.
const lines = [
 [111,'PA',100,1,1557],[128,'PM',90,1,1558],[117,'Alcance',51,1,7438],
 [182,'Invocaciones',30,1,7442],[112,'Daños',20,1,7435],[115,'Críticos',10,1,7433],
 [178,'Curaciones',10,1,7434],[118,'Fuerza',1,1,1519,1545,1551],
 [119,'Agilidad',1,1,1524,1549,1555],[123,'Suerte',1,1,1525,1550,1556],
 [126,'Inteligencia',1,1,1522,1547,1553],[125,'Vitalidad',0.2,5,1523,1548,1554],
 [124,'Sabiduría',3,1,1521,1546,1552],[138,'Potencia',2,1,7436,10618,10619],
 [174,'Iniciativa',0.1,10,7448,7449,7450],[176,'Prospección',3,1,7451,10662],
 [158,'Pods',0.25,10,7443,7444,7445],[752,'Huida',4,1,11637,11638],
 [753,'Placaje',4,1,11639,11640],[160,'Esquiva PA',7,1,11641,11642],
 [161,'Esquiva PM',7,1,11643,11644],[410,'Retiro PA',7,1,11645,11646],
 [412,'Retiro PM',7,1,11647,11648],[414,'Daños empuje',5,1,11649,11650],
 [416,'Res. empuje',2,1,11651,11652],[418,'Daños críticos',5,1,11653,11654],
 [420,'Res. crítica',2,1,11655,11656]
];
['tierra','agua','aire','fuego','neutral'].forEach((element,i)=>{
 const damage=[11657,11661,11663,11659,11665][i];
 lines.push([210+i,'Res. % '+element,6,1,[7459,7560,7458,7457,7460][i]],
 [240+i,'Res. '+element,2,1,[7455,7454,7453,7452,7456][i]],
 [[422,426,428,424,430][i],'Daños '+element,5,1,damage,damage+1]);
});
export const stats = new Map(lines.map(([id,name,weight,size,...ids])=>[id,{id,name,weight,
 runes:ids.map((gid,i)=>({gid,gain:size*[1,3,10][i],name:['','Bu ','Su '][i]+name}))}]));
const effectId=e=>Number(e.effectId ?? e.actionId);
export function values(item){
 if(!Array.isArray(item?.effects)) throw Error('Faltan los efectos del objeto.');
 const current={};
 for(const e of item.effects){
  const id=effectId(e);
  if(!stats.has(id))continue;
  const v=Number(e.value ?? e.getParams?.()[0]);
  if(!Number.isSafeInteger(v)||v<0||id in current)throw Error('Efecto ambiguo en '+stats.get(id).name);
  current[id]=v;
 }
 return current;
}
export const exos=[128,111,182,117].map((id,i)=>{
 const {weight,runes}=stats.get(id);
 return {id,cost:weight,gid:runes[0].gid,name:['PM','PA','Invocación','Alcance'][i],rune:['Ga PM','Ga PA','Invo','Al'][i]};
});
function objective(id){
 const goal=exos.find(x=>x.id===id);
 if(!goal)throw Error('Elige un exo válido.');
 return goal;
}
export function projected(rows,current,goalId,total){
 const maxima=new Map(rows.map(r=>[r.id,r.max]));
 let weight=total==null?objective(goalId).cost:
  Math.max(0,total-maxima.get(goalId))*stats.get(goalId).weight;
 for(const [id,stat] of stats){
  if(id!==goalId)weight+=Math.max(0,(current[id]||0)-(maxima.get(id)||0))*stat.weight;
 }
 return Number(weight.toFixed(2));
}
export function inspect(item,goalId=128){
 const goal=goalId===null?null:objective(goalId);
 const possible=item?.item?.possibleEffects;
 if(!item?.objectUID||!item.objectGID||!Array.isArray(possible)||!possible.length)throw Error('Coloca un equipo en el taller individual.');
 const current=values(item), rows=[], unknown=[];
 for(const e of possible){
  const id=effectId(e);
  if(id===goalId)throw Error(goal.name+' es una característica natural de este objeto. Elige otro exo.');
  if(!stats.has(id)){unknown.push(id);continue;}
  const max=Math.max(Number(e.diceNum||e.min||0),Number(e.diceSide||e.max||0));
  if(!Number.isSafeInteger(max)||max<=0||rows.some(r=>r.id===id))throw Error('No pude verificar los máximos naturales.');
  rows.push({...stats.get(id),max,target:id===125&&max>20?max-10:Math.min(max,current[id]||0)});
 }
 // A lost or non-native range line cannot be identified from current effects alone.
 const range=rows.find(row=>row.id===117);
 if(range){
  range.required=true;
  range.target=range.max;
 }
 const strictLife=item.objectGID===12113 && goalId===128;
 if(strictLife){
  const life=rows.find(row=>row.id===125);
  if(!life||life.max<240)throw Error('No se pudo verificar la vitalidad de la alianza.');
  life.floor=240;
  life.target=Math.max(life.floor,life.target);
 }
 if(goal && current[goalId])throw Error('El objeto ya tiene '+goal.name+'.');
 if(!rows.length)throw Error('No hay características compatibles.');
 return {uid:item.objectUID,gid:item.objectGID,name:item.getName?.()||'Equipo',rows,unknown,current,goalId,flexLife:false};
}
// Practical sizing heuristic, applied to each line before ranking by residual magic.
// Keep single-tier effects available. A filtered subset may hide the original tiers.
function sizedRunes(row,value,stock,allowed,allowBu=false){
 const tiers=stats.get(row.id).runes;
 const options=row.runes.filter(r=>stock.has(r.gid)&&allowed(r));
 if(tiers.length===1||value<20*tiers[0].gain)return options;
 const larger=options.filter(r=>r.gid!==tiers[0].gid);
 if(tiers.length===3&&value>=20*tiers[1].gain){
  const ra=larger.find(r=>r.gid===tiers[2].gid);
  if(ra&&!allowBu)return [ra];
 }
 return larger;
}

function missingRange(rows,current){
 return rows.find(r=>r.id===117 && (current[117]||0)<r.max);
}
function repairOptions(rows,current,pool,stock,flexLife,plannedWeight,allowBu){
 let relaxed=false;
 let blockedLife=null,finishLife=null;
 const choices=[];
 const range=missingRange(rows,current);
 if(range&&!stock.has(range.runes[0].gid))throw Error('Falta la runa Al para recuperar el alcance natural.');
 for(const row of rows){
  if(row===range)continue;
  const v=current[row.id]||0, target=Number(row.target);
  if(row.target===''||!Number.isInteger(target)||target<(row.floor||0)||target>row.max)throw Error('Revisa el mínimo de '+row.name);
  if(v>=target)continue;
  const options=sizedRunes(row,v,stock,r=>v+r.gain<=row.max,allowBu);
  // Unavailable secondary runes must not prevent restoring range.
  if(range&&!options.length)continue;
  if(!options.length && flexLife && !row.floor && row.id===125 && row.max>20 && target===row.max-10 && v>=row.max-20){
   relaxed=true;
   continue;
  }
  // A different repair can change vitality and make a Bu Vi fit again.
  if(!options.length && row.id===125 && v>=100 && v+15>row.max){
   if(row.floor){
    const bu=row.runes.find(r=>r.gid===1548);
    const after=v+15;
    if(!range && bu && stock.has(bu.gid) && Number.isFinite(plannedWeight) &&
       plannedWeight+(after-row.max)*row.weight<=101+1e-8){
     finishLife={...bu,cost:bu.gain*row.weight,name:'Bu Vi · objetivo '+after};
    }
    blockedLife=!stock.has(1548)?'Falta Bu Vi. Mínimo obligatorio de '+target+' de vitalidad.':
     'La Bu Vi superaría el peso disponible para el PM. Mínimo de vitalidad '+target+'.';
    continue;
   }
   const hint=target===row.max-10 && v>=row.max-20
    ? ' Activa «Permitir desde '+(row.max-20)+'» si aceptas ese mínimo.'
    : ' Revisa el mínimo de vitalidad.';
   blockedLife='Vitalidad '+v+' / '+row.max+' · Bu Vi daría '+(v+15)+' y se omite la Vi simple.'+hint;
   continue;
  }
  if(!options.length && row.runes.some(r=>stock.has(r.gid)&&v+r.gain<=row.max))
   throw Error(row.name+' en '+v+' · Se omite la runa simple. Revisa el mínimo o las runas Bu y Su.');
  if(!options.length)throw Error('Falta una runa compatible de '+row.name+' sin superar el máximo.');
  for(const r of options){
   const cost=r.gain*row.weight;
   const score=(pool>=cost?1000:0)+row.weight+Math.min(target-v,r.gain)*row.weight-2*Math.max(0,v+r.gain-target)*row.weight;
   choices.push({...r,cost,score,target});
  }
 }

 choices.sort((a,b)=>b.score-a.score);
 if(range){
  // Spend only confirmed residual magic on deficits before replacing the lost range.
  const covered=choices.filter(r=>Number.isFinite(pool)&&r.cost<=pool);
  const restore={...range.runes[0],cost:range.weight,name:'Al · recuperar alcance'};
  return {choices:covered.length?covered.map(r=>({...r,fromPool:true})):[restore],relaxed};
 }
 if(!choices.length&&finishLife)return {choices:[finishLife],relaxed};
 if(!choices.length&&blockedLife)throw Error(blockedLife);
 return {choices,relaxed};
}

function repairs(rows,current,pool,stock,flexLife,plannedWeight=null,planner){
 const allowBu=planner?.adapting;
 const {choices,relaxed}=repairOptions(rows,current,pool,stock,flexLife,plannedWeight,allowBu);
 if(!choices.length||!planner)return {repair:choices[0],relaxed};
 const repair=planner.plan(choices,current,pool,stock,(state,left,available)=>
  repairOptions(rows,state,left,available,flexLife,plannedWeight,allowBu).choices);
 return {repair,relaxed};
}

const overIds=[125,119,118,123,126,174,138,176,158,124];
export function overOptions(rows){
 return overIds.map(id=>rows.find(r=>r.id===id)).filter(Boolean)
  .map(row=>({...row,limit:Math.floor(101/row.weight)})).filter(r=>r.max<r.limit);
}
function overGoal(model){
 const row=overOptions(model.rows).find(r=>r.id===model.overId);
 const total=Number(model.total);
 if(!row||!Number.isSafeInteger(total)||total<=row.max||total>row.limit)
  throw Error('Elige una característica natural y un objetivo dentro del rango de over.');
 return {...row,total};
}
export function combinedWeight(model,current){
 const goal=overGoal(model);
 const amount=Math.max(goal.total,current[goal.id]||0);
 return projected(model.rows,{...current,[goal.id]:amount},model.goalId);
}

function prepareRange(model,goal,current,pool,stock,planner){
 if(!missingRange(model.rows,current))return null;
 // Rebuild only up to the natural cap before restoring range. No over while it is missing.
 const rows=model.rows.map(r=>r.id===goal.id?{...r,target:r.max}:r);
 return repairs(rows,current,pool,stock,false,null,planner).repair;
}

export function chooseCombined(model,current,pool,stock,extraLeft=6,planner){
 const exo=objective(model.goalId), goal=overGoal(model);
 if(current[exo.id])return null;
 if(model.rows.some(r=>r.id===exo.id))throw Error('El objetivo de exo es natural.');
 if(exo.cost+(goal.total-goal.max)*goal.weight>101+1e-8)throw Error('La combinación supera 101 incluso sin otros excesos.');
 if(!stock.has(exo.gid))throw Error('Sin runas '+exo.rune+'.');
 const restore=prepareRange(model,goal,current,pool,stock,planner);
 if(restore)return restore;
 const value=current[goal.id]||0;
 if(value<goal.total&&!sizedRunes(goal,value,stock,r=>value+r.gain<=goal.limit&&
   exo.cost+Math.max(0,value+r.gain-goal.max)*goal.weight<=101+1e-8).length)
  throw Error('Falta una runa de '+goal.name+' que deje espacio al exo.');
 const other=model.rows.filter(r=>r.id!==goal.id);
 const {repair}=repairs(other,current,pool,stock,false,combinedWeight(model,current),planner);
 if(repair)return repair;
 const weight=combinedWeight(model,current);
 if(weight>101){
  const agi=other.find(r=>r.id===119);
  if(agi && current[119]>agi.max && extraLeft>0 &&
     combinedWeight(model,{...current,119:agi.max})<=101){
   const extra=improvement(other,current,stock,weight);
   if(extra)return extra;
  }
  throw Error('Peso combinado '+weight+' / 101. No se gastó la runa de exo.');
 }
 if(value<goal.total)return chooseOver(model,current,pool,stock,exo.cost,planner);
 return {gid:exo.gid,name:exo.rune,cost:exo.cost,exo:true};
}

export function chooseOver(model,current,pool,stock,reserve=0,planner){
 const goal=overGoal(model), value=current[goal.id]||0;
 if(value>=goal.total)return null;
 const restore=prepareRange(model,goal,current,pool,stock,planner);
 if(restore)return restore;
 if(projected(model.rows,current,goal.id,goal.total)>101)
  throw Error('El objetivo supera el peso combinado de 101 con los otros excesos o exos.');
 const options=sizedRunes(goal,value,stock,r=>value+r.gain<=goal.limit&&
  projected(model.rows,current,goal.id,value+r.gain)<=101-reserve);
 if(!options.length)throw Error('Falta una runa compatible de '+goal.name+' para el over.');
 const {repair}=repairs(model.rows.filter(r=>r.id!==goal.id),current,pool,stock,false,null,planner);
 if(repair)return repair;
 // Prefer a single sufficient rune with minimal overshoot, then the largest useful step.
 options.sort((a,b)=>{
  const left=goal.total-value;
  if((a.gain>=left)!==(b.gain>=left))return a.gain>=left?-1:1;
  return a.gain>=left?a.gain-b.gain:b.gain-a.gain;
 });
 const candidates=options.map(r=>({...r,cost:r.gain*goal.weight,over:true}));
 if(!planner)return candidates[0];
 // A change of size is useful only when both sizes preserve the reserved exo weight.
 const merit=r=>planner.quality(r,current,pool)*Math.min(r.gain,goal.total-value)/
  Math.max(1,r.gain/(goal.total-value));
 return planner.alternatives(candidates).sort((a,b)=>merit(b)-merit(a))[0];
}
function improvement(rows,current,stock,weight){
   const optional=[];
   for(const row of rows){
    if(resistance(row.id) || row.id===119 || Number(row.target)===0)continue;
    const room=row.max-(current[row.id]||0);
    for(const rune of sizedRunes(row,current[row.id]||0,stock,r=>r.gain<=room)){
     const cost=rune.gain*row.weight;
     optional.push({...rune,cost,extra:true,score:Math.abs(cost-(weight-101))});
    }
   }
   if(optional.length)return optional.sort((a,b)=>a.score-b.score)[0];
}
// Only replace a planned exo, range restoration or first over with a funded improvement.
export function polish(model,current,pool,stock,planned,tried,planner){
 if(!model.smart||model.goalId==null||!Number.isFinite(pool)||pool<=0||tried.length>=3)return planned;
 const restoring=planned.gid===7438&&!planned.exo;
 if(!planned.exo&&!restoring&&!planned.over)return planned;
 if(!stock.has(objective(model.goalId).gid))return planned;
 if(model.combined&&(current[model.overId]||0)>model.rows.find(r=>r.id===model.overId).max)return planned;
 if(model.rows.some(r=>!(restoring&&r.id===117)&&(current[r.id]||0)<Number(r.target)))return planned;
 const choices=[];
 for(const row of model.rows){
  const v=current[row.id]||0;
  if(!Number(row.target)||row.id===117||resistance(row.id)||tried.includes(row.id)||
     row.id===model.overId||v>=row.max)continue;
  for(const rune of sizedRunes(row,v,stock,r=>v+r.gain<=row.max&&r.gain*row.weight<=pool)){
   const cost=rune.gain*row.weight;
   const option={...rune,cost,polishId:row.id};
   const quality=planner.quality(option,current,pool);
   if(quality<0.8)continue;
   const score=quality*(rune.gain/(row.max-v)+rune.gain/row.max)/(1+cost/10);
   choices.push({...option,score});
  }
 }
 return choices.sort((a,b)=>b.score-a.score)[0]||planned;
}

export function choose(rows,current,pool,stock,flexLife=false,goalId=128,extraLeft=6,planner){
 const goal=objective(goalId);
 if(current[goalId]>0)return null;
 if(rows.some(row=>row.id===goalId))throw Error('El objetivo es natural.');
 const weight=projected(rows,current,goalId);
 const {repair,relaxed}=repairs(rows,current,pool,stock,flexLife,weight,planner);
 if(repair)return repair;

 if(!stock.has(goal.gid))throw Error('Sin runas '+goal.rune+'.');
 if(weight>101){
  // Improve native lines only. A fusion may consume excess agility but cannot force it.
  const agility=rows.find(row=>row.id===119);
  if(agility && current[119]>agility.max && extraLeft>0){
   const extra=improvement(rows,current,stock,weight);
   if(extra)return extra;
  }
  throw Error('Peso con '+goal.name+' '+weight+' / 101. No se gastó la runa de exo. Revisa el exceso.');
 }
 return {gid:goal.gid,name:goal.rune+(relaxed?' · vitalidad flexible':''),cost:goal.cost,exo:true};
}

const slot=(w,type)=>w?._getSlotByType?.(type)?.itemInstance;
const same=(a,b)=>[...stats.keys()].every(id=>(a[id]||0)===(b[id]||0));
export default class Magus {
 constructor(win,report){
  this.win=win;
  this.report=report;
  this.events=[];
  this.pool=null;
  this.memories=new Map();
  const gui=win.gui;
  const listen=(name,handler)=>{gui.on(name,handler);this.events.push([name,handler]);};
  for(const name of ['FMExchangeObjectAddedMessage','ExchangeObjectModifiedMessage','ExchangeObjectAddedMessage']){
   listen(name,e=>{
    if(e.object?.objectUID!=null && e.residualMagic>=0 && e.object.effects?.length){
     this.pool={uid:e.object.objectUID,value:e.residualMagic/100};
    }
   });
  }
  listen('ExchangeCraftResultMagicWithObjectDescMessage',e=>this.result(e));
  listen('ExchangeCraftResultMessage',()=>{if(this.running)this.stop('Fusión sin resultado verificable.');});
  listen('ExchangeLeaveMessage',()=>{this.pool=null;if(this.running)this.stop('Taller cerrado.');});
 }
 dispose(){
  this.running=false;clearTimeout(this.timer);
  for(const [name,fn] of this.events)this.win.gui.removeListener(name,fn);
 }
 workshop(){
  const w=Array.from(this.win.gui.windowsContainer?._childrenList||[]).find(x=>x.openState&&typeof x.onMergeBtnTap==='function'&&x.jobsData?.craftSide==='SOLO');
  if(!w?.skillData?.isForgemagus||w.isInAutoCraft||!w.jobsData.isMagicCraft)throw Error('Abre el taller de forjamagia individual sin fusión automática.');
  if(slot(w,'signatureRune'))throw Error('Retira la runa de firma.');
  if(this.win.Dofucks?.Farmer?.routeRunning)throw Error('Detén la ruta antes de maguear.');
  return w;
 }
 read(goalId=128){
  const model=inspect(slot(this.workshop(),'item'),goalId);
  return {...model,pool:this.pool?.uid===model.uid?this.pool.value:null};
 }
 pause(){
  if(!this.running)return;
  if(this.phase==='fusion'){
   this.pausing=true;
   this.update('Deteniendo · esperando la fusión enviada…');
  }else this.stop('En pausa. Puedes comprar runas y continuar con este objeto.');
 }
 start(model,maxExo,progress={}){
  if(this.running)return;
  if(!Number.isSafeInteger(maxExo)||maxExo<1)throw Error('Introduce un límite de intentos entero y positivo.');
  const live=this.read(model.goalId);
  if(live.uid!==model.uid||live.gid!==model.gid||!same(live.current,model.current))throw Error('El objeto cambió. Vuelve a leerlo.');
  const over=live.goalId===null;
  const combined=!over&&model.combined===true;
  if(combined){
   overGoal({...model,rows:live.rows});
   if(!Number.isSafeInteger(model.maxOver)||model.maxOver<1)throw Error('Revisa el límite de runas de over.');
  }
  const goal=over?overGoal({...model,rows:live.rows}):objective(live.goalId);
  if(over&&live.current[goal.id]>=goal.total)throw Error('Objetivo ya alcanzado.');
  const {tries=0,used=0,overUsed=0,extraLeft=6}=progress;
  if(tries>=maxExo && (combined||over))throw Error('Límite alcanzado. Aumenta el máximo o reinicia los contadores.');
  Object.assign(this,{polished:progress.polished||[],polishBlocked:!!progress.polishBlocked,model,maxExo,goal,over,combined,overUsed,extraLeft,used,tries,pausing:false,running:true,phase:'plan',expected:live.current,well:live.pool});
  this.planner=new FusionPlanner(this.win,model,stats,live.current,live.pool);
  if(!this.planner.storage&&this.memories.has(model.gid))this.planner.history=this.memories.get(model.gid);
  this.memories.set(model.gid,this.planner.history);
  this.next=null;
  this.update('Analizando equipo…');this.queue();
 }
 update(status){
  this.report({running:this.running,polished:this.polished,polishBlocked:this.polishBlocked,status,strategy:this.planner?.strategy,learned:this.planner?.history.total,persistent:!!this.planner?.storage,
   preview:this.running&&['runa','fusion'].includes(this.phase)?this.next?.preview:null,extraLeft:this.extraLeft,overUsed:this.overUsed,used:this.used,tries:this.tries,current:this.expected,pool:this.well});
 }
 stop(reason){
  this.running=false;clearTimeout(this.timer);this.update(reason);
 }
 queue(delay=350){
  clearTimeout(this.timer);
  if(this.running)this.timer=setTimeout(()=>this.tick(),delay);
 }
 result(e){
  if(!this.running)return;
  try{
   const o=e.objectInfo;
   if(this.phase!=='fusion'||![1,2,3].includes(e.craftResult)||o?.objectGID!==this.model.gid||
    (o.objectUID!=null&&o.objectUID!==this.model.uid))throw Error('Resultado inesperado. Revisa el taller.');
   const before=this.expected, priorPool=this.well;
   this.expected=values(o);
   this.used++;if(this.next.exo||this.over&&this.next.over)this.tries++;
   if(this.next.over)this.overUsed++;
   if(this.next.extra)this.extraLeft--;
   if(this.next.exo){this.polished=[];this.polishBlocked=false;}
   if(this.next.polishId){
    const id=this.next.polishId;
    const setback=(this.expected[id]||0)<=(before[id]||0)||
     Object.keys(before).some(k=>(this.expected[k]||0)<before[k]);
    this.polished=[...this.polished,id];
    this.polishBlocked=setback;
   }
   this.well=Number.isFinite(e.residualMagic)&&e.residualMagic>=0?e.residualMagic/100:null;
   this.pool={uid:this.model.uid,value:this.well};
   this.planner.learn(this.next,before,this.expected,priorPool,this.well,e.craftResult);
   if(this.over && this.expected[this.goal.id]>=this.goal.total){
    const low=this.model.rows.filter(r=>r.id!==this.goal.id&&(this.expected[r.id]||0)<Number(r.target));
    return this.stop('Over conseguido · '+this.expected[this.goal.id]+' de '+this.goal.name+
     (low.length?'. Bajo el mínimo en '+low.map(r=>r.name).join(', '):'.'));
   }
   if(!this.over && this.expected[this.goal.id]>0 && missingRange(this.model.rows,this.expected))
    return this.stop('Exo '+this.goal.name+' conseguido, pero cayó el alcance. Se detuvieron las fusiones para proteger el exo.');
   if(this.combined && this.expected[this.goal.id]>0){
    const line=overGoal(this.model),value=this.expected[line.id]||0;
    const low=this.model.rows.filter(r=>r.id!==line.id&&(this.expected[r.id]||0)<Number(r.target));
    return this.stop('Exo '+this.goal.name+' conseguido · '+line.name+' '+value+' / '+line.total+
     (value<line.total?' · Se perdió el over. No se harán más fusiones.':' · Meta de over alcanzada.')+
     (low.length?' Bajo el mínimo en '+low.map(r=>r.name).join(', '):''));
   }
   if(!this.over && this.expected[this.goal.id]>0)return this.stop('¡Exo '+this.goal.name+' conseguido! Fusión detenida.');
   if(this.combined&&this.tries>=this.maxExo)return this.stop('Límite de exos alcanzado. Revisa el equipo.');
   if(this.over && this.tries>=this.maxExo)return this.stop('Límite de intentos de over alcanzado.');
   if(this.pausing)return this.stop('En pausa. Última fusión contabilizada.');
   if(this.well==null)return this.stop('Pozo sin confirmar. Revisa el equipo.');
   this.phase='sync';this.deadline=Date.now()+9000;
   this.update('Resultado recibido · comprobando equipo…');this.queue(700);
  }catch(err){this.stop(err.message);}
 }
 tick(){
  if(!this.running)return;
  try{
   const w=this.workshop(),item=slot(w,'item'),rune=slot(w,'rune'),jobs=w.jobsData;
   if(item?.objectUID!==this.model.uid||item.objectGID!==this.model.gid)throw Error('Se retiró o cambió el equipo.');
   if(this.phase!=='plan'&&Date.now()>this.deadline)throw Error('Sin confirmación de '+this.phase+'. No se repetirá la acción.');
   if(this.phase==='fusion')return this.queue();
   const current=values(item);
   if(current[this.goal.id]>=(this.over?this.goal.total:1)){this.expected=current;return this.stop(this.goal.name+' detectado. Fusión detenida.');}
   if(this.phase==='sync'){
    if(!same(current,this.expected)||rune||jobs._onCraftTable?.[this.runeUID])return this.queue();
    this.phase='plan';
   }
   if(!same(current,this.expected))throw Error('Cambio externo del equipo. Vuelve a leerlo.');
   if(this.phase==='plan'){
    if(rune)throw Error('Deja vacía la casilla de runa.');
    const stock=new Map();
    for(const obj of Object.values(this.win.gui.playerData.inventory.objects||{})){
     if(obj.quantity>0&&obj.objectUID&&obj.item&&w._getItemSlotType(obj.item)==='rune')stock.set(obj.objectGID,obj);
    }
    if(!this.over && this.tries>=this.maxExo && this.model.rows.every(r=>(current[r.id]||0)>=Number(r.target)))return this.stop('Límite de exos alcanzado. Mínimos recuperados.');
    if(this.combined){
     if(this.overUsed>=this.model.maxOver&&(current[this.model.overId]||0)<Number(this.model.total))
      return this.stop('Límite de runas de over alcanzado. No se lanzó el exo.');
     this.next=chooseCombined(this.model,current,this.well,stock,this.extraLeft,this.planner);
    }else this.next=this.over?chooseOver(this.model,current,this.well,stock,0,this.planner):choose(this.model.rows,current,this.well,stock,!this.model.smart && this.model.flexLife && this.tries<this.maxExo,this.goal.id,this.extraLeft,this.planner);
    if(!this.over&&!this.polishBlocked&&this.tries<this.maxExo)
     this.next=polish(this.model,current,this.well,stock,this.next,this.polished,this.planner);
    if((this.next.exo||this.next.over)&&missingRange(this.model.rows,current))
     return this.stop('Falta confirmar el alcance natural del equipo.');
    if(this.next.exo && this.goal.id===128 && this.model.gid===12113 && !(current[125]>=240))
     return this.stop('PM bloqueado. La alianza necesita al menos 240 de vitalidad.');
    if(this.next.exo && this.tries>=this.maxExo)return this.stop('Límite de exos alcanzado.');
    const obj=stock.get(this.next.gid);
    this.runeUID=obj.objectUID;
    this.phase='runa';this.deadline=Date.now()+9000;
    this.update((this.next.polishId?'Mejora con pozo · ':this.next.fromPool?'Sin alcance · usando pozo en ':this.next.extra?'Reduciendo exceso · ':'Colocando ')+this.next.name+' · peso '+this.next.cost);
    jobs.moveItemToCraft(jobs.getCorrectCraftingInventory(),obj,1);
    return this.queue();
   }
   if(!rune)return this.queue();
   if(rune.objectGID!==this.next.gid||rune.quantity!==1||jobs._onCraftTable?.[rune.objectUID]?.quantity!==1)throw Error('No se confirmó una única runa correcta.');
   this.runeUID=rune.objectUID;
   this.phase='fusion';this.deadline=Date.now()+12000;
   this.update('Fusionando '+this.next.name+'…');
   w.onMergeBtnTap();this.queue();
  }catch(err){this.stop(err.message);}
 }
}



