var random = require("random-js")();
import installDofusUtils from './DofusUtils';

const challengeCatalog = require("./ChallengeCatalog.json");

function statValue(stat) {
	if (typeof stat === "number") return stat;
	if (typeof stat?.getTotalStat==="function") {
		const total=Number(stat.getTotalStat());
		if (Number.isFinite(total)) return total;
	}
	return (stat?.base ?? 0) + (stat?.alignGiftBonus ?? 0) +
		(stat?.contextModif ?? 0) + (stat?.objectsAndMountBonus ?? 0) + (stat?.additionnal ?? 0);
}

class Fighter {
	constructor(win) {
		this.window = win;
		installDofusUtils(this.window);
		this.requiredAttempts = new Set();
		this.spells = [];
		this.spellsToUse = [];
		this.heroProfiles = {};
		this.turnOwner = null;
		this.spellsUsable = {};
		this.pending = new Set();
		this.options = new Map();
		this.enabled = false;

		this.finishTurnMin = 300;
		this.finishTurnMax = 600;
		this.castSpellMin = 1500;
		this.castSpellMax = 3000;
		this.actionMin = 1000;
		this.actionMax = 2000;

		this.teamId;
		this.turn = 0;
		this.resetTurret();
		this.ourTurn = false;
		this.invalidSpells = new Set();
		this.berserker = false;
		this.initialPosition = "medium";
		this.history = [];
		this.movedWithoutCast = new Set();
		this.skipTurn = false;

		this.allyRatio = 7;
		this.boostRatio = 5;
		this.summonRatio = 5;
		this.killRatio = 3;

		this.waterEffects = [85, 91, 96, 123, 152, 275, 426, 1014, 1065, 1068, 1095, 1121, 1127, 1132, 1137];
		this.earthEffects = [86, 92, 97, 118, 157, 276, 422, 1122, 1128, 1140];
		this.airEffects = [87, 93, 98, 119, 277, 428, 1013, 1064, 1067, 1093, 1119, 1125, 1131, 1136];
		this.fireEffects = [88, 94, 99, 108, 126, 155, 278, 424, 1015, 1037, 1066, 1069, 1094, 1120, 1126, 1133, 1138];
		this.neutralEffects = [82, 89, 95, 100, 143, 144, 279, 430, 670, 671, 672, 1012, 1071, 1092, 1109, 1118, 1124, 1134, 1139];

		this.boostEffects = [
			110, 111, 112, 114, 115, 117, 118, 119, 120, 121, 123, 124, 125, 126, 128, 136, 137, 138, 142, 158, 160,
			161, 752, 753, 165, 174, 176, 178, 182, 183, 184, 776, 788, 210, 211, 212, 213, 214, 240, 241, 242, 243,
			244, 250, 251, 252, 253, 254, 260, 261, 262, 263, 264, 1039, 1040, 281, 282, 283, 284, 285, 286, 287,
			288, 289, 290, 291, 292, 293, 1054
		];
		this.challengeTargets = new Map();
		// The indicator adds entries asynchronously, after loading each icon.
		this.orderEvents = new Map();
		this.completedFirst = new Set();
		this.deadTargets = new Set();
		const connection = this.window.dofus.connectionManager;
		connection.on("ChallengeInfoMessage",e=>{
			if (e?.challengeId == null) return;
			const entry = {challengeId:e.challengeId,name:e._name,rawDescription:e._description,
				dropBonus:e.dropBonus,xpBonus:e.xpBonus};
			if (this.interpretChallenge(entry))
				this.orderEvents.set(String(e.challengeId),entry);
		});
		for (const event of ["ChallengeRemoveMessage","ChallengeResultMessage"]) {
			connection.on(event,e=>{
				if (e?.challengeId != null) this.orderEvents.set(String(e.challengeId),null);
			});
		}
		for (const event of ["GameActionFightDeathMessage","GameActionFightKillMessage"]) {
			connection.on(event,e=>{
				if (e?.targetId != null) this.deadTargets.add(String(e.targetId));
			});
		}
		for (const event of ["ChallengeInfoMessage","ChallengeTargetUpdateMessage"]) {
			this.window.dofus.connectionManager.on(event,e=>{
				if (e?.challengeId == null) return;
				this.challengeTargets.set(String(e.challengeId),e.targetId);
				if (event === "ChallengeTargetUpdateMessage" && e.targetId != null)
					this.deadTargets.delete(String(e.targetId));
			});
		}
		this.window.dofus.connectionManager.on("ChallengeRemoveMessage",e=>this.challengeTargets.delete(String(e?.challengeId)));
		this.window.dofus.connectionManager.on("GameFightStartingMessage", this.GameFightStartingMessage.bind(this));
		this.window.dofus.connectionManager.on("GameFightEndMessage", this.GameFightEndMessage.bind(this));
		this.window.dofus.connectionManager.on("GameFightPlacementPossiblePositionsMessage", this.GameFightPlacementPossiblePositionsMessage.bind(this));
		for (const event of ["GameEntitiesDispositionMessage","GameFightPlacementSwapPositionsMessage"]) {
			connection.on(event,e=>this.GameEntitiesDispositionMessage(e));
		}
		connection.on("GameFightStartMessage",()=>{this.placementCells = null;});
		this.window.dofus.connectionManager.on("GameFightTurnEndMessage", e=>{
			if (e?.id != null && this.turnOwner != null && e.id != this.turnOwner) return;
			if (this.heroTurn) this.heroStatus("Turno terminado. Esperando el siguiente.");
			this.cancelTurn();
		});
		// Native turn notification is emitted after the game switches control.
		this.nativeTurn = id => {
			if (id == null) return;
			if (id == this.equippedHeroId()) this.GameFightTurnStartMessage({id});
			else if (this.heroTurn) this.cancelTurn();
		};
		this.slaveTurn = e => this.nativeTurn(e?.id);
		this.attachHeroTurns();
		this.window.dofus.connectionManager.on("GameFightTurnStartSlaveMessage",this.slaveTurn);
		this.window.dofus.connectionManager.on("GameFightTurnStartMessage", this.GameFightTurnStartMessage.bind(this));
		this.window.dofus.connectionManager.on("GameActionFightNoSpellCastMessage", this.GameActionFightNoSpellCastMessage.bind(this));
		this.window.dofus.connectionManager.on("GameFightNewRoundMessage", this.GameFightNewRoundMessage.bind(this));
		this.window.dofus.connectionManager.on("GameFightSynchronizeMessage", this.GameFightSynchronizeMessage.bind(this));
		this.window.dofus.connectionManager.on("GameFightTurnResumeMessage", this.GameFightTurnResumeMessage.bind(this));
	}

	attachHeroTurns() {
		const manager = this.window.gui?.fightManager;
		if (!manager || this.turnManager === manager) return;
		this.turnManager?.removeListener?.("GameFightTurnStart",this.nativeTurn);
		this.turnManager = manager;
		manager.on?.("GameFightTurnStart",this.nativeTurn);
	}

	detachHeroTurns() {
		this.turnManager?.removeListener?.("GameFightTurnStart",this.nativeTurn);
		this.turnManager = null;
		this.window.dofus.connectionManager.removeListener?.("GameFightTurnStartSlaveMessage",this.slaveTurn);
		this.onHeroStatus = null;
	}

	heroStatus(message) {
		this.onHeroStatus?.(message);
	}

	get mainId() {
		const player = this.window.gui.playerData;
		return player.characters?.mainCharacterId || player.id;
	}

	get actorId() { return this.turnOwner ?? this.mainId; }
	get heroTurn() { return this.turnOwner != null && this.turnOwner != this.mainId; }

	equippedHeroId() {
		const {characters,heroData} = this.window.gui.playerData;
		const id = characters?.heroCharacterId;
		if (!id || id == -1 || id == this.mainId || heroData?.getEquippedHeroId?.() != id) return null;
		return id;
	}

	get activeAggressive() {
		return this.heroTurn ? this.heroProfiles[this.actorId]?.aggressive === true : this.berserker;
	}

	get selectedSpells() {
		return this.heroTurn ? this.heroProfiles[this.actorId]?.spells || [] : this.spellsToUse;
	}

	setHeroProfiles(profiles) {
		this.heroProfiles = profiles;
		if (!this.heroTurn) return;
		if (!this.heroProfiles[this.actorId]?.enabled || !this.selectedSpells.length ||
			this.equippedHeroId() != this.actorId) return this.cancelTurn();
		this.refreshSpellData();
		if (!Object.keys(this.spellsUsable).length) this.cancelTurn();
	}

	controlsTurn() {
		const {playerData,fightManager} = this.window.gui;
		const chars = playerData.characters;
		const actor = this.window.isoEngine.actorManager.userActor;
		if (chars.controlledCharacterId != this.actorId ||
			(fightManager.currentFighterId != null && fightManager.currentFighterId != this.actorId) ||
			(actor?.actorId != null && actor.actorId != this.actorId)) return false;
		if (!this.heroTurn) return true;
		return this.equippedHeroId() == this.actorId && !!this.heroProfiles[this.actorId]?.enabled &&
			chars.canControlCharacterId?.(this.actorId) === true && chars.isHeroCharacterControlled?.() === true &&
			chars.getControlledCharacter() === chars.getHeroCharacter?.() && !!actor;
	}

	get configured() { return this._enabled; }

	get enabled() {
		const farmer = this.window.Dofucks?.Farmer;
		// if (farmer?.quests?.running) return this.configured && ["attack","fight"].includes(farmer.quests.phase);
		return this.configured && (!farmer?.hasRoute() || farmer.routeRunning);
	}

	set enabled(value) {
		this._enabled = value === true;
		if (!this._enabled) this.cancelPending();
	}

	schedule(callback, delay) {
		if (!this.enabled) return;
		const handle = setTimeout(() => {
			if (!this.pending.delete(handle) || !this.enabled) return;
			if (this.ourTurn && !this.controlsTurn()) {
				if (this.heroTurn) this.heroStatus("El juego cambió de personaje. Acción cancelada.");
				return this.cancelTurn();
			}
			callback();
		}, delay);
		this.pending.add(handle);
	}

	cancelTurn() {
		this.bossRetreat=false;
		this.bossChecks=0;
		this.bossApproached=false;
		this.placementCells = null;
		this.markChecks = 0;
		this.finishMoveBudget = Infinity;
		this.nomadBudget = Infinity;
		this.turnChallenges = null;
		this.requiredAttempts = new Set();
		this.requestedMP = 0;
		this.catMpCasts = 0;
		this.catApproach = null;
		this.royaleCasts = 0;
		this.jumpAttempted = false;
		this.precipitationAttempted = false;
		this.finisherId = null;
		this.jumped = false;
		this.turnOwner = null;
		this.pendingCast = null;
		this.movementBlocked = false;
		this.movedWithoutCast = new Set();
		this.rejections = 0;
		this.ourTurn = false;
		for (const handle of this.pending) clearTimeout(handle);
		this.pending.clear();
	}

	cancelOption(key) {
		clearTimeout(this.options.get(key));
		this.options.delete(key);
	}

	scheduleOption(key, callback, delay) {
		if (!this.enabled) return;
		this.cancelOption(key);
		const handle = setTimeout(() => {
			if (this.options.get(key) !== handle) return;
			this.options.delete(key);
			if (this.enabled) callback();
		}, delay);
		this.options.set(key, handle);
	}

	cancelPending() {
		this.cancelTurn();
		for (const handle of this.options.values()) clearTimeout(handle);
		this.options.clear();
	}

	/**
	** When a fight starts
	**/

	GameFightStartingMessage(e) {
		this.challengeTargets.clear();
		this.orderEvents.clear();
		this.completedFirst.clear();
		this.deadTargets.clear();
		this.minoId=null;
		this.pigId=null;
		this.challengeProgress = null;
		this.focusId = null;
		this.royaleWait = null;
		this.royaleStart = null;
		this.rules = null;
		this.challengeSummary = "";
		this.attachHeroTurns();
		this.history = [];
		this.heroStatus("Esperando el turno del héroe.");
		this.onHistory?.([]);
		this.turn = 0;
		this.resetTurret();
		this.cancelPending();
		if (!this.enabled) {
			return;
		}
		console.debug("[FIGHT] Starting");
	}

	/**
	** When a fight ends
	**/

	GameFightEndMessage(e) {
		this.heroStatus("Combate terminado.");
		this.cancelTurn();
		if (!this.enabled) {
			return;
		}
		console.debug("[FIGHT] Stopping");
	}

	/**
	** When the fight synchronizes. It helps us to know from which team we are.
	**/

	GameFightSynchronizeMessage(e) {
		for (var i in e.fighters) {
			var fighter = e.fighters[i];
			if (fighter.contextualId == this.mainId) {
				this.teamId = fighter.teamId;
			}
		}
	}

	/**
	** When we reconnect in fight, it is like a TurnStart
	**/

	GameFightTurnResumeMessage(e) {
		console.debug("[FIGHT] Resume");
		this.GameFightTurnStartMessage(e, true);
	}

	/**
	** Returns an array of free cell ids from the array of cell ids in parameter
	**/

	getFreeCellsFromCells(cells) {
		var freeCells = [];
		for (var i in cells) {
			var cellId = cells[i];
			if (this.getActorOnCell(cellId) == cellId) {
				freeCells.push(cellId);
			}
		}
		return freeCells;
	}

	placementCell(id) {
		const confirmed = this.placementCells?.get(String(id));
		if (confirmed != null) return confirmed;
		const actors = this.window.isoEngine.actorManager;
		const actor = id == this.mainId ? actors.userActor : actors.getActor?.(id);
		return Number(actor?.cellId ?? this.window.gui.fightManager.getAvailableFighters()[id]?.data?.disposition?.cellId);
	}

	inBossRoom() {
		const map=Number(this.window.isoEngine?.mapRenderer?.mapId);
		return this.inPigRoom() || map===34473474 || this.captureRoute()?.action==="minotauroro";
	}

	inPigArena() {
		const arena=this.window.Dofucks?.Farmer?.abrak;
		return arena?.action==='arena-dragocerdo' && arena.phase==='fight';
	}

	inPigRoom() {
		if (this.inPigArena()) return true;
		const route=this.window.Dofucks?.Farmer?.dragon;
		return Number(this.window.isoEngine?.mapRenderer?.mapId)===72361984 ||
			(route?.action==="dragocerdo" && route.room===3 && route.phase==="fight");
	}

	bossType(unit) {
		const id=Number(unit?.data?.creatureGenericId ?? unit?.data?.monsterId);
		if (id===121 || id===113) return id;
		if (unit && this.inPigRoom() && (unit.isBoss===true || unit.data?._isBoss===true ||
			["dragocerdo","dragon cochon","dragon pig"].includes(this.simpleName(unit.name || unit.data?._name)) ||
			(this.pigId!=null && (unit.id ?? unit.data?.contextualId)==this.pigId))) return 113;
		if (unit && this.inMinoRoom() && (unit.isBoss || unit.data?._isBoss ||
			["minotauroro","minotoror"].includes(this.simpleName(unit.name || unit.data?._name)) ||
			(this.minoId!=null && (unit.id ?? unit.data?.contextualId)==this.minoId))) return 121;
		return id;
	}

	inMinoRoom() {
		return Number(this.window.isoEngine?.mapRenderer?.mapId)===34473474 ||
			this.captureRoute()?.action==="minotauroro";
	}

	priorityBoss() {
		const boss=this.getAliveEnemies().find(unit=>[113,121].includes(this.bossType(unit)));
		if (boss && this.bossType(boss)===113) this.pigId=boss.id ?? boss.data.contextualId;
		if (boss && this.bossType(boss)===121) this.minoId=boss.id ?? boss.data.contextualId;
		return boss;
	}

	minoDefeated() {
		return this.bossDefeated(121,this.minoId);
	}

	bossDefeated(type,id) {
		if (id!=null && this.deadTargets.has(String(id))) return true;
		return Object.values(this.window.gui.fightManager.getAvailableFighters()).some(unit=>
			unit?.data && unit.data.teamId!=this.teamId && this.bossType(unit)===type &&
			(unit.data.alive===false || unit.data.stats?.lifePoints===0));
	}

	bossName(boss) {
		return this.bossType(boss)===121 ? "Minotauroro" : "Dragocerdo";
	}

	// Count steps around walls. Moving fighters are not reliable cover for the next enemy turn.
	bossDistances(starts,allowed) {
		const queue=[...starts], costs=new Map(queue.map(cell=>[cell,0]));
		const {utils,isoEngine}=this.window;
		const map=isoEngine.mapRenderer.map.cells;
		for (let i=0;i<queue.length;i++) {
			const cell=queue[i];
			for (const next of utils.mapPoint.getNeighbourCells(cell)) {
				if (costs.has(next) || (map[next]?.l & 7)!==3 || (allowed && !allowed.has(next))) continue;
				costs.set(next,costs.get(cell)+1);
				queue.push(next);
			}
		}
		return costs;
	}

	bossRange(boss) {
		const stats=boss.data.stats;
		const base=this.bossType(boss)===121 ? 6 : 5;
		const mp=Math.max(Number(stats.maxMovementPoints) || base,Number(stats.movementPoints)||0);
		const costs=this.bossDistances([Number(boss.data.disposition.cellId)]);
		return {limit:mp+1,distance:cell=>costs.get(cell) ?? 999};
	}

	bossPlan(boss,origin,walkingOnly=false) {
		// The dungeon plan owns target selection and retreat. Only spell restrictions
		// can influence the choice between shots at the same boss in the arena.
		const arena=this.inPigArena();
		const optional=arena && !walkingOnly ? this.challengeOptions().filter(entry=>
			["elemental","noPush","noJump","once","onceFight","saveAP","allAP"].includes(this.interpretChallenge(entry))) : [];
		this.refreshChallenges(optional);
		const rules=this.rules;
		rules.boss=boss;
		const prioritizeBoss=()=>{
			rules.arenaFallback=true;
			rules.elemental=rules.noPush=rules.noJump=rules.once=rules.onceFight=rules.allAP=false;
			rules.saveAP=0;
		};
		if (arena && walkingOnly) prioritizeBoss();
		const {distance,limit}=this.bossRange(boss);
		const policy=this.movementPolicy();
		const mp=Number(this.getFighterStats().movementPointsCurrent);
		const zone=this.safeZone(origin,policy);
		const reachable=Object.keys(zone).map(Number).filter(c=>zone[c].reachable && !zone[c].ap &&
			!policy.blocked.has(c) && !policy.occupied.has(c));
		const mino=this.bossType(boss)===121;
		const otherCells=mino ? this.getAliveEnemies(true).filter(e=>e!==boss).map(e=>Number(e.data.disposition.cellId)) : [];
		const clear=cell=>!otherCells.some(other=>this.window.utils.losDetector.getCellDistance(cell,other)<=1);
		const free=reachable.filter(clear);
		const best=[origin,...free].sort((a,b)=>distance(b)-distance(a) ||
			(zone[a]?.mp || 0)-(zone[b]?.mp || 0))[0];
		const safe=cell=>distance(cell)>limit;
		const attack=()=>{
			const exits=[origin,...free].filter(safe);
			const back=this.bossDistances(exits,new Set([origin,...reachable]));
			rules.firingCells=new Set(free.filter(c=>zone[c].mp+back.get(c)<=mp));
			rules.only=boss.id ?? boss.data.contextualId;
			const shot=()=>{
				const action=this.planTurnAction();
				if (action || !optional.length) return action;
				const saved={...rules};
				prioritizeBoss();
				const fallback=this.planTurnAction();
				if (fallback) this.recordDecision("Arena · priorizo al Dragocerdo sobre el reto");
				else Object.assign(rules,saved,{arenaFallback:false});
				return fallback;
			};
			let action=shot();
			// Prefer a shot with a retreat path, then try every other legal firing cell.
			if (!action && free.length>rules.firingCells.size) {
				rules.firingCells=new Set(free);
				action=shot();
			}
			return action;
		};
		if (!walkingOnly) {
			const action=attack();
			if (action) {
				this.recordDecision(this.bossName(boss)+" · jefe en "+boss.data.disposition.cellId+" · "+this.spellLabel(action.spell)+" desde "+action.fromCellId);
				return action;
			}
		}
		if (arena && !safe(best) && !walkingOnly) prioritizeBoss();
		if (!walkingOnly && !safe(best) && !this.jumpAttempted && !rules.noJump) {
			for (const spell of Object.values(this.spellsUsable)) {
				if (this.turretRole(spell)!=="jump" || !this.spellReady(spell)) continue;
				const landing=this.getSpellSightOfViewAtCell(origin,spell)
					.filter(c=>!policy.occupied.has(c) && !policy.blocked.has(c) && distance(c)>distance(best) && clear(c))
					.filter(c=>!this.isFulgor(spell) || (!this.needsCapture(spell,origin,c) &&
						!this.getAliveEnemies().some(unit=>unit!==boss && this.crossesUnit(origin,c,unit))))
					.sort((a,b)=>distance(b)-distance(a))[0];
				if (landing!=null) {
					this.recordDecision(this.bossName(boss)+" · retirada con "+this.spellLabel(spell)+" a casilla "+landing);
					return {spell,fromCellId:origin,cellId:landing};
				}
			}
		}
		// Try walking out of a lock only after attacks and a possible teleport.
		if ((walkingOnly || !safe(origin)) && policy.blocked.has(origin) && !this.movementBlocked && mp>0) {
			policy.blocked.delete(origin);
			const escape=this.safeZone(origin,policy);
			const cell=Object.keys(escape).map(Number)
				.filter(c=>!policy.blocked.has(c) && clear(c) && distance(c)>distance(origin))
				.sort((a,b)=>distance(b)-distance(a))[0];
			if (cell!=null) {
				this.movedWithoutCast.delete(cell);
				this.bossRetreat=true;
				this.recordDecision(this.bossName(boss)+" · intento de salida con riesgo de placaje");
				if (this.move(this.getPathFromReachableZone(escape,origin,cell),false,mp)) return {moving:true};
			}
		}
		if ((walkingOnly || !safe(origin)) && distance(best)>distance(origin)) {
			this.recordDecision(this.bossName(boss)+(walkingOnly ? " · Despiste Mortal, solo PM" : "")+" · retirada a "+distance(best)+" pasos, peligro hasta "+limit);
			this.movedWithoutCast.delete(best);
			this.bossRetreat=true;
			if (this.move(this.getPathFromReachableZone(zone,origin,best),false,mp)) return {moving:true};
		}
		if (!walkingOnly && safe(origin) && this.canApproach && !this.bossApproached) {
			const closer=free.filter(c=>safe(c) && distance(c)<distance(origin) && !this.movedWithoutCast.has(c))
				.sort((a,b)=>distance(a)-distance(b) || zone[a].mp-zone[b].mp)[0];
			if (closer!=null) {
				this.bossApproached=true;
				if (this.move(this.getPathFromReachableZone(zone,origin,closer),true,mp)) return {moving:true};
			}
		}
		if (!safe(origin)) this.recordDecision(this.bossName(boss)+" · sin retirada segura disponible");
		return null;
	}


	backPosition(positions,current,boss) {
		const id=boss.id ?? boss.data.contextualId;
		const target=Number(this.placementCells?.get(String(id)) ?? boss.data.disposition?.cellId);
		if (!Number.isInteger(target) || target<0) return {cell:current,pending:true};
		const steps=this.bossDistances([target]);
		const distance=c=>this.window.utils.losDetector.getCellDistance(target,c);
		// Prefer the longest walk for the boss. Resolve ties by direct distance, then avoid unnecessary swaps.
		const reach=c=>steps.get(c) ?? distance(c);
		const ranked=positions.slice().sort((a,b)=>reach(b)-reach(a) || distance(b)-distance(a) ||
			Number(b===current)-Number(a===current));
		return {cell:ranked[0] ?? current,pending:false};
	}

