import React from 'react';

import Widget from './Widget';
import Module from '../Module';

import {List} from 'material-ui/List';
import Subheader from 'material-ui/Subheader';
import FightMode from '../modules/fighter/FightMode';
import AutoJoin from '../modules/fighter/AutoJoin';
import AutoLock from '../modules/fighter/AutoLock';
import AutoSkipTurn from '../modules/fighter/AutoSkipTurn';
import CloseFightEndWindow from '../modules/fighter/CloseFightEndWindow';
import CloseLevelUpWindow from '../modules/fighter/CloseLevelUpWindow';
import Timers from '../modules/fighter/Timers';
import Priorities from '../modules/fighter/Priorities';
import SpellList, {HeroSpells} from '../modules/fighter/SpellList';

class InitialPosition extends Module {
  constructor(props) {
    super(props);
    this.tag = "fighter_initial_position";
    this.state._[this.tag] = "medium";
  }

  onLoaded(value) {
    const position = value === "close" ? "close" : "medium";
    const engine = this.props.win?.Dofucks?.Fighter;
    if (engine) engine.initialPosition = position;
    return position;
  }

  render() {
    const selected = this.state._[this.tag];
    return (
      <div className="initial-position">
        <span>Posición inicial</span>
        <div role="group" aria-label="Posición inicial">
          {[["close","Cerca",2],["medium","Intermedia",5]].map(([value,label,distance]) =>
            <button type="button" key={value} aria-pressed={selected === value}
              title={`A unas ${distance} casillas del enemigo más cercano`}
              onClick={()=>this.setValue(this.onLoaded(value))}>{label}</button>
          )}
        </div>
      </div>
    );
  }
}

class Fighter extends Module {
  constructor(props) {
    super(props);
    this.tag = "fighter";
    this.state.history = [];
    this.state._[this.tag] = false;
  }

  ready() {
    this.engine = this.props.win.Dofucks.Fighter;
    this.engine.onHistory = history => this.setState({history});
  }

  componentWillUnmount() {
    if (this.engine) this.engine.onHistory = null;
    super.componentWillUnmount();
    const engine = this.props.win?.Dofucks?.Fighter;
    if (engine) engine.enabled = false;
  }

  onEnable() {
    if (!this.props.win?.Dofucks?.Fighter) return;
    console.debug("[FIGHTER] started");
    this.props.win.Dofucks.Fighter.enabled = true;
    this.setValue(true);
  }

  onDisable() {
    console.debug("[FIGHTER] stopped");
    this.props.win.Dofucks.Fighter.enabled = false;
    this.setValue(false);
  }

  onLoaded(data) {
    const engine = this.props.win.Dofucks.Fighter;
    engine.cancelPending();
    engine.history = [];
    this.setState({history:[]});
    engine.enabled = data === true;
    return engine.configured;
  }

  render() {
    return (
      <Widget title="Combate"
        activable={true}
        enabled={this.state._[this.tag]}
        onEnable={this.onEnable.bind(this)}
        onDisable={this.onDisable.bind(this)}
      >
        <details style={{padding:"10px 16px",borderBottom:"1px solid #304257"}}>
          <summary style={{cursor:"pointer",color:"#77e6d0",fontWeight:600}}>Decisiones del combate</summary>
          <div style={{maxHeight:180,overflowY:"auto",overflowWrap:"anywhere",fontSize:13}}>
            {!this.state.history.length && <p>Las decisiones aparecerán durante la pelea.</p>}
            {this.state.history.map((entry,i)=><div key={i} style={{padding:"6px 0",color:i?"#b6c7da":"#f0f7ff"}}>{entry}</div>)}
          </div>
        </details>
        <List>
          <FightMode win={this.props.win}/>
          <InitialPosition win={this.props.win}/>
          <AutoJoin win={this.props.win}/>
          <AutoLock win={this.props.win}/>
          <AutoSkipTurn win={this.props.win}/>
          <CloseFightEndWindow win={this.props.win}/>
          <CloseLevelUpWindow win={this.props.win}/>
        </List>
        <div className="combat-actions"><Timers win={this.props.win}/>
        <Priorities win={this.props.win}/></div>
        <Subheader>Hechizos del personaje principal</Subheader>
        <SpellList win={this.props.win}/>
        <HeroSpells win={this.props.win}/>
      </Widget>
    )
  }
}

export default Fighter;
