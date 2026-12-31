import ArchiWorld from './ArchiWorld';
import atlas from './ArchiMaps.json';
import coordsById from './QuestCoords.json';

const byPoint=new Map();
for (const [id,point] of Object.entries(coordsById)) {
  const key=point.join(',');
  byPoint.set(key,byPoint.has(key) ? null : Number(id));
}
const types={1:'QuestObjectiveGoToNpc',4:'QuestObjectiveDiscoverMap',6:'QuestObjectiveFightMonster',14:'QuestObjectiveMultiFightMonster'};

const fightTypes = new Set(['QuestObjectiveFightMonster','QuestObjectiveMultiFightMonster','QuestObjectiveFightMonstersOnMap']);
const changes = ['listUpdated','questUpdate','questStarted','questFinished','objectiveValidated',
  'stepValidated','DQStarted','DQFinished','rerollDQ'];

// Read the native journal after the client has joined the character's state with the quest database.
// FINISHED is zero. Missing status is never treated as permission to act.
export function journal(quests) {
  const active = new Map(), done = new Map();
  if (!quests?.initialized) return null;
  for (const book of [quests.standardQuests,quests.dailyQuests,quests.eventQuests]) {
    if (!book) continue;
    for (const id of book.getListOfFinishedQuestsId?.() || Object.keys(book._finished || {})) {
      const q=book.getFinishedQuestById?.(id) || book._finished?.[id];
      done.set(String(id),q?.dbQuest?.nameId || 'Misión #'+id);
    }
    for (const id of book.getListOfActiveQuestsId?.() || Object.keys(book._active || {})) {
      const q=book.getActiveQuestById?.(id) || book._active?.[id];
      if (!q) continue;
      const step=q.dbSteps?.[q.stepId], order=q.dbQuest?.stepIds || [];
      const objectives=(q.objectives || []).map(o=>{
        const def=q.dbObjectives?.[o.objectiveId];
        const count=Number(o.curCompletion || 0), total=Number(o.maxCompletion || 0);
        const point=Number.isInteger(def?.coords?.x) && Number.isInteger(def?.coords?.y) ?
          [def.coords.x,def.coords.y] : coordsById[def?.mapId];
        return {
          id:o.objectiveId, status:o.objectiveStatus, type:types[def?.typeId] || def?._type, parameter:Number(def?.parameters?.[0]),
          text:o.text || 'Objetivo #'+o.objectiveId, count,total,
          location:point ? '['+point.join(',')+']' : '',
          hint:point && byPoint.get(point.join(',')),
          map:Number(def?.mapId) || null,
          key:[id,q.stepId,o.objectiveId,o.objectiveStatus,count].join('/')
        };
      });
      active.set(String(id),{id:String(id),name:q.dbQuest?.nameId || 'Misión #'+id,stepId:q.stepId,
        step:step?.nameId, number:order.indexOf(q.stepId)+1,steps:order.length,objectives});
    }
  }
  return {active:[...active.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name),'es')),
    done:[...done.values()].sort((a,b)=>String(a).localeCompare(String(b),'es'))};
}

export default class Quests {
  constructor(win,report) {
    this.win=win;
    this.report=report;
    this.events=win.dofus.connectionManager;
    this.update=()=>this.publish();
    this.fightStart=()=>{
      if (!this.running) return;
      if (this.phase!=='attack') return this.stop('Combate inesperado. Misiones en pausa.');
      this.phase='fight';
      this.publish('En combate · '+this.current.text);
    };
    this.fightEnd=()=>{
      if (this.phase!=='fight') return;
      this.phase='verify';
      this.deadline=Date.now()+18000;
      this.publish('Comprobando el avance en el diario…');
    };
    this.events.on('GameFightStartingMessage',this.fightStart);
    this.events.on('GameFightEndMessage',this.fightEnd);
  }

  bind() {
    this.reasons={};
    this.stop('');
    for (const event of changes) this.book?.removeListener?.(event,this.update);
    this.profile=this.win.Dofucks.profileId;
    this.book=this.profile==null ? null : this.win.gui.playerData.quests;
    for (const event of changes) this.book?.on?.(event,this.update);
    this.publish('');
  }