	placementPlan(allowed,heroId = null) {
		const active = this.challengeOptions();
		const current = this.placementCell(heroId ?? this.mainId);
		const occupied = {};
		for (const [id,unit] of Object.entries(this.window.gui.fightManager.getAvailableFighters())) {
			if (id == this.mainId || id == heroId || !unit?.data?.alive) continue;
			occupied[this.placementCell(id)] = true;
		}
		const positions = allowed.filter(cell=>!occupied[cell]);
		const boss=this.priorityBoss();
		if (boss) return this.backPosition(positions,current,boss);
		if (this.inBossRoom()) return {cell:current,pending:true};
		const enemies = this.getAliveEnemies();
		const allies = this.getAliveAllies().filter(unit=>(unit.id ?? unit.data.contextualId) != (heroId ?? this.mainId));
		const goals = active.map(entry=>this.interpretChallenge(entry));
		const mark = active.find(entry=>this.interpretChallenge(entry)==="contract");
		const target = mark && this.contractTarget(mark);
		let preferred = target ? [target] : enemies;
		if (!target && enemies.length && (goals.includes("highFirst") || goals.includes("lowFirst"))) {
			const level = unit=>Number(unit.data.monsterLevel || unit.level || unit.data.level);
			const limit = (goals.includes("highFirst") ? Math.max : Math.min)(...enemies.map(level));
			if (limit > 0) preferred = enemies.filter(unit=>level(unit)===limit);
		}
		const close = (heroId == null ? this.initialPosition : this.heroProfiles[heroId]?.position) === "close";
		const map = this.window.isoEngine.mapRenderer?.map?.cells;
		const dist = (unit,cell)=>this.window.utils.losDetector.getCellDistance(
			this.placementCells?.get(String(unit.id ?? unit.data.contextualId)) ?? unit.data.disposition.cellId,cell);
		let best = null;
		for (const cell of positions) {
			const enemy = this.getClosestFighterOfCell(cell,preferred);
			if (!enemy?.data?.disposition) continue;
			const distance = dist(enemy,cell);
			if (!Number.isFinite(distance)) continue;
			let score = close ? Math.abs(distance-2) : Math.abs(distance-5)+(distance<=1 ? 100 : distance===2 ? 3 : 0);
			if (active.length) {
				const adjacent = allies.some(unit=>dist(unit,cell)===1);
				const contact = enemies.some(unit=>dist(unit,cell)===1);
				if (goals.includes("nearAlly") && !adjacent || goals.includes("farAlly") && adjacent) score += 8;
				if (goals.includes("nearEnemy") && !contact || goals.includes("farEnemy") && contact) score += 8;
				if (contact && (goals.includes("allMP") || goals.includes("dodge"))) score += 12;
				if (map && (target || preferred !== enemies || goals.includes("stationary")) &&
					!this.clearLine(cell,enemy.data.disposition.cellId,map,occupied)) score += 6;
			}
			if (!best || score < best.score || (score===best.score && (close ? distance<best.distance : distance>best.distance)))
				best = {cell,distance,score};
		}
		const labels = active.map(e=>e.name || this.catalogEntry(e)?.name || e.challengeId);
		if (heroId == null && labels.length) this.recordDecision("Colocación · " + labels.join(" / ") +
			(target ? " · objetivo #" + this.markId(mark) + " en " + target.data.disposition.cellId : mark ? " · esperando marca" : ""));
		return {cell:best?.cell ?? current, pending:!!mark && !target};
	}

	GameFightPlacementPossiblePositionsMessage(e) {
		this.cancelTurn();
		this.teamId = e.teamNumber;
		if (!this.enabled) return;
		const allowed = (this.teamId == 0 ? e.positionsForChallengers : e.positionsForDefenders) || [];
		const win = this.window, manager = win.gui.fightManager;
		const snapshot = this.placementCells = new Map();
		const preparing = ()=>this.placementCells === snapshot && (!manager.isInFightPreparation || manager.isInFightPreparation());
		const mainCell = ()=>this.placementCell(this.mainId);
		const sendMain = cell=>win.dofus.sendMessage("GameFightPlacementPositionRequestMessage",{cellId:cell});
		// A swap leaves the main character in the hero's previous cell. Poll the
		// authoritative disposition and retry at most once before the ready deadline.
		const finish = (retry=false)=>{
			if (!preparing()) return;
			const plan = this.placementPlan(allowed);
			const desired = plan.cell;
			if (allowed.includes(desired) && desired !== mainCell()) {
				this.recordDecision("Principal · " + (retry ? "reintento" : "destino") + " en casilla " + desired);
				sendMain(desired);
			}
			const verify = left=>{
				if (!preparing()) return;
				if (mainCell() !== desired) {
					if (left > 0) return this.schedule(()=>verify(left-1),100);
					if (!retry) return finish(true);
					this.recordDecision("Principal · posición sin confirmar, sigue en " + mainCell());
				} else if (!retry && this.placementPlan(allowed).cell !== desired) {
					return finish(true);
				} else this.recordDecision("Principal colocado · casilla " + desired);
				this.placementCells = null;
				win.dofus.sendMessage("GameFightReadyMessage",{isReady:true});
			};
			this.schedule(()=>verify(8),random.integer(500,800));
		};
		const choose = retries=>{
			if (!preparing()) return;
			const plan = this.placementPlan(allowed);
			const id = this.equippedHeroId();
			const profile = this.heroProfiles[id];
			const fighter = ()=>manager.getAvailableFighters()[id];
			const owned = ()=>{
				const hero = fighter();
				return id != null && this.equippedHeroId() == id && this.heroProfiles[id]?.enabled &&
					hero?.data?.teamId == this.teamId && (hero.id ?? hero.data.contextualId) == id &&
					(hero.ownerId ?? hero.data.ownerId ?? this.mainId) == this.mainId;
			};
			if (retries > 0 && (plan.pending || (profile?.enabled && !fighter())))
				return this.schedule(()=>choose(retries-1),100);
			const boss=this.priorityBoss();
			if (boss) this.recordDecision(this.inPigArena() && this.challengeOptions().length ?
				"Arena · colocación atrás, Dragocerdo primero y retos compatibles" : this.bossName(boss)+" · colocación atrás y prioridad al jefe");
			if (!owned()) return finish();
			const heroCell = ()=>this.placementCell(id);
			const previous = heroCell();
			const desired = this.placementPlan(allowed,id).cell;
			if (!allowed.includes(previous) || !allowed.includes(desired) || desired === previous) return finish();
			const waitFor = (swapping,count)=>{
				if (!preparing()) return;
				if (!owned()) return finish();
				if (swapping && heroCell()===desired && mainCell()===previous) {
					this.recordDecision("Héroe colocado · casilla " + desired);
					return this.schedule(()=>finish(),250);
				}
				if (!swapping && mainCell()===desired && heroCell()===previous) {
					win.dofus.sendMessage("GameFightPlacementSwapPositionsRequestMessage",{cellId:previous,requestedId:id});
					return this.schedule(()=>waitFor(true,12),100);
				}
				if (count > 0) return this.schedule(()=>waitFor(swapping,count-1),100);
				this.recordDecision("Colocación del héroe sin confirmar · continúo con el principal");
				finish();
			};
			if (desired !== mainCell()) sendMain(desired);
			waitFor(false,10);
		};
		// Read at the last possible moment before sending the placement request.
		this.schedule(()=>choose(this.inBossRoom()?25:6),random.integer(1000,2000)+random.integer(500,2000));
	}

	/**
	** When a new round begins
	**/

	GameFightNewRoundMessage(e) {
		this.turn = e.roundNumber;
	}

	/**
	** When it is someone's turn to play, including ours.
	**/

	GameFightTurnStartMessage(e, resume = false) {
		if (e?.id == null) return;
		// A single hero turn can be delivered through both the raw and native channels.
		if (!resume && this.heroTurn && this.turnOwner == e.id) return;
		this.cancelTurn();
		if (!this.enabled) {
			if (e.id == this.equippedHeroId()) this.heroStatus(this.configured ? "Ruta detenida. Pulsa Iniciar para reanudar." : "Activa Combate.");
			return;
		}
		if (e.id == this.mainId) this.turnOwner = this.mainId;
		else {
			const hero = this.equippedHeroId();
			if (hero == null || e.id != hero) return;
			const config = this.heroProfiles[hero];
			if (!config?.enabled || !config.spells.length) {
				this.recordDecision("Héroe · turno manual");
				return;
			}
			this.turnOwner = hero;
			this.heroStatus("Turno detectado. Esperando el control del héroe…");
		}
		const state = this.turret;
		const previous = state.turn;
		const round = Number(this.turn);
		if (round > 0) state.turn = round;
		else if (!resume) state.turn++;
		else if (!state.turn) state.turn = (this.window.gui.fightManager.turnCount ?? 2) + 1;
		if (state.turn !== previous) {
			state.attempted = false;
			state.blocked.clear();
		}
		this.invalidSpells = new Set();
		this.beginControlledTurn(this.heroTurn ? 50 : 20);
	}

	beginControlledTurn(retries) {
		const {playerData,fightManager} = this.window.gui;
		const actor = fightManager.getAvailableFighters()[this.actorId];
		if (this.controlsTurn() && actor?.data?.alive && playerData.characters.getControlledCharacter()?.characteristics) {
			this.refreshSpellData();
			if (!this.heroTurn || Object.keys(this.spellsUsable).length) {
				this.teamId = actor.data.teamId;
				this.ourTurn = true;
				this.recordDecision(this.heroTurn ? "Turno automático" : "Turno del personaje");
				if (this.skipTurn) this.finishMyTurn();
				else this.anotherAction();
				return;
			}
		}
		// The native client can switch the controlled character after the turn event.
		if (retries > 0) return this.schedule(()=>this.beginControlledTurn(retries-1),100);
		const reason = !this.controlsTurn() ? "El juego no confirmó el control del personaje" :
			!actor?.data?.alive ? "El combatiente aún no está disponible" :
			!playerData.characters.getControlledCharacter()?.characteristics ? "Faltan las características del personaje" :
			"No se cargaron los hechizos seleccionados";
		this.recordDecision(reason + " · turno manual");
		this.cancelTurn();
	}

	/**
	** When someone moves before fight starts
	**/

	GameEntitiesDispositionMessage(e) {
		if (!this.placementCells || !this.enabled) return;
		for (const item of e?.dispositions || []) {
			const cell = Number(item.cellId ?? item.disposition?.cellId);
			if (item.id != null && item.cellId !== null && Number.isInteger(cell) && cell >= 0)
				this.placementCells.set(String(item.id),cell);
		}
	}

	/**
	** When you tried to cast a spell that did not succeed
	**/


	GameActionFightNoSpellCastMessage(e) {
		const job = this.pendingCast;
		if (!job || !this.enabled || !this.ourTurn) return;
		if (e?.sourceId != null && e.sourceId != job.owner) return;
		if (e?.spellId != null && e.spellId != job.id) return;
		if (e?.spellLevelId > 0 && job.levelId && e.spellLevelId != job.levelId) return;
		this.rejectCast(job, true);
	}

	rejectCast(job, explicit = false) {
		if (this.pendingCast !== job) return;
		this.recordDecision(this.spellLabel(job.spell) + (explicit ? " rechazado" : " sin confirmar"));
		this.pendingCast = null;
		if (job.soulCast) {
			this.invalidSpells.add(job.spell);
			this.recordDecision("Captura sin estado confirmado · no remato");
			return this.finishMyTurn();
		}
		if (job.requirement) {
			this.invalidSpells.add(job.spell);
			return this.anotherAction();
		}
		if (job.role === "summon") {
			// An unconfirmed request might still arrive. Only retry immediately after a rejection.
			this.turret.blocked.add(job.cellId);
			if (explicit) this.turret.attempted = false;
			if (explicit && this.turret.blocked.size < 2 && !this.ownTurret()) {
				return this.anotherAction();
			}
		}
		this.invalidSpells.add(job.spell);
		if (++this.rejections >= 3) return this.finishMyTurn();
		this.anotherAction();
	}

	// The fighter's copy is updated by the client when the combat sequence is processed.
	checkCast(job, attempts) {
		if (this.pendingCast !== job || !this.enabled || !this.ourTurn) return;
		const manager = this.window.gui.fightManager;
		if (job.soulCast) {
			if (!this.soulActive()) {
				if (attempts>0) return this.schedule(()=>this.checkCast(job,attempts-1),100);
				return this.rejectCast(job);
			}
			this.pendingCast=null;
			this.movedWithoutCast.clear();
			this.recordDecision("Buscador de almas activo · remate autorizado");
			return this.anotherAction();
		}
		const data = manager.getAvailableFighters()[job.owner]?.spells?.[job.id]?.castingData;
		if ((data?.totalCast ?? 0) > job.before || (data?.castThisTurn ?? 0) > job.turnBefore) {
			if (job.royaleHero != null) {
				const hero = manager.getAvailableFighters()[job.royaleHero];
				if (hero?.data?.alive && this.effectiveLife(hero) >= job.heroLife && !this.deadTargets.has(String(job.royaleHero))) {
					if (attempts > 30) return this.schedule(()=>this.checkCast(job,attempts-1),100);
					this.invalidSpells.add(job.spell);
					this.recordDecision("Battle Royale · sin daño confirmado, detengo Tormenta");
				}
			}
			if ((job.empty || job.perception) && !(this.getFighterStats().actionPointsCurrent < job.apBefore)) {
				if (attempts > 0) return this.schedule(()=>this.checkCast(job,attempts-1),100);
				if (job.perception) return this.rejectCast(job);
				return this.finishMyTurn();
			}
			if (job.mpBefore!=null && !(this.getFighterStats().movementPointsCurrent>job.mpBefore)) {
				if (attempts>35) return this.schedule(()=>this.checkCast(job,attempts-1),100);
				return this.rejectCast(job);
			}
			if (job.mpBefore!=null) {
				this.catApproach=job.approach;
				this.catMpCasts=Math.max((this.catMpCasts || 0)+1,Number(data.castThisTurn)||0);
				this.recordDecision("Salto del Felino · "+this.getFighterStats().movementPointsCurrent+" PM disponibles");
			}
			if (job.observeMove && (attempts>47 || manager.getAvailableFighters()[job.owner]?.data?.disposition?.cellId !=
				this.window.isoEngine.actorManager.userActor?.cellId)) {
				if (attempts>0) return this.schedule(()=>this.checkCast(job,attempts-1),100);
				return this.cancelTurn();
			}
			if (job.role === "precipitation") {
				if (!this.controlsTurn() || this.actorId != job.owner) return this.cancelTurn();
				// The cast counter can arrive before the AP update.
				if (!(this.getFighterStats().actionPointsCurrent > job.apBefore)) {
					if (attempts > 0) return this.schedule(()=>this.checkCast(job,attempts-1),100);
					return this.rejectCast(job);
				}
				this.finisherId = job.finisherId;
			}
			if (job.role === "jump") {
				const current = manager.getAvailableFighters()[job.owner]?.data?.disposition?.cellId;
				const actorCell = this.window.isoEngine.actorManager.userActor?.cellId;
				if (current != job.cellId || actorCell != current) {
					if (attempts > 0) return this.schedule(()=>this.checkCast(job,attempts-1),100);
					this.recordDecision("Salto sin destino confirmado · turno manual");
					return this.cancelTurn();
				}
				this.jumped = true;
				this.movementBlocked = false;
			}
			this.pendingCast = null;
			if (job.mpBefore==null) this.catApproach=null;
			if (job.role === "summon") {
				this.turret.used = true;
				this.turret.wait = 5;
			}
			if (job.role === "evolve") this.turret.evolved = this.turret.turn;

			if (job.focusId != null) this.focusId = job.focusId;
			this.rejections = 0;
			this.movedWithoutCast.clear();
			this.recordDecision(this.spellLabel(job.spell) + " confirmado · casilla " + job.cellId + (job.targetLabel ? " · "+job.targetLabel : ""));
			this.anotherAction();
			return;
		}
		if (attempts <= 0) {
			console.warn("[FIGHT] Lanzamiento sin confirmar", job.id);
			this.rejectCast(job);
			return;
		}
		this.schedule(() => this.checkCast(job, attempts - 1), 100);
	}

	refreshSpellData() {
		this.spells = [];
		this.spellIds = new WeakMap();
		const chars = this.window.gui?.playerData?.characters;
		const book = (this.heroTurn ? chars?.getHeroCharacter?.() : chars?.mainCharacter)?.spellData;
		const correctBook = !this.heroTurn || (this.equippedHeroId() == this.actorId &&
			(book?.characterId == null || book.characterId == this.actorId));
		const entries = correctBook ? book?.getSpellListDependingOnGameMode?.() ?? book?.spells ?? {} : {};
		for (const [key, entry] of Object.entries(entries)) {
			if (!entry || typeof entry !== "object") continue;
			if (this.heroTurn && (entry.ownerId != null && entry.ownerId != this.actorId ||
				entry.spell?.canHeroUse === false || entry.isLoaded === false)) continue;
			const id = Number(entry.spell?.id || entry.id || key);
			if (!Number.isInteger(id) || (this.heroTurn && book.getSpellStatus && book.getSpellStatus(id) !== 2)) continue;
			this.spellIds.set(entry, id);
			this.spells.push(entry);
		}
		this.refreshUsableSpells();
	}

	refreshUsableSpells() {
		this.spellsUsable = {};
		const available = new Map(this.spells.map(spell => [this.spellIds.get(spell), spell]));
		// The air hero can use its learned support spells even with only attacks selected.
		if (this.heroTurn && this.selectedSpells.some(id=>[7431,7453,7461,7596].includes(Number(id)))) {
			for (const id of [7463,7469]) if (available.has(id)) this.spellsUsable[id+"_"]=available.get(id);
		}
		for (const id of this.selectedSpells) {
			const spell = available.get(Number(id));
			if (spell && !(Number(id)===413 && (this.captureRoute() || this.inPigRoom()))) this.spellsUsable[Number(id) + "_"] = spell;
		}
	}

	// returns an array of cells that are in the effect zone of the spell
	// fromCellId : the cellId from where the spell would be casted
	// toCellId : the cellId of the impact
	getSpellEffectZone(spell, fromCellId, toCellId) {
		var zone = this.window.utils.spellShapes.getSpellEffectZone(this.window.isoEngine.mapRenderer.map.cells, fromCellId, toCellId, spell.getZoneEffect(), this.window);
		var cells = [];
		for (var cell in zone) {
			cells.push(parseInt(cell));
		}
		return cells;
	}

	// returns fighters in zone (array) from team teamId
	getFightersFromTeamInZone(zone, teamId) {
		var fighters = this.window.gui.fightManager.getAvailableFighters();
		var retFighters = [];
		for (var index in fighters) {
			var fighter = fighters[index];
			if (zone.indexOf(fighter.data.disposition.cellId) != -1 && fighter.data.teamId == teamId && fighter.data.alive && fighter.data.stats.lifePoints > 0) {
				retFighters.push(fighter);
			}
		}
		return retFighters;
	}

	getAlliesInZone(zone) {
		return this.getFightersFromTeamInZone(zone, this.teamId == 0 ? 0 : 1);
	}

	getEnemiesInZone(zone) {
		return this.getFightersFromTeamInZone(zone, this.teamId == 0 ? 1 : 0).filter(unit=>!this.isSummonedUnit(unit));
	}

	/**
	** Los is "Line Of Sight", it returns all targettable cells from a cellId
	** This function is inspired from DT's one
	**/

	testLos(mapCells, targets, origin, actors) {
		return targets.filter(cell => this.clearLine(origin,cell,mapCells,actors,false));
	}

	clearSummonLine(from, to, cells, actors) {
		return this.clearLine(from,to,cells,actors,true);
	}

	clearLine(from, to, cells, actors, needFree = false) {
		// Visit every crossed cell, advancing diagonally only at an exact corner.
		const grid = this.window.utils.mapPoint;
		const start = grid.getMapPointFromCellId(from), end = grid.getMapPointFromCellId(to);
		if (!start || !end) return false;
		if (from == to) return !needFree;
		let {x,y} = start;
		const dx = Math.abs(end.x-x), dy = Math.abs(end.y-y);
		const sx = Math.sign(end.x-x), sy = Math.sign(end.y-y);
		let ix=0, iy=0;
		while (ix < dx || iy < dy) {
			const cross = (2*ix+1)*dy - (2*iy+1)*dx;
			if (cross <= 0) { x+=sx; ix++; }
			if (cross >= 0) { y+=sy; iy++; }
			const id = grid.getCellIdFromMapPoint(x,y);
			if (id == null || !(cells[id]?.l & 2) || (actors[id] && (needFree || id != to))) return false;
		}
		return true;
	}

	// The client already includes the owner's equipment, buffs and debuffs in getProperty("range").
	castRange(spell) {
		const level=spell.spellLevel;
		const get=k=>spell.getProperty?.(k) ?? level[k];
		const minRange=Number(get("minRange") || 0);
		let range=spell.getProperty?.("range");
		if (range==null) {
			range=Number(level.range || 0);
			if (get("rangeCanBeBoosted")) range=Math.max(minRange,Math.min(range,1),
				range+statValue(this.getFighterStats()?.range));
		}
		return {minRange,range:Number(range),castInLine:get("castInLine"),castInDiagonal:get("castInDiagonal")};
	}

	catOpening(origin) {
		if (this.turret.openingDone || this.turret.turn>1) return null;
		const spell=this.spellsUsable["7463_"];
		const me=this.window.gui.fightManager.getAvailableFighters()[this.actorId];
		if (!spell || !me || !this.spellReady(spell) || !this.canCastSpell(spell.spellLevel,me,7463) ||
			Object.values(me.spells || {}).some(s=>s?.castingData?.castThisTurn>0)) return null;
		this.recordDecision("Apertura · Percepción sobre el Zurcarák");
		return {spell,fromCellId:origin,cellId:origin};
	}

	// Evaluate one real cast at a time. Never assume that a predicted displacement happened.
	catAttack(action,me) {
		const id=Number(this.spellIds.get(action.spell) ?? action.spell.id);
		if (![7431,7453,7461,7596].includes(id) || !action.direct) return null;
		const {utils,isoEngine,gui}=this.window;
		const from=action.fromCellId, target=Number(action.cellId);
		const point=c=>utils.mapPoint.getMapPointFromCellId(c);
		const cell=(x,y)=>utils.mapPoint.getCellIdFromMapPoint(x,y);
		const distance=(a,b)=>utils.losDetector.getCellDistance(a,b);
		const a=point(from), b=point(target);
		if (!a || !b) return null;
		const map=isoEngine.mapRenderer.map.cells;
		const occupied=this.occupiedCells();
		occupied.delete(Number(me.data.disposition.cellId));
		const open=c=>Number.isInteger(c) && (map[c]?.l & 7)===3 && !occupied.has(c);
		const stats=me.data.stats;
		const max=Number(stats.effectiveMaxLifePoints || stats.maxLifePoints ||
			this.getFighterStats().effectiveMaxLifePoints || this.getFighterStats().maxLifePoints);
		const hurt=max>0 && stats.lifePoints<0.65*max;
		const cat={id,hurt,missing:Math.max(0,max-stats.lifePoints)||0,wall:0,penalty:0};
		if (id===7453) {
			const landing=cell(2*b.x-a.x,2*b.y-a.y);
			if (!open(landing)) cat.penalty=0.42;
			else {
				cat.landing=landing;
				const threats=this.getAliveEnemies(true).filter(u=>u!==action.direct &&
					distance(landing,u.data.disposition.cellId)===1).length;
				cat.penalty=threats*(hurt ? 0.45 : 0.22);
			}
			return cat;
		}
		if (id===7461) return cat;
		const gap=distance(from,target);
		if (id===7596 && gap>1) {
			cat.close=gap;
			return cat;
		}
		const dx=Math.sign(b.x-a.x), dy=Math.sign(b.y-a.y);
		if (dx && dy) return cat;
		const push=(me.hasState?.(1121) || me.states?.includes?.(1121)) ? 5 : 4;
		// Destino first pulls up to four cells, then pushes away from the caster.
		let offset=id===7431 ? Math.max(1,gap-4) : gap;
		let end=cell(a.x+dx*offset,a.y+dy*offset);
		for (let step=0;step<push;step++) {
			const next=cell(a.x+dx*(offset+1),a.y+dy*(offset+1));
			if (next!==target && !open(next)) {
				if (occupied.has(next)) {
					cat.collateral=true;
					cat.penalty=1;
				} else cat.wall=push-step;
				break;
			}
			end=next;
			offset++;
		}
		cat.end=end;
		const main=gui.fightManager.getAvailableFighters()[this.mainId];
		if (this.heroTurn && main?.data?.alive && end!==target) {
			const ally=Number(main.data.disposition.cellId);
			const loss=distance(ally,end)-distance(ally,target);
			if (loss>0) {
				const book=gui.playerData.characters?.mainCharacter?.spellData;
				const known=book?.getSpellListDependingOnGameMode?.() ?? book?.spells ?? {};
				const attacks=Object.values(known).filter(s=>[8093,8117].includes(Number(s?.spell?.id ?? s?.id)) && s.spellLevel);
				const reach=Math.max(0,...attacks.map(s=>this.castRange(s).range));
				cat.penalty+=0.17*loss+(reach && distance(ally,target)<=reach && distance(ally,end)>reach ? 0.8 : 0);
			}
		}
		return cat;
	}

