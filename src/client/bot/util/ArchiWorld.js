// Outdoor map IDs matter here: several zones share identical world coordinates.
// Only an actual exit on the loaded map creates a directed edge.
import atlas from './ArchiMaps.json';

const habitats = new Set(atlas.habitat);
const rare = new Set(atlas.rare);
const mapsByZone = new Map();
for (const [mapId,zone] of Object.entries(atlas.maps)) {
  if (!mapsByZone.has(zone)) mapsByZone.set(zone,[]);
  mapsByZone.get(zone).push(Number(mapId));
}

export default class ArchiWorld {
  constructor(win) {
    this.win = win;
    this.graph = new Map();
    this.zones = new Set();
    this.profile = win.Dofucks.profileId;
    this.key = this.profile == null ? null : 'dfks_archis_world_v1_'+this.profile;
    this.blocked = new Set();
    this.retried = new Set();
    this.attemptedCrossings = new Set();
    this.restore();
    this.resetScan();
  }

  restore() {
    if (!this.key) return;
    try {
      const rows = JSON.parse(this.win.localStorage?.getItem(this.key) || '[]');
      if (!Array.isArray(rows)) throw Error('Registro inválido');
      for (const [id,links] of rows) {
        if (!Number.isInteger(id) || atlas.maps[id]==null || !Array.isArray(links)) continue;
        const exits = new Map(links.filter(([dir,to])=>['top','bottom','left','right'].includes(dir) &&
          Number.isInteger(to) && to!==id && atlas.maps[to]!=null));
        this.graph.set(id,exits);
        if (habitats.has(atlas.maps[id])) this.zones.add(atlas.maps[id]);
      }
    } catch {
      this.unreadable = true;
      this.memoryOnly = true;
    }
  }

  save() {
    if (!this.key || this.unreadable || this.win.Dofucks.profileId!==this.profile) return;
    try {
      const rows = Array.from(this.graph,([id,exits])=>[id,Array.from(exits)]);
      this.win.localStorage.setItem(this.key,JSON.stringify(rows));
      this.memoryOnly = false;
    } catch {
      this.memoryOnly = true;
    }
  }

  resume() {
    this.finished = false;
    this.focus = null;
    this.blocked.clear();
    this.retried.clear();
    this.attemptedCrossings.clear();
    // A manual zone change invalidates any unfinished river crossing.
    if (this.detour?.steps[this.detour.index]?.from!==this.here()) this.detour = null;
    this.resetScan();
  }

  resetProgress() {
    if (!this.key || this.profile!==this.win.Dofucks.profileId || this.win.Dofucks.Farmer.routeRunning) return false;
    try { this.win.localStorage.removeItem(this.key); } catch { return false; }
    this.graph.clear();
    this.zones.clear();
    this.unreadable = this.memoryOnly = false;
    this.detour = null;
    this.resume();
    return true;
  }

  here() {
    const renderer = this.win.isoEngine?.mapRenderer;
    const id = Number(renderer?.mapId ?? renderer?.map?.id ?? this.win.gui.playerData.position?.mapId);
    return atlas.maps[id] != null ? id : null;
  }

  resetScan() {
    this.signature = null;
    this.checks = 0;
  }

  refreshBank() {
    const id=this.here();
    for (const direction of Object.keys(this.win.Dofucks.Mover.direction)) {
      const key=id+'-'+direction;
      if (!this.retried.has(key)) this.blocked.delete(key);
    }
  }

  isRare(creature) {
    return rare.has(Number(creature?.creatureGenericId ?? creature?.staticInfos?.id));
  }

  // A single outdoor map may contain several disconnected walkable areas.
  // Identify each by its lowest cell ID, ignoring transient actors.
  bank(cell) {
    const cells = this.win.isoEngine.mapRenderer.map?.cells;
    if (!Number.isInteger(cell) || !(cells?.[cell]?.l & 1)) return null;
    const area = new Set([cell]);
    for (const current of area) {
      for (const next of this.win.utils.mapPoint.getNeighbourCells(current)) {
        if (cells[next]?.l & 1) area.add(next);
      }
    }
    return this.here()+'-'+Math.min(...area);
  }

  crossing(group) {
    const from = this.bank(this.win.isoEngine.actorManager.userActor.cellId);
    const to = this.bank(group.cellId ?? group._position ?? group.position);
    if (!from || !to || from===to) return null;
    const key = from+'>'+to;
    return {key, steps:atlas.crossings?.[key], to};
  }

  beginCrossing(crossing, monster, label) {
    if (!crossing.steps?.length || this.attemptedCrossings.has(crossing.key)) return false;
    this.attemptedCrossings.add(crossing.key);
    this.detour = {...crossing,monster,label,index:0};
    return true;
  }

  crossingStep(id) {
    const trip = this.detour;
    const step = trip.steps[trip.index];
    const {Mover,Farmer} = this.win.Dofucks;
    const map = this.win.isoEngine.mapRenderer.map;
    if (step?.from===id && Number(map[step.dir+'NeighbourId'])===step.target) {
      const cell = Mover.getClosestCellToChangeMap(step.dir,step.cells);
      if (Number.isInteger(cell?.cellId)) {
        Farmer.onRouteState?.(true,trip.label+' · rodeando el río · '+(trip.index+1)+'/'+trip.steps.length);
        return {direction:step.dir,cell,target:step.target,detour:true};
      }
    }
    this.detour = null;
    return {error:trip.label+' · paso bloqueado durante el rodeo. Revisa la salida.'};
  }

