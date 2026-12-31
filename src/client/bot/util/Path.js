// Cañón Salvaje interior. Walking onto graphic 18030 triggers the transition.
const canyonDoors = {
  37229056: {right:[24,37227520]},
  37227520: {left:[536,37229056],top:[40,37224448]},
  37224448: {bottom:[542,37227520],right:[265,37225984]},
  37225984: {left:[266,37224448]}
};

class Path {
  constructor(win) {
    this.window = win;
    this.Mover = win.Dofucks.Mover;
    this.moving = false;
    this.pending = null;
    this.setPath([]);
  }

  static normalize(points) {
    if (points?.access === 'oscura-jungla' && Array.isArray(points.points)) {
      const route = Path.normalize(points.points);
      return route?.includes('-51,20') ? {access:points.access,points:route} : null;
    }
    if (points && !Array.isArray(points) && ['abrakllota','arena-dragocerdo','dragocerdo','minotauroro','gelatinas','archis','krtek'].includes(points.action) &&
        Object.keys(points).length === 1) return {action:points.action};
    if (!Array.isArray(points)) return null;
    const route = [];
    let previous;
    for (const point of points) {
      if (typeof point !== 'string' || !/^-?\d+,-?\d+$/.test(point.trim())) return null;
      const [x, y] = point.split(',').map(Number);
      if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return null;
      if (previous) {
        const distance = Math.abs(previous.x - x) + Math.abs(previous.y - y);
        if (distance > 1) return null;
        if (!distance) continue;
      }
      route.push(x + ',' + y);
      previous = {x,y};
    }
    return route.length >= 2 ? route : null;
  }

  cancel() {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    this.moving = false;
    this.pathIndex = pending.previous;
    clearTimeout(pending.timer);
    pending.release?.();
  }

  setPath(path) {
    this.cancel();
    const route = Path.normalize(path);
    this.action = route?.action || null;
    this.world = null;
    this.access = route?.access || null;
    this.path = Array.isArray(route) ? route : route?.points || [];
    this.pathIndex = 0;
    this.isLost = true;
  }

  startWorld() {
    if (!this.world || this.world.profile!==this.window.Dofucks.profileId) {
      const ArchiWorld = require('./ArchiWorld').default;
      this.world = new ArchiWorld(this.window);
    }
    this.world.resume();
  }

  getPathIndex() {
    if (this.action==='archis') return this.world?.here()!=null ? 0 : -1;
    const current = this.Mover.getMapCoordinates();
    if (!current) return -1;
    // Only the next expected visit distinguishes repeated maps on the return leg.
    for (let offset = 0; offset < this.path.length; offset++) {
      const i = (this.pathIndex + offset) % this.path.length;
      const pos = this.Mover.parsePosition(this.path[i]);
      if (pos && current.x == pos.x && current.y == pos.y) return i;
    }
    return -1;
  }

  getNextPathIndex() {
    const index = this.getPathIndex();
    this.isLost = index < 0;
    if (this.isLost) return -1;
    const current = this.Mover.getMapCoordinates();
    for (let step = 1; step < this.path.length; step++) {
      const next = (index + step) % this.path.length;
      const pos = this.Mover.parsePosition(this.path[next]);
      if (!pos) return -1;
      const distance = Math.abs(current.x - pos.x) + Math.abs(current.y - pos.y);
      if (distance) return distance === 1 ? next : -1;
    }
    return -1;
  }

  getNextDirection() {
    const next = this.getNextPathIndex();
    if (next < 0) return false;
    this.pathIndex = next;
    return this.Mover.getDirection(this.Mover.parsePosition(this.path[next]), this.Mover.getMapCoordinates());
  }

  goToNextMap(callback) {
    if (this.moving) return;
    const pending = {previous:this.pathIndex};
    this.pending = pending;
    this.moving = true;
    const expired = () => this.pending !== pending;
    const finish = error => {
      if (expired()) return;
      this.pending = null;
      this.moving = false;
      clearTimeout(pending.timer);
      pending.release?.();
      if (error) this.pathIndex = pending.previous;
      callback(error);
    };
    try {
      const step = this.world?.next();
      if (step?.error && this.world.retryBlocked()) {
        pending.timer = setTimeout(()=>finish(),1500);
        return;
      }
      if (step?.error && this.world.finished && this.world.hasPendingZone()) {
        const ZaapTravel = require('./ZaapTravel').default;
        const travel = new ZaapTravel(this.world,finish);
        pending.release = ()=>travel.cancel();
        travel.start();
        return;
      }
      if (step?.error) return finish(step.error);
      const direction = step?.direction ?? this.getNextDirection();
      if (!direction) {
        return finish(this.isLost ? 'Ruta en pausa. Entra en un mapa del recorrido.' : 'Fin de la ruta. No hay un paso de regreso.');
      }
      const engine = this.window.isoEngine;
      const here = () => Number(engine?.mapRenderer?.mapId ?? engine?.mapRenderer?.map?.id);
      const passage = !step && canyonDoors[here()]?.[direction];
      if (passage) {
        const [door,target] = passage;
        if (!this.Mover.getIndoorCells().includes(door))
          return finish('Cañón Salvaje · No se encontró la flor de la casilla ' + door + '.');
        const loaded = () => {
          if (expired()) return;
          const arrived = here();
          finish(arrived===target ? undefined :
            'Cañón Salvaje · La flor ' + door + ' llevó al mapa ' + arrived + ' en lugar de ' + target + '.');
        };
        pending.release = () => engine.removeListener ? engine.removeListener('mapLoaded',loaded) : engine.off?.('mapLoaded',loaded);
        engine.once('mapLoaded',loaded);
        pending.timer = setTimeout(()=>finish('Cañón Salvaje · No se confirmó el paso por la flor ' + door + '.'),30000);
        this.Mover.goToCell(door,(error,reached)=>{
          if (!expired() && (error || reached != door)) {
            // The map transition can interrupt the walking callback.
            clearTimeout(pending.timer);
            pending.timer = setTimeout(()=>finish('Cañón Salvaje · No se pudo pisar la flor ' + door + '.'),5000);
          }
        },false);
        return;
      }
      const cell = step?.cell ?? this.Mover.getClosestCellToChangeMap(direction);
      if (!Number.isInteger(cell?.cellId)) {
        return finish('Ruta en pausa. No hay una salida accesible hacia el siguiente mapa.');
      }
      pending.timer = setTimeout(() => finish('Ruta en pausa. El cambio de mapa tardó demasiado.'), 30000);
      const release = this.Mover.changeMap(direction, cell.cellId,
        () => {
          if (expired()) return;
          if (step && this.world.here()!==step.target) return finish('Cambio de mapa inesperado. Revisa la posición.');
          if (step?.detour && this.world.detour) this.world.detour.index++;
          this.world?.resetScan();
          finish();
        }, () => finish('Ruta en pausa. No se pudo alcanzar la salida.'), expired);
      if (typeof release === 'function') {
        if (expired()) release();
        else pending.release = release;
      }
    } catch (error) {
      if (expired()) throw error;
      console.error('[Ruta]', error);
      finish('Ruta en pausa. No se pudo cambiar de mapa.');
    }
  }
}

export default Path;