  dispose() {
    this.stop('');
    for (const event of changes) this.book?.removeListener?.(event,this.update);
    this.events.removeListener('GameFightStartingMessage',this.fightStart);
    this.events.removeListener('GameFightEndMessage',this.fightEnd);
  }

  publish(message=this.message) {
    this.message=message;
    this.report({data:journal(this.book),running:!!this.running,message,working:this.working,reasons:this.reasons});
  }

  stop(message='Misiones en pausa.') {
    clearInterval(this.timer);
    this.release?.();
    this.release=null;
    if (this.running) this.win.Dofucks.Fighter?.cancelPending();
    this.running=false;
    this.phase=null;
    this.current=this.working=null;
    this.publish(message);
  }

  start(selected) {
    if (this.running) return;
    const s=this.win.Dofucks;
    if (this.profile==null || this.profile!==s.profileId || !journal(this.book)) return this.publish('Esperando el diario del personaje.');
    if (s.Farmer.routeRunning || s.Farmer.isActivated() || s.Path.moving || s.Follower?.isFollowing ||
        s.Bank?.phase || s.isLocked || this.win.gui.playerData.isFighting)
      return this.publish('Pausa la ruta, el seguimiento o la actividad actual antes de continuar.');
    this.graph=new ArchiWorld(this.win).graph;
    this.reasons={};
    this.selected=selected;
    this.visits=new Set();
    this.running=true;
    this.phase='ready';
    this.deadline=Date.now()+18000;
    this.publish('Buscando objetivos pendientes…');
    this.timer=setInterval(()=>this.tick(),550);
  }

  // Use confirmed paths from the character's exploration plus live exits. No zaap or item costs.
  paths(mapId) {
    const renderer=this.win.isoEngine.mapRenderer;
    const queue=[{id:mapId,steps:0}], seen=new Set([mapId]);
    for (const node of queue) {
      const links=node.steps ? this.graph.get(node.id) || [] :
        Object.keys(this.win.Dofucks.Mover.direction).map(d=>[d,Number(renderer.map[d+'NeighbourId'])]);
      for (const [direction,id] of links) {
        if (!id || id<0 || seen.has(id)) continue;
        if (!node.steps && (!this.win.Dofucks.Mover.direction[direction].some(c=>renderer.getChangeMapFlags(c)?.[direction]) ||
            !Number.isInteger(this.win.Dofucks.Mover.getClosestCellToChangeMap(direction)?.cellId))) continue;
        seen.add(id);
        queue.push({id,steps:node.steps+1,dir:node.dir || direction});
      }
    }
    return queue;
  }

