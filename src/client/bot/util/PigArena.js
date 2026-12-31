import AbrakLoop from './AbrakLoop';

const PIG = 113, TURQUOISE = 739;
const arenas = new Set([4980736,11796480].flatMap(base =>
  [0,512,1024].flatMap(row => [0,1,2].map(col => base+row+col))));

export default class PigArena extends AbrakLoop {
  constructor(win,report) {
    super(win,report);
    this.action = 'arena-dragocerdo';
  }

  inventory() {
    return Object.values(this.win.gui?.playerData?.inventory?.objects || {});
  }

  stacks() {
    return this.inventory().filter(item => item && [7010,10417].includes(Number(item.objectGID)) &&
      Number(item.position)===63 && Number.isSafeInteger(item.objectUID) &&
      Number.isSafeInteger(item.quantity) && item.quantity>0 &&
      Array.isArray(item.effects) && item.effects.some(effect =>
        Number(effect?.effectId ?? effect?.actionId ?? effect?.effect?.id)===623 &&
        Number(effect?.getParams?.()?.[2] ?? effect?.value)===PIG));
  }

  turquoiseCount() {
    return this.inventory().reduce((sum,o)=>sum+(Number(o?.objectGID)===TURQUOISE ? Number(o.quantity) : 0),0);
  }

  start() {
    if (!arenas.has(Number(this.win.isoEngine?.mapRenderer?.mapId)))
      return this.show('Entra en una sala de la arena de Bonta o Brakmar.');
    this.initialTurquoise=this.turquoiseCount();
    super.start();
  }

  onVictory(event) {
    const drops=event.results.find(r=>r.id==this.profile)?.rewards?.objects;
    if (Array.isArray(drops) && drops.some((item,i)=>Number(Array.isArray(item) ? item[0] :
      item?.objectGID ?? (i%2===0 ? item : null))===TURQUOISE)) {
      this.stop('¡Dofus Turquesa obtenido! Secuencia detenida.');
      return true;
    }
    return false;
  }

  timeoutReason(phase) {
    if (phase==='center' || phase==='arrival') return 'No se confirmó la llegada a una zona despejada. No se abrió otra piedra.';
    if (phase==='spawn') return 'No se confirmó el consumo y la aparición del Dragocerdo. Revisa la arena antes de reiniciar.';
  }

  processGroup(actor) {
    const {isoEngine:engine,gui}=this.win;
    if (!arenas.has(Number(engine.mapRenderer.mapId)) || gui.playerData.isInDialog)
      return this.stop('Revisa la sala de la arena o el diálogo abierto.');
    if (this.turquoiseCount()>this.initialTurquoise) return this.stop('¡Dofus Turquesa en el inventario! Ruta detenida.');
    const actors=engine._getAllInteractives();
    if (!actors) return;
    const groups=Array.from(actors).filter(actor=>{
      const info=actor?.data?.staticInfos;
      return actor?.actorId<0 && [info?.mainCreatureLightInfos,...(info?.underlings || [])].some(m=>
        Number(m?.creatureGenericId ?? m?.staticInfos?.creatureGenericId ?? m?.staticInfos?.id)===PIG);
    });
    if (this.phase==='ready') {
      if (groups.length) return this.stop('Ya hay un Dragocerdo en esta sala. No se abrió otra piedra.');
      const stone=this.stacks()[0];
      if (!stone) return this.stop('No se encontraron más piedras de Dragocerdo en el inventario.');
      if (!this.centerBeforeUse(actor,{minOpen:4,minSpace:8,item:'piedra'})) return;
      this.before=this.count();
      this.uid=stone.objectUID;
      this.quantity=stone.quantity;
      this.previousActors=new Set(Array.from(actors,a=>a?.actorId));
      this.phase='spawn';
      this.deadline=Date.now()+20000;
      this.show('Liberando una piedra de Dragocerdo…');
      this.win.dofus.sendMessage('ObjectUseMessage',{objectUID:this.uid});
      return;
    }
    if (this.phase!=='spawn') return;
    const consumed=this.before-this.count();
    if (consumed<0 || consumed>1 || groups.length>1) return this.stop('Cambio inesperado de piedras o grupos. Revisa la sala.');
    if (!groups.length || consumed!==1) return;
    const remaining=this.inventory().find(o=>o?.objectUID===this.uid)?.quantity ?? 0;
    if (remaining!==this.quantity-1 || this.previousActors.has(groups[0].actorId))
      return this.stop('No se pudo identificar la piedra o el grupo liberado.');
    this.phase='engage';
    this.deadline=Date.now()+25000;
    this.show('Piedra consumida · atacando al Dragocerdo.');
    engine.attackActor(groups[0].actorId);
  }
}
