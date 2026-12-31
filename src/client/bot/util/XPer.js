import {MonsterConditions,koalakHair} from './XPer/MonsterConditions';

class XPer {
  constructor(win) {
    this.window = win;
    this.enabled = false;
    this.minGroupSize = 1;
    this.maxGroupSize = 4;
    this.monsterConditions = new MonsterConditions();
    this.isAuthorized = false;
    this.pending = null;
    this.tried = new Set();
    const events = win.dofus.connectionManager;
    events.on('GameFightStartingMessage', () => {
      this.cancelPending();
      if (this.enabled) this.report('En combate.');
    });
    events.on('GameRolePlayShowActorMessage', e => {
      if (this.enabled && !this.pending && e?.informations?.contextualId < 0 && !win.Dofucks.Farmer.hasRoute()) {
        win.Dofucks.Farmer.schedule();
      }
    });
  }

  report(message) {
    this.status = message;
    this.onStatus?.(message);
  }

  enable() {
    if (this.enabled) return;
    this.enabled = true;
    this.window.Dofucks.Farmer.processIfNotActivated();
  }

  cancelPending() {
    clearTimeout(this.pending?.timer);
    clearTimeout(this.pending?.watchdog);
    this.pending = null;
    this.isAuthorized = false;
    this.tried.clear();
    this.checkedEmpty = false;
  }

  filtersChanged() {
    if (!this.enabled || this.window.Dofucks.Farmer.archi?.phase) return;
    this.cancelPending();
    this.window.Dofucks.Farmer.schedule(500);
  }

  disable() {
    this.enabled = false;
    const {Farmer,Path} = this.window.Dofucks;
    if (Farmer.archi?.phase || (Path?.world && Farmer.routeRunning)) Farmer.stopRoute('Captura interrumpida.');
    this.cancelPending();
    this.report('');
    this.window.Dofucks.Farmer.activityStopped();
  }

  xp() {
    if (!this.enabled || !this.isAuthorized) return false;
    if (this.pending) return true;
    // Archi.process runs before harvesting. Allow one more scan after map loading.
    const farmer = this.window.Dofucks.Farmer;
    if (farmer.archi?.enabled && farmer.Harvester.enabled && !this.window.Dofucks.Path?.action) {
      if (farmer.routeRunning && !this.checkedEmpty) {
        this.checkedEmpty = true;
        this.report('Comprobando si hay archimonstruos…');
        farmer.schedule(900);
        return true;
      }
      return false;
    }
    if (!Number.isInteger(this.minGroupSize) || !Number.isInteger(this.maxGroupSize) ||
        this.minGroupSize < 1 || this.maxGroupSize > 4 || this.minGroupSize > this.maxGroupSize) {
      this.report('Revisa la cantidad de monstruos por grupo.');
      return true;
    }
    const {isoEngine:engine, gui, Dofucks:s} = this.window;
    const actor = engine?.actorManager?.userActor;
    if (gui.playerData.isFighting || s.isFull) return true;
    if (!actor || actor.isLocked || actor.moving || actor.isDisplayed === false || !engine._getAllInteractives) {
      this.report('Esperando al personaje y al mapa…');
      s.Farmer.schedule(700);
      return true;
    }
    if (s.Farmer.hasRoute() && s.Path.getPathIndex() < 0) {
      this.report('Ruta en pausa. Entra en un mapa del recorrido.');
      return false;
    }
    if (s.Farmer.hasRoute()) {
      if (!s.Fighter?.enabled || s.Fighter.skipTurn) {
        this.report('Ruta en pausa. Activa Combate y desactiva Pasar turno automáticamente.');
        s.Farmer.schedule(1500);
        return true;
      }
      if (!s.Fighter.spellsToUse?.length || typeof engine.attackActor !== 'function') {
        this.report(!s.Fighter.spellsToUse?.length ? 'Selecciona hechizos en Combate.' : 'La acción de combate no está disponible.');
        s.Farmer.schedule(1500);
        return true;
      }
    }
    return this.goCheckMobs();
  }

