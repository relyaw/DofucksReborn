import React from 'react';
import Module from '../../Module';
import FlatButton from 'material-ui/FlatButton';
import RaisedButton from 'material-ui/RaisedButton';
import Dialog from 'material-ui/Dialog';

const defaults = { allyRatio: 7, boostRatio: 5, summonRatio: 5, killRatio: 3 };
const labels = {
  allyRatio: 'Penalización por aliado golpeado',
  boostRatio: 'Puntos por hechizo de mejora',
  summonRatio: 'Puntos por invocación',
  killRatio: 'Puntos por enemigo eliminado'
};
const stepStyle = {
  width: 38, height: 38, border: 0, borderRadius: 5, background: '#244344',
  color: '#86efd5', fontSize: 22, cursor: 'pointer'
};

function integer(value) {
  return /^-?\d+$/.test(String(value).trim()) && Number.isSafeInteger(Number(value));
}

class Priorities extends Module {
  constructor(props) {
    super(props);
    this.tag = 'fighter_priorities';
    this.state._[this.tag] = {...defaults};
    this.state.open = false;
    this.state.error = '';
    this.state.revision = 0;
    this.inputs = {};
  }

  onLoad(profile) {
    const values = {...defaults};
    const saved = profile?.[this.tag];
    for (const key of Object.keys(defaults)) {
      if (integer(saved?.[key])) values[key] = Number(saved[key]);
    }
    this.setState({...this.getSavableObject(values), open: false, error: ''});
    this.apply(values);
  }

  apply(values) {
    const fighter = this.props.win.Dofucks?.Fighter;
    if (fighter) Object.assign(fighter, values);
  }

  handleOpen() {
    this.setState(prev => ({open: true, revision: prev.revision + 1, error: ''}));
  }

  handleClose() {
    this.setState({open: false, error: ''});
  }

  step(key, delta) {
    const field = this.inputs[key];
    const value = integer(field.value) ? Number(field.value) : 0;
    if (Number.isSafeInteger(value + delta)) field.value = String(value + delta);
    this.setState({error: ''});
  }

  commit() {
    const values = {};
    for (const key of Object.keys(defaults)) {
      const field = this.inputs[key];
      if (!field || !integer(field.value)) {
        this.setState({error: 'Escribe un número entero en cada campo.'});
        if (field) field.focus();
        return;
      }
      values[key] = Number(field.value);
    }
    if (this.characterId == null || !this.characterName || ('profileId' in this.props.win.Dofucks && this.props.win.Dofucks.profileId !== String(this.characterId))) {
      this.setState({error: 'Selecciona un personaje antes de guardar.'});
      return;
    }
    try {
      const storage = this.props.win.localStorage;
      const key = 'dfks_' + this.characterName + '_' + this.characterId;
      const profile = JSON.parse(storage.getItem(key) || '{}');
      profile[this.tag] = values;
      storage.setItem(key, JSON.stringify(profile));
      this.profileData = profile;
    } catch (error) {
      this.setState({error: 'No se pudo guardar. Revisa el almacenamiento del perfil.'});
      return;
    }
    this.apply(values);
    this.setState({...this.getSavableObject(values), open: false, error: ''});
  }

  render() {
    const actions = [
      <FlatButton label="Cancelar" onClick={() => this.handleClose()} />,
      <FlatButton label="Guardar" primary={true} onClick={() => this.commit()} />
    ];
    return (
      <div>
        <RaisedButton label="Prioridades" secondary={true} fullWidth={true} onTouchTap={() => this.handleOpen()}/>
        <Dialog contentStyle={{maxWidth:720}} paperProps={{style:{borderRadius:14}}} title="Prioridades de combate" actions={actions} modal={false}
          autoScrollBodyContent={true} open={this.state.open} onRequestClose={() => this.handleClose()}>
          <p style={{marginTop: 16, color:"#b8c9d9"}}>Escribe los puntos o usa los botones − y +. Los cambios se guardan para este personaje.</p>
          <div key={this.state.revision} style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap:20}}>
            {Object.keys(labels).map(key => (
              <div key={key}>
                <div style={{fontSize:14, marginBottom:8, color:'#ccd8e6'}}>{labels[key]}</div>
                <div style={{display:'flex', alignItems:'center', gap:8}}>
                  <button type="button" style={stepStyle} aria-label={'Restar · '+labels[key]} onClick={() => this.step(key,-1)}>−</button>
                  <input type="text" inputMode="numeric" aria-label={labels[key]} ref={el => {this.inputs[key] = el;}}
                    style={{minWidth:0, width:80, height:36, textAlign:'center', fontSize:18, background:'#101a25',color:'#eee', border:'1px solid #8cabb2', borderRadius:5}}
                    defaultValue={this.state._[this.tag][key]} onFocus={e => e.target.select()}
                    onKeyDown={e => {if (e.key === 'Enter') {e.preventDefault(); this.commit();}}} />
                  <button type="button" style={stepStyle} aria-label={'Sumar · '+labels[key]} onClick={() => this.step(key,1)}>+</button>
                </div>
              </div>
            ))}
          </div>
          {this.state.error && <p role="alert" style={{color:'#ff9999'}}>{this.state.error}</p>}
        </Dialog>
      </div>
    );
  }
}

export default Priorities;

