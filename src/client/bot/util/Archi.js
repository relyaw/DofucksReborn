// Perfect soul stones, effect 705. The highest individual level determines capacity.
const power = { 9686: 50, 9687: 100, 9688: 150, 9689: 250, 9690: 1000 };
const gid = c => Number(c.creatureGenericId ?? c.staticInfos?.creatureGenericId ?? c.staticInfos?.id);
const level = c => Number(c.staticInfos?.level ?? c.level ?? c.monsterLevel);

export default class Archi {
  constructor(win, report) {
    this.win = win;
    this.report = report;
    this.farmer = win.Dofucks.Farmer;
    this.events = win.dofus.connectionManager;
    this.mapChange = () => {
      win.Dofucks.Path?.world?.resetScan();
      if (this.phase === 'equip' || this.phase === 'engaging') this.stop('Cambió el mapa antes del combate.');
    };
    this.events.on('CurrentMapMessage', this.mapChange);
    this.start = () => {
      if (this.phase === 'engaging') {
        this.phase = 'fight';
        this.captureWait = 0;
        this.say('En combate · captura pendiente.');
      } else if (this.phase === 'equip') this.cancel();
    };
    this.end = () => {
      if (this.phase !== 'fight') return;
      this.phase = 'verify';
      this.until = Date.now() + 10000;
      this.say('Comprobando la piedra llena…');
    };
    this.events.on('GameFightStartingMessage', this.start);
    this.events.on('GameFightEndMessage', this.end);
  }

  dispose() {
    this.events.removeListener('CurrentMapMessage', this.mapChange);
    this.events.removeListener('GameFightStartingMessage', this.start);
    this.events.removeListener('GameFightEndMessage', this.end);
    this.cancel();
  }

  cancel() {
    this.waitSince = null;
    this.phase = null;
    this.before = null;
  }

  say(text) { this.report(this.label + ' · ' + text); }

  stop(text) {
    this.cancel();
    this.say(text);
    this.farmer.stopRoute(this.label + ' · ' + text);
    return true;
  }

  get inventory() { return this.win.gui.playerData.inventory; }

  slot() {
    const item = this.inventory?.equippedItems?.[32];
    if (item && item.quantity !== 0 && (item.position == null || Number(item.position) === 32)) return item;
    return Object.values(this.inventory?.objects || {}).find(o => Number(o?.position) === 32 && o.quantity !== 0);
  }

  stoneEquipped() {
    return power[this.slot()?.objectGID] >= this.required;
  }

  filled() {
    return Object.values(this.inventory?.objects || {}).filter(o => o?.objectUID != null &&
      (o.item?.typeId === 85 || [7010, 10417, 10418].includes(Number(o.objectGID))));
  }

  verify() {
    const found = this.filled().some(o => Number(o.quantity) > (this.before.get(o.objectUID) || 0) &&
      o.effects?.some(effect => Number(effect.getParams?.()?.[2]) === this.target));
    if (found) {
      this.say('Captura confirmada en el inventario.');
      this.cancel();
      return false;
    }
    if (Date.now() >= this.until) return this.stop('Captura sin confirmar. Revisa el inventario.');
    this.farmer.schedule(450);
    return true;
  }

