// Only started by Farmer between ordinary collection or combat actions.
export default class Bank {
  constructor(win, report) {
    this.win = win;
    this.report = report;
    this.listeners = [];
  }

  configure(settings) {
    this.cancel();
    this.settings = settings;
    this.blocked = false;
    this.report('');
  }

  due() {
    const inv = this.win.gui.playerData.inventory;
    return this.settings?.enabled && inv?.maxWeight > 0 &&
      inv.weight >= Math.ceil(inv.maxWeight * this.settings.percent / 100);
  }

  busy() {
    const {gui,isoEngine,foreground} = this.win;
    const actor = isoEngine?.actorManager?.userActor;
    return !actor || actor.actorId != this.win.Dofucks.profileId || actor.moving ||
      actor.isLocked || actor.isDisplayed === false || isoEngine.isMovementWaitingForConfirmation ||
      foreground?.lockMap?.loadMap || gui.playerData.isInDialog ||
      Array.from(gui.windowsContainer?._childrenList || []).some(w =>
        (w?.id === 'confirm' || /^(exchange|bidHouse|trade)/i.test(w?.id)) && (w.openState || w.isVisible?.()));
  }

  depositIds() {
    const objects = this.win.gui.playerData.inventory?.objects;
    return Object.values(objects || {}).filter(o => {
      if (!Number.isSafeInteger(o?.objectUID) || o.position !== 63 || !(o.quantity > 0)) return false;
      const gid = Number(o.objectGID);
      if (gid===548 && this.win.Dofucks?.Path?.action==='archis') return false;
      const type = Number(o.item?.typeId ?? o.typeId);
      // Empty soul stones use type 226. Keep the five perfect stones even during item loading.
      if (!gid || type === 226 || (gid >= 9686 && gid <= 9690)) return false;
      if (!type && ![7010,10417,10418].includes(gid)) return false;
      return ![3,4].includes(o.item?.type?.categoryId);
    }).map(o => o.objectUID);
  }

  nextBatch() {
    const live = new Set(this.depositIds());
    this.remaining = this.remaining.filter(id => live.has(id));
    const ids = this.remaining.splice(0,1000);
    if (!ids.length) {
      this.wait('closing','Cerrando el banco…');
      this.win.dofus.sendMessage('LeaveDialogRequestMessage');
      return;
    }
    this.batchWeight = this.win.gui.playerData.inventory.weight;
    this.updated = false;
    this.after = null;
    this.wait('deposit','Guardando objetos y reservando las piedras vacías…');
    this.win.dofus.sendMessage('ExchangeObjectTransfertListFromInvMessage',{ids});
  }

