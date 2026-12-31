import React from 'react';

import Module from '../../Module';
import Checkbox from 'material-ui/Checkbox';
import {ListItem} from 'material-ui/List';

var random = require("random-js")();

class CloseLevelUpWindow extends Module {
  constructor(props) {
    super(props);
    this.tag = "fighter_close_lvlup";
    this.state._[this.tag] = false;
  }

  ready() {
    this.fighter = this.props.win.Dofucks.Fighter;
    this.handler = this.CharacterLevelUpMessage.bind(this);
    this.events = this.props.win.dofus.connectionManager;
    this.events.on('CharacterLevelUpMessage', this.handler);
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    this.fighter?.cancelOption(this.tag);
    this.events?.removeListener?.('CharacterLevelUpMessage', this.handler);
  }

  onActivate() {
    console.debug("[AUTO-CLOSE-LVLUP] activated");
    this.setValue(true);
  }

  onDeactivate() {
    this.fighter?.cancelOption(this.tag);
    console.debug("[AUTO-CLOSE-LVLUP] deactivated");
    this.setValue(false);
  }

  CharacterLevelUpMessage(e) {
    if (!this.state._[this.tag]) {
      return;
    }
		this.fighter.scheduleOption(this.tag, () => {
      this.props.win.Dofucks.Utils.closeWindow("LevelUpWindow");
		}, random.integer(2000, 4000));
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
        primaryText="Cerrar aviso de subida de nivel"
        rightToggle={<Checkbox onCheck={this.onCheck.bind(this)} checked={this.state._[this.tag]}/>}
      />
    );
  }
}

export default CloseLevelUpWindow;
