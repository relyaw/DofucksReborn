class Harvester {
  constructor(win) {
    this.window = win;
    this.enabled = false;
    this.currentElem = null;
    this.useSkills = [];
    this.isAuthorized = false;
    this.waiting = false;
    this.status = '';
    this.failed = new Map();
    const events = win.dofus.connectionManager;
    events.on('CurrentMapMessage', () => {
      this.clear();
      this.failed.clear();
      if (this.enabled) this.report('Cargando el nuevo mapa…');
    });
    events.on('InteractiveUseEndedMessage', e => this.complete(e,false));
    events.on('InteractiveUseErrorMessage', e => this.complete(e,true));
    events.on('GameFightStartingMessage', () => {
      this.clear();
      if (this.enabled) this.report('En pausa durante el combate.');
    });
    events.on('InteractiveElementUpdatedMessage', () => {
      const mine = win.Dofucks.Farmer?.mine;
      if (this.enabled && !this.currentElem && (this.waiting || mine?.resting)) this.resume(300);
    });
  }

  report(text) {
    this.status = text;
    this.onStatus?.(text);
  }

  enable() {
    if (this.enabled) return;
    this.enabled = true;
    this.report('Buscando recursos…');
    this.window.Dofucks.Farmer.processIfNotActivated();
  }

  clear() {
    clearTimeout(this.timer);
    clearTimeout(this.watchdog);
    this.currentElem = null;
    this.waiting = false;
    this.isAuthorized = false;
  }

  disable() {
    this.enabled = false;
    this.window.Dofucks.Farmer.activityStopped();
    this.failed.clear();
    this.clear();
    this.report('');
  }

  resume(delay) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.enabled && !this.currentElem && !this.window.gui.playerData.isFighting) {
        this.window.Dofucks.Farmer.process();
      }
    },delay);
  }

  complete(event,failed) {
    if (!this.enabled || !this.currentElem || event.elemId != this.currentElem.elementId) return;
    clearTimeout(this.watchdog);
    if (failed) this.failed.set(String(this.currentElem.elementId),this.skillUid);
    else this.window.Dofucks.Farmer.mine?.collected(this.currentElem.elementId,this.skillId,this.skillUid);
    this.currentElem = null;
    if (failed) {
      this.waiting = true;
      this.report('Recurso inaccesible. Buscando otro…');
      this.resume(350);
      return;
    }
    this.report('Buscando el siguiente recurso…');
    this.onCollected?.();
    this.resume(250);
  }

  nearest(renderer,cell) {
    let best = null;
    const skills = new Set(this.useSkills.map(Number));
    for (const elem of Object.values(renderer.interactiveElements || {})) {
      if (!elem || !Array.isArray(elem.enabledSkills)) continue;
      const skill = elem.enabledSkills.find(s=>s && skills.has(Number(s.skillId)) && s.skillInstanceUid != null);
      const key = String(elem.elementId);
      if (!skill || this.failed.get(key) === skill.skillInstanceUid) continue;
      this.failed.delete(key);
      const target = renderer.identifiedElements?.[elem.elementId];
      const position = target?.position ?? target?._position;
      if (position == null) continue;
      const distance = this.window.utils.losDetector.getCellDistance(cell, position);
      if (distance < 999 && (!best || distance < best.distance)) best = {elem,skill,distance};
    }
    return best;
  }

  harvest() {
    if (!this.enabled || !this.isAuthorized) return false;
    if (this.currentElem) return true;
    const {isoEngine:engine,gui,Dofucks} = this.window;
    const actor = engine?.actorManager?.userActor;
    const renderer = engine?.mapRenderer;
    this.waiting = false;
    if (!this.useSkills.length) {
      this.report('Elige al menos un recurso y cierra la ventana.');
      return !Dofucks.Farmer.XPer.enabled;
    }
    if (gui.playerData.isFighting || Dofucks.isFull) {
      this.report(gui.playerData.isFighting ? 'En combate.' : 'Inventario lleno.');
      return true;
    }
    if (!actor || actor.cellId == null || actor.isDisplayed === false || actor.moving || actor.isLocked ||
        !renderer?.interactiveElements || !renderer.identifiedElements) {
      this.report('Esperando a que el mapa y el personaje estén disponibles…');
      this.resume(700);
      return true;
    }

    const next = this.nearest(renderer,actor.cellId);
    if (!next) {
      this.waiting = !Dofucks.Farmer.hasRoute();
      if (this.waiting && this.failed.size) {
        this.report('Sin otros recursos accesibles. Revisa el oficio o reinicia la recolección.');
        return false;
      }
      this.report(this.waiting ? 'No hay recursos seleccionados disponibles en este mapa.' : 'Sin recursos disponibles. Continuando la ruta…');
      return false;
    }
    const {elem,skill} = next;
    this.currentElem = elem;
    this.skillId = Number(skill.skillId);
    this.skillUid = skill.skillInstanceUid;
    this.report('Recolectando…');
    this.watchdog = setTimeout(() => {
      if (this.currentElem === elem) this.complete({elemId:elem.elementId},true);
    },30000);
    try {
      engine.useInteractive(elem.elementId,skill.skillInstanceUid);
    } catch (error) {
      console.warn('[Recolección]',error);
      this.complete({elemId:elem.elementId},true);
    }
    return true;
  }
}

export default Harvester;
