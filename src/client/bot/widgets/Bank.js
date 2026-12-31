import React from 'react';
import Module from '../Module';
import Widget from './Widget';
import Slider from 'material-ui/Slider';
import Bank from '../util/Bank';

export default class BankPanel extends Module {
  constructor(props) {
    super(props);
    this.tag = 'remote_bank';
    this.state._[this.tag] = {enabled:false,percent:90,cap:0};
  }

  ready() {
    const win = this.props.win;
    this.bank = win.Dofucks.Bank = new Bank(win, status => {
      if (!this.disposed) this.setState({status});
    });
    this.update = e => this.setState({weight:e.weight,max:e.weightMax});
    this.connection.on('InventoryWeightMessage',this.update);
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    if (this.update) this.connection.removeListener('InventoryWeightMessage',this.update);
    this.bank?.cancel();
    if (this.bank && this.props.win.Dofucks.Bank === this.bank) delete this.props.win.Dofucks.Bank;
  }

  onLoaded(value) {
    const options = {
      enabled:value.enabled === true,
      percent:Number.isInteger(value.percent) && value.percent > 0 && value.percent <= 100 ? value.percent : 90,
      cap:Number.isSafeInteger(value.cap) && value.cap >= 0 ? value.cap : 0
    };
    this.bank.configure(options);
    const inv = this.props.win.gui.playerData.inventory;
    this.update({weight:inv?.weight,weightMax:inv?.maxWeight});
    return options;
  }

  change(key,value) {
    if (!this.bank || this.characterId == null || this.bank.phase && key !== 'enabled') return;
    const next = {...this.state._[this.tag],[key]:value};
    const interrupted = !!this.bank.phase;
    this.bank.configure(next);
    this.setValue(next);
    const farmer = this.props.win.Dofucks.Farmer;
    if (interrupted) farmer.stopRoute('Banco desactivado. Revisa el inventario antes de continuar.');
    else if (farmer.isActivated()) farmer.schedule(900);
  }

  render() {
    const {enabled,percent,cap} = this.state._[this.tag];
    const {weight,max,status} = this.state;
    return (
      <Widget title="Banco" activable enabled={enabled}
        onEnable={()=>this.change('enabled',true)} onDisable={()=>this.change('enabled',false)}>
        <div>Depositar al {percent}% {max > 0 ? '· '+Math.ceil(max*percent/100)+' pods' : ''}</div>
        <Slider min={1} max={100} step={1} value={percent} disabled={!!this.bank?.phase}
          onChange={(_,v)=>this.change('percent',v)} />
        <div>{max > 0 ? 'Carga actual · '+weight+' / '+max+' pods' : 'Esperando datos de carga…'}</div>
        <label style={{display:'block',marginTop:14}}>Limite de kamas por apertura
          <input type="number" min="0" step="1" value={cap} disabled={!!this.bank?.phase}
            style={{display:'block',marginTop:6,width:'100%',boxSizing:'border-box',padding:10,
              color:'#edf6ff',background:'#101923',border:'1px solid #395065',borderRadius:8}}
            onFocus={e=>e.target.select()} onChange={e=>{
              const n = Number(e.target.value);
              if (Number.isSafeInteger(n) && n >= 0) this.change('cap',n);
            }}/>
        </label>
        <p style={{color:'#b0c2d4'}}></p>
        <div role="status" style={{color:'#55dfc8'}}>{status}</div>
      </Widget>
    );
  }
}
