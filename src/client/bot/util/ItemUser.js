var random = require('random-js')();

class ItemUser {
  constructor(win) {
    this.window = win;
    this.timeBetweenUseMin = 500;
    this.timeBetweenUseMax = 1000;
    this.resourceDropItems = [7941, 7942, 7943, 7944, 7945, 7946, 7947, 7948, 7949, 7950, 7951, 7952, 7953, 7954, 7955, 7956, 7957, 7958, 7959, 7960, 7961,
      7962, 7963, 7964, 7965, 7966, 7967, 7968, 7969, 7970, 7971, 7972, 7973, 7974, 7975, 7976, 7977, 7978, 7979, 7980, 7981, 7982, 7983, 7984, 7985, 7986,
      7987, 7988, 7989, 7990, 7991, 7992, 7993, 7994, 7995, 7996, 8081, 11103, 11112];
  }

  cancel() {
    clearTimeout(this.batch?.timer);
    this.batch = null;
  }

  useThen(itemsToUse, callback, allowed = () => true) {
    const profile = this.window.Dofucks.profileId;
    if (profile === null || !allowed()) return;
    this.cancel();
    const inventory = () => Object.values(this.window.gui?.playerData?.inventory?.objects || {}).filter(Boolean);
    const ids = itemsToUse || this.resourceDropItems;
    const stacks = inventory().filter(o => ids.includes(o.objectGID) && o.objectUID != null &&
      Number.isSafeInteger(o.quantity) && o.quantity > 0).map(({objectUID,objectGID,quantity})=>({objectUID,objectGID,quantity}));
    const batch = this.batch = {};
    const valid = () => {
      if (this.batch !== batch) return false;
      if (this.window.Dofucks.profileId !== profile || !allowed()) {
        this.cancel();
        return false;
      }
      return true;
    };
    // At most one timer. Do not consume another unit until the inventory reflects the previous action.
    const next = () => {
      if (!valid()) return;
      const stack = stacks[0];
      if (!stack) {
        this.batch = null;
        callback?.();
        return;
      }
      batch.timer = setTimeout(() => {
        if (!valid()) return;
        const live = inventory().find(item => item.objectUID === stack.objectUID);
        if (live && live.objectGID === stack.objectGID && live.quantity === stack.quantity && ids.includes(stack.objectGID)) {
          stack.quantity--;
          this.window.dofus.sendMessage('ObjectUseMessage', {objectUID:stack.objectUID});
        } else {
          stack.quantity = 0;
        }
        if (!stack.quantity) stacks.shift();
        if (this.batch === batch) batch.timer = setTimeout(next,100);
      }, random.integer(this.timeBetweenUseMin,this.timeBetweenUseMax));
    };
    next();
  }
}

export default ItemUser;
