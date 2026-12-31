// DOFUS Touch 1.75.2. The antechamber is a dialogue map, not a fourth fight.
const DUNGEONS = {
  gelatinas: {
    name: 'Gelatinas', guide: 3623, guideName: 'Ángel Lax', key: 996, capture: false,
    outside: 88083976, extra: [], coords: '[8,31]', rooms: [98566657, 98567683, 98567687],
    exit: 98568705, portal: 472856, royals: [58, 85, 86, 430]
  },
  dragocerdo: {
    name: 'Dragocerdo', guide: 784, guideName: 'Fued', boss: 113, key: 8320,
    outside: 72618499, extra: [72222720, 72221696], coords: '[-1,33]',
    rooms: [72355840, 72356864, 72361984], exit: 72363008
  },
  minotauroro: {
    name: 'Minotauroro', guide: 783, guideName: 'Lorkos', boss: 121, key: 7924,
    outside: 152849, extra: [], coords: '[-42,-17]', ante: 34473476,
    rooms: [34475272, 34474248, 34473474], exit: 34476294
  }
};

const STONE = 9688;
// Touch 1.75.2: item type 226, supertype 23. This slot is separate from the weapon.
const STONE_SLOT = 32;

class DragonPig {
  constructor(win, report) {
    this.win = win;
    this.action = win.Dofucks.Path.action;
    Object.assign(this, DUNGEONS[this.action]);
    this.maps = new Set([this.outside, ...this.extra, ...this.rooms, this.exit]);
    if (this.ante) this.maps.add(this.ante);
    this.report = report;
    this.events = win.dofus.connectionManager;
    this.listeners = [];
    this.wins = 0;
    this.runs = 0;
    this.phase = null;
  }

  listen(name, fn) {
    this.listeners.push([name, fn]);
    this.events.on(name, fn);
  }

  mapId() {
    return Number(this.win.isoEngine.mapRenderer?.mapId ?? this.win.gui.playerData.position?.mapId);
  }

  valid() {
    const s = this.win.Dofucks;
    return !!this.phase && s.Farmer.dragon === this && s.profileId === this.profile &&
      this.win.gui.playerData.id == this.profile && s.Path.action === this.action &&
      s.Fighter.configured && !s.Fighter.skipTurn && s.Fighter.spellsToUse.length > 0;
  }

  state(phase, message, seconds = 25) {
    this.phase = phase;
    this.deadline = Date.now() + seconds * 1000;
    this.report(true, 'Vuelta ' + (this.runs + (phase === 'return' && this.room === 3 ? 0 : 1)) + ' · ' + message);
  }

  stop(message = 'Ruta detenida.') {
    clearTimeout(this.timer);
    clearTimeout(this.reply);
    for (const [event, fn] of this.listeners) this.events.removeListener(event, fn);
    this.listeners = [];
    if (this.phase === 'rest') this.win.Dofucks.Sitter?.cancel();
    this.phase = null;
    if (this.win.Dofucks.Farmer.dragon === this) this.win.Dofucks.Farmer.dragon = null;
    this.report(false, message);
  }

