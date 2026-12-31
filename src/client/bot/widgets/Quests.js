import React from 'react';
import Module from '../Module';
import Widget from './Widget';
import Quests from '../util/Quests';

export default class QuestPanel extends Module {
  constructor(props) {
    super(props);
    this.tag='quest_selection';
    this.state._[this.tag]='';
  }

  ready() {
    const win=this.props.win;
    this.service=win.Dofucks.Farmer.quests=new Quests(win,state=>{
      if (!this.disposed) this.setState(state);
    });
  }

  onLoaded(value) {
    this.service.bind();
    return typeof value==='string' ? value : '';
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    this.service?.dispose();
    const farmer=this.props.win.Dofucks?.Farmer;
    if (farmer && farmer.quests===this.service) delete farmer.quests;
  }

  render() {
    const {data,running,message,working}=this.state;
    const selected=this.state._[this.tag];
    const choice=data?.active.find(q=>q.id===selected)?.id || '';
    const current=data?.active.find(q=>q.id===(working || choice));
    const style={background:'#101b29',color:'#e5f2ff',border:'1px solid #395069',borderRadius:8,padding:10};
    return <Widget title="Misiones">
      <div style={{padding:'4px 10px 14px',overflowWrap:'anywhere'}}>
        {!data ? <div>Esperando el diario del personaje…</div> : <div>
          <p>{data.active.length} activas · {data.done.length} completadas</p>
          <select style={{...style,width:'100%'}} aria-label="Misión para continuar" disabled={running}
            value={choice} onChange={e=>{this.setValue(e.target.value);this.setState({message:''});}}>
            <option value="">Automático · objetivos al alcance</option>
            {data.active.map(q=><option key={q.id} value={q.id}>{q.name}</option>)}
          </select>
          <div style={{maxHeight:260,overflowY:'auto'}}>
          {(current ? [current] : data.active).map(q=><details key={q.id} open={!!current} style={{marginTop:10}}>
            <summary style={{cursor:'pointer',color:'#55dfc8'}}>{q.name}</summary>
            <p>{q.number ? 'Etapa '+q.number+' de '+q.steps : 'Etapa actual'} {q.step}</p>
            {q.objectives.map(o=><p key={o.id} style={{color:o.status===0?'#94aaba':'#eef5fb'}}>
              {o.status===0?'✓ ':'○ '}{o.text} {o.total>1 ? '('+o.count+'/'+o.total+')' : ''} {o.location}
              {this.state.reasons?.[o.key] && <small style={{display:'block',color:'#f7cd82',marginTop:4}}>
                {this.state.reasons[o.key]}
              </small>}
            </p>)}
          </details>)}
          </div>
          <details style={{margin:'14px 0'}}>
            <summary style={{cursor:'pointer'}}>Ver completadas ({data.done.length})</summary>
            <div style={{maxHeight:180,overflowY:'auto'}}>{data.done.map((name,i)=><p key={i}>{name}</p>)}</div>
          </details>
        </div>}
        <button type="button" style={{...style,cursor:'pointer',color:running?'#ff939a':'#55dfc8'}}
          disabled={!running && !data?.active.length} onClick={()=>running ? this.service.stop() : this.service.start(choice)}>
          {running ? 'Pausar misiones' : 'Continuar misiones'}
        </button>
        {message && <p role="status">{message}</p>}
      </div>
    </Widget>;
  }
}
