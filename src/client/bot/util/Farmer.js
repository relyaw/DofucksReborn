var random = require("random-js")();

import Harvester from './Harvester';
import XPer from './XPer';
import DragonPig from './DragonPig';
import AbrakLoop from './AbrakLoop';

const Action = Object.freeze({
  HARVEST: 0,
  XP: 1,
});

class Farmer {
  constructor(win) {
    this.window = win;
    this.Harvester = new Harvester(win);
    this.XPer = new XPer(win);
    this.lastAction = Action.HARVEST;
    this.routeRunning = false;
    this.generation = 0;
    this.fight = 0;
    const events = win.dofus.connectionManager;
    events.on('CurrentMapMessage', () => {
      this.XPer.cancelPending();
      clearTimeout(this.retry);
    });
    events.on('MapComplementaryInformationsDataMessage', () => {
      if (this.waitForMap) return this.waitForMap();
      if (this.isActivated() && !win.Dofucks.Path?.moving && !this.afterFight && !this.waitForMap) this.schedule();
    });
    events.on('GameFightStartingMessage', () => {
      if (this.approach) this.stopRoute('Viaje a Oscura Jungla interrumpido por un combate.');
      this.fight++;
      this.cancelReturn();
      this.window.Dofucks.Path?.cancel?.();
    });
		this.window.dofus.connectionManager.on("GameFightEndMessage", this.GameFightEndMessage.bind(this));
  }

  automaticGuard() {
    const generation = this.generation;
    const profile = this.window.Dofucks.profileId;
    return () => generation === this.generation && profile === this.window.Dofucks.profileId && this.isActivated();
  }

  GameFightEndMessage() {
    const fight = ++this.fight;
    if (!this.isActivated()) return;
    const active = this.automaticGuard();
    const services = this.window.Dofucks;
    const valid = () => active() && fight === this.fight && !this.window.gui.playerData.isFighting;
    this.cancelReturn();
    const resume = this.waitForMap = () => {
      if (this.waitForMap !== resume) return;
      this.window.dofus.connectionManager.removeListener('CurrentMapMessage',resume);
      this.waitForMap = null;
      if (!active() || fight !== this.fight) return;
      const resumeWhenReady = () => {
        this.afterFight = null;
        if (!active() || fight !== this.fight) return;
        if (!valid() || this.window.foreground?.lockMap?.loadMap) {
          this.afterFight = setTimeout(resumeWhenReady,500);
          return;
        }
        if (this.archi?.phase==="verify") {
          if (this.archi.verify()) return;
        }
        if (services.Bank?.due()) return this.process();
        services.Deleter.deleteThen(null, (_, cancelled) => {
          if (cancelled || !valid()) return;
          services.Utils.ItemUser.useThen(null, () => {
            if (valid()) services.Sitter.sitAndWait(() => { if (valid()) this.process(); });
          }, valid);
        }, valid);
      };
      this.afterFight = setTimeout(resumeWhenReady,random.integer(1000,2000));
    };
    this.window.dofus.connectionManager.once('CurrentMapMessage', this.waitForMap);
  }

  cancelReturn() {
    clearTimeout(this.retry);
    clearTimeout(this.afterFight);
    this.afterFight = null;
    if (this.waitForMap) this.window.dofus.connectionManager.removeListener?.('CurrentMapMessage',this.waitForMap);
    this.waitForMap = null;
  }

  reset() {
    // this.quests?.stop('');
    this.dragon?.stop('Personaje cambiado.');
    this.abrak?.stop('Personaje cambiado.');
    this.routeRunning = false;
    this.Harvester.enabled = this.XPer.enabled = false;
    this.Harvester.clear();
    this.Harvester.failed.clear();
    this.Harvester.useSkills = [];
    this.XPer.cancelPending();
    this.XPer.monsterConditions.conditions = [];
    this.lastAction = Action.HARVEST;
    this.activityStopped();
  }