  start() {
    const { Dofucks: s, gui, isoEngine } = this.win;
    this.profile = s.profileId;
    if (!this.profile || this.profile != gui.playerData.id || !s.Fighter.configured ||
      !s.Fighter.spellsToUse.length || s.Fighter.skipTurn)
      return this.stop('Activa Combate, elige hechizos y desactiva el pase automático.');
    if (!this.maps.has(this.mapId())) return this.stop('Empieza en ' + this.coords + ' o dentro de la mazmorra.');
    if (gui.playerData.isFighting || gui.fightManager?.isInFight?.() || s.Path.moving || !isoEngine.attackActor)
      return this.stop('Espera a que termine la acción actual.');
    s.Farmer.cancelReturn();
    this.listen('NpcDialogCreationMessage', e => {
      if (!this.valid() || this.mapId() !== this.dialogMap) return;
      if (this.phase === 'talk' && e?.npcId == this.npcActor) {
        this.dialog = true;
        this.openDeadline = 0;
      } else if (e?.npcId != null && e.npcId != this.npcActor && (this.phase === 'talk' || this.dialog)) {
        this.stop('Se abrió otro diálogo. Ruta detenida.');
      }
    });
    this.listen('LeaveDialogMessage', () => {
      // A late close from the previous NPC can arrive before the new conversation starts.
      if (!this.dialog) return;
      this.dialog = false;
      clearTimeout(this.reply);
      if (this.mapId() !== this.dialogMap) return;
      if (this.action === 'minotauroro' && !this.sent && this.reopenLorkos()) return;
      if (this.phase === 'talk' || this.phase === 'confirm' || ((this.phase === 'enter' || this.phase === 'leave') && !this.sent))
        this.stop('Se cerró el diálogo con ' + this.guideName + ' antes de confirmar.');
    });
    this.listen('NpcGenericActionFailureMessage', () => {
      if (this.action === 'minotauroro' && this.phase === 'talk' && !this.dialog) this.reopenLorkos();
    });
    this.listen('NpcDialogQuestionMessage', e => this.question(e));
    this.listen('GameFightStartingMessage', () => {
      if (!this.valid()) return;
      if (this.phase !== 'engage') return this.stop('Se inició un combate distinto al esperado.');
      this.state('fight', 'Sala ' + this.room + ' de 3 · combate en curso.', 1200);
    });
    this.listen('GameFightEndMessage', e => {
      if (this.phase !== 'fight') return;
      const result = e?.results?.find(r => r.id == this.profile);
      if (result?.outcome !== 2) return this.stop('Sin victoria confirmada. Reanuda la ruta al volver a la mazmorra.');
      this.wins++;
      if (this.room === 3) this.runs++;
      this.afterFight = true;
      this.notBefore = Date.now() + 1800;
      this.state('return', 'Sala ' + this.room + ' superada. Esperando el mapa siguiente…', 50);
    });
    for (const event of ['disconnect', 'DisconnectedMessage', 'CharactersListMessage', 'CharacterSelectedSuccessMessage'])
      this.listen(event, () => this.stop('Sesión cambiada. Ruta detenida.'));
    this.state('ready', 'Comprobando la entrada del ' + this.name + '…');
    this.notBefore = Date.now() + 700;
    this.poll();
  }

  question(e) {
    if (!this.valid() || !this.dialog || this.mapId() !== this.dialogMap) return;
    if (this.action === 'minotauroro') return this.lorkosQuestion(e);
    if (this.action === 'gelatinas') return this.jellyQuestion(e);
    const followUp = this.phase === 'confirm' && this.sent;
    if (!followUp && this.phase !== 'talk') return;
    const ids = (e?.visibleReplies || []).map(Number);
    if (this.dialogMap === this.exit) {
      const exit = [2855, 2864, 2854].find(key => ids.includes(key));
      if (!exit) return this.stop('Fued no ofrece Salir. Opciones disponibles (' + ids.join(', ') + ').');
      return this.answer(exit, 'leave', 'Saliendo del Antro para volver a entrar…');
    }
    // Fued asks a second question after "Retomar". Never offer a key on that step.
    const confirmation = [8880, 8882].find(key => ids.includes(key));
    if (followUp && !confirmation) return;
    const id = confirmation ?? [8881, 8883, 45516, 8787, 2847, 2856].find(key => ids.includes(key));
    if (!id) return this.stop('Fued no ofrece una entrada reconocida. Comprueba la llave y el diálogo.');
    const resume = id === 8881 || id === 8883;
    const phase = resume ? 'confirm' : 'enter';
    if (id === 2847 || id === 2856) {
      const items = this.win.gui.playerData.inventory?.objects;
      if (items && !Object.values(items).some(item => Number(item?.objectGID) === this.key && item.quantity > 0))
        return this.stop('Sin llaves del Antro y sin opción de manojo. Vueltas completadas · ' + this.runs);
    }
    this.answer(id, phase, resume ? 'Esperando que Fued confirme la sala guardada…' :
      confirmation ? 'Volviendo a la sala guardada…' :
        id === 8787 || id === 45516 ? 'Entrando con el manojo…' : 'Presentando la llave del antro…');
  }

