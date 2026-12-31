import React from 'react';

import Module from '../../Module';
import Toggle from 'material-ui/Toggle';
import {ListItem} from 'material-ui/List';

class AutoLock extends Module {
  constructor(props) {
    super(props),
    this.tag = "fighter_autolock";
    this.state._[this.tag] = false;
  }

  ready() {
    this.fighter = this.props.win.Dofucks.Fighter;
    this.handler = this.GameFightPlacementPossiblePositionsMessage.bind(this);
    this.events = this.props.win.dofus.connectionManager;
    this.events.on('GameFightPlacementPossiblePositionsMessage', this.handler);
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    this.fighter?.cancelOption(this.tag);
    this.events?.removeListener?.('GameFightPlacementPossiblePositionsMessage', this.handler);
  }

  onActivate() {
    console.debug("[AUTO-LOCK] activated");
    this.setValue(true);
  }

  onDeactivate() {
    this.fighter?.cancelOption(this.tag);
    console.debug("[AUTO-LOCK] deactivated");
    this.setValue(false);
  }

  GameFightPlacementPossiblePositionsMessage(e) {
    if (!this.fighter?.enabled) return;
    var activated = this.state._[this.tag];
    if (  activated && !this.props.win.gui.mainControls.fightLocked
      || !activated && this.props.win.gui.mainControls.fightLocked) {
			this.props.win.gui.mainControls.fightLocked = !this.props.win.gui.mainControls.fightLocked;
			this.props.win.dofus.connectionManager.sendMessage("GameFightOptionToggleMessage", {option: 2});
		}
	}

  onLoaded(data) {
    this.fighter?.cancelOption(this.tag);
    return data === true;
  }

  onToggle(e, isChecked) {
    if (isChecked) {
      this.onActivate();
    } else {
      this.onDeactivate();
    }
  }

  render() {
    return (
      <ListItem
        primaryText="Cerrar el acceso al combate"
        rightToggle={<Toggle onToggle={this.onToggle.bind(this)} toggled={this.state._[this.tag]}/>}
      />
    );
  }
}

export default AutoLock;
