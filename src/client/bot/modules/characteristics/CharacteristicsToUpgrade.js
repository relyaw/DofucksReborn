import React from 'react';

import Module from '../../Module';

import DropDownMenu from 'material-ui/DropDownMenu';
import MenuItem from 'material-ui/MenuItem';
import Subheader from 'material-ui/Subheader';

const statNames = { vitality: "Vitalidad", wisdom: "Sabiduría", strength: "Fuerza", intelligence: "Inteligencia", chance: "Suerte", agility: "Agilidad" };

class CharacteristicsToUpgrade extends Module {
  constructor(props) {
    super(props);
    this.tag = "characteristics_upgrade";
    this.state._[this.tag] = null;
  }

  ready() {
    this.setState({availableUpgrades: this.props.win.Dofucks.CharacteristicsUpgrader.availableUpgrades});
  }

  onLoaded(data) {
    this.props.win.Dofucks.CharacteristicsUpgrader.toUpgrade = data;
    return data;
  }

  handleChange(e, n, v) {
    this.setValue(e ? v : null);
    this.setUpgradableCharacteristic(v);
  }

  setUpgradableCharacteristic(ch) {
    this.props.win.Dofucks.CharacteristicsUpgrader.toUpgrade = ch;
  }

  render() {
    return (
      <div>
        <Subheader>Mejora automática</Subheader>
        <DropDownMenu autoWidth={false} value={this.state._[this.tag]} onChange={this.handleChange.bind(this)} style={{width: "100%"}}>
          <MenuItem value={null} primaryText="Ninguna" />
          {
            this.state.availableUpgrades && this.state.availableUpgrades.map((e, i) => {
              return <MenuItem key={i} value={e} primaryText={statNames[e] || e} />
            })
          }
        </DropDownMenu>
      </div>
    );
  }
}

export default CharacteristicsToUpgrade;
