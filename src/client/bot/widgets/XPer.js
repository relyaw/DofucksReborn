import React from 'react';

import Widget from './Widget';
import Module from '../Module';

import LevelMinMax from '../modules/xper/LevelMinMax';
import MonsterChoser from '../modules/xper/MonsterChoser';

import Archi from '../util/Archi';

class CaptureOption extends Module {
  constructor(props) {
    super(props);
    this.tag = 'capture_archi';
    this.state._[this.tag] = false;
  }

  ready() {
    const win = this.props.win;
    this.service = win.Dofucks.Farmer.archi = new Archi(win, message=>{
      if (!this.disposed) this.setState({message});
    });
  }

  onLoaded(value) {
    this.service.cancel();
    this.service.enabled = value === true;
    this.setState({message:''});
    return this.service.enabled;
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    this.service?.dispose();
    const farmer = this.props.win.Dofucks?.Farmer;
    if (farmer && farmer.archi===this.service) delete farmer.archi;
  }

  render() {
    return <div style={{margin:'12px 0'}}>
      <label style={{display:'flex',alignItems:'center',gap:10}}>
        <input type="checkbox" style={{accentColor:'#55dfc8',width:19,height:19}}
          checked={this.state._[this.tag]} onChange={e=>{
            if (!this.service || this.characterId==null) return;
            const enabled=e.target.checked;
            const {Farmer,Path} = this.props.win.Dofucks;
            if (!enabled && Path?.world && Farmer.routeRunning) Farmer.stopRoute('Búsqueda de archis detenida.');
            else if (!enabled && this.service.phase) this.service.stop('Captura interrumpida.');
            this.service.enabled=enabled;
            if (Farmer.routeRunning && !Path?.action && !Farmer.XPer.pending) Farmer.XPer.filtersChanged();
            this.setValue(enabled);
            this.setState({message:''});
          }}/>
        Capturar archimonstruos en ruta
      </label>
      {this.state.message && <div role="status" style={{marginTop:8,color:'#55dfc8'}}>{this.state.message}</div>}
    </div>;
  }
}

class XPer extends Module {
  constructor(props) {
    super(props);
    this.tag = "xper";
    this.state._[this.tag] = false;
  }

  ready() {
    this.xper = this.props.win.Dofucks.Farmer.XPer;
    this.xper.onStatus = status => this.setState({status});
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    clearTimeout(this.activation);
    if (this.xper) { this.xper.onStatus = null; this.xper.disable(); }
  }

  onEnable() {
    clearTimeout(this.activation);
    if (!this.xper) return;
    console.debug("[XPER] started");
    this.props.win.Dofucks.Farmer.XPer.enable();
    this.setValue(true);
  }

  onDisable() {
    clearTimeout(this.activation);
    console.debug("[XPER] stopped");
    this.props.win.Dofucks.Farmer.XPer.disable();
    this.setValue(false);
  }

  onLoad(profile) {
    clearTimeout(this.activation);
    const service = this.props.win.Dofucks.Farmer.XPer;
    if (service.enabled) service.disable();
    const enabled = profile?.[this.tag] === true;
    this.setState({...this.getSavableObject(enabled),status:""});
    if (enabled) this.activation = setTimeout(() => this.onEnable(), 3000);
  }

  render() {
    return (
      <Widget title="Filtro de monstruos"
        activable={true}
        enabled={this.state._[this.tag]}
        onEnable={this.onEnable.bind(this)}
        onDisable={this.onDisable.bind(this)}
      >
        <CaptureOption win={this.props.win} />
        <LevelMinMax win={this.props.win} />
        {this.state.status && <div role="status" style={{padding:10}}>{this.state.status}</div>}
        <MonsterChoser win={this.props.win} />
      </Widget>
    )
  }
}

export default XPer;
