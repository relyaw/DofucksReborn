import React from 'react';

import Module from '../../Module';
import Spell from './SpellList/Spell';
function ids(value) {
  return Array.isArray(value) ? [...new Set(value.filter(id => id != null && id !== "").map(Number).filter(Number.isInteger))] : [];
}

class SpellList extends Module {
  constructor(props) {
    super(props);
    this.tag = "spells_to_use";
    this.state._[this.tag] = [];
    this.state.spells = [];
    this.stateSpells = [];
  }

  ready() {
    this.events = this.props.win.dofus.connectionManager;
    this.characters = this.props.win.gui.playerData.characters;
    this.listHandler = () => this.SpellListMessage();
    this.spellsChanged = () => this.syncExistingSpells();
    this.events.on('SpellListMessage', this.listHandler);
    this.events.on('SpellUpgradeSuccessMessage', this.listHandler);
    this.characters.on('spellList', this.spellsChanged);
  }

  getIconId(spespell, spellId) {
    if (!spespell) return spellId;
    if (spespell.spell) {
      if (spespell.spell.iconId !== undefined) return spespell.spell.iconId;
      if (spespell.spell._data && spespell.spell._data.iconId !== undefined) return spespell.spell._data.iconId;
    }
    const staticSpells = this.props.win.gui?.databases?.Spells;
    if (staticSpells && staticSpells[spellId] && staticSpells[spellId].iconId !== undefined) {
      return staticSpells[spellId].iconId;
    }
    return spellId;
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    this.events?.removeListener?.('SpellListMessage',this.listHandler);
    this.events?.removeListener?.('SpellUpgradeSuccessMessage',this.listHandler);
    this.characters?.removeListener?.('spellList',this.spellsChanged);
    clearTimeout(this.retryTimer);
  }

  scheduleSync(delay) {
    clearTimeout(this.retryTimer);
    if (!this.disposed && this.characterId != null) this.retryTimer = setTimeout(() => this.syncExistingSpells(),delay);
  }

  syncExistingSpells() {
    if (this.disposed || this.characterId == null) return;
    clearTimeout(this.retryTimer);
    const mainChar = this.props.win.gui?.playerData?.characters?.mainCharacter;
    if (!mainChar?.spellData?.spells || (mainChar.informations?.id != null && String(mainChar.informations.id) !== String(this.characterId))) {
      this.scheduleSync(500);
      return;
    }

    const spellMap = mainChar.spellData.spells;
    const keys = Object.keys(spellMap);
    if (keys.length === 0) {
      this.scheduleSync(500);
      return;
    }

    this.stateSpells = [];
    for (let i = 0; i < keys.length; i++) {
      const id = Number(keys[i]);
      const spespell = spellMap[keys[i]];
      if (spespell && spespell.spell) {
        const finalId = Number(spespell.spell.id || spespell.id || id);
        if (!Number.isInteger(finalId)) continue;
        this.stateSpells.push({
          spellId: finalId,
          spellLevel: spespell.level || 1,
          iconId: this.getIconId(spespell, finalId)
        });
      }
    }

    if (this.stateSpells.length > 0) {
      this.setState({ spells: this.stateSpells });
    }
  }

  SpellListMessage() {
    if (this.disposed || this.characterId == null) return;
    this.scheduleSync(300);
  }

  applySelection(selection) {
    const fighter = this.props.win.Dofucks?.Fighter;
    if (fighter) {
      fighter.spellsToUse = selection.slice();
      fighter.refreshSpellData();
    }
  }

  onLoad(profile) {
    const selection = ids(profile?.[this.tag]);
    clearTimeout(this.retryTimer);
    this.stateSpells = [];
    this.setState({...this.getSavableObject(selection),spells:[]});
    this.applySelection(selection);
    if (this.characterId != null) this.syncExistingSpells();
  }

  onSelectSpell(id) {
    const version = this.profileVersion;
    this.setState(prev => {
      const current = ids(prev._[this.tag]);
      const value = Number(id);
      const next = id == null ? [] : current.includes(value)
        ? current.filter(item => item !== value) : [...current, value];
      return this.getSavableObject(next);
    }, () => {
      if (this.disposed || version !== this.profileVersion) return;
      this.applySelection(this.state._[this.tag]);
      if (this.characterId != null) this.save();
    });
  }