  jellyKeys() {
    const inv = this.win.gui.playerData.inventory;
    return inv?.getQuantityOfAnItem?.(this.key) ?? Object.values(inv?.objects || {})
      .reduce((n, item) => n + (Number(item?.objectGID) === this.key ? Number(item.quantity) : 0), 0);
  }

  jellyQuestion(e) {
    const ids = (e?.visibleReplies || []).map(Number);
    if (this.phase === 'confirm' && this.sent && ids.includes(40680))
      return this.answer(40680, 'enter', 'Volviendo a la sala guardada…');
    if (this.phase !== 'talk') return;
    if (this.dialogMap === this.exit && ids.includes(40858))
      return this.answer(40858, 'leave', 'Saliendo de la Gelexta Dimensión…');
    if (this.dialogMap === this.outside) {
      if (ids.includes(40681)) return this.answer(40681, 'confirm', 'Retomando la Gelexta Dimensión…');
      if (ids.includes(40680)) return this.answer(40680, 'enter', 'Volviendo a la sala guardada…');
      if (ids.includes(40678) && this.jellyKeys() > 0)
        return this.answer(40678, 'enter', 'Entregando una Multigely a Ángel Lax…');
    }
    this.stop('Ángel Lax no ofrece el paso esperado. Opciones (' + ids.join(', ') + ').');
  }

  lorkosQuestion(e) {
    const ids = (e?.visibleReplies || []).map(Number);
    const pick = (...list) => list.find(id => ids.includes(id));
    const map = this.dialogMap;
    if (this.phase === 'confirm' && this.sent) {
      if (ids.includes(8924)) this.answer(8924, 'enter', 'Retomando la sala guardada…');
      return;
    }
    if (!['talk', 'enter', 'leave'].includes(this.phase) || (this.phase !== 'talk' && !this.sent)) return;
    // Never answer a Minotot prompt or a group teleport. One reply per step.
    const other = [8859, 29415].includes(Number(e.messageId)) || pick(8926, 45514);
    if (other) return this.stop('Lorkos ofrece retomar el Minotot. Ruta detenida.');
    if (this.answers.some(id => ids.includes(id))) return;
    const send = (id, phase, text) => {
      this.answers.push(id);
      this.answer(id, phase, text);
    };
    const exit = pick(8990, 8991, 7640);
    if (map === this.exit || (map === this.ante && (this.room === 3 || (exit && !pick(2837, 2838, 2843))))) {
      if (exit) return send(exit, 'leave', 'Saliendo del laberinto con Lorkos…');
    } else if (map === this.outside || map === this.ante) {
      if (!this.answers.length && pick(8925)) return send(8925, 'confirm', 'Retomando el Laberinto del Minotauroro…');
      if (map === this.outside && (!this.answers.length || this.answers.at(-1) === 40671)) {
        const ring = pick(40673, 6610);
        if (ring) return send(ring, 'enter', 'Entrando con el manojo de llaves…');
        if (pick(40672)) {
          const inv = this.win.gui.playerData.inventory;
          if (inv?.getQuantityOfAnItem?.(this.key) === 0) return this.stop('Falta la llave del Laberinto del Minotauroro.');
          return send(40672, 'enter', 'Entregando la llave del laberinto…');
        }
      }
      if (map === this.outside && !this.answers.length && pick(40671))
        return send(40671, 'enter', 'Consultando el acceso al Minotauroro…');
      if (map === this.ante && pick(2837)) return send(2837, 'enter', 'Presentando las reliquias y la llave…');
      if (pick(2843)) return send(2843, 'enter', 'Siguiendo a Lorkos…');
      if (pick(2838) && (map === this.ante || this.answers.includes(40672) || this.answers.includes(40673)))
        return send(2838, 'enter', 'Confirmando el acceso al Minotauroro…');
    }
    this.stop('Diálogo de Lorkos sin reconocer en ' + map + ' · opciones ' + ids.join(', ') + '.');
  }


  answer(id, phase, message) {
    this.sent = false;
    this.state(phase, message);
    this.reply = setTimeout(() => {
      if (!this.valid() || this.phase !== phase || this.mapId() !== this.dialogMap || !this.dialog) return;
      if (phase === 'enter' && this.win.Dofucks.isFull) return this.stop('Inventario lleno. Ruta detenida.');
      this.sent = true;
      this.answered = true;
      this.win.dofus.sendMessage('NpcDialogReplyMessage', { replyId: id });
    }, 450);
  }

