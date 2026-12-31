import ZaapTravel from './ZaapTravel';

// Southern entrance. The eastern edge of the jungle has no walkable crossing.
const maps = [154642,154643,155155,155667,156179,156180,156692,156693,157205,63965696];
const directions = ['bottom','left','left','left','bottom','left','bottom','left','top'];

export default class JungleAccess extends ZaapTravel {
  constructor(win,finish) {
    const destination = {mapId:maps[0],name:'Aldea Costera [-46,18]'};
    super({
      win, profile:win.Dofucks.profileId,
      here:()=>this.mapId(),
      progress:()=>'Oscura Jungla',
      cheapestZaap(list) {
        if (!Array.isArray(list.costs)) return null;
        const i=list.costs.findIndex((cost,j)=>
          (list._maps?.[j]?.id ?? list.mapIds?.[j])===destination.mapId &&
          list.destTeleporterType?.[j]===0 && Number.isSafeInteger(cost) && cost>=0);
        return i<0 ? null : {...destination,cost:list.costs[i]};
      }
    },finish,destination);
  }

  start() {
    const index=maps.indexOf(this.mapId());
    if (index<0) return super.start();
    this.guard(()=>this.walk(index));
  }

  cancel() {
    super.cancel();
    this.releaseStep?.();
  }

  walk(index) {
    clearTimeout(this.timer);
    this.phase='walk';
    const {Mover,Farmer,Path}=this.win.Dofucks;
    if (this.mapId()!==maps[index]) return this.end('Cambio de mapa inesperado rumbo a Oscura Jungla.');
    if (!this.free() || this.win.Dofucks.Bank?.busy?.()) {
      this.waitUntil ??= Date.now()+10000;
      if (Date.now()>=this.waitUntil) return this.end('El mapa o el personaje siguen ocupados.');
      this.timer=setTimeout(()=>this.guard(()=>this.walk(index)),350);
      return;
    }
    this.waitUntil=null;
    if (index===directions.length) {
      if (Path.getPathIndex()<0) return this.end('No se confirmó la entrada a Oscura Jungla.');
      Path.pathIndex=Path.path.indexOf('-51,20');
      return this.end();
    }
    const direction=directions[index];
    const cell=Mover.getClosestCellToChangeMap(direction);
    if (!Number.isInteger(cell?.cellId)) return this.end('Sin salida accesible a Oscura Jungla en el paso '+(index+1)+'.');
    Farmer.onRouteState?.(true,'Caminando a Oscura Jungla · paso '+(index+1)+' de '+directions.length);
    this.timer=setTimeout(()=>this.end('No se confirmó el cambio de mapa rumbo a Oscura Jungla.'),30000);
    this.releaseStep=Mover.changeMap(direction,cell.cellId,()=>{
      this.guard(()=>this.walk(index+1));
    },()=>this.end('No se pudo alcanzar la salida hacia Oscura Jungla.'),()=>this.closed);
  }
}
