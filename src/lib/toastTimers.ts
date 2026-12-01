// Auto-dismiss timers for toasts that pause while the pointer or keyboard focus is on the toast stack (WCAG 2.2.1:
// people get to finish reading or reach a toast's button). Resuming keeps each toast's remaining time, never less
// than RESUME_MIN_MS, so a toast doesn't vanish the instant the pointer leaves.
export const RESUME_MIN_MS = 1500;

interface Timer {
  handle?: ReturnType<typeof setTimeout>;
  remaining: number;
  started: number;
}

export function createToastTimers(dismiss: (id: number) => void) {
  const timers = new Map<number, Timer>();
  let paused = false;
  const run = (id: number, t: Timer) => {
    t.started = Date.now();
    t.handle = setTimeout(() => {
      timers.delete(id);
      dismiss(id);
    }, t.remaining);
  };
  return {
    add(id: number, ms: number) {
      const t: Timer = { remaining: ms, started: 0 };
      timers.set(id, t);
      if (!paused) run(id, t);
    },
    clear(id: number) {
      const t = timers.get(id);
      if (t?.handle) clearTimeout(t.handle);
      timers.delete(id);
    },
    pause() {
      if (paused) return;
      paused = true;
      const now = Date.now();
      for (const t of timers.values()) {
        if (!t.handle) continue;
        clearTimeout(t.handle);
        t.handle = undefined;
        t.remaining = Math.max(0, t.remaining - (now - t.started));
      }
    },
    resume() {
      if (!paused) return;
      paused = false;
      for (const [id, t] of timers) {
        t.remaining = Math.max(t.remaining, RESUME_MIN_MS);
        run(id, t);
      }
    },
  };
}
