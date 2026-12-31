import React from 'react';

import Module from '../../Module';
import Checkbox from 'material-ui/Checkbox';
import {ListItem} from 'material-ui/List';

var random = require("random-js")();

class CloseFightEndWindow extends Module {
  constructor(props) {
    super(props);
    this.tag = "fighter_close_results";
    this.state._[this.tag] = false;
  }

  ready() {
    this.fighter = this.props.win.Dofucks.Fighter;
    this.handler = this.GameFightEndMessage.bind(this);
    this.events = this.props.win.dofus.connectionManager;
    this.events.on('GameFightEndMessage', this.handler);
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    this.fighter?.cancelOption(this.tag);
    this.events?.removeListener?.('GameFightEndMessage', this.handler);
  }

  onActivate() {
    console.debug("[AUTO-CLOSE-RESULTS] activated");
    this.setValue(true);
  }

  onDeactivate() {
    this.fighter?.cancelOption(this.tag);
    console.debug("[AUTO-CLOSE-RESULTS] deactivated");
    this.setValue(false);
  }

  GameFightEndMessage(e) {
    if (!this.state._[this.tag]) {
      return;
    }
		this.fighter.scheduleOption(this.tag, () => {
      this.props.win.Dofucks.Utils.closeWindow("FightEndWindow");
		}, random.integer(500, 2000));
	}

  onLoaded(data) {
    this.fighter?.cancelOption(this.tag);
    return data === true;
  }

  onCheck(e, isChecked) {
    if (isChecked) {
      this.onActivate();
    } else {
      this.onDeactivate();
    }
  }

  render() {
    return (
      <ListItem
        primaryText="Cerrar resultados del combate"
        rightToggle={<Checkbox onCheck={this.onCheck.bind(this)} checked={this.state._[this.tag]}/>}
      />
    );
  }
}

export default CloseFightEndWindow;