  reopenLorkos() {
    if (this.answered || !this.valid() || this.dialogMap !== this.mapId()) return false;
    if (this.retried) {
      this.stop('Lorkos no pudo abrir el diálogo tras dos intentos en ' + this.dialogMap + '.');
      return true;
    }
    this.retried = true;
    this.dialog = false;
    this.openDeadline = 0;
    clearTimeout(this.reply);
    this.state('retry', 'Esperando para volver a hablar con Lorkos…', 12);
    this.notBefore = Date.now() + 1400;
    return true;
  }

  entrance(id, actors, retry = false) {
    if (this.action === 'gelatinas' && id === this.outside) {
      const needed = this.win.gui.playerData.heroData?.isEquipped?.() ? 2 : 1;
      if (!(this.jellyKeys() >= needed))
        return this.stop('Se necesitan ' + needed + ' Multigely para otra vuelta. Vueltas completadas · ' + this.runs);
    }
    const npc = actors.find(a => Number(a.data?.npcData?.id ?? a.data?.npcId ?? a.npcId ?? a.npcData?.id) === this.guide);
    if (npc) {
      this.npcActor = npc.data?.contextualId ?? npc.actorId;
      if (this.npcActor == null) return;
      // Match the native Talk action. The handler retains the previous NPC after a normal exit.
      const handler = this.win.gui.npcDialogHandler;
      const data = npc.data?.npcData ?? npc.npcData;
      if (handler?.inDialog && handler.npcActorId != this.npcActor) return;
      if (Array.isArray(data?.dialogMessages) && Array.isArray(data?.dialogReplies))
        handler?.prepareDialog?.(data);
      this.retried = retry;
      this.sent = false;
      this.answered = false;
      this.openDeadline = this.action === 'minotauroro' ? Date.now() + 5500 : 0;
      this.answers = [];
      this.dialogMap = id;
      this.dialog = false;
      this.state('talk', 'Hablando con ' + this.guideName + (id === this.exit ? ' para salir…' : '…'));
      this.win.dofus.sendMessage('NpcGenericActionRequestMessage', {
        npcId: this.npcActor, npcActionId: 3, npcMapId: id
      });
      return;
    }
    if (this.action === 'gelatinas') {
      if (id !== this.exit) return;
      const engine = this.win.isoEngine, renderer = engine.mapRenderer;
      const portal = Object.values(renderer.interactiveElements || {}).find(el => Number(el?.elementId) === this.portal);
      if (!renderer.identifiedElements?.[this.portal] || portal?.enabledSkills?.length !== 1) return;
      const uid = portal.enabledSkills[0]?.skillInstanceUid;
      if (uid == null) return;
      this.state('leave', 'Usando el portal de salida…');
      engine.useInteractive(this.portal, uid);
      return;
    }
    if (id !== this.outside || this.action === 'minotauroro') return;
    const engine = this.win.isoEngine, renderer = engine.mapRenderer;
    const doors = [];
    for (const elem of Object.values(renderer.interactiveElements || {})) {
      if (!renderer.identifiedElements?.[elem.elementId]) continue;
      for (const skill of elem.enabledSkills || []) {
        if (skill.skillInstanceUid != null && (Number(skill.skillId) === 84 ||
          (Number(elem.elementId) === 460437 && [114, 175, 184].includes(Number(skill.skillId)))))
          doors.push([elem.elementId, skill.skillInstanceUid]);
      }
    }
    if (doors.length === 1 && engine.useInteractive) {
      this.state('door', 'Entrando en la cueva de [-1,33]…');
      engine.useInteractive(...doors[0]);
    } else if (this.phase !== 'door') {
      this.state('door', 'No se identificó una entrada única. Entra en la cueva y continuaré al detectar a Fued.', 90);
    }
  }

  poll() {
    if (!this.phase) return;
    try { this.step(); }
    catch (error) {
      console.warn(this.name, error);
      this.stop('No se pudo verificar el mapa. Ruta detenida.');
    }
    if (this.phase) this.timer = setTimeout(() => this.poll(), 400);
  }