  plan(data,mapId) {
    const {isoEngine:engine,Dofucks:s}=this.win;
    this.reasons={};
    const candidates=[];
    let paths;
    for (const quest of data.active) {
      if (this.selected && this.selected!==quest.id) continue;
      for (const o of quest.objectives) {
        if (o.status===0) continue;
        const note=text=>{this.reasons[o.key]=text;};
        if ((o.status!==1 && o.status!==2) || (o.total>0 && o.count>=o.total && o.status!==2)) {
          note('Pendiente de actualización del diario'); continue;
        }
        const npc=o.type==='QuestObjectiveGoToNpc', combat=fightTypes.has(o.type);
        const area=o.type==='QuestObjectiveDiscoverSubArea';
        if (!npc && !combat && !area && o.type!=='QuestObjectiveDiscoverMap') {
          note(o.type==='QuestObjectiveBringItemToNpc' ? 'Entrega de objetos manual' : 'Paso manual'); continue;
        }
        if (o.status===2 && !npc) { note('Pendiente de validación'); continue; }
        if (combat && (!s.Fighter.configured || s.Fighter.skipTurn || !s.Fighter.spellsToUse?.length || s.isFull)) {
          note(s.isFull ? 'Inventario lleno' : 'Activa Combate, selecciona hechizos y desactiva pasar turno'); continue;
        }
        const base={quest,o,steps:0};
        const travel=()=>{
          paths ??= this.paths(mapId);
          const goal=o.map || o.hint;
          const visited=id=>this.visits.has(o.key+'@'+id);
          if (visited(mapId)) return note('Recorrido repetido. Acércate al objetivo');
          let dest=paths.find(p=>goal ? p.id===goal : area && atlas.maps[p.id]===o.parameter);
          if (!dest && coordsById[goal] && coordsById[mapId]) {
            const [x,y]=coordsById[goal];
            const distance=id=>Math.abs(coordsById[id][0]-x)+Math.abs(coordsById[id][1]-y);
            const neighbour=paths.filter(p=>p.steps===1 && coordsById[p.id] && !visited(p.id) &&
              distance(p.id)<distance(mapId)).sort((a,b)=>distance(a.id)-distance(b.id))[0];
            if (neighbour) dest={...neighbour,steps:distance(mapId)};
          }
          if (dest?.dir) candidates.push({...base,...dest,kind:'move'});
          else note(o.location ? 'Sin paso seguro hacia '+o.location : 'Sin camino conocido al destino');
        };
        if ((o.map && o.map!==mapId) || (area && !o.map && atlas.maps[mapId]!==o.parameter)) {
          travel();
          continue;
        }
        if (!npc && !combat) {
          if (!o.map && o.hint && o.hint!==mapId) travel();
          else note(o.map || area || o.hint ? 'Esperando validación del mapa' : 'Mapa sin identificar');
          continue;
        }
        if (!o.parameter) {note('Objetivo sin identificar');continue;}
        if (npc) {
          const person=Object.values(engine.actorManager.actors || {}).find(a=>
            Number(a?.data?.npcData?.id ?? a?.data?.npcId ?? a?.npcId ?? a?.npcData?.id)===o.parameter);
          if (person) candidates.push({...base,person,kind:'talk'});
          else if (!o.map && o.hint && o.hint!==mapId) travel();
          else note('NPC ausente en este mapa');
        } else if (combat) {
          let found=false;
          for (const group of engine._getAllInteractives?.() || []) {
            const info=group?.data?.staticInfos;
            if (!(group?.actorId<0) || !info?.mainCreatureLightInfos) continue;
            const mobs=[info.mainCreatureLightInfos,...(info.underlings || [])];
            const ids=mobs.map(c=>Number(c.creatureGenericId ?? c.staticInfos?.id));
            const xp=s.Farmer.XPer;
            const levels=mobs.map(c=>Number(c.staticInfos?.level ?? c.level ?? c.monsterLevel));
            const total=levels.reduce((a,b)=>a+b,0);
            if (!ids.includes(o.parameter)) continue;
            found=true;
            if (mobs.some(c=>c.staticInfos?.isMiniBoss || c.staticInfos?.isBoss) ||
                ids.some(id=>atlas.rare.includes(id))) {note('Grupo con jefe o archi');continue;}
            if (!Number.isFinite(total) || total<xp.minLvl || total>xp.maxLvl) {
              note('Nivel de grupo fuera del filtro '+xp.minLvl+'–'+xp.maxLvl);continue;
            }
            if (xp.monsterConditions.conditions.some(c=>c.condition==='=' && Number(c.count)===0 &&
                  (c.ids || [c.mobId]).some(id=>ids.includes(Number(id))))) {note('Grupo excluido por el filtro');continue;}
            delete this.reasons[o.key];
            candidates.push({...base,kind:'attack',group});
            break;
          }
          if (!found && !o.map && o.hint && o.hint!==mapId) travel();
          else if (!found) note('Monstruo ausente en este mapa');
        }
      }
    }
    return candidates.sort((a,b)=>a.steps-b.steps || Number(b.quest.id===this.working)-Number(a.quest.id===this.working))[0];
  }

  tick() {
    if (!this.running) return;
    try { this.advance(); } catch (error) {
      console.error('[Misiones]',error);
      this.stop('No se pudo verificar el objetivo. Revisa el diario.');
    }
  }