  startRoute() {
    // if (this.quests?.running) return 'Pausa Misiones antes de iniciar una ruta.';
    const {Path, Fighter} = this.window.Dofucks;
    if (this.routeRunning) return;
    if (!this.hasRoute()) return 'Selecciona una ruta.';
    if (Path.action === 'krtek') {
      if (!this.Harvester.enabled || !this.Harvester.useSkills.length)
        return 'Activa Recolección y elige los minerales antes de iniciar Krtek.';
      const Krtek = require('./Krtek').default;
      const mine = new Krtek(this.window);
      if (!mine.hasMinerals()) return 'Elige al menos un recurso de Minero.';
      if (!mine.here()) return 'Entra en una sala con minerales después de vencer a Krtek.';
      if (this.window.gui.playerData.isFighting) return 'Espera al final del combate.';
      this.mine = mine;
      this.routeRunning = true;
      this.onRouteState?.(true,'Krtek · preparando la recolección…');
      this.schedule(500);
      return;
    }
    if (['dragocerdo','minotauroro','gelatinas'].includes(Path.action)) {
      this.dragon = new DragonPig(this.window,(running,message)=>{
        this.routeRunning = running;
        this.onRouteState?.(running,message);
      });
      this.dragon.start();
      return;
    }
    if (Path.action === 'abrakllota' || Path.action === 'arena-dragocerdo') {
      const Loop = Path.action === 'arena-dragocerdo' ? require('./PigArena').default : AbrakLoop;
      this.abrak = new Loop(this.window, state=>{
        this.routeRunning = state.running;
        const progress = ' · Restantes ' + state.remaining + ' · Victorias ' + state.wins;
        this.onRouteState?.(state.running, state.message + progress);
      });
      this.abrak.start();
      return;
    }
    if (Path.action==='archis') {
      if (!this.XPer.enabled || !this.archi?.enabled) return 'Activa Filtro de monstruos y Capturar archimonstruos en ruta.';
      Path.startWorld();
      if (Path.getPathIndex()<0) return 'Empieza en un mapa exterior del mundo.';
    }
    if (!this.Harvester.enabled && !this.XPer.enabled) return 'Activa el Filtro de monstruos o la Recolección.';
    if (this.XPer.enabled && (!Fighter?.configured || Fighter.skipTurn || !Fighter.spellsToUse?.length))
      return 'Activa Combate, selecciona hechizos y desactiva Pasar turno automáticamente.';
    if (Path.getPathIndex() < 0) {
      if (Path.access !== 'oscura-jungla') return 'Entra en un mapa de la ruta.';
      if (!this.XPer.enabled) return 'Activa el Filtro de monstruos para viajar a Oscura Jungla.';
      const JungleAccess = require('./JungleAccess').default;
      this.routeRunning = true;
      const trip = this.approach = new JungleAccess(this.window, error => {
        if (this.approach !== trip) return;
        this.approach = null;
        if (error) return this.stopRoute(error);
        this.onRouteState?.(true,'Oscura Jungla · iniciando el circuito.');
        this.schedule(450);
      });
      trip.start();
      return;
    }
    this.routeRunning = true;
    this.onRouteState?.(true, Path.world?.progress() || '');
    this.schedule(100);
  }

  stopRoute(message = '') {
    // if (this.quests?.running) this.quests.stop();
    if (this.dragon?.phase) this.dragon.stop(message || 'Ruta detenida.');
    if (this.abrak?.phase) this.abrak.stop(message || 'Ruta detenida.');
    this.routeRunning = false;
    this.XPer.cancelPending();
    this.Harvester.clear();
    this.Harvester.failed.clear();
    this.lastAction = Action.HARVEST;
    this.window.Dofucks.Fighter?.cancelPending();
    this.cancelAutomation();
    this.onRouteState?.(false, message || this.window.Dofucks.Path?.world?.progress() || '');
  }

  schedule(delay = 450) {
    clearTimeout(this.retry);
    if (!this.isActivated()) return;
    const valid = this.automaticGuard();
    this.retry = setTimeout(() => { if (valid()) this.process(); },delay);
  }

  isActivated() {
    if (this.window.Dofucks.Path?.action==='krtek') return this.routeRunning && this.Harvester.enabled;
    // if (this.quests?.running) return false;
    if (this.window.Dofucks.Path?.action==='archis') return this.routeRunning;
    if (this.window.Dofucks.Path?.action) return false;
    return (!this.hasRoute() || this.routeRunning) && (this.Harvester.enabled || this.XPer.enabled);
  }

  activityStopped() {
    if (this.abrak?.phase || this.dragon?.phase) return;
    if (this.isActivated()) {
      this.schedule();
      return;
    }
    if (this.routeRunning) return this.stopRoute();
    this.cancelAutomation();
  }