  captureSlot() {
    const inv = this.win.gui.playerData.inventory;
    const slot = this.stoneSlot ?? STONE_SLOT;
    const equipped = inv?.equippedItems?.[slot];
    if (equipped && equipped.quantity !== 0 && (equipped.position == null || Number(equipped.position) === slot)) return equipped;
    // Separating one stone from a stack may assign it a new objectUID.
    return Object.values(inv?.objects || {}).find(item => Number(item?.position) === slot && item.quantity !== 0);
  }

  stoneEquipped() {
    return Number(this.captureSlot()?.objectGID) === STONE;
  }

  prepareCapture(group) {
    const { playerData } = this.win.gui;
    const inv = playerData.inventory;
    const stone = Object.values(inv?.objects || {}).find(item => Number(item?.objectGID) === STONE &&
      item.objectUID != null && Number(item.position) === 63 && item.quantity > 0);
    if (this.action === 'dragocerdo' && !this.equipping && !stone && !this.stoneEquipped()) {
      this.capture = false;
      return true;
    }
    const book = playerData.characters?.mainCharacter?.spellData;
    const spells = book?.getSpellListDependingOnGameMode?.() ?? book?.spells ?? {};
    if (!Object.values(spells).some(s => Number(s?.spell?.id ?? s?.id) === 413 && s.isLoaded !== false))
      return this.stop('Sala 3 · no se encontró Captura de Almas en el personaje principal.');
    const monsters = [group.mainCreatureLightInfos, ...(group.underlings || [])];
    if (monsters.some(m => Number(m.level ?? m.monsterLevel ?? m.staticInfos?.level) > 150))
      return this.stop('Sala 3 · el grupo contiene un monstruo de nivel superior a 150.');
    if (this.stoneEquipped()) {
      this.equipping = false;
      return true;
    }
    if (this.equipping) return false;
    if (!stone) return this.stop('Sala 3 · falta una Gran piedra de alma perfecta (150). No se inició el combate.');
    const positions = stone.item?.type?.possiblePositions;
    this.stoneSlot = positions?.length === 1 ? Number(positions[0]) : STONE_SLOT;
    if (this.stoneSlot !== STONE_SLOT) return this.stop('La posición de la piedra ha cambiado. Comprueba el equipo.');
    this.previousItem = this.captureSlot()?.objectUID;
    this.equipping = true;
    this.state('ready', 'Sala 3 · equipando Gran piedra de alma perfecta (150)…', 12);
    inv.equipItem(stone.objectUID, this.stoneSlot);
    return false;
  }

  restoreSlot() {
    if (this.previousItem == null) return true;
    const current = this.captureSlot();
    if (current?.objectUID == this.previousItem) {
      this.previousItem = null;
      this.restoring = false;
      return true;
    }
    if (this.restoring) return false;
    const inv = this.win.gui.playerData.inventory;
    if ((current && !this.stoneEquipped()) || !inv.objects?.[this.previousItem])
      return this.stop('Revisa el equipo del personaje antes de otra vuelta.');
    this.restoring = true;
    this.state('return', 'Recuperando el equipo anterior…', 12);
    inv.equipItem(this.previousItem, this.stoneSlot);
    return false;
  }