  advance() {
    const {Dofucks:s,gui,isoEngine:engine}=this.win;
    if (this.profile!==s.profileId || this.book!==gui.playerData.quests || s.Farmer.routeRunning)
      return this.stop('Cambió el personaje o la actividad.');
    if (this.phase==='fight') return;
    if (Date.now()>this.deadline) return this.stop(this.phase==='talk' ?
      'El diálogo necesita una respuesta. Continúa cuando termines de hablar.' :
      'No se confirmó el avance. Revisa el mapa y el objetivo pendiente.');
    const actor=engine.actorManager.userActor;
    const mapId=Number(engine.mapRenderer.map?.id ?? engine.mapRenderer.mapId);
    if (!mapId || !actor || actor.actorId!=this.profile || actor.moving || actor.isLocked || gui.playerData.isFighting ||
        gui.playerData.isInDialog || gui.npcDialogHandler?.inDialog || this.win.foreground?.lockMap?.loadMap ||
        s.isLocked || this.phase==='moving' || this.phase==='attack') return;
    const data=journal(this.book);
    if (!data) return;
    const selected=data.active.find(q=>q.id===this.selected);
    if (this.selected && !selected) return this.stop('La misión ya no figura como activa. Diario actualizado.');
    if (this.current) {
      const q=data.active.find(q=>q.id===this.working);
      if (q?.objectives.some(o=>o.key===this.current.key)) return;
      this.current=null;
      this.phase='ready';
      this.visits.clear();
      this.publish('Avance confirmado. Revisando el siguiente objetivo…');
      this.deadline=Date.now()+18000;
      return;
    }
    if (!data.active.length) return this.stop('No quedan misiones activas en el diario.');
    const plan=this.plan(data,mapId);
    if (!plan) {
      if (this.phase!=='checking') {
        this.phase='checking';
        this.deadline=Date.now()+10000;
        return;
      }
      const counts=new Map();
      for (const reason of Object.values(this.reasons)) counts.set(reason,(counts.get(reason)||0)+1);
      const top=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([reason,n])=>reason+(n>1?' ('+n+')':''));
      return this.stop(top.length ? top.join(' · ')+'. Abre una misión para ver el detalle.' : 'Esperando objetivos activos del diario.');
    }
    const {quest,o,kind}=plan;
    this.working=quest.id;
    this.current=o;
    this.phase=kind;
    this.deadline=Date.now()+18000;
    if (kind==='move') {
      const cell=s.Mover.getClosestCellToChangeMap(plan.dir);
      if (!Number.isInteger(cell?.cellId)) return this.stop('Salida bloqueada hacia '+o.text);
      const next=Number(engine.mapRenderer.map[plan.dir+'NeighbourId']);
      this.visits.add(o.key+'@'+mapId);
      this.phase='moving';
      this.deadline=Date.now()+30000;
      this.publish('En camino · '+o.text+' '+o.location);
      this.release=s.Mover.changeMap(plan.dir,cell.cellId,()=>{
        if (!this.running || this.current!==o) return;
        this.release=null;
        if (Number(engine.mapRenderer.map?.id ?? engine.mapRenderer.mapId)!==next) return this.stop('Destino inesperado.');
        this.phase='ready';
        if (!(o.type==='QuestObjectiveDiscoverMap' || o.type==='QuestObjectiveDiscoverSubArea') || plan.steps>1)
          this.current=null;
        this.deadline=Date.now()+15000;
      },()=>this.stop('No se pudo llegar al mapa.'),()=>!this.running || this.current!==o);
    } else if (kind==='attack') {
      this.publish('Combate de misión · '+o.text);
      engine.attackActor(plan.group.actorId);
    } else {
      const npcId=plan.person.data?.contextualId ?? plan.person.actorId;
      if (npcId==null) return this.stop('NPC sin identificar.');
      const npc=plan.person.data?.npcData ?? plan.person.npcData;
      if (Array.isArray(npc?.dialogMessages) && Array.isArray(npc?.dialogReplies)) gui.npcDialogHandler?.prepareDialog?.(npc);
      this.publish('Hablando con el NPC · '+o.text);
      this.win.dofus.sendMessage('NpcGenericActionRequestMessage',{npcId,npcActionId:3,npcMapId:mapId});
    }
  }
}