  process() {
    if (this.phase === 'verify') return this.verify();
    if (this.phase === 'fight' || this.phase === 'engaging') return true;
    const { XPer: xp, routeRunning } = this.farmer;
    const { isoEngine: engine, gui, Dofucks: s } = this.win;
    if (!this.enabled || !routeRunning || !xp.enabled || (s.Path.action && !s.Path.world) || s.Path.getPathIndex() < 0 ||
      gui.playerData.isFighting || s.Bank?.phase) return false;
    const actor = engine?.actorManager?.userActor;
    if (!actor || actor.moving || actor.isLocked || actor.isDisplayed === false || gui.playerData.isInDialog ||
      this.win.foreground?.lockMap?.loadMap || !engine._getAllInteractives) {
      if (s.Path.world && this.waitExpired()) return this.stop('El personaje o el mapa siguen ocupados.');
      this.farmer.schedule(500);
      return true;
    }
    const world = s.Path.world;
    const trip = world?.detour;
    if (trip && trip.index < trip.steps.length) return false;
    const groups = engine._getAllInteractives();
    if (s.Path.world && !groups && this.waitExpired()) return this.stop('No se cargaron los grupos del mapa.');
    if (groups) this.waitSince = null;
    if (s.Path.world && !this.phase && (!groups || !s.Path.world.ready(Array.from(groups)))) {
      if (!groups) this.farmer.schedule(600);
      return true;
    }
    if (trip) {
      world.detour = null;
      // The other bank may have opened an exit that was previously unreachable.
      world.refreshBank();
      this.report(trip.label + ' · comprobando si sigue en la otra orilla…');
    }
    let blocked;
    const candidates = Array.from(groups || []);
    if (trip) {
      const matches = group => {
        const info = group?.data?.staticInfos;
        return [info?.mainCreatureLightInfos, ...(info?.underlings || [])].some(c => c && gid(c) === trip.monster);
      };
      candidates.sort((a, b) => Number(matches(b)) - Number(matches(a)));
    }
    for (const group of candidates) {
      const info = group?.data?.staticInfos;
      if (!(group?.actorId < 0) || !info?.mainCreatureLightInfos) continue;
      const mobs = [info.mainCreatureLightInfos, ...(info.underlings || [])];
      const rare = mobs.find(c => c?.staticInfos?.isMiniBoss === true || s.Path.world?.isRare(c));
      if (!rare || (this.phase === 'equip' && (group.actorId !== this.group || gid(rare) !== this.target))) continue;
      const forbidden = xp.monsterConditions.conditions.some(c => c.condition === '=' && Number(c.count) === 0 &&
        mobs.some(m => (c.ids || [c.mobId]).some(id => Number(id) === gid(m))));
      if (forbidden) continue;
      const pos = s.Mover.getMapCoordinates();
      this.label = (rare.staticInfos?.nameId || 'Archimonstruo') + (pos ? ' [' + pos.x + ',' + pos.y + ']' : '');
      const crossing = world?.crossing(group);
      if (crossing) {
        if (!blocked || (!blocked.crossing.steps && crossing.steps)) blocked = { crossing, monster: gid(rare), label: this.label };
        continue;
      }
      this.target = gid(rare);
      this.group = group.actorId;
      const levels = mobs.map(level);
      if (!this.target || levels.some(v => !Number.isInteger(v) || v <= 0))
        return this.stop('Faltan datos del grupo. No inicio el combate.');
      this.required = Math.max(...levels);
      const book = gui.playerData.characters?.mainCharacter?.spellData;
      const spells = book?.getSpellListDependingOnGameMode?.() ?? book?.spells ?? {};
      if (!Object.entries(spells).some(([key, v]) => v && Number(v.spell?.id ?? v.id ?? key) === 413 && v.isLoaded !== false))
        return this.stop('Falta Captura de Almas en el personaje principal.');
      if (!s.Fighter?.enabled || s.Fighter.skipTurn || !s.Fighter.spellsToUse?.length || s.isFull ||
        typeof engine.attackActor !== 'function') return this.stop('Comprueba Combate, hechizos y pods.');
      if (!this.stoneEquipped()) {
        if (this.phase === 'equip') {
          if (Date.now() >= this.until) return this.stop('No se confirmó la piedra equipada.');
          this.farmer.schedule(350);
          return true;
        }
        if (this.slot() && !power[this.slot().objectGID]) return this.stop('Revisa el objeto de la casilla de captura.');
        const stone = Object.values(this.inventory?.objects || {}).filter(o => o?.objectUID != null &&
          Number(o.position) === 63 && o.quantity > 0 && power[o.objectGID] >= this.required)
          .sort((a, b) => power[a.objectGID] - power[b.objectGID])[0];
        if (!stone) return this.stop('Falta una piedra perfecta de potencia mínima ' + this.required + '.');
        this.phase = 'equip';
        this.until = Date.now() + 9000;
        this.say('Equipando piedra de potencia ' + power[stone.objectGID] + '…');
        try { this.inventory.equipItem(stone.objectUID, 32); }
        catch { return this.stop('No se pudo equipar la piedra.'); }
        this.farmer.schedule(350);
        return true;
      }
      this.before = new Map(this.filled().map(o => [o.objectUID, Number(o.quantity)]));
      this.phase = 'engaging';
      this.say('Piedra equipada · iniciando combate.');
      xp.engage(group.actorId, mobs.length);
      return true;
    }
    if (this.phase === 'equip') return this.stop('El grupo cambió mientras se equipaba la piedra.');
    if (blocked) {
      const { crossing, monster, label } = blocked;
      if (world.beginCrossing(crossing, monster, label)) this.report(label + ' · buscando acceso por la otra orilla.');
      else this.report(label + ' · sin paso confirmado. Continúo la búsqueda.');
    } else if (trip) this.report(trip.label + ' · ya no está en el mapa. Continúo la búsqueda.');
    return false;
  }

  waitExpired() {
    this.waitSince ??= Date.now();
    return Date.now() - this.waitSince > 20000;
  }
}
