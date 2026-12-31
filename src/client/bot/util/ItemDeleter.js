var random = require('random-js')();

class ItemDeleter {
  constructor(win) {
    this.window = win;
    this.timeBetweenDeleteMin = 500;
    this.timeBetweenDeleteMax = 1000;
    this._wantToDelete = [];
    this.batch = null;
    this.sent = new Map();
  }

  get wantToDelete() { return this._wantToDelete; }
  set wantToDelete(ids) {
    // Any change cancels the old snapshot, even if the user later reselects an item.
    this.cancelPending();
    this._wantToDelete = Array.isArray(ids) ? ids.slice() : [];
  }

  cancelPending() {
    const batch = this.batch;
    if (!batch) return;
    clearTimeout(batch.timer);
    this.batch = null;
    batch.callback?.(false,true);
  }

  cancel() {
    this.cancelPending();
    this.sent.clear();
  }

  cancelAutomatic() {
    if (this.batch?.automatic) this.cancelPending();
  }

  inventory() {
    return Object.values(this.window.gui?.playerData?.inventory?.objects || {}).filter(Boolean);
  }

  deleteThen(itemsToDelete, callback, allowed) {
    const automatic = typeof allowed === 'function';
    const profile = this.window.Dofucks.profileId;
    if (this.batch || profile === null || (automatic && !allowed())) {
      callback?.(false,true);
      return;
    }
    const list = itemsToDelete || this.wantToDelete;
    const inventory = this.inventory();
    // Do not repeat a request just because a slow inventory still shows the old stack.
    const current = new Map(inventory.map(obj => [obj.objectUID, obj]));
    for (const [uid, stack] of this.sent) {
      const live = current.get(uid);
      if (!live || live.quantity !== stack.quantity || live.objectGID !== stack.objectGID) this.sent.delete(uid);
    }
    const queue = [];
    let pending = false;
    for (const obj of inventory) {
      if (!list.includes(obj.objectGID) || !Number.isSafeInteger(obj.position) || obj.position <= 15 || obj.objectUID == null ||
          !Number.isSafeInteger(obj.quantity) || obj.quantity <= 0) continue;
      if (this.sent.has(obj.objectUID)) { pending = true; continue; }
      const {objectUID, objectGID, quantity, position} = obj;
      queue.push({objectUID,objectGID,quantity,position});
    }
    const batch = this.batch = {automatic,callback,changed:pending};
    const valid = () => {
      if (this.batch !== batch) return false;
      if (this.window.Dofucks.profileId !== profile || (automatic && !allowed())) {
        this.cancelPending();
        return false;
      }
      return true;
    };
    const next = () => {
      if (!valid()) return;
      const stack = queue.shift();
      if (!stack) {
        this.batch = null;
        callback?.(batch.changed);
        return;
      }
      batch.timer = setTimeout(() => {
        if (!valid()) return;
        const {objectUID,objectGID,quantity,position} = stack;
        const live = this.inventory().find(item => item.objectUID === objectUID);
        if (live && live.objectGID === objectGID && live.quantity === quantity &&
            Number.isSafeInteger(live.position) && live.position === position && live.position > 15 && list.includes(objectGID) &&
            !this.sent.has(objectUID)) {
          batch.changed = true;
          this.sent.set(objectUID,stack);
          this.window.dofus.sendMessage('ObjectDeleteMessage', {objectUID,quantity});
        }
        if (this.batch === batch) batch.timer = setTimeout(next,100);
      },random.integer(this.timeBetweenDeleteMin,this.timeBetweenDeleteMax));
    };
    next();
  }
}

export default ItemDeleter;

