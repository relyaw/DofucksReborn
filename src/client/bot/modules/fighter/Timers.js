import React from 'react';
import Module from '../../Module';
import FlatButton from 'material-ui/FlatButton';
import RaisedButton from 'material-ui/RaisedButton';
import Dialog from 'material-ui/Dialog';
import TextField from 'material-ui/TextField';

const defaults = {
  castSpellMin: 1500, castSpellMax: 3000,
  actionMin: 1000, actionMax: 2000,
  finishTurnMin: 300, finishTurnMax: 600
};
const groups = [
  ['castSpell', 'Antes de lanzar'],
  ['action', 'Después de lanzar'],
  ['finishTurn', 'Antes de pasar turno']
];

function validTime(value) {
  return /^\d+$/.test(String(value).trim()) && Number(value) <= 2147483647;
}

class Timers extends Module {
  constructor(props) {
    super(props);
    this.tag = 'fighter_timers';
    this.state._[this.tag] = {...defaults};
    Object.assign(this.state, {open: false, draft: {}, error: ''});
  }

  onLoad(profile) {
    const saved = profile?.[this.tag];
    const values = {...defaults};
    for (const key of Object.keys(defaults)) {
      if (validTime(saved?.[key])) values[key] = Number(saved[key]);
    }
    for (const [key] of groups) {
      const min = key + 'Min', max = key + 'Max';
      if (values[min] > values[max]) {
        values[min] = defaults[min];
        values[max] = defaults[max];
      }
    }
    Object.assign(this.props.win.Dofucks.Fighter, values);
    this.setState({...this.getSavableObject(values), open: false, error: '', draft: {}});
  }

  handleOpen() {
    this.setState({open: true, draft: {...this.state._[this.tag]}, error: ''});
  }

  handleClose() {
    this.setState({open: false, error: '', draft: {}});
  }

  commit() {
    if (this.characterId == null || !this.characterName) {
      this.setState({error: 'Selecciona un personaje antes de guardar.'});
      return;
    }
    const values = {};
    for (const key of Object.keys(defaults)) {
      const value = this.state.draft[key];
      if (!validTime(value)) {
        this.setState({error:'Escribe un número entero de milisegundos válido en cada campo.'});
        return;
      }
      values[key] = Number(value);
    }
    for (const [key] of groups) {
      if (values[key+'Min'] > values[key+'Max']) {
        this.setState({error:'El mínimo de cada fila debe ser menor o igual al máximo.'});
        return;
      }
    }
    Object.assign(this.props.win.Dofucks.Fighter, values);
    this.setValue(values);
    this.handleClose();
  }

  render() {
    const actions = [
      <FlatButton label="Cancelar" onClick={() => this.handleClose()}/>,
      <FlatButton label="Guardar" primary={true} onClick={() => this.commit()}/>
    ];
    return (
      <div>
        <RaisedButton label="Tiempos" primary={true} fullWidth={true} onTouchTap={() => this.handleOpen()}/>
        <Dialog title="Tiempos de combate en milisegundos" actions={actions}
          open={this.state.open} autoScrollBodyContent={true} onRequestClose={() => this.handleClose()}>
          <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:14}}>
            {groups.map(([key,label]) => ['Min','Max'].map(bound => {
              const field = key + bound;
              return <TextField key={field} fullWidth={true} floatingLabelFixed={true}
                floatingLabelText={label + (bound === 'Min' ? ' (mín.)' : ' (máx.)')}
                value={this.state.draft[field] ?? ''}
                onChange={e => {
                  const value = e.target.value;
                  this.setState(prev => ({draft:{...prev.draft,[field]:value},error:''}));
                }}/>;
            }))}
          </div>
          {this.state.error && <p role="alert" style={{color:'#ff9999'}}>{this.state.error}</p>}
        </Dialog>
      </div>
    );
  }
}

export default Timers;