	catGain(action,state,gain) {
		const cat=action.cat;
		if (!cat || !gain) return gain;
		// A route to a firing cell computed before a teleport is no longer reliable.
		// After a push, do not score another shot at the old position.
		for (const prev of state.actions) {
			if (!prev.cat) continue;
			if ((prev.cat.landing!=null || prev.cat.id===7596) &&
				(prev.fromCellId!==action.fromCellId || prev.direct!==action.direct)) return 0;
			if (prev.direct===action.direct && prev.cat.end!=null && prev.cat.end!==prev.cellId) {
				const distance=this.window.utils.losDetector.getCellDistance(action.fromCellId,prev.cat.end);
				const range=this.castRange(action.spell);
				if (distance<range.minRange || distance>range.range) return 0;
			}
		}
		const hit=action.hits.find(h=>h.unit===action.direct);
		const hp=state.hp.get(action.direct) ?? this.effectiveLife(action.direct);
		if (!hit || hit.damage>=hp) return gain;
		let factor=1-cat.penalty;
		if (cat.wall) {
			const farols=state.actions.filter(p=>p.cat?.id===7461 && p.direct===action.direct).length;
			factor+=cat.wall*(0.11+0.08*Math.min(2,farols));
		}
		if (cat.id===7453 && cat.hurt) {
			const healed=state.actions.filter(p=>p.cat?.id===7453).reduce((n,p)=>n+p.hits[0].damage/2,0);
			factor+=0.75*Math.min(1,Math.max(0,cat.missing-healed)/Math.max(1,hit.damage/2));
		}
		if (cat.close>=4 && !state.actions.length && state.ap-action.cost>=3) factor+=0.18;
		return gain*Math.max(0.05,factor);
	}

	catExtraMP(spell,origin,policy,ap,me) {
		if (!spell || this.movementBlocked || policy.blocked.has(origin) || this.rules.boss ||
			this.rules.endPositions || !this.readyAttacks.length || !this.spellReady(spell) ||
			!this.canCastSpell(spell.spellLevel,me,7469)) return null;
		const prop=k=>Number(spell.getProperty?.(k) ?? spell.spellLevel[k] ?? 0);
		const cost=prop("apCost");
		if (!(cost>0) || prop("minRange")>0) return null;
		const data=me.spells?.[7469]?.castingData || {};
		const used=Math.max(this.catMpCasts || 0,Number(data.castThisTurn)||0);
		const limit=Math.min(Math.floor(ap/cost), Math.min(3,prop("maxCastPerTurn") || 3,prop("maxStack") || 3)-used,
			(prop("maxCastPerTarget") || 3)-(data.targetsThisTurn?.[this.actorId] || 0),
			this.rules.once || this.rules.onceFight || prop("minCastInterval")>0 ? 1-used : 3);
		const mp=Number(this.getFighterStats().movementPointsCurrent)-(this.rules.saveMP || 0);
		const depth=Math.min(mp+limit,(this.rules.maxMP ?? Infinity)-this.requestedMP);
		if (!(depth>mp)) return null;
		const {utils,isoEngine}=this.window;
		// Look beyond this turn. Extra MP can shorten a detour even if no shot is possible yet.
		const targets=this.challengeTargetsInOrder().map(u=>Number(u.data.disposition.cellId));
		if (!targets.length) return null;
		const zone=utils.getReachableZone(isoEngine.actorManager.userActor,origin,{...policy,searchDepth:560});
		const attacks=this.readyAttacks.map(attack=>({attack,...this.castRange(attack)}));
		let shortOnAP=false;
		for (const key of Object.keys(zone).sort((a,b)=>zone[a].mp-zone[b].mp)) {
			const from=Number(key),extra=zone[key].mp-mp;
			if (zone[key].mp>depth && shortOnAP) break;
			if (extra<1 || !zone[key].reachable || zone[key].ap>0 ||
				policy.blocked.has(from) || this.movedWithoutCast.has(from)) continue;
			for (const {attack,minRange,range} of attacks) {
				if (!targets.some(cell=>{
					const distance=utils.losDetector.getCellDistance(from,cell);
					return distance>=minRange && distance<=range;
				})) continue;
				const options=this.comboOptions(attack,from,me,null).filter(a=>!a.nbAllies && targets.includes(a.cellId));
				if (!options.length) continue;
				if (zone[key].mp<=depth && !options.some(a=>a.cost+extra*cost<=ap)) {
					shortOnAP=true;
					continue;
				}
				const path=this.getPathFromReachableZone(zone,origin,from);
				if (path.length<=mp+1 || this.movedWithoutCast.has(path[Math.min(depth,path.length-1)])) continue;
				this.recordDecision("Salto del Felino · "+(zone[key].mp>depth ? "avanzo hacia " :
					"faltan "+extra+" PM para ")+this.spellLabel(attack));
				const shot=options.find(a=>a.cost+extra*cost<=ap) || options[0];
				return {spell,fromCellId:origin,cellId:origin,approach:{origin,from,target:shot.cellId}};
			}
		}
		return null;
	}

	// Keep the destination across MP casts even if the original attack now costs too much.
	advanceAfterCatMP(origin) {
		const plan=this.catApproach;
		this.catApproach=null;
		if (!plan || plan.origin!==origin || this.movementBlocked || this.rules?.boss ||
			this.rules?.endPositions || !this.challengeTargetsInOrder().some(u=>Number(u.data.disposition.cellId)===plan.target)) return false;
		const policy=this.movementPolicy();
		const budget=Math.min(this.getFighterStats().movementPointsCurrent-(this.rules?.saveMP || 0),
			(this.rules?.maxMP ?? Infinity)-this.requestedMP);
		if (!(budget>0) || policy.blocked.has(origin)) return false;
		const {utils,isoEngine}=this.window;
		const zone=utils.getReachableZone(isoEngine.actorManager.userActor,origin,{...policy,searchDepth:560});
		if (!zone[plan.from]?.reachable) return false;
		const path=this.getPathFromReachableZone(zone,origin,plan.from).slice(0,budget+1);
		while (path.length>1 && (policy.blocked.has(path.at(-1)) || this.movedWithoutCast.has(path.at(-1)))) path.pop();
		if (path.length<2 || !this.move(path)) return false;
		this.recordDecision("Salto del Felino · avanzo "+(path.length-1)+" casillas hacia la posición de tiro");
		return true;
	}

	getSpellSightOfViewAtCell(myCellId, spell) {
		var spellData = spell.spellLevel;
		if (this.window.isoEngine.mapRenderer.map && this.window.isoEngine.mapRenderer.map.cells && spellData) {
			var mapCells = this.window.isoEngine.mapRenderer.map.cells;
			var spellRange = this.window.utils.spellShapes.getSpellRange(mapCells, myCellId, this.castRange(spell), spell);
			const summon = this.turretRole(spell) === "summon";
			const visibleActors = {};
			{
				const manager = this.window.isoEngine.actorManager;
				const indexed = manager.getIndexedVisibleActors?.() ?? {};
				for (const [cell,actor] of Object.entries(indexed)) {
					if (actor && cell != manager.userActor?.cellId) visibleActors[cell] = true;
				}
			}
			const {fightManager, playerData} = this.window.gui;
			for (const [id, fighter] of Object.entries(fightManager.getAvailableFighters())) {
				if (id != this.actorId && fighter.data.alive) visibleActors[fighter.data.disposition.cellId] = true;
			}
			visibleActors[myCellId] = true;

			var a = [];
			var getCellIdFromMapPoint = this.window.utils.mapPoint.getCellIdFromMapPoint;
			var getMapPointFromCellId = this.window.utils.mapPoint.getMapPointFromCellId;
			for (var f = 0; f < spellRange.length; f++) {
				var cellId = getCellIdFromMapPoint(spellRange[f][0], spellRange[f][1]);
				if (void 0 !== cellId && a.indexOf(cellId) == -1) {
					if (spellData.needFreeCell && visibleActors[cellId]) {
						//a.push(cellId);
					} else {
						var _ = mapCells[cellId]?.l || 0;
						if (3 === (7 & _)) {
							a.push(cellId);
						}
					}
				}
			}
			if (summon) return a.filter(cell => this.clearSummonLine(myCellId,cell,mapCells,visibleActors));
			if (spell.getProperty?.("castTestLos") ?? spellData.castTestLos) {
				a = this.testLos(mapCells, a, myCellId, visibleActors);
			}
			return a;
		}
	}

	getAliveFromTeam(teamId) {
		var fighters = this.window.gui.fightManager.getAvailableFighters();
		var retFighters = [];
		for (var index in fighters) {
			var fighter = fighters[index];
			if (fighter.data.stats.lifePoints > 0 && fighter.data.alive && fighter.data.teamId == teamId) {
				retFighters.push(fighter);
			}
		}
		return retFighters;
	}

	// returns alive enemies
	isSummonedUnit(unit) {
		const stats = unit?.data?.stats;
		if (stats?.summoned === true || stats?.summoned === 1 || stats?.summoned === "true") return true;
		if (typeof unit?.isSummon === "function" && unit.isSummon()) return true;
		return stats?.summoned == null && Number.isFinite(Number(stats?.summoner)) && Number(stats.summoner) !== 0;
	}

	// Summons occupy cells and can tackle, but never contribute to offensive scoring.
	getAliveEnemies(includeSummons = false) {
		const units = this.getAliveFromTeam(this.teamId == 0 ? 1 : 0);
		return includeSummons ? units : units.filter(unit=>!this.isSummonedUnit(unit));
	}

	// return alive allies
	getAliveAllies() {
		return this.getAliveFromTeam(this.teamId == 0 ? 0 : 1);
	}

	getClosestFighterOfCell(cellId, fighters) {
		var closest = null;
		var closestDistance = 999;
		for (var i = 0; i < fighters.length; i++) {
			var fighter = fighters[i];
			var fighterCellId = fighter.data.disposition.cellId;
			var distance = this.window.utils.losDetector.getCellDistance(cellId, fighterCellId);
			if (!closest || distance < closestDistance || (distance == closestDistance && fighter.data.stats.lifePoints < closest.data.stats.lifePoints)) {
				closest = fighter;
				closestDistance = distance;
			}
		}
		return closest;
	}

	getPathFromReachableZone(reachableZone, fromCellId, toCellId) {
		for (var a in reachableZone) {
			if (fromCellId == toCellId) {
				return [parseInt(toCellId)];
			}
			if (a == toCellId) {
				var arr = this.getPathFromReachableZone(reachableZone, fromCellId, reachableZone[a].from);
				arr.push(parseInt(toCellId));
				return arr;
			}
		}
		return [parseInt(fromCellId)];
	}


	recordDecision(message) {
		if (this.testingRules) return;
		if (this.heroTurn) this.heroStatus(message);
		const text = (this.heroTurn ? "Héroe · " : "") + "T" + (this.turret.turn || this.turn || 1) + " · " + message;
		if (this.history[0] === text) return;
		this.history = [text,...this.history].slice(0,10);
		this.onHistory?.(this.history);
	}

	spellLabel(spell) {
		try {
			const name = spell.getName?.() || spell.spell?.nameId;
			if (typeof name === "string" && name.trim()) return name;
		} catch { /* Some unloaded spells have no translated name. */ }
		return "Hechizo #" + (this.spellIds.get(spell) ?? spell.id);
	}

	effectiveLife(unit) {
		const stats = unit.data.stats;
		return Math.max(0,Number(stats.lifePoints)) + Math.max(0,Number(stats.shieldPoints) || 0);
	}

	caution() {
		const stats = this.getFighterStats();
		const max = stats.effectiveMaxLifePoints || stats.maxLifePoints;
		if (!(max > 0)) return 0;
		const life = stats.lifePoints / max;
		return life < 0.2 ? 3 : life < 0.4 ? 2 : life < 0.7 ? 1 : 0;
	}

	// A tackle is incurred on departure. Never expand through a risky cell.
	tackleRisk(me,enemy) {
		const state = (unit,id)=>unit.hasState?.(id) || unit.states?.includes?.(id);
		if (!me || enemy.canTackle === false || enemy.data.isCarryied || me.data.isCarryied ||
			[1,2].includes(enemy.data.stats.invisibilityState) || [1,2].includes(me.data.stats.invisibilityState) ||
			state(me,6) || state(me,96) || state(enemy,6) || state(enemy,95)) return 0;
		const flee = me.data.stats.tackleEvade, lock = enemy.data.stats.tackleBlock;
		if (!Number.isFinite(flee) || !Number.isFinite(lock)) return null;
		return Math.max(0,1-(Math.max(0,flee)+2)/(Math.max(0,lock)+2)/2);
	}

	movementPolicy() {
		const {gui,utils,isoEngine} = this.window;
		const me = gui.fightManager.getAvailableFighters()[this.actorId];
		const points = gui.playerData.characters.getControlledCharacter()?.characteristics;
		const occupied = this.occupiedCells(), blocked = new Set();
		const indexed = isoEngine.actorManager.getIndexedVisibleActors?.() || {};
		for (const [cell,actor] of Object.entries(indexed)) if (actor) occupied.add(Number(cell));
		for (const enemy of this.getAliveEnemies(true)) {
			const risk = this.tackleRisk(me,enemy);
			if (risk === 0 || (risk != null && points && Math.round(points.movementPointsCurrent*risk) === 0 &&
				Math.round(points.actionPointsCurrent*risk) === 0)) continue;
			for (const cell of utils.mapPoint.getNeighbourCells(Number(enemy.data.disposition.cellId))) blocked.add(cell);
		}
		const boss=this.priorityBoss();
		if (boss) {
			for (const cell of utils.mapPoint.getNeighbourCells(Number(boss.data.disposition.cellId))) occupied.add(cell);
		}
		return {occupied,blocked};
	}

	safeZone(origin, policy = this.movementPolicy()) {
		if (this.movementBlocked) return {};
		if (policy.blocked.has(Number(origin))) {
			this.recordDecision("Riesgo de placaje · conservo los PA");
			return {};
		}
		const zone = this.window.utils.getReachableZone(this.window.isoEngine.actorManager.userActor,origin,policy);
		if (this.rules?.maxMP == null && !this.rules?.saveMP) return zone;
		const budget = Math.min((this.rules.maxMP ?? Infinity) - this.requestedMP,
			this.getFighterStats().movementPointsCurrent - (this.rules.saveMP || 0));
		return Object.fromEntries(Object.entries(zone).filter(([,step])=>step.mp <= budget));
	}

	move(path, casting = false, finishBudget = null) {
		if (!this.controlsTurn() || this.movementBlocked || !path || path.length < 2 || path[0] == path[path.length - 1]) return false;
		if (path.length-1 + this.requestedMP > (this.rules?.maxMP ?? Infinity)) return false;
		const origin = Number(path[0]);
		const {blocked,occupied} = this.movementPolicy();
		if (this.bossRetreat && this.priorityBoss()) blocked.delete(origin);
		const manager = this.window.isoEngine.actorManager;
		if (origin != manager.userActor.cellId || path.length - 1 > this.getFighterStats().movementPointsCurrent - (this.rules?.saveMP || 0) ||
			this.movedWithoutCast.has(Number(path[path.length - 1]))) return false;
		for (let i=1; i<path.length; i++) {
			if (blocked.has(Number(path[i-1])) || occupied.has(Number(path[i])) ||
				!this.window.utils.mapPoint.getNeighbourCells(Number(path[i-1])).includes(Number(path[i]))) return false;
		}
		const compressedPath = this.window.utils.pathFinder.compressPath(path);
		if (!compressedPath?.length) return false;
		const catBudget=this.catMpCasts>0 ? Number(this.getFighterStats().movementPointsCurrent) : null;
		this.catApproach=null;
		this.requestedMP += path.length-1;
		this.movedWithoutCast.add(origin);
		this.recordDecision("Movimiento previsto · " + (path.length-1) + " PM a casilla " + path[path.length-1]);
		this.window.dofus.sendMessage("GameMapMovementRequestMessage", {
			keyMovements: compressedPath, mapId: this.window.isoEngine.mapRenderer.map?.id ?? this.window.isoEngine.mapRenderer.mapId
		});
		const delay = casting ? random.integer(this.castSpellMin, this.castSpellMax) : random.integer(this.actionMin, this.actionMax);
		const arrived = retries => {
			if (!this.ourTurn) return;
			const {fightManager} = this.window.gui;
			const here = fightManager.getAvailableFighters()[this.actorId]?.data.disposition.cellId;
			const destination = path[path.length-1];
			if (catBudget!=null && finishBudget==null) {
				const left=Number(this.getFighterStats().movementPointsCurrent);
				if (here!=destination || manager.userActor.cellId!=here || left>catBudget-path.length+1) {
					if (retries>0) return this.schedule(()=>arrived(retries-1),100);
					this.recordDecision("Gato · movimiento sin confirmar hacia "+destination+" · casilla actual "+here+" · "+left+" PM");
					return this.finishMyTurn();
				}
				this.recordDecision("Gato · llegada confirmada a "+destination+" · "+left+" PM");
			}
			if (finishBudget != null && (here != destination || manager.userActor.cellId != here ||
				Number(this.getFighterStats().movementPointsCurrent) > finishBudget - path.length + 1)) {
				if (retries > 0) return this.schedule(()=>arrived(retries-1),100);
				this.recordDecision(this.bossRetreat ? "Retirada del jefe sin confirmar" : "Remate aplazado · movimiento o PM sin confirmar");
				return this.finishMyTurn();
			}
			if (here != destination) this.movementBlocked = true;
			this.fight();
		};
		this.schedule(()=>arrived(catBudget!=null && finishBudget==null ? 30 : 12),delay);
		return true;
	}

	// Search beyond this turn, but only send the affordable prefix. Replan on arrival.
	advanceToSight(origin) {
		const {utils,isoEngine} = this.window;
		const budget = this.getFighterStats().movementPointsCurrent - (this.rules?.saveMP || 0);
		if (budget <= 0 || this.movementBlocked || !this.canApproach) return false;
		const policy = this.movementPolicy();
		if (policy.blocked.has(origin)) return false;
		const enemies = this.challengeTargetsInOrder();
		const attacks = this.readyAttacks || [];
		if (!enemies.length || !attacks.length) return false;
		const map = isoEngine.mapRenderer.map.cells;
		const obstacles = Object.fromEntries([...policy.occupied].map(id=>[id,true]));
		delete obstacles[origin];
		const zone = utils.getReachableZone(isoEngine.actorManager.userActor,origin,
			{...policy,searchDepth:map.length || 560});
		const ordered = Object.keys(zone).map(Number).sort((a,b)=>zone[a].mp-zone[b].mp);
		const weakness=new Map(enemies.map(enemy=>[enemy,Math.max(...attacks.map(spell=>this.weakness(spell,enemy)))]));
		const priority=[...enemies].sort((a,b)=>weakness.get(b)-weakness.get(a));
		const groups=priority.length>1 && weakness.get(priority[0])>weakness.get(priority[priority.length-1])
			? [priority.filter(e=>weakness.get(e)===weakness.get(priority[0])),enemies] : [enemies];
		for (const targets of groups) for (const cell of ordered) {
			const step = zone[cell];
			if (step.mp <= budget || !step.reachable || step.ap > 0 || policy.blocked.has(cell)) continue;
			const candidate = attacks.some(spell => {
				const level = {...spell.spellLevel,...this.castRange(spell)};
				const requiresSight = spell.getProperty?.("castTestLos") ?? level.castTestLos;
				return targets.some(enemy => {
					const target = Number(enemy.data.disposition.cellId);
					const distance = utils.losDetector.getCellDistance(cell,target);
					if (distance < (level.minRange || 0) || distance > (level.range || 0)) return false;
					if (requiresSight && !this.clearLine(cell,target,map,obstacles)) return false;
					return this.getSpellSightOfViewAtCell(cell,spell).includes(target);
				});
			});
			if (!candidate) continue;
			const path = this.getPathFromReachableZone(zone,origin,cell).slice(0,budget+1);
			if (path.length < 2 || this.movedWithoutCast.has(path[path.length-1])) continue;
			if (this.move(path)) {
				this.recordDecision("Rodeando obstáculo · línea de tiro prevista en casilla " + cell);
				return true;
			}
		}
		return false;
	}

	moveCloserTo(cellId, distance) {
		if (distance <= 1 || this.movementBlocked) return false;
		const {utils,isoEngine} = this.window;
		const origin = Number(isoEngine.actorManager.userActor.cellId);
		const policy = this.movementPolicy();
		const zone = this.safeZone(origin,policy);
		let best = origin, score = distance;
		for (const cell of Object.keys(zone).map(Number)) {
			if (!zone[cell].reachable || zone[cell].ap > 0 || policy.blocked.has(cell) || this.movedWithoutCast.has(cell)) continue;
			const value = utils.losDetector.getCellDistance(cell,cellId) + 0.12 * zone[cell].mp;
			if (value < score) { best = cell; score = value; }
		}
		return best !== origin && this.move(this.getPathFromReachableZone(zone,origin,best));
	}

	moveAway() {
		if (this.movementBlocked) return false;
		const {utils, isoEngine} = this.window;
		const actor = isoEngine.actorManager.userActor;
		const origin = Number(actor.cellId);
		const enemies = this.getAliveEnemies();
		if (!enemies.length) return false;
		const policy = this.movementPolicy();
		const zone = this.safeZone(origin,policy);
		const occupied = this.occupiedCells();
		occupied.delete(origin);
		const free = id => (isoEngine.mapRenderer.map.cells[id]?.l & 7) === 3 && !occupied.has(id);
		const score = cell => {
			const distances = enemies.map(enemy => utils.losDetector.getCellDistance(cell, enemy.data.disposition.cellId));
			const exits = utils.mapPoint.getNeighbourCells(cell).filter(free).length;
			const adjacent = distances.filter(d => d <= 1).length;
			return Math.min(...distances) + 0.35 * exits - (exits <= 1 ? 1.25 : 0)
				- 2 * adjacent - 0.18 * (zone[cell]?.mp ?? 0);
		};
		let best = origin, highest = score(origin);
		for (const cell of Object.keys(zone).map(Number)) {
			if (!zone[cell].reachable || zone[cell].ap > 0 || !free(cell) || policy.blocked.has(cell) || this.movedWithoutCast.has(cell)) continue;
			const value = score(cell);
			if (value > highest) { best = cell; highest = value; }
		}
		return best !== origin && this.move(this.getPathFromReachableZone(zone, origin, best));
	}

	teleports(spell) {
		const id = Number(this.spellIds.get(spell) ?? spell.id);
		if (this.turretRole(spell) === "jump" || [7453,8113,8527,2803,5825,12445,7355].includes(id)) return true;
		const level = spell.spellLevel;
		return [level?.effects,level?.criticalEffect].some(list=>Array.isArray(list) &&
			list.some(effect=>[4,8,1100].includes(Number(effect?.effectId ?? effect?.actionId))));
	}

