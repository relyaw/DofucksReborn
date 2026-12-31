class Queue {
  constructor(win) {
    this.window = win;
    this.queue = [];
    this.isBusy = false;
    this.stopped = false;
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.sleepTimer);
    this.queue.length = 0;
  }

  schedule() {
    if (this.stopped || this.timer || this.isBusy || !this.queue.length) return;
    this.timer = setTimeout(() => { this.timer = null; this.start(); }, 500);
  }

  start() {
    if (this.queue.length && !this.isBusy) {
      this.isBusy = true;
      console.debug("[QUEUE] Begin action");
      this.processAction(this.queue[0]);
    }

  }

  finishAction() {
    this.queue.splice(0, 1);
    this.isBusy = false;
    this.schedule();
  }

  processAction(queued) {
    queued.action(queued.params);
    if (queued.eventToWait) {
      queued.waitFrom.once(queued.eventToWait, (e) => {
        console.debug("[QUEUE] Finish action (and waiting "+queued.sleep+" ms)");
        if (this.stopped) return;
        this.sleepTimer = setTimeout(() => {
          this.finishAction();
          if (queued.callback) {
            queued.callback(e);
          }
        }, queued.sleep);
      });
    } else {
      this.finishAction();
    }
  }

  add(action, params, callback, eventToWait, waitFrom, sleep) {
    sleep = sleep ? sleep : 200;
    this.queue.push({
      action: action,
      params: params,
      callback: callback,
      eventToWait: eventToWait,
      waitFrom: waitFrom ? waitFrom : this.window.isoEngine,
      sleep: sleep
    });
    this.schedule();
  }
}

export default Queue;