  // Map and actor events can arrive separately. Give newly populated groups a second look.
  ready(groups) {
    const id = this.here();
    const signature = id+'|'+groups.filter(g=>g?.actorId<0 && g.data?.staticInfos?.mainCreatureLightInfos)
      .map(g=>g.actorId).sort().join(',');
    if (this.signature !== signature && this.checks < 5) {
      this.checks++;
      this.signature = signature;
      this.win.Dofucks.Farmer.XPer.report('Revisando grupos en '+atlas.zones[atlas.maps[id]]+'…');
      this.win.Dofucks.Farmer.schedule(900);
      return false;
    }
    if (id!=null && !this.graph.has(id)) this.discover(id);
    return true;
  }

  discover(id) {
    const renderer = this.win.isoEngine.mapRenderer;
    const exits = new Map();
    for (const [direction,cells] of Object.entries(this.win.Dofucks.Mover.direction)) {
      const to = Number(renderer.map[direction+'NeighbourId']);
      if (to===id || atlas.maps[to]==null) continue;
      if (cells.some(cell=>renderer.getChangeMapFlags(cell)?.[direction])) exits.set(direction,to);
    }
    const previous = this.graph.get(id);
    if (!previous || previous.size!==exits.size || [...exits].some(([dir,to])=>previous.get(dir)!==to)) {
      this.graph.set(id,exits);
      this.save();
    }
    const zone = atlas.maps[id];
    if (habitats.has(zone)) this.zones.add(zone);
    if (this.focus==null && habitats.has(zone)) this.focus=zone;
    if (!previous) this.win.Dofucks.Farmer.onZoneProgress?.();
  }

  zoneProgress() {
    const zone=atlas.maps[this.here()];
    const maps=mapsByZone.get(zone);
    if (!maps) return null;
    const checked=maps.reduce((count,id)=>count+Number(this.graph.has(id)),0);
    return {name:atlas.zones[zone],checked,total:maps.length,left:maps.length-checked};
  }

  // Breadth-first search over already checked maps. Prefer finishing the current
  // habitat, then entering another habitat, then discovering connecting paths.
  findStep(start) {
    const seen = new Set([start]);
    const queue = [{id:start,first:null}];
    let habitat, transit;
    for (const {id,first} of queue) {
      for (const [dir,to] of this.graph.get(id)) {
        if (seen.has(to) || this.blocked.has(id+'-'+dir)) continue;
        seen.add(to);
        const step = first || dir;
        if (this.graph.has(to)) {
          queue.push({id:to,first:step});
          continue;
        }
        const zone = atlas.maps[to];
        if (zone===this.focus) return step;
        if (habitats.has(zone)) habitat ??= {step,zone};
        else transit ??= step;
      }
    }
    this.focus = habitat?.zone ?? null;
    return habitat?.step ?? transit;
  }

  progress() {
    return this.graph.size+' mapas revisados · '+this.zones.size+'/'+habitats.size+' zonas con archis visitadas'+
      (this.memoryOnly ? ' · progreso solo en memoria' : '');
  }

  hasPendingZone() {
    return this.zones.size < habitats.size;
  }

  // Use only the current server offer, never a cached price or a prism.
  cheapestZaap(list,origin) {
    if (list?.teleporterType!==0 || !Array.isArray(list.costs)) return null;
    let best=null;
    for (const [i,cost] of list.costs.entries()) {
      const mapId=list._maps?.[i]?.id ?? list.mapIds?.[i];
      const zone=atlas.maps[mapId];
      if (list.destTeleporterType?.[i]!==0 || !Number.isSafeInteger(cost) || cost<0 ||
          !Number.isInteger(mapId) || mapId===origin || this.graph.has(mapId) ||
          !habitats.has(zone) || this.zones.has(zone)) continue;
      if (!best || cost<best.cost) best={mapId,zone,name:atlas.zones[zone],cost};
    }
    return best;
  }

  retryBlocked() {
    if (!this.finished || !this.blocked.size) return false;
    const retry = [...this.blocked].filter(key=>!this.retried.has(key));
    if (!retry.length) return false;
    for (const key of retry) {
      this.retried.add(key);
      this.blocked.delete(key);
    }
    if (!this.findStep(this.here())) {
      for (const key of retry) this.blocked.add(key);
      return false;
    }
    this.finished = false;
    this.resetScan();
    this.win.Dofucks.Farmer.onRouteState?.(true,'Revisando salidas bloqueadas · '+this.progress());
    return true;
  }

  next() {
    const id = this.here();
    if (id==null) return {error:'Mapa exterior no reconocido. Reanuda desde otra zona.'};
    if (this.detour) return this.crossingStep(id);
    this.discover(id);
    const exits = this.graph.get(id);
    while (exits.size) {
      const direction = this.findStep(id);
      if (!direction) break;
      const target = exits.get(direction);
      const cell = this.win.Dofucks.Mover.getClosestCellToChangeMap(direction);
      if (Number.isInteger(cell?.cellId)) {
        if (Number(this.win.isoEngine.mapRenderer.map[direction+'NeighbourId'])!==target)
          return {error:'La salida del mapa cambió. Revisa la posición.'};
        const zone = atlas.maps[id];
        const next = atlas.maps[target];
        const label = next!==zone ? 'Rumbo a '+atlas.zones[next]+' · ' : '';
        this.win.Dofucks.Farmer.onRouteState?.(true,label+this.progress());
        return {direction,cell,target};
      }
      // A river, an obstacle or a group may prevent this crossing.
      this.blocked.add(id+'-'+direction);
    }
    this.finished = true;
    return {error:'Sin caminos nuevos desde aquí · '+this.progress()+
      (this.blocked.size ? ' · '+this.blocked.size+' salidas bloqueadas' : '')+
      '. Puedes ir a otra zona y pulsar ▶ para continuar.'};
  }
}
