// Touch 1.75.2, subarea 858. Only the six mining rooms, all at [-20,-34].
// Walkable passage markers (graphic 18030). Their destinations are learned on arrival.
const passages = {
  50596355: [248,270,415],
  50596357: [198,303,488],
  50596359: [387,529],
  50597379: [211,463],
  50597381: [211,397,487],
  50597383: [502,550]
};
const count = Object.keys(passages).length;
const minerals = {24:'Hierro',25:'Cobre',26:'Bronce',28:'Kobalto',29:'Plata',30:'Oro',
  31:'Bauxita',55:'Estaño',56:'Manganeso',161:'Dolomita',162:'Silicato',192:'Obsidiana'};
const minute = 60000;
const duration = ms => {
  const seconds = Math.max(0,Math.ceil(ms/1000));
  return Math.floor(seconds/60)+' min '+seconds%60+' s';
};

export default class Krtek {
  constructor(win) {
    this.win = win;
    this.farmer = win.Dofucks.Farmer;
    this.links = new Map();
    this.visited = new Set();
    this.profile = win.Dofucks.profileId;
    this.key = 'dfks_krtek_times_v1_'+this.profile;
    this.samples = new Map();
    this.rooms = new Map();
    this.picks = [];
    this.retryAfter = 0;
    try {
      const saved = JSON.parse(win.localStorage?.getItem(this.key) || '{}');
      for (const skill of Object.keys(minerals)) {
        const rows = saved?.[skill];
        if (Array.isArray(rows)) this.samples.set(Number(skill),rows.filter(row=>
          Number.isFinite(row?.ms) && row.ms>=5000 && row.ms<=2*60*minute &&
          typeof row.direct==='boolean').slice(-30));
      }
    } catch { this.memoryOnly = true; }
  }

  here() {
    const renderer = this.win.isoEngine.mapRenderer;
    const id = Number(renderer?.mapId ?? renderer?.map?.id);
    return passages[id] ? id : null;
  }

  cancel() {
    this.pending = null;
  }

  hasMinerals() {
    const skills = require('../db/Skills').default;
    return this.farmer.Harvester.useSkills.some(id=>skills[id]?.parentJobId===24);
  }

  report(message) {
    this.picks = this.picks.filter(t=>t>Date.now()-60*minute);
    this.farmer.onRouteState?.(true,'Krtek · ' + this.visited.size + '/' + count +
      ' salas · ' + this.picks.length + ' vetas en la última hora · ' + message);
  }

  collected(element,skill,uid) {
    const room = this.rooms.get(this.here());
    if (!room || !minerals[skill] || this.pending) return;
    const now = Date.now();
    room.veins.set(String(element),{skill,uid,picked:now,absent:now,local:true});
    room.productive = true;
    this.picks.push(now);
    this.report(minerals[skill]+' · veta recogida');
  }

  estimate(skill) {
    const rows = this.samples.get(skill) || [];
    const exact = rows.filter(r=>r.direct);
    const use = exact.length ? exact : rows;
    const ms = use.length ? Math.round(use.reduce((sum,r)=>sum+r.ms,0)/use.length) : null;
    return {ms,direct:exact.length>0};
  }

  learn(vein,now) {
    // Outside this room we only know the interval between the last absence and the next sighting.
    const direct = vein.local && now-vein.absent<=15000;
    const ms = Math.round((direct ? now : (vein.absent+now)/2)-vein.picked);
    if (ms<5000 || ms>120*minute) return;
    const rows = this.samples.get(vein.skill) || [];
    rows.push({ms,direct});
    if (rows.length>30) rows.splice(Math.max(0,rows.findIndex(r=>!r.direct)),1);
    this.samples.set(vein.skill,rows);
    try {
      this.win.localStorage.setItem(this.key,JSON.stringify(Object.fromEntries(this.samples)));
    } catch { this.memoryOnly = true; }
  }

