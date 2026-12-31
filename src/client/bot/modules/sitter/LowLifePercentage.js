import React from 'react';

import Module from '../../Module';
import Slider from 'material-ui/Slider';
import Subheader from 'material-ui/Subheader';
import { Grid, Row, Cell } from 'react-inline-grid';

class LowLifePercentage extends Module {
  constructor(props) {
    super(props);
    this.tag = "sitter_llp";
    this.state._[this.tag] = 50;
  }

  handleSlider(e, v) {
    this.props.win.Dofucks.Sitter.lowLifePercentage = v;
    this.setValue(v);
  }

  onLoaded(data) {
    const value = Number.isFinite(data) ? data : 50;
    this.props.win.Dofucks.Sitter.lowLifePercentage = value;
    return value;
  }

  render() {
    return (
      <div>
        <Subheader>Descansar con vida inferior al {this.state._[this.tag]}%</Subheader>
        <Slider
          min={1}
          max={99}
          step={1}
          defaultValue={this.state._[this.tag]}
          value={this.state._[this.tag]}
          onChange={this.handleSlider.bind(this)}
        />
      </div>
    )
  }
}

export default LowLifePercentage;