  render() {
    const entries = Array.isArray(this.state.spells) ? this.state.spells.filter(Boolean) : [];
    if (entries.length === 0) {
      return (
        <div role="status" style={{ padding: "0 16px 12px", color: "#a7bbcc", lineHeight: "18px" }}>
          Todavía no hay hechizos para mostrar.
        </div>
      );
    }

    const selection = Array.isArray(this.state._?.[this.tag]) ? this.state._[this.tag] : [];
    const assetsUrl = this.props.win?.Config?.assetsUrl;

    const spells = entries.map((e, i) => {
      const orderIndex = selection.indexOf(e.spellId);
      const isSelected = orderIndex !== -1;

      return (
        <Spell
          key={`${e.spellId ?? i}:${e.iconId ?? ''}`}
          spellId={e.spellId}
          iconId={e.iconId}
          assetsUrl={assetsUrl}
          onSelectSpell={this.onSelectSpell.bind(this)}
          selected={isSelected}
          order={isSelected ? orderIndex + 1 : null}
        />
      );
    });

    return (
      <div style={{ padding: "0 10px 12px" }}>
        <div style={{display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:8}}>
          <span role="status">{selection.length ? "Seleccionados · " + selection.length : "Sin hechizos seleccionados"}</span>
          <button type="button" disabled={!selection.length} onClick={() => this.onSelectSpell(null)}
            style={{border:0, background:"transparent", color:selection.length ? "#77e6cf" : "#a3b6c6", cursor:"pointer", padding:6}}>
            Limpiar selección
          </button>
        </div>
        <div style={{display:"grid", gridTemplateColumns:"repeat(9, minmax(0, 1fr))", gap:3}}>
          {spells}
        </div>
      </div>
    );
  }
}

export default SpellList;

// Hero choices belong to the main character's profile, keyed by equipped hero ID.
export class HeroSpells extends Module {
  constructor(props) {
    super(props);
    this.tag = 'hero_spells_by_id';
    this.state._[this.tag] = {};
    this.state.hero = null;
    this.subscriptions = [];
  }

  ready() {
    const player = this.props.win.gui.playerData;
    this.engine = this.props.win.Dofucks.Fighter;
    this.engine.onHeroStatus = status => { if (!this.disposed) this.setState({status}); };
    this.refresh = () => {
      if (this.disposed) return;
      if (this.engine.heroTurn && this.engine.equippedHeroId() != this.engine.actorId) this.engine.cancelTurn();
      const hero = this.readHero();
      this.setState(prev=>({hero, status:prev.hero?.id === hero?.id ? prev.status : ''}));
    };
    for (const [source, names] of [
      [player.heroData,['equipSuccess','unequipSuccess','listDataRefreshed','heroLevelUp']],
      [player.characters,['heroSpellList','heroSpellUpgrade','switchControlledCharacter']]
    ]) {
      if (!source?.on) continue;
      for (const name of names) {
        source.on(name,this.refresh);
        this.subscriptions.push([source,name]);
      }
    }
  }

  componentWillUnmount() {
    super.componentWillUnmount();
    for (const [source,name] of this.subscriptions) source.removeListener?.(name,this.refresh);
    if (this.engine) this.engine.onHeroStatus = null;
    this.engine?.setHeroProfiles({});
  }

  readHero() {
    const id = this.engine?.equippedHeroId();
    if (this.characterId == null || id == null || this.engine.mainId != this.characterId) return null;
    const {characters,heroData} = this.props.win.gui.playerData;
    const info = heroData.getEquippedHero?.() || {};
    const hero = {id, name:info.name || 'Héroe #' + id, level:info.level, entries:[]};
    const book = characters.getHeroCharacter?.()?.spellData;
    if (!book || (book.characterId != null && book.characterId != id)) return hero;
    const entries = book.getSpellListDependingOnGameMode?.() ?? book.spells ?? {};
    for (const [key,entry] of Object.entries(entries)) {
      const spellId = Number(entry?.spell?.id ?? entry?.id ?? key);
      if (!Number.isInteger(spellId) || !entry?.spell || entry.isLoaded === false ||
          (entry.ownerId != null && entry.ownerId != id) || entry.spell.canHeroUse === false ||
          (book.getSpellStatus && book.getSpellStatus(spellId) !== 2)) continue;
      hero.entries.push({spellId,iconId:entry.spell.iconId ?? entry.spell._data?.iconId ?? spellId,
        name:typeof entry.spell.nameId === 'string' ? entry.spell.nameId : 'Hechizo #' + spellId});
    }
    return hero;
  }

