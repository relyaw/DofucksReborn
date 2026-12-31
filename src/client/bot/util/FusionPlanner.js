// Plans are previews. Only a confirmed workshop result changes real progress.
const round=n=>Math.round(n*100)/100;
const kind=r=>r.exo?'exo':r.over?'over':r.extra?'extra':'repair';
const covered=(pool,cost)=>Number.isFinite(pool)&&pool>=cost;

export const resistance=id=>(id>=210&&id<=214)||(id>=240&&id<=244)||id===416||id===420;

export default class FusionPlanner {
 constructor(win,model,stats,current,pool){
  this.model=model;
  this.stats=stats;
  this.runes=new Map();
  for(const row of stats.values())for(const rune of row.runes)
   this.runes.set(rune.gid,{...rune,id:row.id,weight:row.weight});
  this.key='dfks_fm_v1_'+model.gid;
  this.history={total:0,byRune:{},recent:[]};
  try{
   this.storage=win.localStorage;
   const data=JSON.parse(this.storage?.getItem(this.key)||'null');
   if(data&&Number.isSafeInteger(data.total)&&data.total>=0&&Array.isArray(data.recent)&&
     data.byRune&&typeof data.byRune==='object'&&!Array.isArray(data.byRune))this.history=data;
  }catch(_){this.storage=null;}
  this.reset(current,pool);
 }
 gap(current){
  return round(this.model.rows.reduce((sum,r)=>{
   const target=r.id===this.model.overId?Number(this.model.total):Number(r.target);
   return sum+Math.max(0,target-(current[r.id]||0))*r.weight;
  },0));
 }
 signature(current,pool){
  return JSON.stringify([pool,...this.model.rows.map(r=>current[r.id]||0)]);
 }
 reset(current,pool){
  this.best=this.gap(current);
  this.dry=0;
  this.recent=[];
  this.repeats=1;
  this.visits=new Map([[this.signature(current,pool),1]]);
  this.attempts=new Map();
 }
 get adapting(){return this.dry>=6||this.repeats>=3||this.churn();}
 get strategy(){
  if(this.dry>=16||this.repeats>=5)return 'Rotar reparaciones';
  if(this.dry>=11||this.repeats>=4)return 'Reducir pérdidas';
  if(this.adapting)return 'Cambiar de runa';
  return 'Reparación equilibrada';
 }
 churn(){
  return this.recent.some(a=>this.recent.filter(b=>b.id===a.id&&!b.progress).length>=3);
 }
 alternatives(choices){
  if(choices.length<2||!this.adapting)return choices;
  const penalty=a=>{
   const id=this.runes.get(a.gid).id;
   return this.recent.reduce((sum,b)=>sum+(b.progress?0:b.gid===a.gid?3:b.id===id?1:0),0);
  };
  const min=Math.min(...choices.map(penalty));
  return choices.filter(a=>penalty(a)===min);
 }
 bucket(action,current,pool){
  const rune=this.runes.get(action.gid);
  const size=Math.min(3,Math.floor((current[rune.id]||0)/(10*rune.gain)));
  return [kind(action),action.gid,size,covered(pool,action.cost)?1:0].join('/');
 }
 quality(action,current,pool){
  const record=this.history.byRune[this.bucket(action,current,pool)];
  if(!record||!Number.isFinite(record.sum)||!(record.n>0))return 1;
  // Shrink small samples towards neutral. Never use estimates to change a minimum.
  return Math.max(0.35,Math.min(1.3,1+0.7*(record.sum-0.6*record.n)/(record.n+6)));
 }
 learn(action,before,after,pool,nextPool,result){
  const rune=this.runes.get(action.gid);
  if(!rune)return;
  const key=this.bucket(action,before,pool);
  const delta={};
  let damage=0, lostRes=0;
  for(const stat of this.stats.values()){
   const change=(after[stat.id]||0)-(before[stat.id]||0);
   if(change)delta[stat.id]=change;
   if(change<0&&stat.id!==rune.id){
    damage-=change*stat.weight;
    if(resistance(stat.id))lostRes-=change;
   }
  }
  const gain=Math.max(0,Math.min(1,(delta[rune.id]||0)/rune.gain));
  // Penalize loss of expensive lines even when the intended gain succeeded.
  const progress=(this.gap(before)-this.gap(after))/action.cost;
  const reward=gain*0.6+0.4*Math.max(-1,Math.min(1,progress))
   -Math.min(1,damage/action.cost)*0.45-Math.min(2,lostRes)*0.8;
  const old=this.history.byRune[key];
  const prior=old&&Number.isFinite(old.sum)&&old.n>0?old:{sum:0,n:0};
  const n=Math.min(79,prior.n);
  this.history.byRune[key]={n:n+1,sum:round(reward+(n?prior.sum*n/prior.n:0))};
  this.history.total++;
  this.history.recent.push({gid:rune.gid,kind:kind(action),result,pool,nextPool,delta});
  this.history.recent=this.history.recent.slice(-60);
  try{this.storage?.setItem(this.key,JSON.stringify(this.history));}catch(_){this.storage=null;}
  if(action.exo){this.reset(after,nextPool);return;}
  const index=this.signature(before,pool)+'/'+action.gid;
  this.attempts.set(index,(this.attempts.get(index)||0)+1);
  const signature=this.signature(after,nextPool);
  this.visits.set(signature,(this.visits.get(signature)||0)+1);
  this.repeats=this.visits.get(signature);
  this.recent.push({gid:action.gid,id:rune.id,progress:progress>0});
  this.recent=this.recent.slice(-6);
  const gap=this.gap(after);
  if(gap<this.best){this.best=gap;this.dry=0;}
  else this.dry++;
  // A long repair alone never stops the workshop. Rotate the next choice instead.
 }
 // Bounded beam search. Subtract nominal weights for planning, never for the live pool.
 plan(initial,current,pool,stock,options){
  const signature=this.signature(current,pool);
  let beam=[{state:current,pool,path:[],score:0,spent:new Map()}];
  const finished=[];
  for(let depth=0;depth<3&&beam.length;depth++){
   const next=[];
   for(const node of beam){
    let choices=initial;
    if(depth){
     try{choices=options(node.state,node.pool,{has:gid=>stock.has(gid)&&
      (node.spent.get(gid)||0)<(stock.get(gid)?.quantity??stock.get(gid)??1)});}
     catch(_){finished.push(node);continue;}
    }
    if(!choices.length){finished.push(node);continue;}
    const funded=choices.filter(a=>covered(node.pool,a.cost));
    if(depth&&pool>0&&!funded.length){finished.push(node);continue;}
    if(funded.length)choices=funded;
    if(!depth&&choices.length>1){
     const last=this.recent[this.recent.length-1];
     if(last&&(this.dry>=16||this.repeats>=5||(!last.progress&&resistance(last.id)))){
      const other=choices.filter(a=>a.gid!==last.gid);
      if(other.length)choices=other;
     }
    }
    if(!depth&&choices.length>1){
     choices=this.alternatives(choices);
     const least=Math.min(...choices.map(a=>this.attempts.get(signature+'/'+a.gid)||0));
     const fresh=choices.filter(a=>(this.attempts.get(signature+'/'+a.gid)||0)<least+2);
     if(fresh.length)choices=fresh;
    }
    for(const a of choices){
     const r=this.runes.get(a.gid);
     const v=node.state[r.id]||0;
     const needed=a.target??this.model.rows.find(row=>row.id===r.id)?.target;
     const useful=Math.min(a.cost,Math.max(0,Number(needed)-v)*r.weight);
     const safe=covered(node.pool,a.cost);
     const careful=this.dry>=11||this.repeats>=4;
     const quality=this.quality(a,node.state,node.pool);
     const score=useful*Math.pow(quality,careful?2:1)*(safe?1.6:1)
      -(a.cost-useful)*(careful?1:0.32)+(v+r.gain>=needed?1:0)-0.25
      -(careful&&!safe?a.cost*0.45:0);
     const spent=new Map(node.spent);
     spent.set(a.gid,(spent.get(a.gid)||0)+1);
     const step={state:{...node.state,[r.id]:v+r.gain},pool:round(Math.max(0,(node.pool||0)-a.cost)),
      score:node.score+score*Math.pow(safe?0.96:0.55,depth),path:[...node.path,a],spent};
     // With no pool, discount speculative steps and replan as soon as the result arrives.
     if(depth===2||(!safe&&pool>0)||r.id===117)finished.push(step);
     else next.push(step);
    }
   }
   beam=next.sort((a,b)=>b.score-a.score).slice(0,24);
  }
  const best=finished.sort((a,b)=>b.score-a.score)[0];
  return {...best.path[0],preview:best.path.map(a=>a.name)};
 }
}