	// Both characters use air for Elemental. Check damage lines, not the caster's stats.
	elementalAir(spell) {
		const level = spell?.spellLevel;
		if (!level) return false;
		const key = spell.getSpellLevelId?.() ?? level.id;
		let air = false;
		for (const field of ["effects","criticalEffect"]) {
			const ids = (field==="effects" ? spell.getEffectsIds?.() : spell.getCriticalEffectsIds?.()) || [];
			const effects = level[field] || [];
			const count = Math.max(effects.length,ids.length);
			for (let i=0;i<count;i++) {
				const live = spell.effectInstances?.[key+"-"+field+"-"+i];
				const raw = effects[i] ?? ids[i];
				const id = Number(live?.effectId ?? live?.effect?.id ?? raw?.effectId ?? raw?.actionId ??
					raw);
				if (live?.isDamageEffect?.()===false) continue;
				// Stat bonuses, penalties and heals also appear in the resistance tables.
				if ([108,118,119,123,126,152,155,157].includes(id)) continue;
				if (this.airEffects.includes(id)) air = true;
				else if (this.fireEffects.includes(id) || this.waterEffects.includes(id) ||
					this.earthEffects.includes(id) || this.neutralEffects.includes(id) ||
					live?.isDamageEffect?.()===true) return false;
			}
			if (field==="effects" && !air) return false;
		}
		return air;
	}

	elementalAllowed(spell) {
		if (Number(this.spellIds.get(spell) ?? spell.id)===413 && this.captureRoute()) return true;
		const role = this.turretRole(spell);
		if ([7463,7469].includes(Number(this.spellIds.get(spell) ?? spell.id))) return true;
		if (["power","precipitation"].includes(role) || (role==="jump" && !this.isFulgor(spell))) return true;
		return this.elementalAir(spell);
	}

	heroWithoutAirAttack() {
		return this.heroTurn && this.rules?.elemental &&
			!Object.values(this.spellsUsable).some(s=>this.elementalAir(s) && this.spellReady(s));
	}

	spellReady(spell,empty=false) {
		if (spell && this.rules?.noJump && this.teleports(spell)) return false;
		if (!spell?.spellLevel || this.invalidSpells.has(spell)) return false;
		if (this.rules?.noPush && [7431,7596].includes(Number(this.spellIds.get(spell) ?? spell.id))) return false;
		if (!empty && this.rules?.elemental && !this.elementalAllowed(spell)) return false;
		const id = this.spellIds.get(spell) ?? spell.id;
		const {playerData, fightManager} = this.window.gui;
		const cost = spell.getProperty?.("apCost") ?? spell.spellLevel.apCost;
		if (!(cost <= this.getFighterStats().actionPointsCurrent - (this.rules?.saveAP || 0))) return false;
		if (fightManager.canCastThisSpell && !fightManager.canCastThisSpell(this.actorId, id)) return false;
		return this.canCastSpell(spell.spellLevel, null, id);
	}

	canCastSpell(level, actor, id = level.spellId) {
		const {fightManager, playerData} = this.window.gui;
		const me = fightManager.getAvailableFighters()[this.actorId];
		if (!me) return false;
		const live = me.spells?.[id];
		const data = live?.castingData;
		if ((this.rules?.once && data?.castThisTurn > 0) || (this.rules?.onceFight && data?.totalCast > 0)) return false;
		if (!data) return true;
		const limit = key => live.getProperty?.(key) ?? level[key] ?? 0;
		if (live.getCooldown) {
			if (live.getCooldown() > 0) return false;
		} else {
			const interval = limit("minCastInterval");
			if (interval > 0 && data.lastCastTurn > 0 && this.turn - data.lastCastTurn < interval) return false;
		}
		const perTurn = limit("maxCastPerTurn"), perFight = limit("maxCastPerFight");
		if (perTurn > 0 && data.castThisTurn >= perTurn) return false;
		if (perFight > 0 && data.totalCast >= perFight) return false;
		const target = actor?.id ?? actor?.data?.contextualId;
		if (target == null) return true;
		const perTarget = limit("maxCastPerTarget");
		return !(perTarget > 0 && data.targetsThisTurn?.[target] >= perTarget);
	}

	getActorOnCell(cellId) {
		var allies = this.getAliveAllies();
		var enemies = this.getAliveEnemies(true);
		for (var i = 0; i < allies.length; i++) {
			if (allies[i].data.disposition.cellId == cellId) {
				return allies[i];
			}
		}
		for (var i = 0; i < enemies.length; i++) {
			if (enemies[i].data.disposition.cellId == cellId) {
				return enemies[i];
			}
		}
		return cellId;
	}

	finishMyTurn() {
		this.pendingCast = null;
		if (!this.enabled || !this.ourTurn) return;
		// A pending cast and a pending end-of-turn must never both run.
		for (const handle of this.pending) clearTimeout(handle);
		this.pending.clear();
		this.schedule(() => {
			if (!this.ourTurn || !this.controlsTurn()) return;
			if (this.rules?.allAP) {
				const left = this.getFighterStats().actionPointsCurrent;
				this.recordDecision(left > 0 ? "Impetuoso · quedan " + left + " PA sin uso válido con la selección actual" : "Impetuoso · 0 PA restantes");
			}
			this.ourTurn = false;
			this.window.dofus.sendMessage("GameFightTurnFinishMessage");
		}, random.integer(this.finishTurnMin, this.finishTurnMax));
	}

	getFighterStats(fighter) {
		return this.window.gui.playerData.characters.getControlledCharacter().characteristics;
	}


	castSpell(spell, cellId, fromCellId, finisherId = null, empty = false, requirement = null, royaleHero = null, lockId = null, approach = null) {
		if (!this.enabled || !this.ourTurn || !this.controlsTurn() || this.pendingCast) return;
		const {fightManager, playerData} = this.window.gui;
		const owner = this.actorId;
		const me = fightManager.getAvailableFighters()[owner];
		const id = this.spellIds.get(spell) ?? spell.id;
		if (!me || playerData.characters.controlledCharacterId != owner) return;
		if (this.skipDeadlyBlunder(me)) return;
		const capture=this.captureRoute();
		const soulCast=capture && Number(id)===413;
		if (soulCast && (this.heroTurn || cellId!==fromCellId || this.soulActive())) return this.finishMyTurn();
		if (capture && !soulCast && this.needsCapture(spell,fromCellId,cellId)) return this.secureCapture(fromCellId);
		if (this.rules?.boss && !this.priorityBoss() && !soulCast) return this.anotherAction();
		if (!this.rules?.arenaFallback && this.teleports(spell) && this.challengeOptions().some(e=>this.interpretChallenge(e)==="noJump")) {
			this.invalidSpells.add(spell);
			this.recordDecision("Plantado en el suelo · teletransporte bloqueado");
			return this.anotherAction();
		}
		if (([7431,7596].includes(Number(id)) && !this.rules?.arenaFallback && this.stormCenterOnly()) ||
			([7463,7469].includes(Number(id)) && cellId!==fromCellId)) {
			this.invalidSpells.add(spell);
			return this.anotherAction();
		}
		if (royaleHero != null) {
			try {
				const pair = this.royalePair();
				const goals = this.challengeOptions().map(e=>this.interpretChallenge(e));
				if (!pair || pair.id != royaleHero || pair.storm !== spell || !goals.includes("survivor") ||
					goals.includes("contract") || this.royaleStart == null || (this.turn || this.turret.turn)-this.royaleStart >= 2 ||
					!this.royaleStormSafe(pair,fromCellId,cellId)) return this.finishMyTurn();
			} catch { return this.finishMyTurn(); }
		}
		const occupant = this.getActorOnCell(cellId);
		if (lockId != null) {
			const current = this.breakLockPlan(fromCellId);
			if (!current || current.lockId != lockId || current.spell !== spell || current.cellId !== cellId)
				return this.anotherAction();
		} else if (occupant?.data && occupant.data.teamId != this.teamId && this.isSummonedUnit(occupant)) {
			this.recordDecision("Ignoro la invocación · busco otro objetivo");
			this.invalidSpells.add(spell);
			return this.anotherAction();
		}
		if (me.data.disposition.cellId != fromCellId || !this.spellReady(spell,empty) ||
			!this.canCastSpell(spell.spellLevel, this.getActorOnCell(cellId), id)) {
			this.invalidSpells.add(spell);
			return this.anotherAction();
		}
		if (!this.rules?.boss && !soulCast) {
			const active = this.challengeOptions().map(entry=>this.interpretChallenge(entry));
			if (!empty && active.includes("elemental") && !this.elementalAllowed(spell)) return this.finishMyTurn();
			if (empty) {
				try {
					const occupied = this.movementPolicy().occupied;
					occupied.add(Number(fromCellId));
					if (!this.rules?.allAP || !active.includes("allAP") ||
						!this.getSpellSightOfViewAtCell(fromCellId,spell).includes(cellId) ||
						!this.emptyArea(spell,fromCellId,cellId,occupied)) return this.finishMyTurn();
				} catch { return this.finishMyTurn(); }
			}
		}
		if (requirement) {
			try {
				const current = this.requiredSpellPlan(this.challengeOptions());
				if (!current || current.spell !== spell || current.cellId !== cellId) return this.anotherAction();
			} catch { return this.anotherAction(); }
		}
		const data = me.spells?.[id]?.castingData;
		const role = this.turretRole(spell);
		// Recheck the live area after movement. A cached shot may now hit a different group.
		if (this.bossType(this.rules?.boss)===113 && !soulCast &&
			![7463,7469].includes(Number(id)) && !["power","jump","precipitation"].includes(role)) {
			try {
				if (role==="summon" || role==="evolve" || (!role && this.isSummonSpell(spell)) ||
					((role==="celestial" || role==="storm" || this.isDamageSpell(spell)) &&
					!this.pigOnly(spell,fromCellId,cellId))) {
					this.invalidSpells.add(spell);
					return this.anotherAction();
				}
			} catch {
				this.invalidSpells.add(spell);
				return this.anotherAction();
			}
		}
		const contract = !soulCast && !this.rules?.boss && this.challengeOptions().find(entry=>this.interpretChallenge(entry)==="contract");
		if (contract) {
			const marked = this.contractTarget(contract);
			if (!this.rules?.contract || !marked || (marked.id ?? marked.data.contextualId) != this.rules.only)
				return this.anotherAction();
			if (role === "summon" || role === "evolve") return this.finishMyTurn();
			if (!empty && ![7463,7469].includes(Number(id)) && !["power","precipitation","jump"].includes(role)) {
				try {
					const area = role === "celestial" || role === "storm";
					if (area || this.isDamageSpell(spell)) {
						const cells = spell.getSpellEffectZone?.(this.window.isoEngine.mapRenderer.map.cells,fromCellId,cellId);
						if (area && !cells) throw Error("Sin zona");
						if (cells) {
							const inside = unit=>Object.prototype.hasOwnProperty.call(cells,unit.data.disposition.cellId);
							if (!inside(marked) || this.getAliveEnemies(true).some(unit=>unit!==marked && inside(unit)) ||
								(!this.celestialEnemiesOnly(spell) && this.getAliveAllies().some(inside))) throw Error("Zona no exclusiva");
						}
					}
				} catch {
					this.invalidSpells.add(spell);
					return this.anotherAction();
				}
			}
		}
		if (role === "precipitation") {
			if (this.precipitationAttempted || cellId !== fromCellId) {
				this.invalidSpells.add(spell);
				return this.anotherAction();
			}
			this.precipitationAttempted = true;
		}
		this.finisherId = null;
		let focusId = null;
		if (!empty && lockId == null && (this.rules?.reserve || this.rules?.protected.size || this.rules?.royale || this.rules?.focus || this.rules?.only != null) && role !== "celestial" && role !== "storm" &&
			![7463,7469].includes(Number(id)) && !["power","jump","precipitation","evolve"].includes(role) && this.isDamageSpell(spell)) {
			const hits = this.getFormattedTargetCellData(spell,fromCellId,cellId,0,0).hits;
			focusId = hits[0]?.unit?.id ?? hits[0]?.unit?.data?.contextualId;
			if (!hits.length || !this.allowsHits(hits)) {
				this.invalidSpells.add(spell);
				return this.anotherAction();
			}
		}
		if (role === "jump") {
			if (this.rules?.boss && this.isFulgor(spell) && this.getAliveEnemies().some(unit=>
				unit!==this.rules.boss && this.crossesUnit(fromCellId,cellId,unit))) {
				this.invalidSpells.add(spell);
				return this.anotherAction();
			}
			if (this.jumpAttempted || this.movementPolicy().occupied.has(Number(cellId)) ||
				!this.getSpellSightOfViewAtCell(fromCellId,spell).includes(cellId)) {
				this.invalidSpells.add(spell);
				return this.anotherAction();
			}
			this.jumpAttempted = true;
		}
		if (role === "storm") {
			const noPush = !this.rules?.arenaFallback && this.stormCenterOnly();
			if (this.rules) this.rules.noPush = noPush;
			if ((noPush && !this.rules) || ((noPush || Number(id) === 8117) && typeof spell.getSpellEffectZone !== "function")) {
				this.invalidSpells.add(spell);
				return this.anotherAction();
			}
		}
		if (!empty && lockId == null && royaleHero == null && (role === "celestial" || (role === "storm" && spell.getSpellEffectZone))) {
			const allies = this.getAliveAllies().filter(unit=>unit !== me);
			const hits = this.areaImpact(spell,fromCellId,cellId,this.getAliveEnemies(true),allies);
			focusId = hits?.[0]?.id ?? hits?.[0]?.data?.contextualId;
			if (!hits) {
				this.invalidSpells.add(spell);
				return this.anotherAction();
			}
		}
		if (role === "evolve" || role === "summon") {
			const turret = this.ownTurret();
			if (role === "summon" && !turret && this.maySummon(spell) &&
				(this.turret.blocked.has(Number(cellId)) || this.occupiedCells().has(Number(cellId)) ||
				 !this.getSpellSightOfViewAtCell(fromCellId,spell).includes(Number(cellId)))) {
				this.turret.blocked.add(Number(cellId));
				return this.anotherAction();
			}
			const allowed = role === "evolve"
				? this.mayEvolve(spell, turret) && turret.data.disposition.cellId == cellId && cellId != fromCellId
				: this.maySummon(spell) && cellId != fromCellId && !this.occupiedCells().has(Number(cellId));
			if (!allowed) {
				this.invalidSpells.add(spell);
				return this.anotherAction();
			}
			if (role === "summon") this.turret.attempted = true;
		}
		if (requirement) this.requiredAttempts.add(requirement.name);
		else this.turret.openingDone = true;
		if (royaleHero != null) this.royaleCasts++;
		const targetLabel=occupant?.data ? (occupant.name || occupant.data._name || "#"+(occupant.id ?? occupant.data.contextualId)) : null;
		const job = this.pendingCast = {
			targetLabel,
			perception:Number(id)===7463,
			mpBefore:Number(id)===7469 ? this.getFighterStats().movementPointsCurrent : null,
			approach,
			observeMove:[7453,7431,7596].includes(Number(id)),
			royaleHero,heroLife:royaleHero != null ? this.effectiveLife(fightManager.getAvailableFighters()[royaleHero]) : null,
			focusId:this.rules?.focus ? focusId : null,
			owner, id, spell, role, soulCast, requirement, finisherId, empty,
			apBefore:empty || Number(id)===7463 || role === "precipitation" ? this.getFighterStats().actionPointsCurrent : null,
			cellId:Number(cellId), levelId:spell.getSpellLevelId?.() ?? spell.spellLevel.id,
			before:data?.totalCast ?? 0, turnBefore:data?.castThisTurn ?? 0
		};
		try {
			// The native client owns PA reservations and refunds. Never synthesize a success.
			fightManager.castSpell(id, cellId, playerData.characters.controlledCharacterId);
			this.checkCast(job, 50);
		} catch (error) {
			console.warn("[FIGHT] Error al lanzar", id, error);
			this.rejectCast(job);
		}
	}

	closestAvailableCellFrom(spell, myCellId, closestCellId) {
		var occupiedCells = this.window.isoEngine.actorManager.occupiedCells;
		var cells = this.window.isoEngine.mapRenderer.map.cells;
		var targettable = this.getSpellSightOfViewAtCell(myCellId, spell);
		var finalDistance = 99;
		var finalCellId = false;
		for (var i = 0; i < targettable.length; i++) {
			var itsCellId = targettable[i];
			var distance = this.window.utils.losDetector.getCellDistance(itsCellId, closestCellId);
			if (distance < finalDistance && distance > 0) {
				finalDistance = distance;
				finalCellId = itsCellId;
			}
		}
		return finalCellId;
	}

	/*this.isSafeWalkableCell(reachableZone, fromCellId, toCellId) {
		var path = this.getPathFromReachableZone(reachableZone, fromCellId, toCellId);
		for (var i = 1; i < path.length; i++) {
			var cellId = path[i];
			if (!reachableZone[cellId].reachable || reachableZone[cellId].ap > 0) {
				return false;
			}
		}
		return true;
	}*/

	isDamageSpell(spell) {
		var spellLevel = spell.spellLevel;
		var spellLevelId = spell.getSpellLevelId();
		for (var i = 0; i < spell.getEffectsIds().length; i++) {
			var effect = spell.effectInstances[spellLevelId + "-effects-" + i];
			if (effect.isDamageEffect()) {
				return true;
			}
		}
		return false;
	}

	isBoostSpell(spell) {
		var spellLevel = spell.spellLevel;
		var spellLevelId = spell.getSpellLevelId();
		var isDamageSpell = false;
		var isBoost = false;
		for (var i = 0; i < spell.getEffectsIds().length; i++) {
			var effect = spell.effectInstances[spellLevelId + "-effects-" + i];
			if (effect.isDamageEffect()) {
				return false;
			}
			if (effect.effect.boost === true && -1 !== this.boostEffects.indexOf(effect.effect.id)) {
				isBoost = true;
			}
		}
		return isBoost;
	}

	isSummonSpell(spell) {
		var spellLevel = spell.spellLevel;
		var spellLevelId = spell.getSpellLevelId();
		for (var i = 0; i < spell.getEffectsIds().length; i++) {
			var effect = spell.effectInstances[spellLevelId + "-effects-" + i];
			if (effect.requiresInvocationDescription()) {
				return true;
			}
		}
		return false;
	}

	isSelfTargettable(spell) {
		var spellLevel = spell.spellLevel;
		var spellLevelId = spell.getSpellLevelId();
		for (var i = 0; i < spell.getEffectsIds().length; i++) {
			var effect = spell.effectInstances[spellLevelId + "-effects-" + i];
			var targetMask = effect.targetMask.split(',');
			if (targetMask.indexOf('h') != -1 &&
				targetMask.indexOf('i') != -1 &&
				targetMask.indexOf('m') != -1 &&
				targetMask.indexOf('s') != -1) {
				return false;
			}
		}
		return true;
	}

	applyFighterResistance(damage, fighter, type) {
		var neutralResistance = fighter.data.stats.neutralElementResistPercent;
		var neutralReduction = fighter.data.stats.neutralElementReduction;
		var fireResistance = fighter.data.stats.fireElementResistPercent;
		var fireReduction = fighter.data.stats.fireElementReduction;
		var earthResistance = fighter.data.stats.earthElementResistPercent;
		var earthReduction = fighter.data.stats.earthElementReduction;
		var waterResistance = fighter.data.stats.waterElementResistPercent;
		var waterReduction = fighter.data.stats.waterElementReduction;
		var airResistance = fighter.data.stats.airElementResistPercent;
		var airReduction = fighter.data.stats.airElementReduction;
		var reduction = 0;
		var resistance = 0;
		switch (type) {
			case "water":
				reduction = waterReduction;
				resistance = waterResistance;
				break;
			case "fire":
				reduction = fireReduction;
				resistance = fireResistance;
				break;
			case "earth":
				reduction = earthReduction;
				resistance = earthResistance;
				break;
			case "air":
				reduction = airReduction;
				resistance = airResistance;
				break;
			case "neutral":
				reduction = neutralReduction;
				resistance = neutralResistance;
				break;
		}
		reduction ??= 0;
		resistance ??= 0;
		var realDamage = damage - reduction - (damage - reduction) * (resistance / 100);
		return realDamage;
	}

	weakness(spell,unit) {
		if (!spell || !unit || this.rules?.boss) return 0;
		const level=spell.getSpellLevelId?.() ?? spell.spellLevel?.id;
		const ids=spell.getEffectsIds?.() || [];
		const effects=ids.length ? ids.map((id,i)=>spell.effectInstances?.[level+"-effects-"+i] ??
			spell.spellLevel?.effects?.[i] ?? {effectId:id}) : spell.spellLevel?.effects || [];
		let total=0, adjusted=0;
		for (const effect of effects) {
			const id=Number(effect?.effectId ?? effect?.actionId);
			const type=["air","fire","earth","water","neutral"].find(t=>this[t+"Effects"].includes(id));
			if (!type || effect.isDamageEffect?.()===false) continue;
			const weight=Math.max(1,(Number(effect.diceNum)||0)+(Number(effect.diceSide)||0));
			total+=weight;
			adjusted+=weight*Math.max(0,this.applyFighterResistance(100,unit,type));
		}
		return total ? Math.max(-1,Math.min(1,adjusted/(100*total)-1)) : 0;
	}

	getSpellEffectDamage(spell, fighter, impactCellId) {
		var fighterCellId = fighter.data.disposition.cellId;
		var fighterMaxLifePoints = fighter.data.stats.maxLifePoints;
		var distance = this.window.utils.losDetector.getCellDistance(impactCellId, fighterCellId);
		var stats = this.getFighterStats();
		const intelligence = statValue(stats.intelligence);
		const fireDamageBonus = statValue(stats.fireDamageBonus);
		const chance = statValue(stats.chance);
		const waterDamageBonus = statValue(stats.waterDamageBonus);
		const agility = statValue(stats.agility);
		const airDamageBonus = statValue(stats.airDamageBonus);
		const strength = statValue(stats.strength);
		const earthDamageBonus = statValue(stats.earthDamageBonus);
		const neutralDamageBonus = statValue(stats.neutralDamageBonus);
		const allDamagesBonus = statValue(stats.allDamagesBonus);
		const damagesBonusPercent = statValue(stats.damagesBonusPercent);
		const spirit=Number(this.spellIds.get(spell) ?? spell.id)===7453;
		const caster=spirit && this.window.gui.fightManager.getAvailableFighters()[this.actorId];
		const thief=!!(caster && (caster.hasState?.(1120) || caster.states?.includes?.(1120)));
		var finalDamage = 0;
		var spellLevel = spell.spellLevel;
		var spellLevelId = spell.getSpellLevelId();
		for (var i = 0; i < spell.getEffectsIds().length; i++) {
			var damage = 0;
			var type = 0;
			var effect = spell.effectInstances[spellLevelId + "-effects-" + i];
			if (spirit && effect.effectId===93) {
				const mask=effect.targetMask || spellLevel.effects?.[i]?.targetMask || "";
				if (thief ? mask.includes("*e1120") : mask.includes("*E1120")) continue;
			}
			var tmpDamage = (effect.diceSide ? (effect.diceNum + effect.diceSide) / 2 : effect.diceNum);
			if (this.waterEffects.indexOf(effect.effectId) != -1) {
				damage += tmpDamage * (100 + chance + damagesBonusPercent) / 100 + waterDamageBonus + allDamagesBonus;
				damage = this.applyFighterResistance(damage, fighter, "water");
			} else if (this.earthEffects.indexOf(effect.effectId) != -1) {
				damage += tmpDamage * (100 + strength + damagesBonusPercent) / 100 + earthDamageBonus + allDamagesBonus;
				damage = this.applyFighterResistance(damage, fighter, "earth");
			} else if (this.airEffects.indexOf(effect.effectId) != -1) {
				damage += tmpDamage * (100 + agility + damagesBonusPercent) / 100 + airDamageBonus + allDamagesBonus;
				damage = this.applyFighterResistance(damage, fighter, "air");
			} else if (this.fireEffects.indexOf(effect.effectId) != -1) {
				damage += tmpDamage * (100 + intelligence + damagesBonusPercent) / 100 + fireDamageBonus + allDamagesBonus;
				damage = this.applyFighterResistance(damage, fighter, "fire");
			} else if (this.neutralEffects.indexOf(effect.effectId) != -1) {
				damage += tmpDamage * (100 + strength + damagesBonusPercent) / 100 + neutralDamageBonus + allDamagesBonus;
				damage = this.applyFighterResistance(damage, fighter, "neutral");
			}
			finalDamage += damage * (10 - distance) / 10;
		}
		return finalDamage;
	}