  onLoaded(value) {
    const profiles = {};
    for (const [key,item] of Object.entries(value || {})) {
      if (!/^[1-9]\d*$/.test(key)) continue;
      const spells = ids(item?.spells);
      profiles[key] = {enabled:item?.enabled === true && spells.length > 0, spells,
        aggressive:item?.aggressive === true, position:item?.position === 'close' ? 'close' : 'medium'};
    }
    this.engine.setHeroProfiles(profiles);
    this.refresh();
    return profiles;
  }

  change(heroId, action) {
    if (this.characterId == null || this.engine.equippedHeroId() != heroId ||
        this.engine.mainId != this.characterId) return;
    const version = this.profileVersion;
    this.setState(prev=>{
      const profiles = prev._[this.tag];
      const current = profiles[heroId] || {enabled:false,spells:[]};
      const next = action(current);
      return this.getSavableObject({...profiles,[heroId]:{...next,enabled:next.enabled && !!next.spells.length}});
    },()=>{
      if (this.disposed || this.profileVersion !== version) return;
      this.engine.setHeroProfiles(this.state._[this.tag]);
      this.save();
    });
  }

  render() {
    const {hero} = this.state;
    const profile = this.state._[this.tag][hero?.id] || {enabled:false,spells:[]};
    const entries = hero?.entries || [];
    const selection = profile.spells;
    const available = entries.some(entry=>selection.includes(entry.spellId));
    return (
      <details style={{margin:'2px 12px 14px',padding:'10px 12px',border:'1px solid #364b62',borderRadius:10}}>
        <summary style={{cursor:'pointer',fontWeight:600,color:'#77e6d0'}}>
          Héroe{hero ? ' · ' + hero.name + (hero.level ? ' · Nv. ' + hero.level : '') : ' · Sin equipar'}
        </summary>
        {!hero ? <p>Equipa un héroe en el juego para configurar sus hechizos.</p> :
          <div>
            <label style={{display:'flex',gap:10,alignItems:'center',padding:'12px 0'}}>
              <input type="checkbox" style={{width:18,height:18,accentColor:'#53dfc6'}}
                checked={profile.enabled} disabled={!available && !profile.enabled}
                onChange={()=>this.change(hero.id,p=>({...p,enabled:!p.enabled}))}/>
              Jugar automáticamente el turno del héroe
            </label>
            <div>
              <label style={{display:'flex',gap:10,alignItems:'center',paddingBottom:12}}>
                <input type="checkbox" style={{width:18,height:18,accentColor:'#53dfc6'}}
                  checked={profile.aggressive === true}
                  onChange={()=>this.change(hero.id,p=>({...p,aggressive:!p.aggressive}))}/>
                Modo agresivo
              </label>
              <div className="initial-position" style={{padding:'0 0 12px',flexWrap:'wrap'}}>
                <span>Posición inicial</span>
                <div role="group" aria-label="Posición inicial del héroe">
                  {['close','medium'].map(value=><button type="button" key={value}
                    aria-pressed={(profile.position || 'medium')===value}
                    title={value==='close'?'A unas 2 casillas del objetivo':'A unas 5 casillas del objetivo'}
                    onClick={()=>this.change(hero.id,p=>({...p,position:value}))}>
                    {value==='close'?'Cerca':'Intermedia'}
                  </button>)}
                </div>
              </div>
              <div role="status" style={{color:'#c0ccde',marginBottom:10}}>
              {!entries.length ? 'Esperando los hechizos disponibles del héroe.' :
                !available ? 'Elige al menos un hechizo para activar el turno automático.' :
                profile.enabled ? (this.state.status || 'Esperando el turno del héroe.') : 'Turno manual. La selección queda guardada.'}
            </div>
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(7,minmax(0,1fr))',gap:5}}>
              {entries.map(({spellId,iconId,name})=>{
                const index = selection.indexOf(spellId);
                return <Spell key={hero.id+':'+spellId} spellId={spellId} iconId={iconId} label={name}
                  assetsUrl={this.props.win?.Config?.assetsUrl} selected={index>=0} order={index>=0 ? index+1 : null}
                  onSelectSpell={id=>this.change(hero.id,p=>({...p,spells:p.spells.includes(id)
                    ? p.spells.filter(s=>s!==id) : [...p.spells,id]}))}/>;
              })}
            </div>
            {selection.length > 0 && <button type="button" style={{border:0,background:'transparent',color:'#77e6cf',padding:'10px 0 2px',cursor:'pointer'}}
              onClick={()=>this.change(hero.id,p=>({...p,enabled:false,spells:[]}))}>Limpiar selección del héroe ({selection.length})</button>}
          </div>}
      </details>
    );
  }
}
