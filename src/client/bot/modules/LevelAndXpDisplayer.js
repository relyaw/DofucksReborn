import React from 'react';
import Module from '../Module';

class LevelAndXpDisplayer extends Module {
  constructor(props) {
    super(props);
    this.state = {
      level: 0,
      xp: 0,
      name: "Sin personaje"
    }
  }

  ready() {
    this.props.win.dofus.connectionManager.on("CharacterStatsListMessage", this.CharacterStatsListMessage.bind(this));
    this.props.win.dofus.connectionManager.on("CharacterLevelUpMessage", this.CharacterLevelUpMessage.bind(this));
  }

  clearProfile() {
    super.clearProfile();
    this.setState({name:'Sin personaje', level:0, xp:0});
  }

  CharacterSelectedSuccessMessage(e) {
    if (!e?.infos) return;
    this.setState({
      name: e.infos.name,
      xp: 0,
      level: e.infos.level
    });
  }

  CharacterStatsListMessage(e) {
  	var xp = e.stats.experience - e.stats.experienceLevelFloor;
  	var xpnlvl = e.stats.experienceNextLevelFloor - e.stats.experienceLevelFloor;
    this.setState({
      xp: parseFloat((xp*100/xpnlvl).toFixed(2))
    });
  }

  CharacterLevelUpMessage(e) {
	   this.setState({
       level: e.newLevel
     });
  }

  render() {
    const {name,level,xp} = this.state;
    const progress = Number.isFinite(xp) ? Math.max(0,Math.min(100,xp)) : 0;
    return (
      <header className="profile">
        <div className="crest" aria-hidden="true"><svg width="30" height="32" viewBox="0 0 30 32" fill="none">
          <path d="M15 2 27 9 24 23 15 30 6 23 3 9Z" stroke="#80efd1" strokeWidth="1.5"/>
          <path d="M15 6 21 15 15 26 9 15Z" fill="#56debf"/><path d="M15 6 15 16 9 15Z" fill="#d2fff3"/><path d="M15 16 21 15 15 26Z" fill="#199d91"/>
        </svg></div>
        <div className="identity">
          <div className="profile-name"><strong>{name}</strong>{level>0 && <span>Niv. {level}</span>}</div>
          {level>0 ? <div className="experience"><div><i style={{width:progress+'%'}}/></div>{progress.toLocaleString('es-CO')} % XP</div> : <small>Esperando selección de personaje</small>}
        </div>
      </header>
    )
  }
}

export default LevelAndXpDisplayer;
