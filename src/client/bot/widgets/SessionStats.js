import React from 'react';
import Widget from './Widget';
import Skills from '../db/Skills';

const number = new Intl.NumberFormat('es-CO', {maximumFractionDigits:0});
const pad = value => String(value).padStart(2, '0');
function clock(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(':');
}

const empty = () => ({seconds:0, xp:0, kamas:0, harvests:0, fights:0, wins:0, losses:0});

export default class SessionStats extends React.Component {
  constructor(props) {
    super(props);
    this.state = empty();
    this.listeners = [];
    this.expanded = true;
    this.tick = () => {
      if (this.id != null) this.setState({seconds:Math.floor((performance.now()-this.startTime)/1000)});
    };
    this.updateClock = () => {
      clearInterval(this.timer);
      if (this.id == null || !this.props.active || !this.expanded || document.hidden) return;
      this.tick();
      this.timer = setInterval(this.tick,1000);
    };
    this.onToggle = open => { this.expanded = open; this.updateClock(); };
  }

  componentDidMount() {
    document.addEventListener('visibilitychange', this.updateClock);
  }

  componentDidUpdate(previous) {
    if (previous.active !== this.props.active) this.updateClock();
  }

  componentWillUnmount() {
    if (this.harvester) this.harvester.onCollected = null;
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange',this.updateClock);
    for (const [emitter,name,handler] of this.listeners) {
      if (emitter.removeListener) emitter.removeListener(name,handler);
      else emitter.off?.(name,handler);
    }
    this.listeners = [];
    this.id = null;
  }

  connect(win) {
    const events = win.dofus.connectionManager;
    const listen = (name,handler) => {
      events.on(name,handler);
      this.listeners.push([events,name,handler]);
    };
    listen('CharacterSelectedSuccessMessage',e=>this.begin(e.infos));
    listen('CharactersListMessage',()=>this.end());
    listen('disconnect',()=>this.end());
    const collected = () => {
      if (this.id != null) this.setState(prev=>({harvests:prev.harvests+1}));
    };
    this.harvester = win.Dofucks.Farmer.Harvester;
    this.harvester.onCollected = collected;
    // Automatic actions are already counted by Harvester.complete.
    listen('InteractiveUsedMessage',e=>{
      if (this.id == null || String(e.entityId) !== this.id) return;
      this.manualElement = e.elemId != null && e.elemId != this.harvester.currentElem?.elementId &&
        Skills[e.skillId]?.gatheredRessourceItem > 0 ? e.elemId : null;
    });
    listen('InteractiveUseEndedMessage',e=>{
      if (this.manualElement == null || e.elemId != this.manualElement) return;
      this.manualElement = null;
      collected();
    });
    for (const event of ['InteractiveUseErrorMessage','CurrentMapMessage','GameFightStartingMessage'])
      listen(event,()=>{this.manualElement=null;});
    listen('CharacterStatsListMessage',e=>{
      if (e.characterId != null && String(e.characterId) !== this.id) return;
      this.balance('xp',e.stats?.experience);
      this.balance('kamas',e.stats?.kamas);
    });
    listen('InventoryContentMessage',e=>this.balance('kamas',e.kamas));
    listen('KamasUpdateMessage',e=>{
      const mode = win.gui?.playerData?.getCurrentGameMode?.();
      if (e.gameMode != null && mode != null && e.gameMode !== mode) return;
      this.balance('kamas',e.kamasTotal);
    });
    listen('GameFightStartingMessage',()=>{this.finished=false;});
    listen('GameFightEndMessage',e=>{
      if (this.id == null || this.finished) return;
      const result = e.results?.find?.(r=>r?.id != null && String(r.id) === this.id);
      if (!result || ![0,1,2].includes(result.outcome)) return;
      this.finished = true;
      this.setState(prev=>({
        fights:prev.fights+1,
        wins:prev.wins+Number(result.outcome===2),
        losses:prev.losses+Number(result.outcome===0)
      }));
    });
    const current = win.gui?.playerData?.characters?.mainCharacter;
    if (current?.informations?.id != null) {
      this.begin(current.informations);
      this.balance('xp',current.characteristics?.experience);
      const inventory = win.gui.playerData.inventoryManager?.getCorrectInventory?.();
      const initial = inventory?.isLoaded ? inventory.kamas : current.characteristics?.kamas;
      this.balance('kamas',initial ?? win.gui.playerData.inventory?.kamas);
    }
  }

  begin(info) {
    if (info?.id == null || String(info.id) === this.id) return;
    this.id = String(info.id);
    this.manualElement = null;
    this.finished = false;
    this.last = {};
    this.startTime = performance.now();
    this.setState(empty());
    this.updateClock();
  }

  end() {
    this.tick();
    this.id = null;
    clearInterval(this.timer);
  }

  balance(key,value) {
    if (this.id == null || value == null || value === '') return;
    const total = Number(value);
    if (!Number.isFinite(total) || total < 0) return;
    const previous = this.last[key];
    this.last[key] = total;
    if (previous != null && total > previous) {
      this.setState(prev=>({[key]:prev[key]+(total-previous)}));
    }
  }

  render() {
    const {seconds,xp,kamas,harvests,fights,wins,losses} = this.state;
    const hourly = seconds ? xp*3600/seconds : 0;
    return (
      <Widget title="Resumen de sesión" initiallyOpen onExpand={this.onToggle}>
        <dl className="session-stats">
          <div><dt>Tiempo conectado</dt><dd>{clock(seconds)}</dd></div>
          <div><dt>Experiencia ganada</dt><dd>{number.format(xp)}</dd></div>
          <div><dt>Experiencia por hora</dt><dd>{number.format(hourly)}</dd></div>
          <div title="Suma de entradas al inventario, incluidos retiros del banco"><dt>Kamas obtenidos</dt><dd>{number.format(kamas)}</dd></div>
          <div title="Una acción completada cuenta una vez, sin importar la cantidad obtenida"><dt>Recolecciones</dt><dd>{number.format(harvests)}</dd></div>
          <div className="session-fights"><dt>Combates realizados</dt><dd>{number.format(fights)}</dd></div>
          <div className="session-wins"><dt>Victorias</dt><dd>{number.format(wins)}</dd></div>
          <div><dt>Derrotas</dt><dd>{number.format(losses)}</dd></div>
        </dl>
      </Widget>
    );
  }
}