  heroReady() {
    const gui = this.win.gui, hero = gui.playerData.heroData;
    if (!hero?.isEquipped?.()) return true;
    const save = hero._save, key = save?._enrichData?.dungeonKey;
    const popup = Array.from(gui.windowsContainer?._childrenList || [])
      .find(w => w?.id === 'confirm' && (w.openState ?? w.isVisible?.()));
    // Missing dungeon data does not mean that the hero already has rewards.
    if (Number(key) === this.key && save.heroesLootEnabled && !popup) {
      if (this.heroWait) {
        this.heroWait = null;
        this.state('ready', 'Botín del héroe confirmado. Preparando combate…');
      }
      return true;
    }
    if (!this.heroWait) {
      this.heroWait = { since: Date.now(), requested: false };
      this.state('ready', 'Esperando la llave del héroe antes de atacar…', 20);
    }
    if (this.heroKeyAccepted || Number(key) !== this.key || save.heroesLootEnabled) return false;
    const quantity = gui.playerData.inventory?.getQuantityOfAnItem?.(key);
    if (!(quantity > 0)) {
      if (quantity === 0 && Date.now() - this.heroWait.since >= 2000)
        this.stop('Falta una llave de la mazmorra para el héroe. No se inició el combate.');
      return false;
    }
    if (!popup) {
      // On a restart inside a room the original popup may already be closed.
      if (!this.heroWait.requested && Date.now() - this.heroWait.since >= 2000) {
        this.heroWait.requested = true;
        hero.consumeKeyOnDungeon?.();
      }
      return false;
    }
    const question = popup.message?.rootElement?.textContent || '';
    if (typeof popup.yesAction !== 'function' || question.replace(/\s+/g, ' ').trim() !== '¿Quieres utilizar una llave para que tus héroes puedan obtener botín al final del combate y experiencia?') return false;
    this.heroKeyAccepted = true;
    this.state('ready', 'Llave aceptada. Esperando confirmación del botín del héroe…', 20);
    popup.yesAction();
    return false;
  }