  goCheckMobs() {
    if (this.window.Dofucks.Path?.action==='archis') return false;
    const groups = this.window.isoEngine._getAllInteractives() || [];
    const preferHair = this.monsterConditions.conditions.some(c=>c.condition==='>' &&
      c.ids.length===koalakHair.ids.length && koalakHair.ids.every(id=>c.ids.includes(id)));
    let best = null;
    for (const mob of groups) {
      const info = mob?.data?.staticInfos;
      if (!(mob?.actorId < 0) || !info?.mainCreatureLightInfos || this.tried.has(mob.actorId)) continue;
      const size = 1 + (info.underlings?.length ?? 0);
      const cell = mob.cellId ?? mob._position ?? mob.position;
      if (!Number.isInteger(cell) || size < this.minGroupSize || size > this.maxGroupSize ||
          !this.monsterConditions.respectsConditions(info)) continue;
      const counts = preferHair ? this.monsterConditions.getMobData(info) : {};
      const score = koalakHair.ids.reduce((sum,id)=>sum+(counts[id]||0),0);
      if (!best || score>best.score || (score===best.score && size<best.size))
        best = {id:mob.actorId,cell,size,score};
      if (!preferHair) break;
    }
    if (best) {
      if (this.window.Dofucks.Farmer.hasRoute()) this.engage(best.id,best.size);
      else this.approach(best.id,best.cell);
      return true;
    }
    const farmer = this.window.Dofucks.Farmer;
    if (farmer.hasRoute()) {
      if (!this.checkedEmpty) {
        this.checkedEmpty = true;
        this.report('Comprobando los grupos del mapa…');
        farmer.schedule(900);
        return true;
      }
      this.report('Sin más grupos válidos. Avanzando al siguiente mapa…');
      return false;
    }
    this.report(this.tried.size ? 'No se pudo llegar al grupo. Revisa la posición o reinicia el Filtro de monstruos.' :
      'No hay grupos que coincidan con los filtros de este mapa.');
    return false;
  }

  engage(id,size) {
    const {Farmer} = this.window.Dofucks;
    const active = Farmer.automaticGuard();
    const job = this.pending = {};
    this.tried.add(id);
    this.checkedEmpty = false;
    const failed = () => {
      if (this.pending !== job) return;
      clearTimeout(job.watchdog);
      this.pending = null;
      if (!active() || !this.enabled || this.window.gui.playerData.isFighting) return;
      if (Farmer.archi?.phase === 'engaging') return Farmer.archi.stop('No se inició el combate con el archi.');
      this.report('No se inició el combate. Buscando otro grupo…');
      Farmer.schedule();
    };
    this.report('Iniciando combate contra ' + size + (size===1 ? ' monstruo…' : ' monstruos…'));
    job.watchdog = setTimeout(failed,15000);
    try {
      this.window.isoEngine.attackActor(id);
    } catch (error) {
      console.warn('[Filtro de monstruos] Grupo no disponible',error);
      failed();
    }
  }

  approach(id,cell) {
    const {Mover,Farmer} = this.window.Dofucks;
    const job = this.pending = {};
    this.tried.add(id);
    const active = Farmer.automaticGuard();
    const valid = () => this.pending === job && this.enabled && this.isAuthorized && active() &&
      !this.window.gui.playerData.isFighting;
    const done = () => {
      if (!valid()) return;
      clearTimeout(job.timer);
      clearTimeout(job.watchdog);
      this.pending = null;
      Farmer.schedule();
    };
    this.report('Acercándose al grupo…');
    job.watchdog = setTimeout(done, 15000);
    Mover.goToCell(cell, error => {
      if (!valid()) return;
      if (error) return done();
      job.timer = setTimeout(() => {
        if (!valid()) return;
        if (Mover.moveToNearestFreeWalkableCell(done) === false) done();
      }, 700);
    },false);
  }
}
export default XPer;