  cancelAutomation() {
    this.approach?.cancel();
    this.approach = null;
    this.mine?.cancel();
    this.mine = null;
    this.generation++;
    this.cancelReturn();
    const s = this.window.Dofucks;
    s.Path?.cancel?.();
    this.archi?.cancel();
    s.Bank?.cancel();
    s.Seller?.stop?.();
    s.Deleter?.cancelAutomatic?.();
    s.Utils?.ItemUser?.cancel?.();
    s.Sitter?.cancel?.();
  }

  processIfNotActivated() {
    if (this.Harvester.enabled) this.lastAction = Action.HARVEST;
    this.process();
  }

  hasRoute() {
    if (this.window.Dofucks.Path?.action) return true;
    const path = this.window.Dofucks.Path?.path;
    return Array.isArray(path) && path.some(point => point !== path[0]);
  }

  process() {
    clearTimeout(this.retry);
    if (this.approach || !this.isActivated() || this.waitForMap || this.afterFight || this.XPer.pending || this.Harvester.currentElem || this.window.Dofucks.Path?.moving ||
        this.window.gui.playerData.isFighting) return;
    if (this.window.Dofucks.isLocked) {
      if (this.Harvester.enabled) this.Harvester.report('En pausa por exceso de peso.');
      return;
    }
    if (this.window.Dofucks.Sitter.activeTimeout) {
      if (this.Harvester.enabled) this.Harvester.report('En pausa mientras recuperas vida.');
      return;
    }
    const {Path,Fighter} = this.window.Dofucks;
    if (Path?.action==='krtek') {
      if (!this.mine?.here()) return this.stopRoute('Krtek · fuera de las salas de minerales.');
      if (!this.mine.hasMinerals()) return this.stopRoute('Krtek · selecciona los minerales.');
      if (!this.mine.pending && this.window.Dofucks.Bank?.process()) return;
      if (this.window.Dofucks.isFull) return this.stopRoute('Krtek · inventario lleno.');
      return this.mine.process();
    }
    const onlyArchis = Path?.action==='archis';
    if (onlyArchis) {
      if (!this.archi?.enabled || !this.XPer.enabled || !Fighter?.enabled || Fighter.skipTurn || !Fighter.spellsToUse?.length)
        return this.stopRoute('Revisa Combate, Filtro de monstruos y captura de archis.');
      if (Path.getPathIndex()<0) return this.stopRoute('La ruta salió de los mapas exteriores conocidos.');
      if (this.window.Dofucks.Bank?.phase) return;
    }
    if (this.archi?.process()) return;
    if (this.window.Dofucks.Bank?.process()) return;
    if (this.isActivated() && (onlyArchis || !this.doThings()) && this.hasRoute()) {
      this.window.Dofucks.Path.goToNextMap(error => {
        if (error) {
          this.stopRoute(error);
          if (this.Harvester.enabled) this.Harvester.report(error);
          if (this.XPer.enabled) this.XPer.report(error);
          return;
        }
        if (this.XPer.enabled) this.schedule(450);
        else this.process();
      });
    }
  }

  doThings() {
    switch (this.lastAction) {
      case Action.HARVEST:
      return this.processBoth('harvest');
      case Action.XP:
      return this.processBoth('xp');
      default:
      return false;
    }
  }

  processBoth(first) {
    var p1 = first == "harvest" ? this.processHarvest() : this.processXP();
    var p2 = first == "harvest" && !p1 ? this.processXP() : (first == "xp" && !p1 ? this.processHarvest() : false);
    return p1 || p2;
  }

  processHarvest() {
    if (!this.Harvester.enabled) {
      return false;
    }
    this.Harvester.isAuthorized = true;
    var success = this.Harvester.harvest();
    if (success) {
      this.lastAction = Action.HARVEST;
    } else {
      this.Harvester.isAuthorized = false;
    }
    return success;
  }

  processXP() {
    if (!this.XPer.enabled) {
      return false;
    }
    this.XPer.isAuthorized = true;
    var success = this.XPer.xp();
    if (success) {
      this.lastAction = Action.XP;
    } else {
      this.XPer.isAuthorized = false;
    }
    return success;
  }
}

export default Farmer;