  step() {
    const { Dofucks: s, isoEngine: engine, gui } = this.win;
    if (!this.valid()) return this.stop('Cambió el personaje o la configuración de Combate.');
    if (this.equipping && this.stoneEquipped()) {
      this.equipping = false;
      this.state('ready', 'Piedra equipada. Preparando el combate contra el ' + this.name + '…');
    }
    if (Date.now() > this.deadline && (this.equipping || this.restoring)) {
      const item = this.captureSlot();
      return this.stop('Sala 3 · ' + (this.restoring ? 'no se recuperó el equipo anterior' : 'no se confirmó la piedra') +
        '. Casilla ' + STONE_SLOT + ' · ' + (item?.objectGID ?? 'vacía') + '.');
    }
    if (Date.now() > this.deadline && this.heroWait)
      return this.stop('No se confirmó el botín del héroe. Revisa la llave antes de atacar.');
    if (Date.now() > this.deadline && this.action === 'minotauroro' && this.phase === 'ready' &&
      [this.outside, this.ante, this.exit].includes(this.mapId()))
      return this.stop('No se encontró a Lorkos en el mapa ' + this.mapId() + '. Revisa el acceso.');
    if (Date.now() > this.deadline && this.mapId() === this.exit)
      return this.stop('No se pudo confirmar la salida con ' + this.guideName + '. Revisa su diálogo.');
    if (Date.now() > this.deadline && this.phase === 'confirm') return this.stop(this.guideName + ' no confirmó la sala guardada. Reabre el diálogo.');
    if (Date.now() > this.deadline) return this.stop('No se confirmó el paso ' + this.phase + ' en el mapa ' + this.mapId() + '. Revisa la sala o el diálogo.');
    if (this.phase === 'fight' || Date.now() < this.notBefore || gui.playerData.isFighting ||
      gui.fightManager?.isInFight?.() || this.win.foreground?.lockMap?.loadMap) return;
    if (this.afterFight) {
      this.afterFight = false;
      s.Utils.closeWindow('FightEndWindow');
      this.notBefore = Date.now() + 800;
      return;
    }
    const id = this.mapId(), actor = engine.actorManager?.userActor;
    if (this.phase === 'ready' && this.rooms.includes(id) && !s.isFull && !this.heroReady()) return;
    if (!id || !actor || actor.actorId != this.profile || actor.moving || actor.isLocked ||
      actor.isDisplayed === false || engine.isMovementWaitingForConfirmation) return;
    if (!this.maps.has(id)) return this.stop('Mapa no reconocido (' + id + '). Ruta detenida.');
    if (s.isFull || s.isLocked) return this.stop('Inventario lleno o personaje bloqueado.');
    if (this.phase === 'retry') {
      if (id !== this.dialogMap) return this.stop('Cambió el mapa antes de hablar con Lorkos.');
      return this.entrance(id, Object.values(engine.actorManager.actors || {}), true);
    }
    if (this.phase === 'talk' && !this.dialog && this.openDeadline && Date.now() > this.openDeadline) {
      this.reopenLorkos();
      return;
    }
    if (this.phase === 'return' && this.room === 3 && this.capture !== false && !this.restoreSlot()) return;
    if (this.ante && id === this.ante) {
      if (this.phase === 'return' || (this.phase === 'enter' && this.dialogMap !== id) || this.phase === 'confirm') {
        this.state('ready', 'Antecámara · buscando a Lorkos…');
        this.notBefore = Date.now() + 800;
        return;
      }
      if (this.phase === 'ready' && (this.room === 3 || !gui.playerData.heroData?._save?._enrichData || this.heroReady()))
        this.entrance(id, Object.values(engine.actorManager.actors || {}));
      return;
    }
    if (id === this.exit) {
      if (this.portal && this.phase === 'leave') return;
      if (this.phase === 'leave' && this.dialogMap !== id) this.state('ready', 'Buscando la salida…');
      if (this.phase === 'return' && this.room === 3) this.state('ready', 'Buscando a ' + this.guideName + ' para salir…');
      if (this.phase === 'ready') this.entrance(id, Object.values(engine.actorManager.actors || {}));
      return;
    }
    if (this.phase === 'leave' || (this.phase === 'return' && this.room === 3)) {
      // Wait for the actual map transition, including delayed victory screens.
      if (this.rooms.includes(id)) return;
      clearTimeout(this.reply);
      this.heroKeyAccepted = false;
      if (this.action === 'dragocerdo') this.capture = true;
      this.captureWait = 0;
      this.heroWait = null;
      this.room = null;
      this.dialog = false;
      this.dialogMap = null;
      this.npcActor = null;
      this.sent = false;
      this.state('ready', 'Preparando otra vuelta al ' + this.name + '…');
      this.notBefore = Date.now() + 1200;
      return;
    }
    if (this.phase === 'door' && this.extra.includes(id)) this.state('ready', 'Buscando a Fued…');
    if (this.phase === 'talk' || this.phase === 'engage' || this.phase === 'rest') return;
    if (this.phase === 'door') {
      if (!this.npcActor && Object.values(engine.actorManager.actors || {}).some(a => Number(a.data?.npcData?.id ?? a.data?.npcId ?? a.npcId ?? a.npcData?.id) === this.guide))
        this.state('ready', 'Buscando a Fued…');
      else return;
    }
    if (!this.rooms.includes(id)) {
      if (this.phase === 'ready') this.entrance(id, Object.values(engine.actorManager.actors || {}));
      return;
    }
    const room = this.rooms.indexOf(id) + 1;
    if (this.phase === 'return' && room !== this.room + 1) return;
    if (this.phase === 'return' || this.phase === 'confirm' || this.phase === 'enter') {
      this.state('ready', 'Preparando la sala ' + room + '…');
      this.notBefore = Date.now() + 600;
      return;
    }
    if (this.phase !== 'ready') return;
    if (s.Sitter?.isLowLife()) {
      this.state('rest', 'Recuperando vida antes de la sala ' + room + '…', 600);
      s.Sitter.sitAndWait(() => { if (this.valid() && this.phase === 'rest') this.state('ready', 'Vida recuperada.'); });
      return;
    }
    const groups = (engine._getAllInteractives() || []).filter(a => a?.actorId < 0 && a.data?.staticInfos?.mainCreatureLightInfos);
    if (groups.length !== 1) return;
    const group = groups[0], info = group.data.staticInfos;
    const monsters = [info.mainCreatureLightInfos, ...(info.underlings || [])]
      .map(m => Number(m.creatureGenericId ?? m.staticInfos?.creatureGenericId));
    const hasBoss = monsters.some(id => this.royals ? this.royals.includes(id) : id === this.boss);
    if (this.royals && room < 3 && !monsters.some(id => [55,56,57,429].includes(id))) return;
    if (room === 3 && (!hasBoss || (this.capture !== false && !this.prepareCapture(info)))) return;
    this.room = room;
    const note = hasBoss && this.action === 'dragocerdo' && this.capture === false ? ' sin piedra · sin captura' : '';
    this.state('engage', 'Sala ' + room + ' de 3 · ' + (hasBoss ? this.name : 'atacando al grupo') + note + '…');
    engine.attackActor(group.actorId);
  }
}
export default DragonPig;