  scan(id,renderer,now) {
    let room = this.rooms.get(id);
    if (!room) {
      room = {veins:new Map(),empty:0,check:0};
      this.rooms.set(id,room);
    }
    const skills = require('../db/Skills').default;
    const types = new Map(Object.keys(minerals).map(k=>[Number(skills[k]?.interactiveId),Number(k)]));
    const live = new Map();
    for (const elem of Object.values(renderer.interactiveElements)) {
      if (elem?.elementId==null) continue;
      const key = String(elem.elementId);
      const enabled = elem.enabledSkills?.find(s=>minerals[s?.skillId]);
      const skill = Number(enabled?.skillId ?? elem.disabledSkills?.find(s=>minerals[s?.skillId])?.skillId ??
        types.get(Number(elem.elementTypeId)));
      if (!minerals[skill]) continue;
      if (!room.veins.has(key)) room.veins.set(key,{skill,absent:now});
      if (enabled) live.set(key,enabled);
    }
    for (const [key,vein] of room.veins) {
      const enabled = live.get(key);
      if (!enabled) {
        vein.absent = now;
        vein.depleted = true;
      } else if (vein.picked && now-vein.picked>=5000 &&
          (vein.depleted || !vein.local || enabled.skillInstanceUid!==vein.uid)) {
        this.learn(vein,now);
        room.veins.set(key,{skill:vein.skill,absent:now});
      }
    }
    return room;
  }

  // The first check is a probe, not a presumed respawn time. Back off after empty visits.
  chooseRoom(id,cell,now) {
    const selected = new Set(this.farmer.Harvester.useSkills.map(Number));
    let best, earliest = Infinity;
    for (const [dest,room] of this.rooms) {
      if (dest===id) continue;
      const veins = [...room.veins.values()].filter(v=>selected.has(v.skill));
      if (!veins.length && room.veins.size) continue;
      let due = 0, first = Infinity;
      for (const v of veins) {
        const estimate = this.estimate(v.skill).ms;
        const when = v.picked ? v.picked+(estimate || 3*minute) : v.absent+(estimate || 3*minute);
        const ready = Math.max(when,room.check,this.retryAfter);
        first = Math.min(first,ready);
        if (ready<=now) due++;
      }
      if (!veins.length) {
        first = Math.max(room.check,room.left+6*minute,this.retryAfter);
        if (first<=now) due=1;
      }
      earliest = Math.min(earliest,first);
      if (!due) continue;
      const path = this.next(id,cell,dest);
      if (!path) continue;
      const score = (due+Math.min(10,(now-first)/minute))/path.steps;
      const known = veins.length>0;
      if (!best || (known && !best.known) || (known===best.known && score>best.score))
        best = {dest,door:path.door,score,known};
    }
    return {best,earliest};
  }

  near(id,cell) {
    const distance = c => this.win.utils.losDetector.getCellDistance(cell,c);
    const [first,second] = [...passages[id]].sort((a,b)=>distance(a)-distance(b));
    return distance(first)<=3 && distance(first)<distance(second) ? first : null;
  }

  // Prefer confirmed paths to unvisited rooms. Only explore while some are unknown.
  next(start,cell,target) {
    const queue = [{id:start,steps:0}], seen = new Set([start]);
    let explore;
    for (const {id,first,steps} of queue) {
      const doors = passages[id].filter(c=>id!==this.entry || c!==this.returnCell);
      if (id===start) {
        const distance = c => this.win.utils.losDetector.getCellDistance(cell,c);
        doors.sort((a,b)=>distance(a)-distance(b));
      }
      for (const door of doors) {
        const dest = this.links.get(id+'/'+door);
        if (!dest) {
          if (explore==null) explore = first ?? door;
          continue;
        }
        if (seen.has(dest)) continue;
        if (target===dest) return {door:first ?? door,steps:steps+1};
        if (!target && !this.visited.has(dest)) return first ?? door;
        seen.add(dest);
        queue.push({id:dest, first:first ?? door,steps:steps+1});
      }
    }
    return target ? null : explore;
  }

