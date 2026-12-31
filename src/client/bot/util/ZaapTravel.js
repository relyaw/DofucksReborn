// One bounded transfer per exhausted walking route. Path owns cancellation.
export default class ZaapTravel {
  constructor(world,finish,destination=null) {
    this.destination=destination;
    this.world=world;
    this.win=world.win;
    this.finish=finish;
    this.events=this.win.dofus.connectionManager;
    this.listeners=[];
  }

  cancel() {
    this.closed=true;
    clearTimeout(this.timer);
    for (const [name,fn] of this.listeners) this.events.removeListener(name,fn);
    this.listeners=[];
  }

  end(error) {
    if (this.closed) return;
    this.cancel();
    this.finish(error);
  }

  valid() {
    const {Dofucks:s,gui}=this.win;
    return !this.closed && s.profileId!=null && s.profileId===this.world.profile &&
      (this.destination ? s.Farmer.approach===this && s.Path.access==='oscura-jungla' :
        s.Path.world===this.world && s.Path.action==='archis' && s.Farmer.archi?.enabled) &&
      s.Farmer.routeRunning && s.Farmer.XPer.enabled && s.Fighter?.enabled &&
      !s.Fighter.skipTurn && !gui.playerData.isFighting && !s.Bank?.phase &&
      !s.isLocked && !s.Seller?.isSelling;
  }

  guard(fn) {
    if (this.closed) return;
    if (!this.valid()) return this.end('Viaje interrumpido. Comprueba el personaje y la ruta.');
    try { fn(); } catch (err) {
      console.warn('[Zaap]',err);
      this.end('No se pudo confirmar el viaje. Revisa el mapa y el inventario.');
    }
  }

  listen(name,fn) {
    const listener=e=>this.guard(()=>fn(e));
    this.listeners.push([name,listener]);
    this.events.on(name,listener);
  }

  stage(phase,message) {
    this.phase=phase;
    this.deadline=Date.now()+20000;
    this.win.Dofucks.Farmer.onRouteState?.(true,message+' · '+this.world.progress());
    this.wait();
  }

  wait() {
    clearTimeout(this.timer);
    this.timer=setTimeout(()=>this.guard(()=>this.poll()),300);
  }

  mapId() {
    const renderer=this.win.isoEngine.mapRenderer;
    return Number(renderer?.map?.id ?? renderer?.mapId);
  }

  free() {
    const {isoEngine,foreground,gui}=this.win;
    const actor=isoEngine.actorManager?.userActor;
    return actor && actor.actorId==this.world.profile && !actor.moving && !actor.isLocked &&
      actor.isDisplayed!==false && !isoEngine.isMovementWaitingForConfirmation &&
      !foreground?.lockMap?.loadMap && !gui.playerData.isInDialog;
  }

  zaap() {
    const renderer=this.win.isoEngine.mapRenderer;
    for (const elem of Object.values(renderer.interactiveElements || {})) {
      const skill=elem?.enabledSkills?.find(s=>s.skillId===114 && s.skillInstanceUid!=null);
      if (skill && elem.elementId!=null && renderer.identifiedElements?.[elem.elementId]?.position!=null)
        return {id:elem.elementId,skill:skill.skillInstanceUid};
    }
  }

  potions() {
    return Object.values(this.win.gui.playerData.inventory?.objects || {}).filter(o=>
      Number(o?.objectGID)===548 && Number(o.position)===63 && o.quantity>0 && o.objectUID!=null);
  }

  count() {
    return this.potions().reduce((sum,o)=>sum+Number(o.quantity),0);
  }

  start() {
    this.guard(()=>{
      this.source=this.mapId();
      if (!this.source || this.source!==this.world.here() || !this.free() || this.win.Dofucks.Bank?.busy?.())
        return this.end('No se puede viajar con el mapa o el personaje ocupados.');
      this.listen('GameFightStartingMessage',()=>this.end('Viaje interrumpido por un combate.'));
      this.listen('InteractiveUseErrorMessage',e=>{
        if (this.phase==='list' && e.elemId===this.element) this.end('El zaap no está accesible.');
      });
      this.listen('LeaveDialogMessage',()=>{
        if (this.phase==='list') this.end('Se cerró el zaap antes de elegir destino.');
      });
      for (const name of ['ZaapListMessage','TeleportDestinationsListMessage'])
        this.listen(name,list=>this.offer(list));
      const local=this.zaap();
      if (local) return this.open(local);
      if (this.destination) return this.end('Empieza junto a un zaap o en el camino a Oscura Jungla.');
      const potion=this.potions()[0];
      if (!potion) return this.end('Sin Pócimas de recuerdo. Reanuda desde un zaap o una zona nueva.');
      this.before=this.count();
      this.stage('recall','Usando una Pócima de recuerdo para volver al zaap guardado');
      this.win.dofus.sendMessage('ObjectUseMessage',{objectUID:potion.objectUID});
    });
  }

  open(zaap) {
    this.origin=this.mapId();
    this.element=zaap.id;
    this.stage('list','Consultando los destinos del zaap');
    this.win.isoEngine.useInteractive(zaap.id,zaap.skill);
  }

  offer(list) {
    if (this.phase!=='list' || this.mapId()!==this.origin || list?.teleporterType!==0) return;
    const target=this.world.cheapestZaap(list,this.origin);
    if (!target) return this.end(this.destination ? 'El zaap de la Aldea Costera [-46,18] no figura entre los destinos disponibles.' :
      'No hay zaaps desbloqueados en zonas de archis pendientes. '+this.world.progress());
    if (!(this.win.gui.playerData.inventory.kamas>=target.cost))
      return this.end('Faltan kamas para viajar a '+target.name+' ('+target.cost+').');
    this.target=target;
    this.stage('arrival','Viajando a '+target.name+' · '+target.cost+' kamas');
    this.win.dofus.sendMessage('TeleportRequestMessage',{teleporterType:0,mapId:target.mapId});
  }

  poll() {
    if (Date.now()>=this.deadline) {
      const reason={recall:'No se confirmó el regreso y la presencia del zaap guardado.',
        list:'El zaap no confirmó su lista de destinos.',arrival:'No se confirmó la llegada a '+this.target?.name+'.'};
      return this.end(reason[this.phase]+' Viaje detenido sin repetir el consumo.');
    }
    const id=this.mapId();
    if (this.phase==='recall' && id && id!==this.source && this.free() && this.count()===this.before-1) {
      const zaap=this.zaap();
      if (zaap) return this.open(zaap);
    }
    if (this.phase==='list' && id && id!==this.origin) return this.end('Cambió el mapa antes de elegir el zaap.');
    if (this.phase==='arrival' && id===this.target.mapId && this.world.here()===id && this.free()) {
      if (this.destination) return this.walk(0);
      this.world.resume();
      this.world.focus=this.target.zone;
      this.win.Dofucks.Farmer.onRouteState?.(true,'Llegada a '+this.target.name+' · buscando archis');
      return this.end();
    }
    this.wait();
  }
}
