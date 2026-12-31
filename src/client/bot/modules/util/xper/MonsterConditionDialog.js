import React from 'react';

import Dialog from 'material-ui/Dialog';
import FlatButton from 'material-ui/FlatButton';
import DropDownMenu from 'material-ui/DropDownMenu';
import MenuItem from 'material-ui/MenuItem';
import TextField from 'material-ui/TextField';

class MonsterConditionDialog extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      value: '',
      cbv: '>',
      error: false
    };
  }

  handleChangeValue(e, v) {
    var val = parseInt(v);
    if (isNaN(val)) {
      this.setState({error: "Escribe un número."})
    } else if (val > 8 || val < 0) {
      this.setState({error: "Escribe un número entre 0 y 8."})
    } else {
      this.setState({error: false})
    }
    this.setState({
      value: v,
    });
  };

  handleChangeCombo(e, i, v) {
    this.setState({cbv: v});
  }

  onAdd() {
    if (!/^[0-8]$/.test(this.state.value)) { this.setState({error:'Escribe un entero de 0 a 8.'}); return; }
    this.props.onMonsterConditionDialogAdd(this.props.tmpMonster.value, this.state.cbv, this.state.value);
  }

  render() {
    const actions = [
      <FlatButton
        label="Cancelar"
        primary={true}
        onClick={this.props.onMonsterConditionDialogClose}
      />,
      <FlatButton
        label="Añadir"
        primary={true}
        keyboardFocused={true}
        onClick={this.onAdd.bind(this)}
      />,
    ];
    return (
      <Dialog
        title="Añadir condición de monstruos"
        actions={actions}
        open={true}
        onRequestClose={this.props.onMonsterConditionDialogClose}>
        <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:12}}>
          {this.props.portrait}
          {this.props.tmpMonster.ids.length > 1 && <label>Variante del bestiario{' '}
            <select value={this.props.tmpMonster.value} onChange={e=>this.props.selectVariant(Number(e.target.value))}>
              {this.props.tmpMonster.ids.map(id=><option key={id} value={id}>ID {id}</option>)}
            </select>
          </label>}
        </div>
        <span>La cantidad de <strong>{this.props.tmpMonster.text}</strong> debe ser </span>
        <span>
          <DropDownMenu value={this.state.cbv} onChange={this.handleChangeCombo.bind(this)}
            style={{bottom: -20}}>
            <MenuItem value={'>'} primaryText="Mayor que" />
            <MenuItem value={'<'} primaryText="Menor que" />
            <MenuItem value={'='} primaryText="Igual a" />
          </DropDownMenu>
          <TextField
            hintText="Cantidad (0 a 8)"
            value={this.state.value}
            onChange={this.handleChangeValue.bind(this)}
            errorText={this.state.error}
          />
        </span>
      </Dialog>
    )
  }
}

export default MonsterConditionDialog;
