var random = require('random-js')();

class Seller {
  constructor(win) {
    this.window = win;
    this._canSellByTen = false;
    this._wantToSell = [];
    this.isSelling = false;
    this.actionStep = 0;
    this.pending = new Map();
    for (const name of ['ExchangeTypesItemsExchangerDescriptionForUserMessage',
      'ExchangeTypesExchangerDescriptionForUserMessage','ExchangeStartedBidSellerMessage','ExchangeLeaveMessage']) {
      win.dofus.connectionManager.on(name,this[name].bind(this));
    }
  }

  get canSellByTen() { return this._canSellByTen; }
  set canSellByTen(value) {
    if (this._canSellByTen !== !!value) this.stop();
    this._canSellByTen = !!value;
  }
  get wantToSell() { return this._wantToSell; }
  set wantToSell(items) {
    this.stop();
    this._wantToSell = Array.isArray(items) ? items.slice() : [];
  }

  stop() {
    clearTimeout(this.timer);
    clearTimeout(this.watchdog);
    if (this.isSelling) this.window.Dofucks.isLocked = false;
    this.isSelling = false;
    this.currentItem = null;
    this.sale = null;
    this.actionStep = 0;
  }

  valid(sale) {
    if (!sale || sale !== this.sale) return false;
    if (!sale.allowed() || sale.profile !== this.window.Dofucks.profileId ||
        (this.currentItem && !this.wantToSell.includes(this.currentItem.objectGID))) {
      this.stop();
      return false;
    }
    return true;
  }

  later(delay, fn) {
    const sale = this.sale;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.valid(sale)) fn();
    },delay);
  }

  // Unlock on timeout, cancellation or a missing quote. No new market actions in those cases.
  waitFor(step) {
    this.actionStep = step;
    clearTimeout(this.watchdog);
    const sale = this.sale;
    this.watchdog = setTimeout(() => {
      if (this.sale === sale) this.stop();
    },30000);
  }

  getPriceForItemQuantity(item, qty, prices) {
    if (!Array.isArray(prices)) return 0;
    if (qty === 100) return prices[2] ?? (prices[1] != null ? prices[1]*10 : prices[0]*100);
    if (qty === 10) return prices[1] ?? prices[0]*10;
    return 0;
  }

  inventory() {
    return Object.values(this.window.gui?.playerData?.inventory?.objects || {}).filter(Boolean);
  }

  unchanged() {
    const item = this.currentItem;
    const live = item && this.inventory().find(o => o.objectUID === item.objectUID);
    return live && live.objectGID === item.objectGID && live.quantity === item.quantity &&
      live.position === item.position && this.wantToSell.includes(item.objectGID);
  }

  sellThen(callback, allowed = () => true) {
    const profile = this.window.Dofucks.profileId;
    if (profile === null || this.isSelling || !allowed() || this.window.Dofucks.isLocked) return;
    const stacks = [];
    const inventory = this.inventory();
    for (const [uid,record] of this.pending) {
      const live = inventory.find(obj => obj.objectUID === uid);
      if (!live || profile !== record.profile || live.quantity !== record.quantity || live.objectGID !== record.objectGID) {
        this.pending.delete(uid);
      }
    }
    for (const id of new Set(this.wantToSell)) {
      const obj = inventory.find(o => o.objectGID === id && o.objectUID != null && !this.pending.has(o.objectUID)
        && Number.isSafeInteger(o.quantity) && o.quantity >= (this.canSellByTen ? 10 : 100));
      if (obj?.item?.typeId == null) continue;
      const {objectGID,objectUID,quantity,position} = obj;
      stacks.push({objectGID,objectUID,quantity,position,typeId:obj.item.typeId});
    }
    this.sale = {profile,allowed,callback,stacks};
    this.isSelling = true;
    this.window.Dofucks.isLocked = true;
    this.later(1000,()=>this.next());
  }

  next() {
    this.currentItem = this.sale.stacks.shift();
    if (!this.currentItem) {
      const {callback} = this.sale;
      this.stop();
      callback?.();
      return;
    }
    if (!this.unchanged()) return this.stop();
    this.currentItemPrices = [];
    this.waitFor(2);
    this.window.dofus.sendMessage('NpcGenericActionRequestMessage', {
      npcId:0,npcActionId:6,npcMapId:this.window.gui.playerData.position.mapId
    });
    if (this.valid(this.sale)) this.window.dofus.sendMessage('ExchangeBidHouseTypeMessage',{type:this.currentItem.typeId});
  }

  leave() {
    this.waitFor(6);
    this.window.dofus.sendMessage('LeaveDialogRequestMessage');
  }

  ExchangeTypesExchangerDescriptionForUserMessage(e) {
    if (this.actionStep !== 2 || !this.valid(this.sale)) return;
    this.waitFor('readingTypes');
    this.later(random.integer(1000,3500),()=>{
      if (!this.unchanged()) return this.stop();
      const id = this.currentItem.objectGID;
      if (!e.typeDescription?.includes(id)) return this.leave();
      this.waitFor(3);
      this.window.dofus.sendMessage('ExchangeBidHouseListMessage',{id});
    });
  }

  ExchangeTypesItemsExchangerDescriptionForUserMessage(e) {
    if (this.actionStep !== 3 || !this.valid(this.sale)) return;
    this.waitFor('readingPrices');
    this.later(random.integer(500,1000),()=>{
      if (!this.unchanged()) return this.stop();
      const quote = e.itemTypeDescriptions?.[0];
      if (!quote?.prices?.length) return this.leave();
      this.currentItemPrices = quote.prices.slice();
      this.waitFor(4);
      this.window.dofus.sendMessage('LeaveDialogRequestMessage');
      if (!this.valid(this.sale)) return;
      this.waitFor(5);
      this.window.dofus.sendMessage('NpcGenericActionRequestMessage',{
        npcId:0,npcActionId:5,npcMapId:this.window.gui.playerData.position.mapId
      });
    });
  }

  ExchangeStartedBidSellerMessage() {
    if (this.actionStep !== 5 || !this.valid(this.sale)) return;
    this.waitFor('selling');
    this.later(random.integer(1000,2000),()=>this.nextLot());
  }

  nextLot() {
    const item = this.currentItem;
    const quantity = item.quantity >= 100 ? 100 : (this.canSellByTen && item.quantity >= 10 ? 10 : 0);
    if (!quantity || !this.unchanged()) return this.leave();
    const price = this.getPriceForItemQuantity(item,quantity,this.currentItemPrices) - 1;
    if (!Number.isSafeInteger(price) || price < 1) return this.leave();
    this.waitFor('selling');
    this.later(random.integer(500,1500),()=>{
      if (!this.unchanged()) return this.leave();
      const {objectUID,objectGID} = item;
      this.pending.set(objectUID,{profile:this.sale.profile,objectGID,quantity:item.quantity});
      item.quantity -= quantity;
      this.window.dofus.sendMessage('ExchangeObjectMovePricedMessage',{objectUID,quantity,price});
      if (this.valid(this.sale)) this.later(500,()=>this.nextLot());
    });
  }

  ExchangeLeaveMessage() {
    if (!this.valid(this.sale)) return;
    if (this.actionStep === 4 || this.actionStep === 5) return;
    if (this.actionStep !== 6) return this.stop();
    this.waitFor('advancing');
    this.later(random.integer(1000,1500),()=>this.next());
  }
}

export default Seller;
