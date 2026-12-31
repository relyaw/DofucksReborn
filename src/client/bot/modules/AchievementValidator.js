import React from 'react';

import Module from '../Module';
import Toggle from 'material-ui/Toggle';
import {ListItem} from 'material-ui/List';

class AchievementValidator extends Module {
  constructor(props) {
    super(props);
    this.tag = "achievement_validator";
    this.state._[this.tag] = false;
  }

  ready() {
    this.onFinished = this.AchievementFinishedMessage.bind(this);
    this.connection.on('AchievementFinishedMessage', this.onFinished);
  }

  componentWillUnmount() {
    if (this.onFinished) this.connection?.removeListener?.('AchievementFinishedMessage', this.onFinished);
    super.componentWillUnmount();
  }

  AchievementFinishedMessage(e) {
    if (!this.state._[this.tag] || this.characterId == null || this.disposed) return;
    this.props.win.dofus.connectionManager.sendMessage("AchievementRewardRequestMessage", {achievementId: -1});
  }

  onToggle(e, v) {
    this.setValue(v);
  }

  render() {
    return (
      <ListItem
        primaryText="Cobrar logros automáticamente"
        rightToggle={<Toggle onToggle={this.onToggle.bind(this)} toggled={this.state._[this.tag]}/>}
      />
    )
  }
}

export default AchievementValidator;
