// A cycle owns exactly one item request and one engagement. Never retry an unconfirmed use.
const ITEM = 10664;
const MONSTER = 2771;

export default class AbrakLoop {
  constructor(win, report) {
    this.win = win;
    this.report = report;
    this.events = win.dofus.connectionManager;
    this.listeners = [];
    this.wins = 0;
    this.action = 'abrakllota';
    this.phase = null;
  }

  stacks() {
    return Object.values(this.win.gui?.playerData?.inventory?.objects || {}).filter(item =>
      Number(item?.objectGID) === ITEM && item.objectUID != null &&
      Number.isSafeInteger(item.quantity) && item.quantity > 0);
  }

  count() {
    return this.stacks().reduce((n,item)=>n+item.quantity,0);
  }

  show(message) {
    this.report({running:!!this.phase, remaining:this.count(), wins:this.wins, message});
  }

  stop(message = 'Detenido. No se usarán más Abrákllotas.') {
    clearTimeout(this.timer);
    for (const [event,fn] of this.listeners) this.events.removeListener(event,fn);
    this.listeners = [];
    const services = this.win.Dofucks;
    if (services?.Farmer?.abrak === this) {
      if (this.phase === 'rest') services.Sitter?.cancel();
      services.Farmer.abrak = null;
    }
    this.phase = null;
    this.show(message);
  }

  listen(event,fn) {
    this.listeners.push([event,fn]);
    this.events.on(event,fn);
  }

  fighting() {
    const {playerData,fightManager} = this.win.gui;
    return playerData.isFighting || fightManager?.isInFight?.() || fightManager?.isInFightPreparation?.();
  }

  start() {
    if (this.phase) return;
    const {Dofucks:s,isoEngine:engine,gui} = this.win;
    if (!s.profileId || s.profileId != gui.playerData.id) return this.show('Entra con tu personaje.');
    if (!s.Fighter?.configured || s.Fighter.skipTurn || !s.Fighter.spellsToUse?.length)
      return this.show('Activa Combate, elige hechizos y desactiva el pase automático.');
    if (this.fighting() || s.Farmer.routeRunning || s.Path?.moving ||
        s.Farmer.XPer.pending || s.Farmer.Harvester.currentElem || s.Utils.ItemUser?.batch)
      return this.show('Espera a que termine la acción actual y detén la ruta.');
    if (engine?.mapRenderer?.mapId == null || !engine._getAllInteractives || !engine.attackActor)
      return this.show('Espera a que el mapa esté disponible.');
    this.profile = s.profileId;
    this.map = engine.mapRenderer.mapId;
    this.wins = 0;
    this.phase = 'ready';
    this.deadline = Date.now()+20000;
    this.notBefore = Date.now()+500;
    this.returned = false;
    this.triedCenters = new Set();
    this.centerMoves = 0;
    s.Farmer.cancelReturn();
    this.listen('GameFightStartingMessage',()=>{
      if (this.phase !== 'engage') return this.stop('Se inició otro combate. Secuencia detenida.');
      this.phase = 'fight';
      this.show('Combate en curso.');
    });
    this.listen('GameFightEndMessage',e=>{
      if (this.phase !== 'fight') return;
      const result = e?.results?.find(r=>r.id == this.profile);
      if (result?.outcome !== 2) return this.stop('Sin victoria confirmada. Secuencia detenida.');
      this.wins++;
      if (this.onVictory?.(e)) return;
      this.phase = 'return';
      this.returned = true;
      this.triedCenters.clear();
      this.centerMoves = 0;
      this.deadline = Date.now()+45000;
      this.notBefore = Date.now()+2000;
      this.show('Victoria. Esperando la vuelta al mapa…');
    });
    for (const name of ['CharactersListMessage','CharacterSelectedSuccessMessage','disconnect','DisconnectedMessage']) {
      this.listen(name,()=>this.stop('Sesión cambiada. Secuencia detenida.'));
    }
    this.show('Comprobando el mapa…');
    this.poll();
  }

  groups() {
    return (this.win.isoEngine._getAllInteractives() || []).filter(actor=>{
      const group = actor?.data?.staticInfos;
      const main = group?.mainCreatureLightInfos;
      return actor.actorId < 0 && !group?.underlings?.length &&
        Number(main?.creatureGenericId ?? main?.staticInfos?.creatureGenericId) === MONSTER;
    });
  }

  centerCell(origin, minOpen=3, minSpace=5) {
    const {mapRenderer:map,actorManager} = this.win.isoEngine;
    const grid = this.win.utils?.mapPoint;
    const mover = this.win.Dofucks.Mover;
    if (!grid || !map.isWalkable || !map.map?.cells || !Number.isInteger(origin)) return null;
    const occupied = new Set(Object.values(actorManager.actors || {})
      .filter(actor=>actor && actor.actorId != this.profile).map(actor=>Number(actor.cellId)));
    const walkable = cell=>cell===origin || (map.map.cells[cell] && map.isWalkable(cell) &&
      !occupied.has(cell) && mover.isCellFree(cell));
    // Search only connected cells, using the same 14-column staggered grid as the map.
    const queue = [origin], seen = new Set(queue);
    let best = null;
    for (let i=0; i<queue.length; i++) {
      const cell = queue[i];
      const neighbors = grid.getNeighbourCells(cell);
      for (const next of neighbors) {
        if (seen.has(next) || !walkable(next)) continue;
        queue.push(next);
        seen.add(next);
      }
      const row = Math.floor(cell/14), col = 2*(cell%14)+(row%2);
      const radius = Math.hypot(col-13.5,row-19.5);
      if (radius>10 || this.triedCenters.has(cell) || !map.isWalkable(cell)) continue;
      const open = neighbors.filter(walkable).length;
      if (open<minOpen) continue;
      const space = grid.getNeighbourCells(cell,true).filter(walkable).length;
      if (space<minSpace) continue;
      if (cell===origin && radius<=3.5 && open===4) return origin;
      const score = radius + (4-open)*2 + (8-space)*0.7;
      if (!best || score<best.score) best={cell,score};
    }
    return best?.cell ?? null;
  }