  process() {
    const {isoEngine:engine,gui,Dofucks:s} = this.win;
    const id = this.here(), actor = engine.actorManager?.userActor;
    const stop = reason => this.farmer.stopRoute('Krtek · ' + reason);
    if (!id || this.profile!==s.profileId || gui.playerData.id!=this.profile)
      return stop('cambió el personaje o salió de la mina.');
    const pending = this.pending;
    if (pending && Date.now()>pending.until)
      return stop('no se confirmó el paso ' + pending.door + ' en el mapa ' + pending.from + '.');
    if (!actor || actor.cellId==null || actor.actorId!=this.profile || actor.isDisplayed===false ||
        actor.moving || actor.isLocked || engine.isMovementWaitingForConfirmation ||
        this.win.foreground?.lockMap?.loadMap || gui.playerData.isInDialog ||
        !engine.mapRenderer.interactiveElements || !engine.mapRenderer.identifiedElements)
      return this.farmer.schedule(450);
    if (pending) {
      if (pending.from===id) return this.farmer.schedule(350);
      this.pending = null;
      this.links.set(pending.from+'/'+pending.door,id);
      const back = this.near(id,actor.cellId);
      if (back!=null && !this.links.has(id+'/'+back)) this.links.set(id+'/'+back,pending.from);
      this.hops = this.visited.has(id) && this.target!==id ? this.hops+1 : 0;
      if (this.hops>count*3) return stop('sin llegar a otra sala. Revisa el mapa ' + id + '.');
      this.last = id;
      return this.farmer.schedule(800);
    }
    if (this.last && this.last!==id) return stop('cambio de sala manual. Vuelve a pulsar iniciar.');
    if (!this.entry) {
      this.entry = this.last = id;
      this.hops = 0;
      // Start at the arrival point after the boss. Avoid walking back out of the mine.
      this.returnCell = this.near(id,actor.cellId);
    }
    if (!this.visited.has(id)) {
      this.visited.add(id);
      this.report('buscando minerales');
    }
    const now = Date.now(), room = this.scan(id,engine.mapRenderer,now);
    this.resting = false;
    if (this.farmer.processHarvest()) return;
    let door;
    if (this.visited.size===count) {
      if (this.target===id) {
        this.target = null;
        if (!room.productive) {
          room.empty++;
          this.retryAfter = now+minute;
        }
      }
      if (this.target) {
        door = this.next(id,actor.cellId,this.target)?.door;
        if (door==null) this.target=null;
      }
      if (!this.target) {
        const {best,earliest} = this.chooseRoom(id,actor.cellId,now);
        if (!best) {
          if (earliest<=now) return stop('sin conexión conocida con la sala pendiente.');
          this.resting = true;
          this.farmer.Harvester.waiting = true;
          const times = this.farmer.Harvester.useSkills.map(skill=>{
            const {ms,direct}=this.estimate(Number(skill));
            return ms ? minerals[skill]+' '+(direct?'':'≈ ')+duration(ms) : null;
          }).filter(Boolean);
          this.farmer.Harvester.report((times.length ? 'Reaparición media · '+times.join(' · ') :
            'Aprendiendo tiempos de reaparición…')+(this.memoryOnly?' · solo esta sesión':''));
          this.report(Number.isFinite(earliest) ? 'en espera · próxima revisión en '+duration(earliest) :
            'esperando minerales en esta sala');
          return this.farmer.schedule(Math.min(10000,earliest-now));
        }
        this.target = best.dest;
        door = best.door;
      }
    } else door = this.next(id,actor.cellId);
    if (door==null) return stop('sin paso interior disponible en ' + id + '.');
    if (room.productive) room.empty=0;
    room.productive = false;
    room.left = now;
    room.check = now + (room.empty ? Math.min(12,2**room.empty) : 1)*minute;
    for (const vein of room.veins.values()) vein.local=false;
    this.report(this.target ? 'hacia la sala '+this.target+' · disponibilidad estimada' :
      'explorando · paso '+door);
    this.pending = {from:id,door,until:Date.now()+25000};
    try {
      const step = this.pending;
      s.Mover.goToCell(door,(error,reached)=>{
        if (this.pending===step && (error || reached!=door)) step.until=Math.min(step.until,Date.now()+4000);
      },false);
    } catch {
      return stop('no se pudo caminar hasta el paso ' + door + '.');
    }
    this.farmer.schedule(350);
  }
}