  process() {
    if (this.phase) return true;
    if (!this.due()) {
      this.blocked = false;
      return false;
    }
    const {Dofucks:s,gui} = this.win;
    const farmer = s.Farmer;
    if (this.blocked || !farmer.isActivated() || s.profileId == null || gui.playerData.isFighting) return true;
    if (this.busy()) {
      this.report('Esperando a que el personaje esté libre.');
      farmer.schedule(1100);
      return true;
    }
    if (!gui.playerData.achievements?.hasFinished?.(1344)) {
      this.fail('Banco remoto sin desbloquear. Revisa el logro de exploración de Astrub.');
      return true;
    }
    if (!this.depositIds().length) {
      this.fail('No hay objetos para depositar. Se conservan las piedras vacías.');
      return true;
    }
    this.active = farmer.automaticGuard();
    this.listen('CurrentMapMessage', () => this.fail('Cambió el mapa.'));
    this.listen('GameFightStartingMessage', () => this.fail('Se inició un combate.'));
    this.listen('RemoteBankCostInfoMessage', e => {
      if (this.phase !== 'quote') return;
      const cost = e.remoteBankTaxKamas;
      if (!Number.isSafeInteger(cost) || cost < 0) return this.fail('Tarifa desconocida.');
      if (cost > this.settings.cap) return this.fail('Abrir cuesta '+cost+' kamas. Tope de '+this.settings.cap+'.');
      if (!(gui.playerData.inventory.kamas >= cost)) return this.fail('Faltan kamas para abrir el banco.');
      if (!this.due() || this.busy()) return this.fail('Cambió el peso o el personaje está ocupado.');
      if (!this.depositIds().length) return this.fail('No quedan objetos para depositar.');
      this.wait('opening','Abriendo el banco por '+cost+' kamas…');
      this.win.dofus.sendMessage('NpcGenericActionRequestMessage',{npcActionId:11,npcId:0,npcMapId:-1});
    });
    this.listen('ExchangeStartedWithStorageMessage', e => {
      // Same personal bank discriminator used by the game's storage window.
      if (this.phase !== 'opening' || e.exchangeType !== 5 || !(e.storageMaxSlot > 2e9))
        return this.fail('No se reconoció el banco personal.');
      this.wait('loading','Cargando el banco…');
    });
    this.listen('StorageInventoryContentMessage', e => {
      if (this.phase !== 'loading' || !Array.isArray(e.objects)) return;
      if (!this.due()) return this.fail('El peso cambió antes de depositar.');
      this.before = gui.playerData.inventory.weight;
      this.remaining = this.depositIds();
      this.nextBatch();
    });
    for (const name of ['StorageObjectUpdateMessage','StorageObjectsUpdateMessage','InventoryWeightMessage']) {
      this.listen(name, e => {
        if (this.phase !== 'deposit') return;
        if (name === 'InventoryWeightMessage') {
          if (Number.isFinite(e.weight) && e.weight >= 0 && e.weight < this.batchWeight) this.after = e.weight;
        } else if (e.object || e.objectList?.length) this.updated = true;
        if (this.updated && this.after != null) {
          clearTimeout(this.settle);
          this.settle = setTimeout(() => {
            if (!this.valid()) return this.fail('Depósito interrumpido.');
            this.nextBatch();
          },600);
        }
      });
    }
    for (const name of ['ExchangeLeaveMessage','LeaveDialogMessage']) this.listen(name, () => {
      if (this.phase !== 'closing') return this.fail('Se cerró el diálogo antes de confirmar el depósito.');
      if (this.after == null) return this.fail('No quedan objetos para depositar.');
      const freed = this.before - this.after;
      if (this.due()) return this.fail('Se liberaron '+freed+' pods, pero sigues sobre el límite.');
      this.cancel();
      this.report('Depósito confirmado · '+freed+' pods liberados.');
      farmer.schedule();
    });
    this.wait('quote','Consultando tarifa del banco…');
    this.win.dofus.sendMessage('RemoteBankCostRequestMessage');
    return true;
  }

  valid() {
    return this.phase && this.active() && !this.win.gui.playerData.isFighting;
  }

  listen(name, handler) {
    const fn = event => {
      if (!this.valid()) return this.cancel();
      handler(event);
    };
    this.listeners.push([name,fn]);
    this.win.dofus.connectionManager.on(name, fn);
  }

  wait(phase, text) {
    this.phase = phase;
    this.report(text);
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => this.fail(text.replace('…','')+' · sin confirmación. Revisa el banco.'),15000);
  }

  fail(reason) {
    this.cancel();
    this.blocked = true;
    this.report(reason+' Ajusta el panel o vuelve a activar Banco.');
    const farmer = this.win.Dofucks.Farmer;
    if (farmer.routeRunning) farmer.stopRoute('Banco · '+reason);
  }

  cancel() {
    clearTimeout(this.timeout);
    clearTimeout(this.settle);
    for (const [name,fn] of this.listeners) this.win.dofus.connectionManager.removeListener(name,fn);
    this.listeners = [];
    if (this.phase) this.report('Operación interrumpida. Revisa el banco antes de continuar.');
    this.phase = null;
    this.remaining = [];
    this.updated = false;
    this.after = null;
  }
}
