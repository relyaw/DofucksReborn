import React from 'react';

import Module from '../Module';
import Toggle from 'material-ui/Toggle';
import {ListItem} from 'material-ui/List';

class AutoFollower extends Module {
  constructor(props) {
    super(props);
    this.tag = "auto_follower";
    this.state._[this.tag] = false;
    this.state.isDisabled = false;
  }

  ready() {
    /*setInterval(() => {
      this.setState({isDisabled: !!this.props.win.Dofucks.Farmer.isActivated()});
    }, 2000);*/
  }

  start() {
    console.debug("[AUTO_FOLLOWER] started");
    this.props.win.Dofucks.Follower.enabled = true;
    this.setValue(true);
  }

  stop() {
    console.debug("[AUTO_FOLLOWER] stopped");
    this.props.win.Dofucks.Follower.enabled = false;
    this.setValue(false);
  }

  onLoaded(data) {
    const follower = this.props.win.Dofucks.Follower;
    follower.enabled = data === true;
    if (!follower.enabled) follower.stopFollowing();
    return follower.enabled;
  }

  onToggle(e, v) {
    if (v) {
      this.start();
    } else {
      this.stop();
    }
  }

  render() {
    return (
      <ListItem
        primaryText="Seguir a un miembro del grupo"
        rightToggle={<Toggle disabled={this.state.isDisabled} onToggle={this.onToggle.bind(this)} toggled={this.state._[this.tag]}/>}
      />
    )
  }
}

export default AutoFollower;
