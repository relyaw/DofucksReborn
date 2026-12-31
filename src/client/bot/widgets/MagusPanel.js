import React from 'react';
import Widget from './Widget';
import Module from '../Module';
import Magus, {exos,projected,overOptions,combinedWeight} from '../util/Magus';

const field={width:76,background:'#101a27',color:'white',border:'1px solid #385268',borderRadius:6,padding:6};
const button={border:0,padding:'10px 12px',borderRadius:7,background:'#52d4bc',color:'#0b242c',fontWeight:600,cursor:'pointer'};
function selectOver(model,row){
 if(!row)throw Error('Este equipo no tiene líneas compatibles con over.');
 return {...model,overId:row.id,total:String(Math.min(row.limit,Math.max(row.max,model.current[row.id]||0)+row.runes[0].gain))};
}
const fresh={polishBlocked:false,polished:[],overUsed:0,tries:0,used:0,extraLeft:6};
const sessionKey=(model,mode)=>[model.uid,model.gid,mode,model.goalId].join('/');
export default class MagusPanel extends Module {
 constructor(props){
  super(props);
  this.tag='magus';
  this.sessions=new Map();
  this.state={...this.state,mode:0,goalId:128,maxOver:'6',overUsed:0,maxExo:'1',status:'Coloca solo el equipo en el taller individual y pulsa Leer objeto.'};
 }
 ready(){
  this.engine=new Magus(this.props.win,data=>this.setState(data));
 }
 componentDidUpdate(){
  const {model,mode,maxExo,maxOver,tries,used,extraLeft,overUsed,polished,polishBlocked}=this.state;
  if(!model)return;
  this.sessions.set(sessionKey(model,mode),{model,maxExo,maxOver,tries,used,extraLeft,overUsed,polished,polishBlocked});
 }
 onLoad(){
  this.sessions.clear();
  if(this.engine?.running)this.engine.stop('Cambio de personaje.');
  this.setState({...fresh,maxExo:'1',maxOver:'6',model:null,running:false,status:'Coloca solo el equipo en el taller individual y pulsa Leer objeto.'});
 }
 componentWillUnmount(){
  this.engine?.dispose();
  super.componentWillUnmount();
 }
 run(read){
  try{
   if(!this.engine)throw Error('Esperando al personaje.');
   if(read){
    const data=this.engine.read(this.state.mode===1?null:this.state.goalId);
    const previous=this.sessions.get(sessionKey(data,this.state.mode));
    let model=data;
    if(previous){
     const saved=previous.model;
     const rows=data.rows.map(row=>{
      const match=saved.rows.find(r=>r.id===row.id);
      return match&&!row.required?{...row,target:match.target}:row;
     });
     model={...data,rows,smart:saved.smart,flexLife:saved.flexLife,overId:saved.overId,total:saved.total};
     if(this.state.mode&&!overOptions(rows).some(r=>r.id===model.overId))throw Error('Cambió la línea de over. Revisa el objeto.');
    }else if(this.state.mode)model=selectOver(data,overOptions(data.rows)[0]);
    this.setState({...(previous||{...fresh,maxExo:'1',maxOver:'6'}),model,current:data.current,pool:data.pool,learned:null,preview:null,
     status:previous?'Progreso recuperado. Revisa el equipo y pulsa Continuar.':'Revisa los mínimos. El valor 0 permite perder esa línea.'});
   }else{
    this.engine.start({...this.state.model,combined:this.state.mode===2,maxOver:Number(this.state.maxOver),current:this.state.current},Number(this.state.maxExo),this.state);
   }
  }catch(e){this.setState({status:e.message});}
 }
 render(){
  const {model,current,pool,used,tries,status,running}=this.state;
  const combined=this.state.mode===2,over=this.state.mode!==0;
  const exo=exos.find(g=>g.id===this.state.goalId);
  const options=over&&model?overOptions(model.rows):[];
  const goal=over?options.find(r=>r.id===model.overId):exo;
  const total=Number(model?.total);
  const invalid=over&&model&&(!Number.isInteger(total)||total<=goal.max||total>goal.limit);
  const weight=model&&!invalid&&(combined?combinedWeight(model,current):projected(model.rows,current,goal.id,over?total:undefined));
  const impossible=combined&&model&&!invalid&&exo.cost+(total-goal.max)*goal.weight>101+1e-8;
  return <Widget title="Forjamagia · Exo y Over">
   <div style={{padding:'12px 16px',display:'grid',gap:12,color:'#d6e3ef'}}>
    <div style={{display:'flex',gap:6}}>
     {[0,1,2].map(mode=><button key={String(mode)} disabled={running} aria-pressed={mode===this.state.mode}
      style={{...button,flex:1,background:mode===this.state.mode?'#52d4bc':'#283e52',color:mode===this.state.mode?'#0b242c':'white'}}
      onClick={()=>{if(mode!==this.state.mode)this.setState({mode,model:null,maxExo:'1',status:'Pulsa Leer objeto para revisar las características.'});}}>
      {['Exo','Over','Over + Exo'][mode]}</button>)}
    </div>
    {(!over||combined)&&<label style={{display:'grid',gap:6}}>Objetivo del exo
     <select style={{...field,width:'100%'}} value={exo.id} disabled={running}
      onChange={e=>this.setState({goalId:Number(e.target.value),model:null,status:'Vuelve a leer el objeto para comprobar este exo.'})}>
      {exos.map(g=><option key={g.id} value={g.id}>{g.name} · {g.rune} · peso {g.cost}</option>)}
     </select>
    </label>}
    <button style={button} disabled={running} onClick={()=>this.run(true)}>Leer objeto</button>
    {model&&<div style={{display:'grid',gap:12}}>
     <strong>{model.name} · Pozo {pool??'sin confirmar'}</strong>
     {over&&<div style={{display:'grid',gap:8}}>
      <label>Característica para over
       <select style={{...field,width:'100%'}} disabled={running} value={goal.id}
        onChange={e=>this.setState({model:selectOver({...model,current},options.find(r=>r.id===Number(e.target.value)))})}>
        {options.map(r=><option key={r.id} value={r.id}>{r.name} · máx. natural {r.max}</option>)}
       </select>
      </label>
      <label>Valor final mínimo ({goal.max+1}–{goal.limit}){' '}
       <input style={field} type="number" min={goal.max+1} max={goal.limit} value={model.total} disabled={running}
        onChange={e=>this.setState({model:{...model,total:e.target.value}})}/>
      </label>
      <small>La última runa puede superar la meta. Las fusiones pueden reducir otros overs o exos.</small>
     </div>}
     {invalid?<span>Revisa el valor final.</span>:<span style={{color:weight>101?'#ffc96c':'#56dac5'}}>Peso estimado con {goal.name}{combined?' + '+exo.name:''} · {weight} / 101</span>}
     {combined&&<small>Primero se recuperan los mínimos y se prepara el over. Al entrar el exo se detienen todas las fusiones, aunque baje el over.</small>}
     {combined&&weight>101&&!impossible&&<small>Hay exceso de peso. Se permiten hasta 6 mejoras adicionales para intentar bajar la agilidad sobrante.</small>}
     {over&&(!combined||impossible)&&weight>101&&<small>Reduce el objetivo para respetar el peso combinado.</small>}
     {model.unknown.length>0&&<span style={{color:'#ffcd77'}}>Efectos sin reparación automática ({model.unknown.join(', ')}). Podrían perderse.</span>}
     <div style={{display:'grid',gridTemplateColumns:'1fr auto auto',gap:8,alignItems:'center'}}>
      <b>Característica</b><b>Actual / máx.</b><b>Mínimo</b>
      {model.rows.map(row=><div key={row.id} style={{display:'contents'}}>
       <span>{row.name}</span><span style={{color:(current[row.id]||0)<row.target?'#ffc96c':'#56dac5'}}>{current[row.id]||0} / {row.max}</span>
       {over&&row.id===goal.id?<strong>Meta {model.total}</strong>:<input type="number" aria-label={'Mínimo de '+row.name} style={field} min={row.floor||0} max={row.max} value={row.target} disabled={running||!!row.required}
        onChange={e=>{const target=e.target.value;this.setState({model:{...model,rows:model.rows.map(r=>r.id===row.id?{...r,target}:r)}});}}/>}
      </div>)}
     </div>
     {(!over||combined)&&<label><input type="checkbox" checked={!!model.smart} disabled={running}
      onChange={e=>this.setState({model:{...model,smart:e.target.checked}})}/> Modo inteligente</label>}
     {model.smart&&<small>Con los mínimos listos, usa el pozo para mejorar hasta 3 características por intento de exo. Si una mejora falla o baja otra característica, vuelve al plan normal.</small>}
     {!over&&!model.smart&&model.rows.filter(r=>r.id===125&&!r.floor&&r.max>20&&Number(r.target)===r.max-10).map(r=>
      <label key="flexLife"><input type="checkbox" checked={model.flexLife} disabled={running}
       onChange={e=>this.setState({model:{...model,flexLife:e.target.checked}})}/>
       Permitir desde {r.max-20} de vitalidad si falta una runa adecuada y las demás líneas están listas.
      </label>)}
     {(combined?['maxOver','maxExo']:['maxExo']).map(k=><label key={k} style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
      {k==='maxOver'?'Runas para el over':over&&!combined?'Intentos de over':'Máximo de '+exo.rune}
      <input style={field} type="number" min="1" disabled={running} value={this.state[k]} onChange={e=>this.setState({[k]:e.target.value})}/>
     </label>)}
     <span>{combined?'Over '+this.state.overUsed+' · '+exo.name:'Intentos de '+goal.name} {tries} · Runas totales {used}</span>
     {this.state.preview?.length>1&&<span style={{color:'#56dac5'}}>Plan estimado · {this.state.preview.join(' → ')}</span>}
     {running&&this.state.strategy&&<small>Estrategia · {this.state.strategy}</small>}
     {this.state.learned!=null&&<small>Fusiones registradas para este tipo de equipo · {this.state.learned}{this.state.persistent?'':' (solo en memoria)'}</small>}
     <small>Consume runas del inventario. Al detenerse, el objeto puede quedar por debajo de los mínimos.</small>
     {running?<button style={{...button,background:'#fa8088'}} onClick={()=>this.engine.pause()}>Detener</button>:
      <button style={button} disabled={combined?invalid||impossible||!!current[exo.id]:over?invalid||weight>101||current[goal.id]>=total:!!current[goal.id]} onClick={()=>this.run(false)}>{used?'Continuar':'Iniciar'} {combined?goal.name+' + '+exo.name:(over?'over de ':'exo de ')+goal.name}</button>}
     {!running&&used>0&&<button style={{...button,background:'#283e52',color:'white'}} onClick={()=>this.setState({...fresh,status:'Contadores reiniciados. Se mantienen los mínimos.'})}>Reiniciar contadores</button>}
    </div>}
    <span role="status">{status}</span>
   </div>
  </Widget>;
 }
}

