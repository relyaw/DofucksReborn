import React from 'react';

import Widget from './Widget';
import Module from '../Module';

import ResourceChoser from '../modules/harvester/ResourceChoser';

class Harvester extends Module {
  constructor(props) {
    super(props);
    this.tag = "harvester";
    this.state._[this.tag] = false;
  }

  ready() {
    this.harvester = this.props.win.Dofucks.Farmer.Harvester;
    this.harvester.onStatus = status => this.setState({status});
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    clearTimeout(this.activation);
    if (this.harvester) {
      this.harvester.onStatus = null;
      this.harvester.disable();
    }
  }

  onEnable() {
    clearTimeout(this.activation);
    if (!this.harvester) return;
    console.debug("[HARVESTER] started");
    this.props.win.Dofucks.Farmer.Harvester.enable();
    this.setValue(true);
  }

  onDisable() {
    clearTimeout(this.activation);
    console.debug("[HARVESTER] stopped");
    this.props.win.Dofucks.Farmer.Harvester.disable();
    this.setValue(false);
  }

  onLoad(profile) {
    clearTimeout(this.activation);
    const service = this.props.win.Dofucks.Farmer.Harvester;
    if (service.enabled) service.disable();
    const enabled = profile?.[this.tag] === true;
    this.setState({...this.getSavableObject(enabled),status:""});
    if (enabled) this.activation = setTimeout(() => this.onEnable(), 3000);
  }

  render() {
    return (
      <Widget title="Recolección"
        activable={true}
        enabled={this.state._[this.tag]}
        onEnable={this.onEnable.bind(this)}
        onDisable={this.onDisable.bind(this)}
      >
        <ResourceChoser win={this.props.win} />
        {this.state.status && <div role="status" style={{padding:10}}>{this.state.status}</div>}
      </Widget>
    )
  }
}

export default Harvester;