	getFormattedTargetCellData(spell, fromCellId, toCellId, addRatio, distance) {
		if (!addRatio) {
			addRatio = 0;
		}
		if (!distance) {
			distance = 0;
		}
		var nbEnemies = 0;
		var nbAllies = 0;
		var ratio = 0;
		if (spell) {
			var spellLevel = spell.spellLevel;
			var spellEffectZone = this.getSpellEffectZone(spell, fromCellId, toCellId);
			var distanceRatio = distance != 0 ? distance / 100 : 0;
			var enemies = this.getEnemiesInZone(spellEffectZone);
			nbEnemies = enemies.length;
			if (!addRatio && enemies.length) {
				const {fightManager, playerData} = this.window.gui;
				const me = fightManager.getAvailableFighters()[this.actorId];
				nbAllies = this.getAlliesInZone(spellEffectZone).filter(ally => ally !== me &&
					(ally.id ?? ally.data.contextualId) != this.actorId).length;
				if (spellEffectZone.includes(Number(fromCellId)) && this.isSelfTargettable(spell)) nbAllies++;
			}
			var spellEffectRatio = 0;
			var totalSpellEffectDamage = 0;
			var hits = [];
			for (var i = 0; i < enemies.length; i++) {
				var spellEffectDamage = this.getSpellEffectDamage(spell, enemies[i], toCellId);
				spellEffectDamage = Math.max(0, spellEffectDamage);
				hits.push({unit:enemies[i], damage:spellEffectDamage});
				totalSpellEffectDamage += spellEffectDamage;
				var r = spellEffectDamage / 100;
				var fighterLifePoints = this.effectiveLife(enemies[i]);
				if (spellEffectDamage >= fighterLifePoints) {
					r = fighterLifePoints / 100 + this.killRatio;
				}
				spellEffectRatio += r;
			}

			var k = nbAllies * this.allyRatio;
			var spellCostRatio = totalSpellEffectDamage / Math.pow(Math.max(1, spell.getProperty?.("apCost") ?? spellLevel.apCost), 3);
			ratio = nbEnemies - k + addRatio - distanceRatio + spellEffectRatio + spellCostRatio;
			ratio = ratio < 0 ? 0 : ratio;
		}
		return {
			cellId: toCellId,
			hits: hits || [],
			nbAllies: nbAllies,
			nbEnemies: nbEnemies,
			ratio: ratio
		}
	}

	getBestTargetCell(spell, fromCellId, distance, options) {
		var spellLevel = spell.spellLevel;
		var sight = this.getSpellSightOfViewAtCell(fromCellId, spell);
		// For single-cell attacks only occupied enemy cells can score.
		const effect = spell.getZoneEffect?.();
		if (effect && (!effect.zoneSize || effect.zoneShape === 80)) {
			const targets = new Set(this.getAliveEnemies().map(enemy => Number(enemy.data.disposition.cellId)));
			sight = sight.filter(cell => targets.has(cell));
		}
		var bestData = this.getFormattedTargetCellData();
		for (var i = 0; i < sight.length; i++) {
			var cellId = sight[i];
			if (this.isSummonedUnit(this.getActorOnCell(cellId)) || !this.canCastSpell(spellLevel, this.getActorOnCell(cellId), this.spellIds.get(spell) ?? spell.id)) {
				//console.debug("1 (not good)");
				continue;
			}
			var data = this.getFormattedTargetCellData(spell, fromCellId, cellId, 0, distance);
			if (options && data.nbEnemies && data.ratio > 0) options.push(data);
			if (data.ratio > bestData.ratio) {
				bestData = data;
			}
		}
		return bestData;
	}

	testSpellFromCell(spell, fromCellId, distance) {
		if (!this.invalidSpells.has(spell)) {
			try {
				if (!spell.spellLevel) throw new Error("Falta el nivel del hechizo");
				return this.evaluateSpell(spell, fromCellId, distance);
			} catch (error) {
				this.invalidSpells.add(spell);
				console.warn("[FIGHT] No se pudo evaluar el hechizo", this.spellIds.get(spell), error);
			}
		}
		return this.getFormattedTargetCellData();
	}

	evaluateSpell(spell, fromCellId, distance) {
		var me = this.window.gui.fightManager.getAvailableFighters()[this.actorId];
		var stats = this.getFighterStats();
		var spellLevel = spell.spellLevel;
		if ((spell.getProperty?.("apCost") ?? spellLevel.apCost) > stats.actionPointsCurrent) {
			return this.getFormattedTargetCellData();
		}
		if (this.isBoostSpell(spell)) {
			if (this.canCastSpell(spellLevel, me, this.spellIds.get(spell) ?? spell.id)) {
				return this.getFormattedTargetCellData(spell, fromCellId, fromCellId, this.boostRatio, distance);
			}
		}
		if (this.isSummonSpell(spell)) {
			var closest = this.getClosestFighterOfCell(fromCellId, this.getAliveEnemies());
			if (closest) {
				var cellSummon = this.closestAvailableCellFrom(spell, fromCellId, closest.data.disposition.cellId);
				if (Number.isInteger(cellSummon)) {
					if (this.canCastSpell(spellLevel, null, this.spellIds.get(spell) ?? spell.id)) {
						return this.getFormattedTargetCellData(spell, fromCellId, cellSummon, this.summonRatio, distance);
					}
				}
			}
		}
		if (this.isDamageSpell(spell)) {
			return this.getBestTargetCell(spell, fromCellId, distance);
		}
		return this.getFormattedTargetCellData();
	}



	resetTurret() {
		this.turrets = new Map();
	}

	get turret() {
		const id = String(this.actorId);
		if (!this.turrets.has(id)) this.turrets.set(id, {turn:0, openingDone:false, attempted:false, blocked:new Set(), used:false, evolved:0, wait:0, id:null});
		return this.turrets.get(id);
	}

	simpleName(value) {
		return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
			.replace(/\s*\(\d+\)$/, "").trim().toLowerCase();
	}

	turretRole(spell) {
		let label = spell.spell?.nameId;
		if (typeof label !== "string" || !label.trim() || /^\d+$/.test(label)) {
			try { label = spell.getName?.() || spell.name; } catch { label = spell.name; }
		}
		const name = this.simpleName(label);
		switch (name) {
			case "arponera": case "harponneuse": case "harpooner": return "summon";
			case "evolucion": case "evolution": return "evolve";
			case "potencia": case "puissance": case "power": return "power";
			case "precipitacion": case "precipitation": return "precipitation";
			case "fulgor": return this.inMinoRoom() || this.priorityBoss() ? "jump" : null;
			case "salto": case "bond": case "jump": return "jump";
			case "tormenta": case "tempete": case "storm": return "storm";
			case "espada celeste": case "celestial sword": case "epee celeste": return "celestial";
			case "emboscada": case "embuscade": case "ambush": return "ambush";
			default: return null;
		}
	}

	ownTurret() {
		const {playerData, fightManager} = this.window.gui;
		for (const [key, unit] of Object.entries(fightManager.getAvailableFighters())) {
			const data = unit?.data;
			if (key == this.actorId || data?.stats?.summoner != this.actorId || !data.alive ||
				data.stats.lifePoints <= 0 || data.disposition?.cellId == null) continue;
			const name = this.simpleName(unit.name || data.name || unit.getFullName?.());
			if (this.turret.id !== null && this.turret.id !== key) continue;
			if (this.turret.id === null && !["arponera","harponneuse","harpooner"].includes(name)) continue;
			this.turret.id = key;
			this.turret.used = true;
			this.turret.wait = 0;
			return unit;
		}
		return null;
	}

	occupiedCells() {
		return new Set(Object.values(this.window.gui.fightManager.getAvailableFighters())
			.filter(unit => unit?.data?.alive).map(unit => Number(unit.data.disposition.cellId)));
	}

	turretCasts(spell) {
		const {playerData, fightManager} = this.window.gui;
		const id = this.spellIds.get(spell) ?? spell.id;
		return fightManager.getAvailableFighters()[this.actorId]?.spells?.[id]?.castingData;
	}

	maySummon(spell) {
		const history = this.turretCasts(spell);
		if (history?.totalCast > 0 || history?.hasBeenCasted) this.turret.used = true;
		return this.turret.turn >= 1 && !this.turret.used && !this.turret.attempted &&
			this.turret.blocked.size < 2;
	}

	mayEvolve(spell, turret) {
		const {turn,evolved} = this.turret;
		return !!turret && (turn === 1 || turn === 2) && evolved !== turn &&
			!(this.turretCasts(spell)?.castThisTurn > 0);
	}

	turretPlan(roles, cells, origin, zone = {}, policy = this.movementPolicy()) {
		const {utils,isoEngine} = this.window;
		const steps = cell => zone[cell]?.mp ?? utils.losDetector.getCellDistance(origin,cell);
		cells = [...cells].sort((a,b)=> steps(a)-steps(b));
		const {summon, evolve} = roles;
		const turret = this.ownTurret();
		if (summon && this.maySummon(summon) && this.spellReady(summon)) {
			const occupied = this.occupiedCells();
			const enemies = this.getAliveEnemies();
			if (!enemies.length) return null;
			const distance = (a,b) => this.window.utils.losDetector.getCellDistance(a,b);
			const costs = spell => spell.getProperty?.("apCost") ?? spell.spellLevel.apCost;
			const combo = this.turret.turn <= 2 && evolve && this.spellReady(evolve) &&
				costs(summon) + costs(evolve) <= this.getFighterStats().actionPointsCurrent;
			const map = isoEngine.mapRenderer.map.cells;
			const blockers = Object.fromEntries([...policy.occupied].map(id=>[id,true]));
			delete blockers[origin];
			const goals = enemies.map(enemy=>Number(enemy.data.disposition.cellId));
			let best = null;
			for (const from of cells) {
				const mp = steps(from);
				if (from !== origin && policy.blocked.has(from)) continue;
				// Cells are sorted by actual path cost. An adjacent cast cannot be improved.
				if (best?.hasSight && best.near === 1 && mp > best.mp) break;
				const reach = combo ? new Set(this.getSpellSightOfViewAtCell(from,evolve)) : null;
				const visible = goals.filter(dest=>this.clearLine(from,dest,map,blockers));
				const projected = {...blockers,[from]:true};
				for (const cell of this.getSpellSightOfViewAtCell(from,summon)) {
					if (cell === from || occupied.has(cell) || this.turret.blocked.has(Number(cell))) continue;
					const near = Math.min(...goals.map(dest=>distance(cell,dest)));
					if (near < 1 || near >= 999) continue;
					const exposed = goals.filter(dest=>this.clearLine(cell,dest,map,projected));
					const hasSight = exposed.length > 0;
					const targetDistance = hasSight ? Math.min(...exposed.map(dest=>distance(cell,dest))) : near;
					if (best && (best.hasSight && !hasSight || (hasSight === best.hasSight &&
						(targetDistance > best.near || (targetDistance === best.near && mp > best.mp))))) continue;
					const coverage = exposed.reduce((sum,dest)=>sum+1/Math.max(1,distance(cell,dest)),0);
					projected[cell] = true;
					const obstructed = visible.filter(dest=>!this.clearLine(from,dest,map,projected)).length;
					delete projected[cell];
					// First minimize turret-to-enemy distance, then PM. Break ties tactically.
					const canEvolve = !reach || reach.has(cell);
					const quality = 3*coverage - 4*obstructed;
					if (!best || (hasSight && !best.hasSight) || targetDistance < best.near || mp < best.mp ||
						(canEvolve && !best.canEvolve) || (canEvolve === best.canEvolve && quality > best.quality)) {
						best = {spell:summon, cellId:cell, fromCellId:from, near:targetDistance, hasSight, mp, canEvolve, quality};
					}
				}
			}
			if (best) {
				const opening = best.mp ? "Mover " + best.mp + " PM → Arponera" : "Arponera sin mover";
				this.recordDecision(opening + " · casilla " + best.cellId + " · a " + best.near +
					(best.near === 1 ? " casilla del enemigo" : " casillas del enemigo"));
				return best;
			}
		}
		if (evolve && this.mayEvolve(evolve,turret) && this.spellReady(evolve) &&
			this.canCastSpell(evolve.spellLevel,turret,this.spellIds.get(evolve) ?? evolve.id)) {
			const cell = Number(turret.data.disposition.cellId);
			for (const from of cells) {
				if (from !== cell && this.getSpellSightOfViewAtCell(from,evolve).includes(cell)) {
					this.recordDecision("Evolución · " + steps(from) + " PM para alcanzar la Arponera");
					return {spell:evolve, cellId:cell, fromCellId:from};
				}
			}
		}
		return null;
	}

	// Forecast from one firing position. Only the first action is executed.
	comboOptions(spell, from, me, ambush, previewTargets = null) {
		const id = this.spellIds.get(spell) ?? spell.id;
		const live = me.spells?.[id];
		const counters = live?.castingData || {};
		const prop = key => Number(live?.getProperty?.(key) ?? spell.getProperty?.(key) ?? spell.spellLevel[key] ?? 0);
		const cost = prop("apCost");
		if (!Number.isFinite(cost) || cost < 0) return [];
		const remaining = (limit, used) => limit > 0 ? limit - (used || 0) : Infinity;
		const max = Math.min(remaining(prop("maxCastPerTurn"),counters.castThisTurn),
			remaining(prop("maxCastPerFight"),counters.totalCast),
			(live?.getModifiedInterval?.() ?? prop("minCastInterval")) > 0 || cost === 0 ? 1 : Infinity);
		if (max <= 0) return [];
		const targets = previewTargets ?? [];
		if (!previewTargets) this.getBestTargetCell(spell,from,0,targets);
		const choices = [];
		for (const target of targets) {
			const actor = this.getActorOnCell(target.cellId);
			const key = actor?.id ?? actor?.data?.contextualId;
			const perTarget = key == null ? Infinity : remaining(prop("maxCastPerTarget"),counters.targetsThisTurn?.[key]);
			if (perTarget <= 0) continue;
			const action = {...target, spell, fromCellId:from, cost, max, perTarget, ambush:spell === ambush,
				direct:target.hits.find(hit=>hit.unit===actor)?.unit};
			action.cat=this.catAttack(action,me);
			if (action.cat?.collateral && (this.rules?.contract || this.rules?.protected?.size || this.rules?.only!=null || this.captureRoute())) continue;
			action.weakness = new Map(action.hits.map(({unit})=>[unit,this.weakness(spell,unit)]));
			action.threat = new Map(action.hits.map(({unit})=>{
				const distance = this.window.utils.losDetector.getCellDistance(from,unit.data.disposition.cellId);
				const reach = Math.max(0,Number(unit.data.stats.movementPoints) || 0);
				const pressure = distance <= 1 ? 2 : distance <= reach+1 ? 1 : 0;
				return [unit,pressure * (0.2+0.15*this.caution())];
			}));
			action.initial = this.comboGain(action,null);
			if (action.initial > 0) choices.push(action);
		}
		return choices.sort((a,b)=>b.initial-a.initial).slice(0,3);
	}

	comboGain(action,hp) {
		if (!this.allowsHits(action.hits,hp)) return 0;
		if (action.direct && hp?.get(action.direct) === 0) return 0;
		let gain = 0, alive = false;
		for (const {unit,damage} of action.hits) {
			const life = hp?.get(unit) ?? this.effectiveLife(unit);
			if (life <= 0) continue;
			alive = true;
			const threat = action.threat?.get(unit) || 0;
			const weakness=action.weakness?.get(unit) || 0;
			gain += Math.min(life,damage)/100 * (1+0.5*weakness) + (damage >= life ? this.killRatio + threat : 0);
			// Keep effects without a known damage estimate usable.
			if (!damage) gain += 0.01;
		}
		return alive ? gain - action.nbAllies * this.allyRatio : 0;
	}

	// A confirmed cast always triggers a fresh search with actual AP and cooldowns.
	preferCombo(candidate, current) {
		if (!current) return true;
		if (this.rules?.allAP && candidate.ap !== current.ap) {
			if (candidate.ap === 0 || current.ap === 0) return candidate.ap === 0;
		}
		return candidate.score > current.score;
	}

	bestCombo(options, ap, steps, beforeMove = [], risk = 0, buffs = null) {
		// Bound work even with many targets and free spells.
		const movementCost = 0.12*steps + risk;
		const choices = beforeMove.length ? [...beforeMove,...options] : options;
		const local = new Set(beforeMove);
		const wallTargets=new Set(choices.filter(a=>a.cat?.wall).map(a=>a.direct));
		let frontier = [{ap, hp:new Map(), actions:[], score:0, moved:false}];
		let best = null;
		for (let depth=0; depth<5 && frontier.length; depth++) {
			const next = [];
			for (const state of frontier) {
				const valid = [];
				for (const action of (state.moved ? options : choices)) {
					if (action.cost > state.ap || (this.rules?.allAP && action.nbAllies > 0)) continue;
					let casts=0, onTarget=0;
					for (const prev of state.actions) {
						if (prev.spell !== action.spell) continue;
						casts++;
						if (prev.cellId === action.cellId) onTarget++;
					}
					if (casts && (this.rules?.once || this.rules?.onceFight)) continue;
					if (casts >= action.max || onTarget >= action.perTarget) continue;
					const gain = this.catGain(action,state,this.comboGain(action,state.hp));
					if (gain > 0) valid.push({action,gain});
				}
				const preferAmbush = valid.some(item=>item.action.ambush);
				for (const {action,gain} of valid) {
					if (preferAmbush && !action.ambush) continue;
					const hp = new Map(state.hp);
					for (const {unit,damage} of action.hits) {
						const life = hp.get(unit) ?? this.effectiveLife(unit);
						hp.set(unit,Math.max(0,life-damage));
					}
					const moving = !state.moved && !local.has(action);
					const plan = {ap:state.ap-action.cost, hp, actions:[...state.actions,action],
						moved:state.moved || moving, score:state.score+gain-(moving ? movementCost : 0)};
					// Keep the search state attack-only. A self buff can fill the remainder before moving.
					const fill = buffs?.get(plan.ap);
					const candidate = fill ? {...plan,ap:0,actions:[...fill,...plan.actions]} : plan;
					if (this.preferCombo(candidate,best)) best = candidate;
					next.push(plan);
				}
			}
			next.sort((a,b)=>b.score-a.score);
			frontier = next.slice(0,12);
			// Preserve setup casts that only pay off when a later push hits a wall.
			if (wallTargets.size && depth<2 && next.length>12) {
				for (const unit of wallTargets) {
					const setup=next.find(p=>p.actions.every(a=>a.cat?.id===7461 && a.direct===unit));
					if (setup && !frontier.includes(setup)) frontier.push(setup);
				}
			}
			if (this.rules?.allAP) {
				// Retain lower-damage costs that can complete an exact combination.
				const seen = new Set(frontier.map(state=>state.ap));
				for (const state of next) {
					if (seen.has(state.ap)) continue;
					seen.add(state.ap);
					frontier.push(state);
					if (frontier.length >= 24) break;
				}
			}
		}
		return best;
	}

	// Use the client's red preview, including empty centers and projected caster positions.
	celestialEnemiesOnly(spell) {
		if (this.turretRole(spell) !== "celestial") return false;
		const level = spell.spellLevel;
		const effects = [...(level?.effects || []),...(level?.criticalEffect || [])].filter(e=>e?.targetMask);
		return effects.length ? effects.every(e=>e.targetMask==="A") :
			Number(this.spellIds.get(spell) ?? spell.id ?? level?.spellId) === 8093;
	}

	pigOnly(spell,from,center) {
		const boss=this.priorityBoss();
		if (!boss || this.bossType(boss)!==113) return false;
		const cells=typeof spell.getSpellEffectZone==="function"
			? Object.keys(spell.getSpellEffectZone(this.window.isoEngine.mapRenderer.map.cells,from,center) || {}).map(Number)
			: this.getSpellEffectZone(spell,from,center);
		const hits=this.getAliveEnemies(true).filter(unit=>cells.includes(Number(unit.data.disposition.cellId)));
		return hits.length===1 && hits[0]===boss;
	}

	areaImpact(spell, from, center, enemies, allies) {
		const map = this.window.isoEngine.mapRenderer.map.cells;
		const preview = spell.getSpellEffectZone(map,from,center);
		if (!preview) return null;
		const inside = cell => Object.prototype.hasOwnProperty.call(preview,cell);
		const enemyOnly = this.celestialEnemiesOnly(spell);
		if (!enemyOnly && (inside(from) || allies.some(unit=>inside(unit.data.disposition.cellId)))) return null;
		if (this.turretRole(spell) === "storm") {
			const indexed = this.window.isoEngine.actorManager.getIndexedVisibleActors?.() ?? {};
			const ids = new Set(allies.map(unit=>String(unit.id ?? unit.data.contextualId)));
			if (Object.entries(indexed).some(([cell,actor])=>actor && inside(cell) &&
				ids.has(String(actor.id ?? actor.data?.contextualId)))) return null;
		}
		const affected = enemies.filter(unit=>inside(unit.data.disposition.cellId));
		const hits = affected.filter(unit=>!this.isSummonedUnit(unit));
		// A summoned tofu in the area must not shield the Minotauroro. Other monsters remain protected.
		if (this.bossType(this.rules?.boss)!==121 && (this.rules?.contract || this.rules?.focus || this.rules?.only != null) && affected.length !== hits.length) return null;
		if (this.rules?.noPush && this.turretRole(spell) === "storm" &&
			affected.some(unit=>Number(unit.data.disposition.cellId) !== Number(center))) return null;
		if ((this.rules?.reserve || this.rules?.protected.size || this.rules?.royale || this.rules?.focus || this.rules?.only != null) &&
			!this.allowsHits(hits.map(unit=>({unit,damage:this.getSpellEffectDamage(spell,unit,center)})))) return null;
		return hits.length ? hits : null;
	}

	areaAttackPlan(spell, cells, zone, policy, positions = null) {
		const id = this.spellIds.get(spell) ?? spell.id;
		const enemies = this.getAliveEnemies(true);
		const me = this.window.gui.fightManager.getAvailableFighters()[this.actorId];
		const allies = this.getAliveAllies().filter(unit=>unit !== me);
		let best = null;
		for (const from of cells) {
			const mp = zone[from]?.mp ?? 0;
			if (mp && policy.blocked.has(from)) continue;
			const targets = [];
			for (const center of this.getSpellSightOfViewAtCell(from,spell)) {
				if (enemies.some(unit=>unit.data.disposition.cellId == center && this.isSummonedUnit(unit))) continue;
				const hits = this.areaImpact(spell,from,center,enemies,allies);
				if (!hits || (!positions && hits.length < (best?.count ?? 0))) continue;
				if (!this.canCastSpell(spell.spellLevel,this.getActorOnCell(center),id)) continue;
				if (positions) {
					const impacts = hits.map(unit=>({unit,damage:Math.max(0,this.getSpellEffectDamage(spell,unit,center) || 0)}));
					targets.push({cellId:center,hits:impacts,nbAllies:0,nbEnemies:hits.length,ratio:hits.length});
					continue;
				}
				let damage = 0, kills = 0, score = 0;
				for (const unit of hits) {
					const life = this.effectiveLife(unit);
					const estimate = this.getSpellEffectDamage(spell,unit,center);
					if (!Number.isFinite(estimate)) continue;
					const dealt=Math.min(life,Math.max(0,estimate));
					damage += dealt;
					score += dealt*(1+0.5*this.weakness(spell,unit));
					if (estimate >= life) kills++;
				}
				if (!best || hits.length > best.count || kills > best.kills ||
					(kills === best.kills && (score > best.score || (score === best.score && mp < best.mp)))) {
					best = {spell,fromCellId:from,cellId:center,count:hits.length,kills,damage,score,mp};
				}
			}
			if (targets.length) {
				const options = this.comboOptions(spell,from,me,null,targets);
				if (options.length) positions.set(from,[...(positions.get(from) || []),...options]);
			}
		}
		return best;
	}

