import React from 'react';

import Module from '../../Module';
import Toggle from 'material-ui/Toggle';
import {ListItem} from 'material-ui/List';

var random = require("random-js")();

class AutoJoin extends Module {
  constructor(props) {
    super(props);
    this.tag = "fighter_autojoin";
    this.state._[this.tag] = false;
  }

  ready() {
    this.fighter = this.props.win.Dofucks.Fighter;
    this.handler = this.PartyMemberInFightMessage.bind(this);
    this.events = this.props.win.dofus.connectionManager;
    this.events.on('PartyMemberInFightMessage', this.handler);
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    this.fighter?.cancelOption(this.tag);
    this.events?.removeListener?.('PartyMemberInFightMessage', this.handler);
  }

  onActivate() {
    console.debug("[AUTO-JOIN] activated");
    this.setValue(true);
  }

  onDeactivate() {
    this.fighter?.cancelOption(this.tag);
    console.debug("[AUTO-JOIN] deactivated");
    this.setValue(false);
  }

  PartyMemberInFightMessage(e) {
    if (!this.state._[this.tag]) {
      return;
    }
		this.fighter.scheduleOption(this.tag, () => {
			if (this.props.win.isoEngine.mapRenderer.mapId == e.fightMap.mapId) {
				this.props.win.dofus.sendMessage("GameFightJoinRequestMessage", {
					fighterId: e.memberId,
					fightId: e.fightId
				});
			}
		}, random.integer(200, 400));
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
        primaryText="Unirse a combates del grupo"
        rightToggle={<Toggle onToggle={this.onToggle.bind(this)} toggled={this.state._[this.tag]}/>}
      />
    );
  }
}

export default AutoJoin;
