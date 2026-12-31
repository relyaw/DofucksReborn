class FpsManipulator {
  constructor(win) {
    this.window = win;
    this.active = false;
    this.background = false;
    this.fps = 25;
    this.pending = new Map();
    this.nextId = 0;
    this.last = -Infinity;
    this.timer = null;
    this.flush = this.flush.bind(this);
  }

  start() {
    if (this.active) return;
    this.active = true;
    const win = this.window;
    this.nativeRequest = win.requestAnimationFrame;
    this.nativeCancel = win.cancelAnimationFrame;
    win.requestAnimationFrame = this.request = callback => {
      // Negative handles distinguish our callbacks from native handles created before startup.
      const id = --this.nextId;
      this.pending.set(id, callback);
      this.schedule();
      return id;
    };
    win.cancelAnimationFrame = this.cancel = id => {
      if (id >= 0) return this.nativeCancel?.call(win,id);
      this.pending.delete(id);
      if (!this.pending.size) this.clearTimer();
    };
  }

  clearTimer() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  setFps(value) {
    const fps = Number(value);
    if (!Number.isFinite(fps) || fps < 1 || fps > 60 || this.fps === fps) return;
    this.fps = fps;
    this.clearTimer();
    this.schedule();
  }

  setBackground(background) {
    if (this.background === background) return;
    this.background = background;
    this.clearTimer();
    this.schedule();
  }

  schedule() {
    if (!this.active || this.timer !== null || !this.pending.size || this.drawing) return;
    const rate = this.background ? Math.min(8, this.fps) : this.fps;
    const wait = 1000/rate - (performance.now() - this.last);
    this.timer = setTimeout(this.flush, Math.max(0,Math.round(wait)));
  }

  flush() {
    this.timer = null;
    if (!this.active) return;
    this.drawing = true;
    this.last = performance.now();
    try {
      const stamp = this.window.performance.now();
      // Callbacks requested during this frame belong to the next frame.
      const boundary = this.nextId;
      for (const [id, callback] of this.pending) {
        if (id < boundary || !this.active) break;
        this.pending.delete(id);
        try { callback.call(this.window, stamp); }
        catch (err) { console.error('[FPS]', err); }
      }
    } finally {
      this.drawing = false;
      this.schedule();
    }
  }

  stop() {
    this.active = false;
    this.clearTimer();
    this.pending.clear();
    const win = this.window;
    if (this.request && win.requestAnimationFrame === this.request) win.requestAnimationFrame = this.nativeRequest;
    if (this.cancel && win.cancelAnimationFrame === this.cancel) win.cancelAnimationFrame = this.nativeCancel;
  }
}

export default FpsManipulator;