	jumpPlan(spell, cells, origin, zone, policy) {
		if (this.jumpAttempted || !this.readyAttacks.length || !this.spellReady(spell)) return null;
		const {utils,isoEngine} = this.window;
		const targets = this.challengeTargetsInOrder().map(unit=>Number(unit.data.disposition.cellId));
		if (!targets.length) return null;
		const distance = (cell,target)=>utils.losDetector.getCellDistance(cell,target);
		const nearest = cell=>Math.min(...targets.map(target=>distance(cell,target)));
		const initial = nearest(origin);
		if (initial <= 1) return null;
		const map = isoEngine.mapRenderer.map.cells;
		const obstacles = Object.fromEntries([...policy.occupied].map(cell=>[cell,true]));
		delete obstacles[origin];
		const landings = new Map();
		// Origins arrive in increasing PM cost. Keep only the cheapest way to each landing.
		for (const from of cells) {
			if (from !== origin && policy.blocked.has(from)) continue;
			for (const cell of this.getSpellSightOfViewAtCell(from,spell)) {
				if (cell === from || policy.occupied.has(cell) || landings.has(cell) ||
					(map[cell]?.l & 7) !== 3) continue;
				const near = nearest(cell);
				if (near >= initial || near >= nearest(from)) continue;
				const visible = targets.some(target=>distance(cell,target)===near &&
					this.clearLine(cell,target,map,obstacles));
				const adjacent = targets.filter(target=>distance(cell,target)===1).length;
				landings.set(cell,{spell,cellId:cell,fromCellId:from,near,visible,adjacent,mp:zone[from]?.mp ?? 0});
			}
		}
		const candidates = [...landings.values()].sort((a,b)=>
			Number(b.visible)-Number(a.visible) || a.near-b.near || a.adjacent-b.adjacent || a.mp-b.mp);
		const best = candidates[0];
		if (!best) return null;
		this.recordDecision("Salto · casilla " + best.cellId + " · a " + best.near +
			(best.near === 1 ? " casilla del enemigo" : " casillas del enemigo"));
		return best;
	}

	precipitationGain(spell) {
		const effects = spell.getEffectInstances?.()?.effects ?? spell.spellLevel.effects ?? [];
		let gain = 0;
		for (const effect of effects) {
			if (!effect || effect.isPreview || Number(effect.delay) > 0 ||
				![111,120].includes(Number(effect.effectId ?? effect.actionId ?? effect.effect?.id))) continue;
			const rolls = [effect.diceNum,effect.diceSide].map(Number).filter(n=>Number.isFinite(n) && n>0);
			const amount = rolls.length ? Math.min(...rolls) : Number(effect.value);
			if (Number.isFinite(amount)) gain = Math.max(gain,amount);
		}
		return gain;
	}

	finishingHit(spell,cells,me,policy) {
		for (const cell of cells) {
			if (cell != me.data.disposition.cellId && policy.blocked.has(cell)) continue;
			const hit = this.comboOptions(spell,cell,me,null).find(action=>!action.nbAllies &&
				action.hits.some(({unit,damage})=>damage >= this.effectiveLife(unit)));
			if (hit) return hit;
		}
		return null;
	}

	precipitationPlan(roles,normal,me,cells,zone,policy,ap) {
		const spell = roles.precipitation, origin = cells[0];
		const idOf = s => this.spellIds.get(s) ?? s.id;
		const prop = (s,key) => s.getProperty?.(key) ?? s.spellLevel[key];
		if (!this.spellReady(spell) || !this.canCastSpell(spell.spellLevel,me,idOf(spell)) ||
			(prop(spell,"minRange") > 0) || (spell.isInSpellRange && !spell.isInSpellRange(origin,origin))) return null;
		const budget = ap - prop(spell,"apCost") + this.precipitationGain(spell);
		if (!(budget > ap)) return null;
		// Only forecast affordability. The native client validates the actual cast after credit.
		const states = me.states ?? [];
		const book = this.window.gui.playerData.characters.getControlledCharacter().spellData;
		for (const attack of [roles.celestial,...normal]) {
			if (!attack?.spellLevel || (this.rules?.noJump && this.teleports(attack)) || this.invalidSpells.has(attack) || attack.isLoaded === false || (this.heroTurn && prop(attack,"canHeroUse") === false)) continue;
			const cost = prop(attack,"apCost"), id = idOf(attack);
			if (!(cost > ap && cost <= budget) || !this.canCastSpell(attack.spellLevel,null,id) ||
				(book?.getSpellStatus && book.getSpellStatus(id) !== 2) ||
				prop(attack,"statesForbidden")?.some(state=>states.includes(state)) ||
				prop(attack,"statesRequired")?.some(state=>!states.includes(state))) continue;
			const sky = attack === roles.celestial;
			let next;
			if (sky) next = this.areaAttackPlan(attack,cells,zone,policy);
			else if (attack === roles.storm && typeof attack.getSpellEffectZone === "function") {
				const options = new Map();
				this.areaAttackPlan(attack,cells,zone,policy,options);
				next = [...options.values()].flat().find(action=>action.hits.some(({unit,damage})=>damage>=this.effectiveLife(unit)));
			} else if (this.isDamageSpell(attack)) next = this.finishingHit(attack,cells,me,policy);
			if (!next) continue;
			this.recordDecision("Precipitación → " + this.spellLabel(attack) + " · " + budget + " PA previstos");
			// Move first so an interrupted path never wastes the boost.
			return {spell,fromCellId:next.fromCellId,cellId:next.fromCellId,finisherId:sky ? null : id};
		}
		return null;
	}

	catalogEntry(entry) {
		const row = challengeCatalog[entry.challengeId];
		return row && (!entry.name || this.simpleName(row.name) === this.simpleName(entry.name)) ? row : null;
	}

	interpretChallenge(entry) {
		if (Number(entry.challengeId) === 35 || this.simpleName(entry.name) === "asesino a sueldo") return "contract";
		const row = this.catalogEntry(entry);
		if (row) return row.rule;
		const name = this.simpleName(entry.name);
		if (name === "elegido voluntario" || (!name && Number(entry.challengeId) === 3)) return "contract";
		const text = this.simpleName(entry.rawDescription || entry.description)
			.replace(/<[^>]*>/g," ").replace(/&nbsp;|[^a-z0-9]+/g," ").trim()
			.replace(/puntos? de movimiento/g,"pm");
		// Interpret the objective independently of the localized title and numerical ID.
		if (name === "plantado en el suelo" || text.includes("no intentar teletransportar ni intercambiar")) return "noJump";
		if (name === "elemental" || text.includes("mismo elemento de ataque")) return "elemental";
		if (name === "impetuoso" || /^(utiliza|usar|gasta|gastar) todos (tus|los) (puntos de accion|pa) /.test(text)) return "allAP";
		if (name === "estatico" || /no (?:intentar )?(?:nunca )?atraer ni empujar/.test(text)) return "noPush";
		const movement = /(?:usar|utilizar|gastar|consumir)\w* /.test(text);
		if (/no (?:debe |puede )?(?:usar|gastar|utilizar) (?:ningun |ni un solo )?pm|no desplazarse/.test(text)) return "stationary";
		if (movement && !/\bno\b/.test(text) && /(?:cada|por|su|el) turno/.test(text)) {
			if (/todos (?:los |sus )?pm/.test(text)) return "allMP";
			if (/(?:un solo|solo un|solamente un|exactamente un|1) pm\b/.test(text)) return "oneMP";
		}
		if (/(?:solo|solamente|unico|un solo|unicamente)/.test(text) && /aliado/.test(text) &&
			/(?:con vida|vivo|sobreviv)/.test(text) && /final|terminar|acabar/.test(text)) return "survivor";
		if (/(?:personaje|aliado|jugador) (?:de|con el) (?:menor|mas bajo) nivel|(?:personaje|aliado|jugador).*nivel mas bajo/.test(text) &&
			/(?:acabar|matar|eliminar|derrotar|rematar)/.test(text)) return "lowest";
		if (/nivel/.test(text) && /adversario|enemigo|monstruo|orden/.test(text)) {
			if (/descendente|decreciente|de mayor a menor/.test(text)) return "highFirst";
			if (/ascendente|\bcreciente|de menor a mayor/.test(text)) return "lowFirst";
		}
		if (/mismo hechizo|cada hechizo|hechizo diferente|repetir.*hechizo/.test(text) &&
			/\bno\b|una (?:sola )?vez|como maximo una|sin repetir/.test(text)) {
			if (/turno/.test(text)) return "once";
			if (/combate|pelea/.test(text)) return "onceFight";
		}
		if (/morir (el )?primero|en primer lugar|antes que (todos )?los demas/.test(text)) return "first";
		if (/morir (el )?ultimo|en ultimo lugar|despues de (todos )?los demas/.test(text)) return "last";
		return new Map([["nomada","allMP"],["versatil","once"],["ordenado","highFirst"],
			["los pequenos antes","lowest"],["battle royale","survivor"]]).get(name);
	}

	// Read the live indicator after rerolls and results. Only recognized rules affect play.
	chosenDefeated(entry) {
		if (Number(entry.challengeId) !== 3 && this.simpleName(entry.name) !== "elegido voluntario") return false;
		const key = String(entry.challengeId);
		if (this.completedFirst.has(key)) return true;
		const target = this.markId(entry);
		if (target == null) return false;
		const fighter = this.window.gui.fightManager.getAvailableFighters()[target];
		if (this.deadTargets.has(String(target)) || (fighter?.data?.teamId != null &&
			fighter.data.teamId != this.teamId && fighter.data.alive === false)) {
			this.completedFirst.add(key);
			return true;
		}
		return false;
	}

	challengeOptions() {
		const arena = this.inPigArena();
		if (!arena && (this.inBossRoom() || this.priorityBoss())) return [];
		const reward = entry=>(Number(entry.xpBonus)||0)+(Number(entry.dropBonus)||0);
		const entries = new Map(Object.entries(this.window.gui.challengeIndicator?.challengesData ?? {})
			.map(([key,entry])=>[String(entry?.challengeId ?? key),entry]));
		for (const [id,entry] of this.orderEvents) {
			if (!entry) entries.delete(id);
			else if (!entries.has(id)) entries.set(id,entry);
		}
		return [...entries.values()]
			.filter(entry=>entry && entry.success == null && this.interpretChallenge(entry) && !this.chosenDefeated(entry))
			.sort((a,b)=>{
				const loot = (Number(b.dropBonus)||0)-(Number(a.dropBonus)||0);
				return arena && loot ? loot : reward(b)-reward(a);
			});
	}

	compatibleChallenges(entries) {
		const goals = new Set(entries.map(entry=>this.interpretChallenge(entry)));
		const together = (a,b)=>goals.has(a) && goals.has(b);
		if (together("allAP","saveAP")) return false;
		if (together("nearAlly","farAlly") || together("nearEnemy","farEnemy") ||
			together("stationary","oneMP") || together("allMP","saveMP")) return false;
		if (goals.has("allMP") && (goals.has("oneMP") || goals.has("stationary"))) {
			const total = this.requestedMP + Number(this.getFighterStats().movementPointsCurrent);
			if (total !== (goals.has("oneMP") ? 1 : 0)) return false;
		}
		return true;
	}

	stormCenterOnly() {
		if (this.inPigArena()) return this.challengeOptions().some(entry=>this.interpretChallenge(entry)==="noPush");
		if (this.inBossRoom() || this.priorityBoss()) return false;
		return Object.values(this.window.gui.challengeIndicator?.challengesData ?? {})
			.some(entry=>entry && entry.success == null && this.interpretChallenge(entry) === "noPush");
	}

	markId(entry) {
		return this.challengeTargets.get(String(entry.challengeId)) ??
			entry.targetId ?? entry.targetFighter?.id ?? entry.targetFighter?.data?.contextualId;
	}

	contractTarget(entry) {
		const id = this.markId(entry);
		if (id == null || this.deadTargets.has(String(id))) return null;
		return this.getAliveEnemies().find(unit=>(unit.id ?? unit.data.contextualId) == id) ?? null;
	}

	refreshChallenges(entries = this.challengeOptions()) {
		// A second challenge or a fallback plan must never substitute a different target.
		const contract = entries.find(entry=>this.interpretChallenge(entry)==="contract");
		if (contract) entries = [contract,...entries.filter(entry=>entry !== contract &&
			!["marked","focus"].includes(this.interpretChallenge(entry)))];
		const active = [];
		for (const entry of entries) {
			if (this.compatibleChallenges([...active,entry])) active.push(entry);
		}
		const rules = {protected:new Set(),reserve:false,once:false,onceFight:false};
		// Preserve the area restriction when comparing fallback plans without other challenges.
		rules.noPush = this.stormCenterOnly();
		// Dropping a tactical preference must not make a forbidden teleport legal.
		rules.noJump = this.challengeOptions().some(entry=>this.interpretChallenge(entry)==="noJump");
		rules.elemental = this.challengeOptions().some(entry=>this.interpretChallenge(entry)==="elemental");
		this.rules = rules;
		const labels = [];
		const idOf = unit=>unit?.id ?? unit?.data?.contextualId;
		for (const entry of active) {
			const row = this.catalogEntry(entry);
			const goal = this.interpretChallenge(entry);
			if (!goal) continue;
			const target = this.challengeTargets.get(String(entry.challengeId)) ?? idOf(entry.targetFighter);
			let status = "pendiente de objetivo";
			if (goal === "requiredSpell") {
				status = "lanzar " + row.required.name;
			} else if (goal === "contract") {
				const marked = this.contractTarget(entry);
				rules.contract = true;
				rules.contractName = entry.name || row?.name || "Objetivo marcado";
				rules.only = marked ? idOf(marked) : null;
				status = marked ? "solo " + (marked.name || "enemigo") + " #" + rules.only + " · casilla " + marked.data.disposition.cellId :
					"esperando la siguiente marca";
			} else if (goal === "elemental") {
				rules.elemental = true;
				status = "solo ataques de aire";
			} else if (goal === "allAP") {
				rules.allAP = true;
				status = "gastar todos los PA";
			} else if (goal === "noPush") {
				status = "Tormenta solo al centro";
			} else if (goal === "saveAP") {
				rules.saveAP = 1;
				status = "guardar 1 PA";
			} else if (goal === "saveMP") {
				rules.saveMP = 1;
				status = "guardar 1 PM";
			} else if (goal === "dodge") {
				status = "evitar placaje";
			} else if (goal === "noJump") {
				rules.noJump = true;
				status = "evitar Salto";
			} else if (["nearEnemy","nearAlly","farAlly","farEnemy"].includes(goal)) {
				(rules.endPositions ??= []).push(goal);
				status = row.strategy;
			} else if (goal === "focus" || goal === "marked") {
				const wanted = goal === "focus" ? this.focusId : target;
				const chosen = this.getAliveEnemies().find(unit=>idOf(unit) == wanted);
				if (goal === "focus") {
					rules.focus = true;
					if (!chosen) this.focusId = null;
					status = "un enemigo a la vez";
				}
				if (chosen) {
					rules.only = idOf(chosen);
					status = "atacar solo a " + (chosen.name || rules.only);
				}
			} else if (goal === "survivor") {
				const allies = this.getAliveAllies().filter(unit=>!unit.data.stats.summoned);
				const enemies = this.getAliveEnemies().filter(unit=>!unit.data.stats.summoned);
				const round = this.turn || this.turret.turn;
				const waiting = this.royaleWait;
				const pair = this.royalePair();
				if (pair && this.royaleStart == null && !this.testingRules) this.royaleStart = round;
				if (allies.length <= 1) status = "un aliado vivo";
				else if (!pair && this.caution() >= 2) status = "priorizo sobrevivir";
				else if (pair && round - this.royaleStart < 2) {
					rules.royale = {enemies,round};
					rules.royaleHero = pair.id;
					status = "reservar último enemigo · Tormenta al Feca equipado";
				} else if (pair) status = "límite de dos rondas alcanzado";
				else if (waiting && (round !== waiting.round || Date.now() >= waiting.until)) {
					status = "espera agotada, continúo";
				} else if (enemies.length) {
					rules.royale = {enemies,round};
					status = "evitar el último golpe · máximo una ronda";
				}
			} else if (goal === "oneMP" || goal === "stationary") {
				rules.maxMP = Math.min(rules.maxMP ?? Infinity,goal === "oneMP" ? 1 : 0);
				rules.nomad = rules.maxMP === 1;
				status = rules.maxMP ? "usar 1 PM" : "sin caminar";
			} else if (goal === "allMP") {
				rules.allMP = true;
			rules.nomad = true;
				status = "gastar los PM";
			} else if (goal === "lowest") {
				const allies = this.getAliveAllies().filter(unit=>!unit.data.stats.summoned &&
					(!unit.data._type || /GameFight(Character|Hero)Informations/.test(unit.data._type)));
				const level = unit=>Number(unit.level ?? unit.data.level);
				const marked = allies.find(unit=>idOf(unit) == target);
				const min = Math.min(...allies.map(level));
				const lowest = allies.filter(unit=>level(unit) === min);
				const chosen = marked ?? (lowest.length === 1 ? lowest[0] : null);
				if (chosen && idOf(chosen) != null) {
					rules.reserve = idOf(chosen) != this.actorId;
					status = "remata " + (chosen.name || chosen.data.name || idOf(chosen));
				} else status = "nivel ambiguo";
			} else if (goal === "once") {
				rules.once = true;
				status = "sin repetir por turno";
			} else if (goal === "onceFight") {
				rules.onceFight = true;
				status = "sin repetir por pelea";
			} else {
				const enemies = this.getAliveEnemies().filter(unit=>!unit.data.stats.summoned);
				const boss = row?.category === 3 ? this.simpleName(row.name.split(" (")[0]) : null;
				const marked = enemies.find(unit=>idOf(unit) == target) ||
					(boss && enemies.find(unit=>this.simpleName(unit.name || unit.data.name) === boss));
				const first = goal === "first";
				const last = goal === "last";
				if (marked && (first || last)) {
					for (const unit of enemies) {
						if (first ? unit !== marked : unit === marked && enemies.length > 1)
							rules.protected.add(idOf(unit));
					}
					status = (first ? "primero " : "último ") + (marked.name || target);
				} else if (goal === "highFirst" || goal === "lowFirst") {
					const level = unit=>Number(unit.data.monsterLevel) || Number(unit.level) || Number(unit.data.level);
					rules.levelOrder = goal;
					if (enemies.length && enemies.every(unit=>level(unit)>0)) {
						const asc = goal === "lowFirst";
						const limit = (asc ? Math.min : Math.max)(...enemies.map(level));
						const cells = [];
						for (const unit of enemies) {
							if (level(unit) !== limit) rules.protected.add(idOf(unit));
							else cells.push(unit.data.disposition.cellId);
						}
						status = "nivel " + limit + " · casillas " + cells.join(", ");
					} else if (enemies.length > 1) {
						for (const unit of enemies) rules.protected.add(idOf(unit));
						status = "esperando niveles";
					} else status = "sin otro nivel pendiente";
				}
			}
			labels.push((entry.name || row?.name || entry.challengeId) + " · " + status);
		}
		if (contract && rules.only != null && rules.protected.has(rules.only))
			return this.refreshChallenges([contract]);
		// A combination of different kill orders must leave a legal first victim.
		if (active.length > 1 && rules.protected.size && active.filter(entry=>["first","last","highFirst","lowFirst","marked","focus"].includes(this.interpretChallenge(entry))).length > 1) {
			const alive = this.getAliveEnemies().filter(unit=>!unit.data.stats.summoned);
			if (alive.length && alive.every(unit=>rules.protected.has(idOf(unit)) ||
				(rules.only != null && rules.only != idOf(unit)))) return this.refreshChallenges(active.slice(0,-1));
		}
		this.appliedChallenges = active;
		const summary = labels.join(" / ");
		if (summary !== this.challengeSummary && (summary || this.challengeSummary))
			this.recordDecision("Retos · " + (summary || "sin retos automáticos activos"));
		this.challengeSummary = summary;
	}

	challengeTargetsInOrder() {
		const enemies = this.getAliveEnemies();
		if (this.rules?.only != null) return enemies.filter(unit=>(unit.id ?? unit.data.contextualId) == this.rules.only);
		if (!this.rules?.protected.size) return enemies;
		const preferred = enemies.filter(unit=>!unit.data.stats.summoned && !this.rules.protected.has(unit.id ?? unit.data.contextualId));
		return preferred.length ? preferred : enemies;
	}

	allowsHits(hits,hp) {
		const rules = this.rules;
		// During a level-order challenge even a low damage roll can finish a protected target.
		if (rules?.levelOrder && hits.some(({unit})=>rules.protected.has(unit.id ?? unit.data.contextualId))) return false;
		if (rules?.royale) {
			const {enemies,round} = rules.royale;
			const possibleEnd = enemies.every(unit=>{
				const life = hp?.get(unit) ?? this.effectiveLife(unit);
				if (life <= 0) return true;
				const hit = hits.find(item=>item.unit === unit);
				return hit && (!(hit.damage > 0) || hit.damage * 1.5 >= life);
			});
			if (possibleEnd) {
				// Never wait indefinitely or deliberately attack a teammate.
				if (!hp && !this.royaleWait) {
					this.royaleWait = {round,until:Date.now()+30000};
					this.recordDecision("Battle Royale · reservo el cierre hasta la próxima ronda");
				}
				return false;
			}
		}
		if (rules?.contract && (rules.only == null || hits.length !== 1)) return false;
		if (rules?.focus && hits.length > 1) return false;
		if (rules?.boss) return hits.length===1 && hits[0].unit===rules.boss;
		if (rules?.only != null && hits.some(({unit})=>(unit.id ?? unit.data.contextualId) != rules.only)) return false;
		if (!rules?.reserve && !rules?.protected.size) return true;
		for (const {unit,damage} of hits) {
			if (!rules.reserve && !rules.protected.has(unit.id ?? unit.data.contextualId)) continue;
			// Leave a margin for damage rolls and critical hits. Unknown damage is unsafe.
			const life = hp?.get(unit) ?? this.effectiveLife(unit);
			if (!(damage > 0 && damage * 1.5 < life)) return false;
		}
		return true;
	}

	matchesEndPosition(cell) {
		const distance = this.window.utils.losDetector;
		return (this.rules?.endPositions || []).every(goal=>{
			const units = goal.endsWith("Enemy") ? this.getAliveEnemies(true) : this.getAliveAllies();
			const adjacent = units.some(unit=>(unit.id ?? unit.data.contextualId) != this.actorId &&
				distance.getCellDistance(cell,Number(unit.data.disposition.cellId)) === 1);
			return adjacent === goal.startsWith("near");
		});
	}

	spendNomadPoints(origin) {
		const budget = Number(this.getFighterStats().movementPointsCurrent);
		// A delayed movement acknowledgement must never start a back-and-forth loop.
		if (!(budget > 0 && budget < this.nomadBudget) || this.movementBlocked) return false;
		const policy = this.movementPolicy();
		const zone = this.safeZone(origin,policy);
		const enemies = this.getAliveEnemies();
		const candidates = [];
		for (const cell of Object.keys(zone).map(Number)) {
			const step = zone[cell];
			if (!step.reachable || step.ap > 0 || !(step.mp > 0 && step.mp <= budget) ||
				(policy.blocked.has(cell) && !this.rules?.endPositions?.includes("nearEnemy")) ||
				policy.occupied.has(cell) || this.movedWithoutCast.has(cell) || !this.matchesEndPosition(cell)) continue;
			const distance = Math.min(...enemies.map(unit=>this.window.utils.losDetector.getCellDistance(cell,unit.data.disposition.cellId)));
			const preferred = this.caution() >= 2 ? 6 : this.activeAggressive ? 2 : 4;
			candidates.push({cell,mp:step.mp,penalty:Math.abs(distance-preferred)});
		}
		candidates.sort((a,b)=>(this.rules.nomad ? b.mp-a.mp : a.mp-b.mp) || a.penalty-b.penalty);
		for (const {cell,mp} of candidates) {
			const path = this.getPathFromReachableZone(zone,origin,cell);
			if (path.length !== mp+1 || !this.move(path)) continue;
			this.nomadBudget = budget;
			this.recordDecision("Reto · recorrido de " + mp + " PM");
			return true;
		}
		return false;
	}