  centerBeforeUse(actor, {minOpen, minSpace, item='Abrákllota'}={}) {
    const origin = Number(actor.cellId);
    const cell = this.centerCell(origin,minOpen,minSpace);
    if (cell == null || (cell !== origin && this.centerMoves >= 3)) {
      this.stop('No encontré una zona central despejada. No se usó otra '+item+'.');
      return false;
    }
    if (cell===origin) return true;
    this.phase = 'center';
    this.centerMoves++;
    this.triedCenters.add(cell);
    this.deadline = Date.now()+18000;
    this.show('Volviendo al centro · casilla '+cell);
    this.win.Dofucks.Mover.goToCell(cell,(error,reached)=>{
      if (this.phase!=='center' || this.win.Dofucks.Farmer.abrak!==this) return;
      this.destination = !error && reached==cell ? cell : null;
      this.phase = 'arrival';
      this.notBefore = Date.now()+500;
      this.deadline = Date.now()+4000;
    },false);
    return false;
  }

  poll() {
    if (!this.phase) return;
    try { this.step(); }
    catch (error) {
      console.warn('[Abrákllota]',error);
      return this.stop('No se pudo confirmar la acción. Revisa el mapa y el inventario.');
    }
    if (this.phase) this.timer = setTimeout(()=>this.poll(),350);
  }

  step() {
    const {Dofucks:s,isoEngine:engine,gui} = this.win;
    const now = Date.now();
    if (s.Farmer.abrak !== this || s.profileId !== this.profile || gui.playerData.id != this.profile ||
        !s.Fighter.configured || s.Fighter.skipTurn || !s.Fighter.spellsToUse.length || !s.Farmer.routeRunning || s.Path?.action !== this.action)
      return this.stop('Cambió la configuración de combate o el personaje.');
    if (this.phase === 'fight') return;
    if (now >= this.deadline) {
      const reason = {center:'El movimiento al centro no terminó. No se usó otra Abrákllota.',
        arrival:'No se confirmó la llegada al centro. No se usó otra Abrákllota.',spawn:'No se confirmó el consumo y la aparición del Abráknido. Comprueba las condiciones de uso.',
        engage:'No se inició la pelea. Comprueba el acceso al grupo.',rest:'No se confirmó la recuperación de vida.'};
      return this.stop(this.timeoutReason?.(this.phase) || reason[this.phase] || 'El mapa no está listo. Secuencia detenida.');
    }
    if (this.phase === 'return' && now >= this.notBefore && !this.fighting()) {
      s.Utils.closeWindow('FightEndWindow');
      this.phase = 'ready';
      this.notBefore = now+800;
      return;
    }
    if (this.fighting() || now < this.notBefore || this.win.foreground?.lockMap?.loadMap) return;
    if (engine.mapRenderer?.mapId == null) return;
    if (engine.mapRenderer.mapId != this.map) return this.stop('Cambiaste de mapa. Secuencia detenida.');
    if (this.phase === 'engage' || this.phase === 'rest' || this.phase === 'center') return;
    if (s.isFull || s.isLocked) return this.stop('Inventario lleno o bloqueado.');
    const actor = engine.actorManager?.userActor;
    if (!actor || actor.actorId != this.profile || actor.moving || actor.isLocked || actor.isDisplayed === false) return;

    if (engine.isMovementWaitingForConfirmation) return;
    if (this.phase === 'arrival') {
      if (this.destination != null && Number(actor.cellId)!==this.destination) return;
      if (this.destination != null) this.triedCenters.delete(this.destination);
      this.phase = 'ready';
      this.deadline = now+20000;
    }
    if (this.phase === 'ready' && s.Sitter?.isLowLife()) {
      this.phase = 'rest';
      this.deadline = now+600000;
      this.show('Recuperando vida…');
      s.Sitter.sitAndWait(()=>{
        if (this.phase !== 'rest') return;
        this.phase = 'ready';
        this.deadline = Date.now()+20000;
      });
      return;
    }
    this.processGroup(actor);
  }

  processGroup(actor) {
    const engine = this.win.isoEngine, now = Date.now();
    const groups = this.groups();
    if (groups.length > 1) return this.stop('Hay varios Abráknidos invocados. No puedo distinguir el tuyo.');
    if (this.phase === 'spawn') {
      const consumed = this.before-this.count();
      if (consumed < 0 || consumed > 1) return this.stop('La cantidad cambió de forma inesperada.');
      if (consumed !== 1 || !groups.length) return;
    }
    if (groups.length && this.phase === 'ready' && this.returned) {
      return this.stop('Ya hay otro Abráknido invocado. Comprueba el mapa antes de continuar.');
    }
    if (groups.length) {
      this.phase = 'engage';
      this.deadline = now+25000;
      this.show('Atacando al Abráknido invocado…');
      engine.attackActor(groups[0].actorId);
      return;
    }
    if (this.phase !== 'ready') return;
    const item = this.stacks()[0];
    if (!item) return this.stop('No quedan Abrákllotas.');
    if (!this.centerBeforeUse(actor)) return;
    this.before = this.count();
    this.phase = 'spawn';
    this.deadline = now+15000;
    this.show('Usando una Abrákllota. Esperando al Abráknido…');
    this.win.dofus.sendMessage('ObjectUseMessage',{objectUID:item.objectUID});
  }
}
