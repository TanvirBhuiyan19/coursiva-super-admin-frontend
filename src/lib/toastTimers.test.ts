import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createToastTimers, RESUME_MIN_MS } from './toastTimers';

describe('toast timers', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('dismisses after its time, holds while paused, and resumes with what was left', () => {
    const dismiss = vi.fn();
    const timers = createToastTimers(dismiss);
    timers.add(1, 4800);
    vi.advanceTimersByTime(4000);
    timers.pause();
    vi.advanceTimersByTime(60_000);
    expect(dismiss).not.toHaveBeenCalled();
    timers.resume();
    vi.advanceTimersByTime(RESUME_MIN_MS - 1);
    expect(dismiss).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(dismiss).toHaveBeenCalledWith(1);
  });

  it('keeps the remaining time when it is longer than the minimum, and holds toasts added while paused', () => {
    const dismiss = vi.fn();
    const timers = createToastTimers(dismiss);
    timers.add(1, 4800);
    vi.advanceTimersByTime(1000);
    timers.pause();
    timers.add(2, 4800);
    vi.advanceTimersByTime(10_000);
    timers.resume();
    vi.advanceTimersByTime(3799);
    expect(dismiss).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(dismiss).toHaveBeenCalledWith(1);
    vi.advanceTimersByTime(1000);
    expect(dismiss).toHaveBeenCalledWith(2);
  });

  it('never fires for a cleared toast', () => {
    const dismiss = vi.fn();
    const timers = createToastTimers(dismiss);
    timers.add(1, 4800);
    timers.clear(1);
    vi.advanceTimersByTime(10_000);
    expect(dismiss).not.toHaveBeenCalled();
  });
});