	emptyArea(spell,origin,center,occupied) {
		if (occupied.has(Number(center)) || typeof spell.getSpellEffectZone !== "function") return false;
		const map = this.window.isoEngine.mapRenderer.map.cells;
		const preview = spell.getSpellEffectZone(map,origin,center);
		if (!preview || !Object.prototype.hasOwnProperty.call(preview,center)) return false;
		return Object.keys(preview).every(cell=>Number.isInteger(Number(cell)) && !occupied.has(Number(cell)));
	}

	beforeFinalHit(action) {
		if (!this.rules?.allAP || this.rules.boss || action.empty || action.requirement ||
			action.royaleHero != null || action.lockId != null || !action.spell) return null;
		const spell = action.spell;
		const cost = Number(spell.getProperty?.("apCost") ?? spell.spellLevel.apCost);
		if (!(cost > 0 && cost < this.getFighterStats().actionPointsCurrent)) return null;
		const enemies = this.getAliveEnemies().filter(unit=>!this.isSummonedUnit(unit));
		if (!enemies.length || (!action.hits?.length && !action.count)) return null;
		// Include potential critical hits and area attacks that can end the whole fight.
		const lethal = enemies.every(unit=>{
			const hit = action.hits?.find(h=>h.unit===unit);
			if (!hit && !(action.count >= enemies.length)) return false;
			const damage = hit?.damage ?? this.getSpellEffectDamage(spell,unit,action.cellId);
			return !(damage > 0) || damage * 1.5 >= this.effectiveLife(unit);
		});
		if (!lethal) return null;
		const filler = this.emptyAPPlan(spell,cost);
		if (!filler) this.recordDecision("Impetuoso · sin combinación exacta en vacío para este remate");
		return filler;
	}

	emptyAPPlan(finisher = null, reserved = 0) {
		const ap = Number(this.getFighterStats().actionPointsCurrent) - reserved;
		if (!Number.isInteger(ap) || ap <= 0) return null;
		const me = this.window.gui.fightManager.getAvailableFighters()[this.actorId];
		const origin = Number(me.data.disposition.cellId);
		const occupied = this.movementPolicy().occupied;
		occupied.add(origin);
		// Each reachable sum stores a sequence. Only the first cast is sent, then re-evaluate.
		const sums = new Map([[0,[]]]);
		for (const spell of Object.values(this.spellsUsable)) {
			try {
				const role = this.turretRole(spell);
				if (!this.spellReady(spell,true) || (role && role !== "storm" && role !== "celestial") || !this.isDamageSpell(spell) ||
					this.isSummonSpell(spell) || (spell.getProperty?.("needTakenCell") ?? spell.spellLevel.needTakenCell)) continue;
				const id = this.spellIds.get(spell) ?? spell.id;
				const prop = key=>Number(spell.getProperty?.(key) ?? spell.spellLevel[key] ?? 0);
				const cost = prop("apCost");
				if (!Number.isInteger(cost) || cost < 1 || cost > ap) continue;
				const cells = this.getSpellSightOfViewAtCell(origin,spell).filter(cell=>this.emptyArea(spell,origin,cell,occupied));
				if (!cells.length) continue;
				const data = me.spells?.[id]?.castingData || {};
				// Reserve one legal cast as well as its AP if the same spell fills the gap.
				const keep = spell === finisher ? 1 : 0;
				let max = Math.floor(ap/cost) + keep;
				if (prop("maxCastPerTurn")) max = Math.min(max,prop("maxCastPerTurn")-(data.castThisTurn || 0));
				if (prop("maxCastPerFight")) max = Math.min(max,prop("maxCastPerFight")-(data.totalCast || 0));
				if (prop("minCastInterval") > 0 || this.rules?.once || this.rules?.onceFight) max = Math.min(max,1);
				max -= keep;
				for (let i=0;i<max;i++) {
					const action = {spell,cellId:cells[i%cells.length],fromCellId:origin,empty:true,cost};
					for (const [spent,plan] of [...sums]) {
						const total = spent+cost;
						if (total>ap || (sums.get(total)?.length ?? Infinity)<=plan.length+1) continue;
						sums.set(total,[...plan,action]);
					}
				}
			} catch (error) {
				// A missing empty-cell preview must not disable a valid attack.
				continue;
			}
		}
		const exact = sums.get(ap);
		if (!exact) return null;
		this.recordDecision("Impetuoso · zona vacía · " + exact.map(a=>a.cost).join(" + ") + " PA" +
			(finisher ? " · reservo " + reserved + " PA para " + this.spellLabel(finisher) : ""));
		return exact[0];
	}

	requiredSpellTarget(spell,requirement) {
		const me = this.window.gui.fightManager.getAvailableFighters()[this.actorId];
		if (!me || !spell.spellLevel || spell.isLoaded === false || !this.spellReady(spell)) return null;
		const origin = Number(me.data.disposition.cellId);
		const id = this.spellIds.get(spell) ?? spell.id;
		const live = me.spells?.[id];
		if (live?.castingData?.castThisTurn > 0 || live?.getCooldown?.() > 0) return null;
		const prop = key=>spell.getProperty?.(key) ?? spell.spellLevel[key];
		const free = prop("needFreeCell"), taken = prop("needTakenCell");
		const valid = actor=>this.canCastSpell(spell.spellLevel,actor,id);
		if (!free && (requirement.target === "self" || Number(prop("range")) === 0)) {
			if (Number(prop("minRange")) > 0 || (spell.isInSpellRange && !spell.isInSpellRange(origin,origin))) return null;
			return valid(me) ? origin : null;
		}
		const sight = this.getSpellSightOfViewAtCell(origin,spell) || [];
		if (!sight.length) return null;
		const enemies = this.getAliveEnemies(), allies = this.getAliveAllies();
		const occupied = this.movementPolicy().occupied;
		occupied.add(origin);
		const targetable = unit=>sight.includes(Number(unit.data.disposition.cellId)) && valid(unit);
		if (!free && requirement.target === "enemy") {
			const target = this.challengeTargetsInOrder().find(unit=>targetable(unit) &&
				!this.rules.protected.has(unit.id ?? unit.data.contextualId));
			if (target) return Number(target.data.disposition.cellId);
		}
		if (!free && (requirement.target === "ally" || requirement.target === "summon")) {
			const masks = (spell.spellLevel.effects || []).flatMap(effect=>String(effect?.targetMask || "").split(","));
			const types = new Set(masks.filter(mask=>/^F[0-9]+$/.test(mask)).map(mask=>Number(mask.slice(1))));
			const target = allies.find(unit=>{
				if (unit === me || !targetable(unit)) return false;
				if (requirement.target === "ally") return true;
				const data = unit.data;
				return data.stats.summoned && data.stats.summoner == this.actorId &&
					types.has(Number(data.creatureGenericId ?? data.monsterId));
			});
			if (target) return Number(target.data.disposition.cellId);
		}
		if (taken) return null;
		const cells = sight.filter(cell=>!occupied.has(Number(cell)) && valid(null) &&
			(free || id === 8123 || this.emptyArea(spell,origin,cell,occupied)));
		return cells[0] ?? null;
	}

	requiredSpellPlan(active) {
		for (const entry of active) {
			const requirement = this.catalogEntry(entry)?.required;
			if (!requirement || this.requiredAttempts.has(requirement.name)) continue;
			// The full book is already scoped to the controlled character, including hero restrictions.
			const spell = this.spells.find(s=>requirement.ids.includes(this.spellIds.get(s)) ||
				this.simpleName(this.spellLabel(s)) === this.simpleName(requirement.name));
			if (!spell) continue;
			if (this.rules.contract && (["free","summon"].includes(requirement.target) || requirement.ids.includes(12445))) continue;
			if (this.rules.noPush && requirement.name === "Embriaguez") continue;
			if (this.rules.noJump && ["Rolbac","Jugarreta","Baliza de Recuerdo"].includes(requirement.name)) continue;
			try {
				const cellId = this.requiredSpellTarget(spell,requirement);
				if (cellId == null) continue;
				const me = this.window.gui.fightManager.getAvailableFighters()[this.actorId];
				this.recordDecision("Reto · " + requirement.name + " · casilla " + cellId);
				return {spell,cellId,fromCellId:Number(me.data.disposition.cellId),requirement};
			} catch (error) {
				this.requiredAttempts.add(requirement.name);
				this.recordDecision("Reto · no se pudo comprobar " + requirement.name);
			}
		}
		return null;
	}

	royalePair() {
		const id = this.equippedHeroId();
		if (id == null || (!this.heroTurn && this.caution() >= 2)) return null;
		const fighters = this.window.gui.fightManager.getAvailableFighters();
		const main = fighters[this.mainId], hero = fighters[id];
		if (this.heroTurn && main?.data?.stats?.maxLifePoints > 0 &&
			main.data.stats.lifePoints < 0.4 * main.data.stats.maxLifePoints) return null;
		if (!main?.data?.alive || !hero?.data?.alive || hero.data.stats.summoned ||
			hero.data.teamId != main.data.teamId || (hero.id ?? hero.data.contextualId) != id ||
			(hero.ownerId ?? hero.data.ownerId ?? this.mainId) != this.mainId ||
			Number(main.breed ?? main.data.breed) !== 8 || Number(hero.breed ?? hero.data.breed) !== 1 ||
			(hero.data._type && hero.data._type !== "GameFightHeroInformations") ||
			this.deadTargets.has(String(id)) || !(hero.data.stats.lifePoints > 0)) return null;
		if (this.getAliveAllies().filter(u=>!u.data.stats.summoned).length !== 2 ||
			this.getAliveEnemies().filter(u=>!u.data.stats.summoned).length !== 1) return null;
		const storm = Object.values(this.spellsUsable).find(s=>Number(this.spellIds.get(s) ?? s.id)===8117);
		if (this.heroTurn ? !this.spellsToUse.some(key=>Number(key)===8117) : !storm) return null;
		if (this.deadTargets.has(String(this.mainId))) return null;
		return {id,hero,main,storm};
	}

	royaleStormSafe(pair,from,center) {
		const {storm,hero,id} = pair;
		if (!storm || this.heroTurn || this.actorId != this.mainId || this.rules?.royaleHero != id ||
			this.royaleCasts >= 3 || !this.spellReady(storm) || !this.canCastSpell(storm.spellLevel,hero,8117) ||
			Number(hero.data.disposition.cellId)!==center || !this.getSpellSightOfViewAtCell(from,storm)?.includes(center)) return false;
		const preview = storm.getSpellEffectZone?.(this.window.isoEngine.mapRenderer.map.cells,from,center);
		const inside = cell=>preview && Object.prototype.hasOwnProperty.call(preview,cell);
		if (!inside(center) || inside(from)) return false;
		return Object.values(this.window.gui.fightManager.getAvailableFighters()).every(unit=>{
			if (!unit?.data?.alive) return true;
			const uid = unit.id ?? unit.data.contextualId;
			if (uid == this.mainId || uid == id) return true;
			const cell = Number(unit.data.disposition?.cellId);
			return Number.isInteger(cell) && cell >= 0 && !inside(cell);
		});
	}

	royaleStormPlan() {
		const pair = this.royalePair();
		if (!pair || this.heroTurn || this.rules.contract || this.royaleCasts >= 3) return null;
		const origin = Number(pair.main.data.disposition.cellId);
		const center = Number(pair.hero.data.disposition.cellId);
		const policy = this.movementPolicy();
		const zone = this.safeZone(origin,policy);
		const cells = [origin,...Object.keys(zone).map(Number).filter(cell=>zone[cell].reachable &&
			!(zone[cell].ap > 0) && !policy.blocked.has(cell) && !this.movedWithoutCast.has(cell))
			.sort((a,b)=>zone[a].mp-zone[b].mp)];
		for (const from of cells) {
			if (!this.royaleStormSafe(pair,from,center)) continue;
			this.recordDecision("Battle Royale · Tormenta al Feca equipado · casilla " + center);
			return {spell:pair.storm,fromCellId:from,cellId:center,royaleHero:pair.id};
		}
		return null;
	}

	getWhatSpellToCast() {
		const active = this.challengeOptions();
		const key = entry=>String(entry.challengeId ?? entry.name ?? entry.description);
		const signature = JSON.stringify(active.map(key).sort());
		const chosen = this.turnChallenges;
		const options = chosen?.signature === signature ? active.filter(entry=>chosen.keys.includes(key(entry))) : active;
		this.refreshChallenges(options);
		if (this.rules.contract && this.rules.only == null) return null;
		this.markChecks = 0;
		if (this.rules.royaleHero != null && !this.rules.contract) {
			try { return this.royaleStormPlan(); }
			catch { this.recordDecision("Battle Royale · zona sin confirmar"); return null; }
		}
		const opening=this.catOpening(Number(this.window.gui.fightManager.getAvailableFighters()[this.actorId]?.data?.disposition?.cellId));
		if (opening) return opening;
		if (active.some(entry=>this.interpretChallenge(entry)==="requiredSpell") &&
			!(this.heroTurn && this.rules.elemental)) {
			const required = this.requiredSpellPlan(active);
			if (required) return required;
		}
		if (this.heroWithoutAirAttack()) {
			if (this.rules.contract) return null;
			return this.rules.allAP ? this.emptyAPPlan() : null;
		}
		if (!active.length) {
			this.challengeProgress = null;
			return this.planTurnAction();
		}
		const total = this.getAliveEnemies().reduce((sum,unit)=>sum+this.effectiveLife(unit),0);
		const round = this.turn || this.turret.turn;
		const previous = this.challengeProgress;
		if (!previous || previous.signature !== signature || previous.total !== total)
			this.challengeProgress = {signature,total,round};
		const action = this.planTurnAction();
		// Let the hero take a reserved kill and respect deliberate waits for a full round.
		if (action || chosen?.signature === signature || round <= this.challengeProgress.round ||
			!this.appliedChallenges.length || !total) return action;

		// Try each remaining rule, then unrestricted combat. Never send casts while comparing.
		const original = this.appliedChallenges;
		const alternatives = options.length > 1 ? options.map(entry=>[entry]) : [];
		alternatives.push([]);
		// Give both characters time to get into range before dropping the kill order.
		const keepOrder = this.rules.levelOrder && round - this.challengeProgress.round < 3;
		const snapshot = {rules:this.rules,appliedChallenges:original,challengeSummary:this.challengeSummary,
			canApproach:this.canApproach,readyAttacks:this.readyAttacks,invalidSpells:this.invalidSpells,
			focusId:this.focusId,royaleWait:this.royaleWait};
		const opened = this.turret.openingDone;
		for (const subset of alternatives) {
			if (snapshot.rules.contract && !subset.some(entry=>this.interpretChallenge(entry)==="contract")) continue;
			if (keepOrder && !subset.some(entry=>this.interpretChallenge(entry) === this.rules.levelOrder)) continue;
			if (subset.length === original.length && subset[0] === original[0]) continue;
			let candidate;
			try {
				this.testingRules = true;
				this.invalidSpells = new Set(snapshot.invalidSpells);
				this.refreshChallenges(subset);
				candidate = this.planTurnAction();
			} finally {
				this.testingRules = false;
				Object.assign(this,snapshot);
				this.turret.openingDone = opened;
			}
			if (!candidate) continue;
			this.turnChallenges = {signature,keys:subset.map(key)};
			this.refreshChallenges(subset);
			this.recordDecision(subset.length ? "Prioridad · " + this.challengeSummary : "Sin avance · continúo el combate sin retos");
			return candidate;
		}
		// A stationary rule can also prevent walking into range on a large map.
		if (this.canApproach && this.rules.maxMP === 0 && !this.movementBlocked &&
			this.getFighterStats().movementPointsCurrent > 0) {
			const moving = options.filter(entry=>this.interpretChallenge(entry) !== "stationary");
			this.turnChallenges = {signature,keys:moving.map(key)};
			this.refreshChallenges(moving);
		}
		return null;
	}

	// Only break a confirmed lock when movement toward a real enemy is otherwise possible.
	// The Minotauroro's priority excludes other monsters, not a summon pinning us down.
	unlockMino(origin,policy) {
		if (!policy.blocked.has(origin) || !this.inMinoRoom()) return null;
		const locks=this.lockingSummons(origin);
		if (!locks.length) return null;
		const targets=this.challengeTargetsInOrder();
		const dist=(cell,unit)=>this.window.utils.losDetector.getCellDistance(cell,Number(unit.data.disposition.cellId));
		const nearest=cell=>Math.min(...targets.map(unit=>dist(cell,unit)));
		const enemies=this.getAliveEnemies(true);
		const map=this.window.isoEngine.mapRenderer.map.cells;
		const options=Object.values(this.spellsUsable).filter(s=>this.spellReady(s));
		if (!this.jumpAttempted && !this.rules.noJump) {
			for (const spell of options) {
				if (this.turretRole(spell)!=="jump") continue;
				const fulgor=this.isFulgor(spell);
				let best=null;
				for (const cell of this.getSpellSightOfViewAtCell(origin,spell)) {
					if (cell===origin || (map[cell]?.l & 7)!==3 || policy.occupied.has(cell) ||
						policy.blocked.has(cell) || enemies.some(unit=>dist(cell,unit)<=1)) continue;
					if (fulgor && (this.needsCapture(spell,origin,cell) ||
						enemies.some(unit=>!locks.includes(unit) && this.crossesUnit(origin,cell,unit)))) continue;
					const cost=Number(spell.getProperty?.("apCost") ?? spell.spellLevel.apCost);
					const remaining=this.getFighterStats().actionPointsCurrent-cost;
					const canHit=options.some(s=>s!==spell && this.turretRole(s)!=="jump" &&
						Number(s.getProperty?.("apCost") ?? s.spellLevel.apCost)<=remaining &&
						this.isDamageSpell(s) && this.getSpellSightOfViewAtCell(cell,s).some(c=>
							targets.some(unit=>Number(unit.data.disposition.cellId)===Number(c))));
					if (!canHit && nearest(cell)>nearest(origin)+1) continue;
					const score=(canHit?100:0)+(fulgor && locks.some(u=>this.crossesUnit(origin,cell,u))?3:0)-
						Math.abs(nearest(cell)-3);
					if (!best || score>best.score) best={spell,cellId:cell,fromCellId:origin,score};
				}
				if (best) {
					this.recordDecision("Placaje · "+this.spellLabel(spell)+" para salir a "+best.cellId);
					return best;
				}
			}
		}
		this.readyAttacks=options.filter(s=>this.turretRole(s)!=="jump" &&
			(["celestial","storm"].includes(this.turretRole(s)) || this.isDamageSpell(s)));
		const hit=this.breakLockPlan(origin);
		if (!hit) this.recordDecision("Placaje · sin salida ni golpe aislado contra la invocación");
		return hit;
	}

	lockingSummons(origin) {
		const stats = this.getFighterStats();
		if (this.movementBlocked || !(stats.movementPointsCurrent > (this.rules?.saveMP || 0)) ||
			this.requestedMP >= (this.rules?.maxMP ?? Infinity) || this.rules?.contract ||
			(this.rules?.only != null && this.bossType(this.rules?.boss)!==121) || this.rules?.focus || this.rules?.royaleHero != null) return [];
		const me = this.window.gui.fightManager.getAvailableFighters()[this.actorId];
		const neighbors = this.window.utils.mapPoint.getNeighbourCells(origin);
		const real = this.challengeTargetsInOrder();
		if (!real.length) return [];
		const locks = [];
		for (const enemy of this.getAliveEnemies(true)) {
			if (!neighbors.includes(Number(enemy.data.disposition.cellId))) continue;
			const risk = this.tackleRisk(me,enemy);
			const inferred=risk==null && enemy.canTackle===true && this.inMinoRoom();
			if (!inferred && (!risk || !(Math.round(stats.movementPointsCurrent*risk) || Math.round(stats.actionPointsCurrent*risk)))) continue;
			if (!this.isSummonedUnit(enemy)) { if (this.inMinoRoom()) continue; return []; }
			if (enemy.canTackle && !this.deadTargets.has(String(enemy.id ?? enemy.data.contextualId))) locks.push(enemy);
		}
		if (!locks.length) return [];
		const policy = this.movementPolicy();
		if (!policy.blocked.has(origin)) return [];
		const distance = cell=>Math.min(...real.map(unit=>this.window.utils.losDetector.getCellDistance(cell,Number(unit.data.disposition.cellId))));
		const before = distance(origin);
		if (this.inMinoRoom()) return locks;
		if (before <= 1) return [];
		for (const lock of locks) policy.occupied.delete(Number(lock.data.disposition.cellId));
		policy.blocked.clear();
		for (const unit of this.getAliveEnemies(true)) {
			if (locks.includes(unit) || this.tackleRisk(me,unit)===0) continue;
			for (const cell of this.window.utils.mapPoint.getNeighbourCells(Number(unit.data.disposition.cellId))) policy.blocked.add(cell);
		}
		const zone = this.safeZone(origin,policy);
		if (!Object.keys(zone).some(c=>zone[c].reachable && !zone[c].ap && distance(Number(c)) < before)) return [];
		return locks;
	}

	isolatedLockHit(spell,origin,center,unit) {
		const target = Number(unit.data.disposition.cellId);
		if (this.rules?.noPush && this.turretRole(spell)==="storm" && target !== center) return false;
		const preview = spell.getSpellEffectZone?.(this.window.isoEngine.mapRenderer.map.cells,origin,center);
		if (typeof spell.getSpellEffectZone === "function" && !preview) return false;
		const cells = preview ? Object.keys(preview).map(Number) : this.getSpellEffectZone(spell,origin,center).map(Number);
		if (!cells.includes(target)) return false;
		for (const actor of [...this.getAliveEnemies(true),...this.getAliveAllies()]) {
			if (!cells.includes(Number(actor.data.disposition.cellId)) || actor === unit) continue;
			if ((actor.id ?? actor.data.contextualId) == this.actorId && this.celestialEnemiesOnly(spell)) continue;
			return false;
		}
		return true;
	}

	breakLockPlan(origin) {
		if (!this.readyAttacks?.length) return null;
		const locks = this.lockingSummons(origin);
		if (!locks.length) return null;
		let best = null;
		for (const spell of this.readyAttacks) {
			try {
				if (!this.spellReady(spell)) continue;
				const id = this.spellIds.get(spell) ?? spell.id;
				const cost = Number(spell.getProperty?.("apCost") ?? spell.spellLevel.apCost);
				for (const cell of this.getSpellSightOfViewAtCell(origin,spell)) {
					const actor = this.getActorOnCell(cell);
					if (!this.canCastSpell(spell.spellLevel,actor,id)) continue;
					for (const lock of locks) {
						const lockId = lock.id ?? lock.data.contextualId;
						if (lockId == null || !this.isolatedLockHit(spell,origin,cell,lock)) continue;
						const damage = this.getSpellEffectDamage(spell,lock,cell);
						const life = this.effectiveLife(lock);
						if (!(damage > 0 && life > 0)) continue;
						const score = damage >= life ? 100000-cost : damage/life/Math.max(1,cost);
						if (!best || score > best.score) best = {spell,cellId:cell,fromCellId:origin,lockId,score};
					}
				}
			} catch { continue; }
		}
		if (best) this.recordDecision("Placaje · " + this.spellLabel(best.spell) + " contra la invocación #" + best.lockId);
		return best;
	}

	planTurnAction() {
		const {gui, utils, isoEngine} = this.window;
		const me = gui.fightManager.getAvailableFighters()[this.actorId];
		if (!me) return null;
		const origin = Number(me.data.disposition.cellId);
		const policy = this.movementPolicy();
		const zone = this.safeZone(origin,policy);
		const cells = [origin, ...Object.keys(zone).filter(id => zone[id].reachable && !(zone[id].ap > 0))
			.map(Number).filter(cell=>!this.movedWithoutCast.has(cell) && (!this.rules.firingCells || this.rules.firingCells.has(cell))).sort((a,b)=>zone[a].mp-zone[b].mp)];
		let best = null;
		this.canApproach = false;
		this.readyAttacks = [];
		const opening=this.catOpening(origin);
		if (opening) return opening;
		const escape=this.unlockMino(origin,policy);
		if (escape) return escape;
		const firstRound = (this.turret.turn || this.turn) === 1;
		const roles = {}, normal = [];
		for (const spell of Object.values(this.spellsUsable)) {
			const role = this.turretRole(spell);
			if ([7463,7469].includes(Number(this.spellIds.get(spell) ?? spell.id))) continue;
			if (this.requiredAttempts.has(this.spellLabel(spell))) continue;
			if (role === "storm" && typeof spell.getSpellEffectZone !== "function" && Number(this.spellIds.get(spell) ?? spell.id) === 8117) continue;
			if (role === "storm" && (this.rules.noPush || this.rules.contract) && typeof spell.getSpellEffectZone !== "function") continue;
			if (role) roles[role] = spell;
			if (firstRound && role === "power") continue;
			if (role === "ambush") normal.unshift(spell);
			else if (role !== "summon" && role !== "evolve" && role !== "jump" && role !== "celestial" && role !== "precipitation") normal.push(spell);
		}
		if (firstRound && roles.power && !this.turret.openingDone) {
			const spell = roles.power;
			const id = this.spellIds.get(spell) ?? spell.id;
			try {
				const alreadyCast = Object.values(me.spells ?? {}).some(s=>s?.castingData?.castThisTurn > 0) && !this.requiredAttempts.size;
				if (!alreadyCast && this.spellReady(spell) && this.canCastSpell(spell.spellLevel,me,id) &&
					(!spell.isInSpellRange || spell.isInSpellRange(origin,origin))) {
					this.recordDecision("Apertura · Potencia");
					return {spell,fromCellId:origin,cellId:origin};
				}
			} catch (error) {
				console.warn("[FIGHT] No se pudo comprobar Potencia",error);
			}
			this.turret.openingDone = true;
		}
		if (!this.rules.boss && !this.rules.contract && !this.rules.reserve && !this.rules.protected.size && !this.rules.royale && (roles.summon || roles.evolve)) {
			try {
				const plan = this.turretPlan(roles, cells, origin, zone, policy);
				if (plan) return plan;
			} catch (error) {
				console.warn("[FIGHT] No se pudo evaluar la Arponera",error);
			}
		}
		const positions = new Map();
		const ap = Math.max(0,this.getFighterStats().actionPointsCurrent - (this.rules?.saveAP || 0));
		const buffs = this.rules.allAP ? new Map() : null;
		const compareStorm = roles.storm && typeof roles.storm.getSpellEffectZone === "function";
		const singleTarget = this.getAliveEnemies().length === 1;
		if (roles.celestial) {
			const spell = roles.celestial;
			try {
				if (this.spellReady(spell) && typeof spell.getSpellEffectZone === "function") {
					// Preserve multi-enemy coverage. For the last enemy compare full sequences.
					const choice = this.areaAttackPlan(spell,cells,zone,policy,(this.rules.allAP || (compareStorm && singleTarget)) ? positions : null);
					if (choice) {
						this.recordDecision("Espada Celeste · " + choice.count + (choice.count === 1 ? " enemigo" : " enemigos") +
							" · casilla " + choice.cellId + " · " + choice.mp + " PM");
						return choice;
					}
					this.canApproach = true;
					this.readyAttacks.push(spell);
				}
			} catch (error) {
				this.invalidSpells.add(spell);
				console.warn("[FIGHT] No se pudo comprobar la zona de Espada Celeste",error);
			}
		}
		// Equal scores keep the first spell in the configured order.
		for (const spell of normal) {
			try {
				if (!this.spellReady(spell)) continue;
				if ((roles.summon || this.rules.contract || this.rules.reserve || this.rules.protected.size || this.rules.royale) && this.isSummonSpell(spell)) continue;
				if (compareStorm && spell === roles.storm) {
					this.areaAttackPlan(spell,cells,zone,policy,positions);
					this.canApproach = true;
					this.readyAttacks.push(spell);
					continue;
				}
				const damage = this.isDamageSpell(spell);
				if (!this.rules.allAP && damage && this.finisherId != null && this.finisherId === (this.spellIds.get(spell) ?? spell.id)) {
					const hit = this.finishingHit(spell,cells,me,policy);
					if (hit) return hit;
				}
				if (damage) {
					const groups = [];
					for (const cell of cells) {
						const options = this.comboOptions(spell,cell,me,roles.ambush);
						if (options.length) groups.push([cell,options]);
					}
					for (const [cell,options] of groups) {
						if (!positions.has(cell)) positions.set(cell,[]);
						positions.get(cell).push(...options);
					}
					this.canApproach = true;
					this.readyAttacks.push(spell);
					continue;
				}
				let candidate = null;
				for (const cell of cells) {
					const distance = zone[cell]?.mp ?? utils.losDetector.getCellDistance(origin, cell);
					const data = this.testSpellFromCell(spell, cell, distance);
					if (this.invalidSpells.has(spell)) break;
					if (Number.isFinite(data.ratio) && data.ratio > (candidate?.ratio ?? 0)) {
						candidate = {...data, spell, fromCellId:cell};
					}
				}
				if (this.invalidSpells.has(spell)) continue;
				if (buffs && candidate && candidate.cellId === origin && candidate.fromCellId === origin &&
					this.isBoostSpell(spell) && !this.isSummonSpell(spell) &&
					(!spell.isInSpellRange || spell.isInSpellRange(origin,origin))) {
					const cost = Number(spell.getProperty?.("apCost") ?? spell.spellLevel.apCost);
					if (cost > 0 && cost <= ap) {
						for (const [used,actions] of [[0,[]],...buffs]) {
							if (used+cost <= ap && !buffs.has(used+cost))
								buffs.set(used+cost,[...actions,{...candidate,cost}]);
						}
					}
				}
				if (candidate && (!best || candidate.ratio > best.ratio)) best = candidate;
			} catch (error) {
				this.invalidSpells.add(spell);
				console.warn("[FIGHT] No se pudo comprobar el hechizo", this.spellIds.get(spell), error);
			}
		}
		const enemies = this.getAliveEnemies();
		const lastEnemy = enemies.length === 1 ? enemies[0] : null;
		// A safe final hit takes priority over spending the remaining AP on a buff.
		if (lastEnemy && !this.rules.allAP) {
			const life = this.effectiveLife(lastEnemy);
			for (const cell of cells) {
				if (cell !== origin && policy.blocked.has(cell)) continue;
				const finish = positions.get(cell)?.filter(action => !action.nbAllies && action.cost <= ap &&
					action.hits.some(hit => hit.unit === lastEnemy && life > 0 && hit.damage >= life))
					.sort((a,b)=>a.cost-b.cost ||
						Number(a.cat?.id===7453 && !a.cat.hurt)-Number(b.cat?.id===7453 && !b.cat.hurt))[0];
				if (finish) {
					this.recordDecision("Remate · " + this.spellLabel(finish.spell) + " · " + life + " PV con escudo");
					return finish;
				}
			}
		}
		let plan = null;
		for (const [cell,options] of positions) {
			const steps = cell === origin ? 0 : (zone[cell].mp ?? utils.losDetector.getCellDistance(origin,cell));
			const risk = cell !== origin && policy.blocked.has(cell) ? 0.6 + this.caution() : 0;
			const local = cell === origin ? [] : positions.get(origin) || [];
			const candidate = this.bestCombo(options,ap,steps,local,risk,buffs);
			if (!candidate) continue;
			if (this.rules.allAP) {
				if (this.preferCombo(candidate,plan)) plan = candidate;
				continue;
			}
			const preferred = candidate.actions[0].ambush;
			if (!plan || (preferred && !plan.actions[0].ambush) ||
				(preferred === plan.actions[0].ambush && candidate.score > plan.score)) plan = candidate;
		}
		const hasStormCombo = compareStorm && plan?.actions.some(a=>a.spell === roles.storm || a.spell === roles.celestial);
		const exact = this.rules.allAP && plan?.ap === 0;
		if (!plan && buffs?.has(ap)) return buffs.get(ap)[0];
		if (!exact && !hasStormCombo && roles.precipitation && !this.precipitationAttempted && !(plan && [...plan.hp.values()].some(hp=>hp<=0))) {
			try {
				const boost = this.precipitationPlan(roles,normal,me,cells,zone,policy,ap);
				if (boost) return boost;
			} catch (error) {
				this.invalidSpells.add(roles.precipitation);
				console.warn("[FIGHT] No se pudo evaluar Precipitación",error);
			}
		}
		if (!plan && !this.rules.boss && roles.jump && !this.isFulgor(roles.jump) && !this.rules.noJump && this.rules.maxMP !== 0) {
			try {
				const jump = this.jumpPlan(roles.jump,cells,origin,zone,policy);
				if (jump) return jump;
			} catch (error) {
				this.invalidSpells.add(roles.jump);
				console.warn("[FIGHT] No se pudo evaluar Salto",error);
			}
		}
		if (!plan && this.spellsUsable["7469_"]) {
			const extra=this.catExtraMP(this.spellsUsable["7469_"],origin,policy,ap,me);
			if (extra) return extra;
		}
		if (!plan) return this.rules.boss ? best : this.breakLockPlan(origin) || best;
		const first = plan.actions[0];
		const endsFight = lastEnemy && plan.hp.get(lastEnemy) === 0 &&
			plan.actions.every(action => !action.nbAllies);
		if (!exact && !hasStormCombo && !endsFight && !first.ambush && best && best.ratio > first.ratio) return best;
		const sequence = [];
		let lastCell = origin;
		for (const action of plan.actions) {
			if (action.fromCellId !== lastCell) sequence.push("Mover " + zone[action.fromCellId].mp + " PM");
			sequence.push(this.spellLabel(action.spell));
			lastCell = action.fromCellId;
		}
		const estimate = Math.round([...plan.hp].reduce((n,[unit,life])=>n+this.effectiveLife(unit)-life,0));
		this.recordDecision((this.rules.allAP ? "Impetuoso · " : "Plan · ") + sequence.join(" → ") + " · " + estimate + " daño est. · " + plan.ap + " PA libres");
		console.debug("[FIGHT] Combo previsto", {
			desde:first.fromCellId,
			hechizos:plan.actions.map(a=>({nombre:a.spell.spell?.nameId || this.spellIds.get(a.spell), PA:a.cost, destino:a.cellId})),
			PArestantes:plan.ap,
			danoEstimado:estimate
		});
		return first;
	}

	// Include detours: the shortest path to a valid firing cell may leave unused MP.
	finishPaths(origin,zone,policy,budget) {
		const paths = new Map([[origin,[origin]]]);
		for (const key of Object.keys(zone)) {
			const cell = Number(key), step = zone[cell];
			if (!step.reachable || step.ap > 0 || step.mp > budget || policy.blocked.has(cell) ||
				policy.occupied.has(cell) || this.movedWithoutCast.has(cell)) continue;
			paths.set(cell,this.getPathFromReachableZone(zone,origin,cell));
		}
		if (!this.rules.allMP || budget < 2 || budget > 12) return paths;
		const path = [origin];
		let remaining = 5000;
		const visit = cell=>{
			if (--remaining < 0) return;
			if (path.length === budget+1) {
				if (paths.has(cell) && paths.get(cell).length < path.length) paths.set(cell,path.slice());
				return;
			}
			for (const next of this.window.utils.mapPoint.getNeighbourCells(cell)) {
				if (!paths.has(next) || path.includes(next)) continue;
				path.push(next);
				visit(next);
				path.pop();
			}
		};
		visit(origin);
		return paths;
	}

	prepareFinishingMove(action,origin) {
		const goals = this.rules?.endPositions || [];
		const nomad = !!this.rules?.allMP;
		const sticky = goals.includes("nearAlly");
		if ((!nomad && !sticky) || action.empty || action.royaleHero != null || action.requirement ||
			this.movementBlocked || (!action.hits?.length && !action.count)) return false;
		const enemies = this.getAliveEnemies().filter(unit=>!unit.data.stats.summoned);
		if (!enemies.length) return false;
		// Do not rely solely on average damage: a critical or area hit can end combat immediately.
		if (enemies.length > 1 && (action.hits ? !enemies.every(u=>action.hits.some(h=>h.unit===u)) :
			action.count < enemies.length)) return false;
		const budget = Number(this.getFighterStats().movementPointsCurrent);
		if (!(budget > 0 && budget < this.finishMoveBudget)) return false;
		const policy = this.movementPolicy(), zone = this.safeZone(origin,policy);
		const paths = this.finishPaths(origin,zone,policy,budget);
		const entries = this.appliedChallenges || [];
		const reward = goal=>{
			const entry = entries.find(e=>this.interpretChallenge(e)===goal);
			if (this.inPigArena()) return Number(entry?.dropBonus)||0;
			return (Number(entry?.xpBonus)||0)+(Number(entry?.dropBonus)||0);
		};
		const candidates = [];
		for (const [cell,path] of paths) {
			const full = nomad && path.length === budget+1;
			const adjacent = sticky && this.matchesEndPosition(cell);
			const score = Number(full)+Number(adjacent);
			if (!score || (!sticky && goals.length && !this.matchesEndPosition(cell))) continue;
			candidates.push({cell,path,score,bonus:(full?reward("allMP"):0)+(adjacent?reward("nearAlly"):0)});
		}
		candidates.sort((a,b)=>b.score-a.score || b.bonus-a.bonus ||
			Number(b.cell===action.fromCellId)-Number(a.cell===action.fromCellId) || a.path.length-b.path.length);
		const me = this.window.gui.fightManager.getAvailableFighters()[this.actorId];
		const spells = [...new Set([action.spell,...this.readyAttacks])];
		for (const {cell,path} of candidates) {
			const valid = spells.some(spell=>{
				if (!this.spellReady(spell)) return false;
				const role = this.turretRole(spell);
				if ((role==="celestial" || role==="storm") && typeof spell.getSpellEffectZone==="function")
					return !!this.areaAttackPlan(spell,[cell],zone,policy);
				return this.comboOptions(spell,cell,me,null).some(hit=>!hit.nbAllies);
			});
			if (!valid) continue;
			if (cell === origin) {
				if (action.fromCellId !== origin) continue;
				return false;
			}
			if (!this.move(path,true,budget)) continue;
			this.finishMoveBudget = budget;
			this.recordDecision("Antes del remate · " + (path.length-1) + " PM · casilla " + cell +
				(sticky && this.matchesEndPosition(cell) ? " junto al aliado" : ""));
			return true;
		}
		return false;
	}

	captureRoute() {
		const archi=this.window.Dofucks?.Farmer?.archi;
		if (archi?.phase==="fight") return archi;
		const route=this.window.Dofucks?.Farmer?.dragon;
		return route?.phase==="fight" && route.room===3 && route.capture !== false ? route : null;
	}

	// State 2 belongs to the main fighter. A cast counter alone cannot prove it is still active.
	soulActive() {
		const main=this.window.gui.fightManager.getAvailableFighters()[this.mainId];
		return !!main?.data?.alive && !!(main.hasState?.(2) || main.states?.includes?.(2));
	}

	isFulgor(spell) {
		return Number(this.spellIds.get(spell) ?? spell.id)===5925 ||
			this.simpleName(spell.spell?.nameId || spell.name)==="fulgor";
	}

	crossesUnit(from,center,unit) {
		const point=c=>this.window.utils.mapPoint.getMapPointFromCellId(Number(c));
		const a=point(from), b=point(center), c=point(unit.data.disposition.cellId);
		return (c.x-a.x)*(b.y-a.y)===(c.y-a.y)*(b.x-a.x) &&
			(c.x-a.x)*(c.x-b.x)+(c.y-a.y)*(c.y-b.y)<=0;
	}

	needsCapture(spell,from,center) {
		const route=this.captureRoute();
		if (!route) return false;
		if (!route.stoneEquipped()) return true;
		if (this.soulActive()) {
			route.captureWait=0;
			return false;
		}
		const enemies=this.getAliveEnemies();
		if (enemies.length<=1) return enemies.length===1;
		if (!spell) return false;
		if ([7463,7469].includes(Number(this.spellIds.get(spell) ?? spell.id))) return false;
		const role=this.turretRole(spell);
		if (["power","precipitation","evolve"].includes(role)) return false;
		if (role==="jump") {
			if (!this.isFulgor(spell)) return false;
			// Fulgor marks enemies for delayed damage. Do not leave a mark before capture.
			return enemies.some(unit=>this.crossesUnit(from,center,unit));
		}
		try {
			const zone=typeof spell.getSpellEffectZone==="function"
				? Object.keys(spell.getSpellEffectZone(this.window.isoEngine.mapRenderer.map.cells,from,center) || {}).map(Number)
				: this.getSpellEffectZone(spell,from,center);
			return enemies.every(unit=>zone.includes(Number(unit.data.disposition.cellId)));
		} catch {
			return true;
		}
	}

	secureCapture(origin) {
		const route=this.captureRoute();
		if (!route) return;
		const main=this.window.gui.fightManager.getAvailableFighters()[this.mainId];
		if (!main?.data?.alive || !route.stoneEquipped()) {
			this.cancelTurn();
			return route.stop("Captura en pausa · comprueba el Yop y la piedra antes de rematar.");
		}
		if (this.heroTurn) {
			this.recordDecision("Captura · el héroe pasa y espera al Yop");
			return this.finishMyTurn();
		}
		// Bound the wait even if the controlled character cannot cast for several rounds.
		route.captureWait=(route.captureWait || 0)+1;
		if (route.captureWait>7) {
			this.cancelTurn();
			return route.stop("Captura sin confirmar tras varios turnos. Remate automático detenido.");
		}
		const spell=this.spells.find(s=>Number(this.spellIds.get(s) ?? s.id)===413);
		if (!spell || !spell.spellLevel) {
			this.cancelTurn();
			return route.stop("No se pudo cargar Captura de Almas. Remate automático detenido.");
		}
		this.rules={protected:new Set()};
		if (!this.spellReady(spell) || !this.canCastSpell(spell.spellLevel,main,413)) {
			this.recordDecision("Captura · faltan PA o el hechizo no está disponible. Reservo el remate");
			return this.finishMyTurn();
		}
		this.recordDecision("Captura de Almas · sobre el Yop antes del remate");
		return this.castSpell(spell,origin,origin);
	}


	skipDeadlyBlunder(me) {
		// Retomar can start the boss fight without any route loaded.
		const poisoned = Object.values(me.buffs || {}).some(buff=>{
			if (!buff) return false;
			const spell = buff.castingSpell?.spell?.id ?? buff.spellId ?? buff.effect?.spellId;
			if (Number(spell) === 228) return true;
			if (spell != null || Number(buff.actionId ?? buff.effect?.effectId) !== 1134) return false;
			return Number(this.window.isoEngine?.mapRenderer?.mapId) === 72361984 ||
				this.getAliveEnemies(true).some(enemy=>Number(enemy.data?.creatureGenericId ?? enemy.data?.monsterId) === 113);
		});
		if (!poisoned) return false;
		const boss=this.priorityBoss();
		if (boss && this.bossPlan(boss,Number(me.data.disposition.cellId),true)?.moving) return true;
		this.recordDecision("Dragocerdo · Despiste Mortal activo, paso sin gastar PA");
		this.finishMyTurn();
		return true;
	}

	fight() {
		if (!this.enabled || !this.ourTurn || !this.controlsTurn() || this.pendingCast) return;
		const {gui, utils, isoEngine} = this.window;
		const me = gui.fightManager.getAvailableFighters()[this.actorId];
		if (!me) return;
		utils.inactivityManager.recordActivity();
		if (this.bossRetreat) return this.finishMyTurn();
		if (this.skipDeadlyBlunder(me)) return;
		const origin = Number(me.data.disposition.cellId);
		const pigRoom=this.inPigRoom();
		if ((pigRoom || this.inMinoRoom()) && !this.priorityBoss() &&
			!(pigRoom ? this.bossDefeated(113,this.pigId) : this.minoDefeated())) {
			if (this.bossChecks++<12) return this.schedule(()=>this.fight(),100);
			this.recordDecision((pigRoom ? "Dragocerdo" : "Minotauroro")+" · no se confirmó el jefe, no cambio de blanco");
			return this.finishMyTurn();
		}
		if (this.needsCapture()) return this.secureCapture(origin);
		if (this.turret.wait > 0 && !this.ownTurret()) {
			this.turret.wait--;
			return this.schedule(() => this.fight(), 150);
		}
		if (!this.getAliveEnemies().length && this.getAliveEnemies(true).length) {
			this.recordDecision("Solo quedan invocaciones enemigas · paso el turno");
			return this.finishMyTurn();
		}
		const boss=this.priorityBoss();
		const data=boss ? this.bossPlan(boss,origin) : this.getWhatSpellToCast();
		if (data?.moving) return;
		if (boss && !data) return this.finishMyTurn();
		if (this.rules?.contract && this.rules.only == null) {
			if (this.markChecks++ < 30) return this.schedule(()=>this.fight(),100);
			this.recordDecision(this.rules.contractName + " · sin marca confirmada, paso el turno");
			return this.finishMyTurn();
		}
		if (data) {
			if (this.prepareFinishingMove(data,origin)) return;
			if (data.fromCellId === origin) {
				const filler = this.beforeFinalHit(data);
				if (filler) return this.castSpell(filler.spell,filler.cellId,origin,null,true);
				return this.castSpell(data.spell, data.cellId, origin, data.finisherId, data.empty, data.requirement, data.royaleHero, data.lockId, data.approach);
			}
			const zone = this.safeZone(origin);
			if (zone[data.fromCellId] && this.move(this.getPathFromReachableZone(zone, origin, data.fromCellId), true)) return;
			this.movementBlocked = true;
			return this.anotherAction();
		}
		if (this.rules?.royaleHero != null && !this.rules.contract) {
			this.recordDecision("Battle Royale · conservo el último enemigo");
			return this.finishMyTurn();
		}
		if (this.advanceAfterCatMP(origin)) return;
		if (this.heroWithoutAirAttack()) {
			this.recordDecision("Elemental · sin ataque de aire disponible");
			return this.finishMyTurn();
		}
		const closest = this.getClosestFighterOfCell(origin, this.challengeTargetsInOrder());
		if (closest && this.getFighterStats().movementPointsCurrent > 0 && !this.movementBlocked) {
			const target = closest.data.disposition.cellId;
			const distance = utils.losDetector.getCellDistance(origin, target);
			if (this.requestedMP >= (this.rules?.maxMP ?? Infinity)) return this.finishMyTurn();
			if (this.rules?.levelOrder && this.rules.protected.size && this.advanceToSight(origin)) return;
			if (this.rules?.endPositions) {
				if (this.matchesEndPosition(origin) && !this.rules.nomad) return this.finishMyTurn();
				if (this.spendNomadPoints(origin)) return;
				if (!this.matchesEndPosition(origin)) this.recordDecision("Reto · no hay una posición final válida");
				return this.finishMyTurn();
			}
			if (!(this.rules?.levelOrder && this.rules.protected.size) && this.advanceToSight(origin)) return;
			if (this.rules?.nomad) {
				if (this.spendNomadPoints(origin)) return;
				this.recordDecision("Reto · sin ruta segura para gastar los PM restantes");
				return this.finishMyTurn();
			}
			if (this.caution() < 2 && (this.activeAggressive || this.canApproach) && this.moveCloserTo(target, distance)) return;
			if (!this.jumped && (!this.activeAggressive || this.caution() >= 2) && distance < 4 + this.caution() && this.moveAway()) return;
		}
		if (this.rules?.reserve) this.recordDecision("Los pequeños antes · dejo los remates al personaje de menor nivel");
		else if (this.heroTurn && Number(this.getFighterStats().actionPointsCurrent)===0) this.recordDecision("Turno terminado · 0 PA restantes");
		else if (this.heroTurn) this.recordDecision(this.canApproach ?
			"Sin objetivo al alcance ni movimiento viable" : "Sin ataque disponible. Revisa los PA y los hechizos.");
		this.finishMyTurn();
	}

	anotherAction() {
		this.schedule(() => {
			if (!this.ourTurn) return;
			this.fight();
		}, random.integer(this.actionMin, this.actionMax));
	}


}

export default Fighter;

