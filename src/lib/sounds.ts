/**
 * UI sound effects (backend-golang/docs/ui-sounds.md). The same file is copied into every app (console, dashboard,
 * school site, marketing site): keep the copies identical.
 *
 * Sounds are synthesised with Web Audio — nothing is downloaded, and the AudioContext is only created inside a click
 * (a user gesture), so browsers' autoplay rules are met. The platform decides whether sounds play on a surface
 * (`configureSounds` from the API's `ui_sounds`); each person can mute them on their device (`setSoundsMuted`).
 */

export type SoundVoice = 'tap' | 'toggle' | 'success';

export interface SoundConfig {
  enabled: boolean;
  /** 5–100 (console → Settings → Sound effects). */
  volume: number;
}

export const SOUNDS_STORAGE_KEY = 'coursiva.sounds';

const THROTTLE_MS = 45;

const CLICKABLE = [
  'button',
  'a[href]',
  'summary',
  'input[type="checkbox"]',
  'input[type="radio"]',
  ...['button', 'tab', 'switch', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'checkbox', 'radio'].map(
    (r) => `[role="${r}"]`,
  ),
].join(',');

const TOGGLES =
  'input[type="checkbox"],input[type="radio"],[role="tab"],[role="switch"],[role="checkbox"],[role="radio"],[role="menuitemcheckbox"],[role="menuitemradio"]';

const TEXT_ENTRY =
  'textarea,select,[contenteditable=""],[contenteditable="true"],input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"])';

let config: SoundConfig = { enabled: false, volume: 40 };
let audio: AudioContext | null = null;
let lastAt = 0;
const listeners = new Set<() => void>();

/** Applies the platform's `ui_sounds` for this surface (missing/invalid → off). */
export function configureSounds(next: Partial<SoundConfig> | null | undefined): void {
  const volume = Number(next?.volume);
  config = {
    enabled: next?.enabled === true,
    volume: Number.isFinite(volume) ? Math.min(100, Math.max(5, Math.round(volume))) : 40,
  };
}

export function soundsConfig(): SoundConfig {
  return config;
}

/** This device's choice (Settings → Sound effects); sounds are on unless muted here. */
export function soundsMuted(): boolean {
  try {
    return localStorage.getItem(SOUNDS_STORAGE_KEY) === 'off';
  } catch {
    // No storage (SSR, or blocked in private mode).
    return false;
  }
}

export function setSoundsMuted(muted: boolean): void {
  try {
    localStorage.setItem(SOUNDS_STORAGE_KEY, muted ? 'off' : 'on');
  } catch {
    // Storage blocked (private mode): the choice lasts for this page only.
    memoryMuted = muted;
  }
  listeners.forEach((l) => l());
}

let memoryMuted: boolean | null = null;

/** `useSyncExternalStore(subscribeSoundsMuted, isSoundsMuted, () => false)`. Follows other tabs too. */
export function subscribeSoundsMuted(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === SOUNDS_STORAGE_KEY) listener();
  };
  // No window during SSR: then only this page's own changes are followed.
  const win = typeof window === 'undefined' ? null : window;
  win?.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    win?.removeEventListener('storage', onStorage);
  };
}

export function isSoundsMuted(): boolean {
  return memoryMuted ?? soundsMuted();
}

function context(): AudioContext | null {
  if (audio) return audio;
  const Ctor =
    (globalThis as { AudioContext?: typeof AudioContext }).AudioContext ??
    (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    audio = new Ctor({ latencyHint: 'interactive' });
  } catch {
    return null;
  }
  return audio;
}

/** One soft note: a sine/triangle with a 2 ms attack and an exponential tail, optionally gliding in pitch. */
function note(
  ac: AudioContext,
  out: AudioNode,
  at: number,
  o: { type: OscillatorType; from: number; to?: number; glide?: number; peak: number; decay: number },
): void {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.from, at);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + (o.glide ?? o.decay));
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(o.peak, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + o.decay);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + o.decay + 0.02);
}

/** Plays a voice if the platform enabled sounds here and this device hasn't muted them. Never throws. */
export function playSound(voice: SoundVoice): void {
  if (!config.enabled || isSoundsMuted()) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  const now = Date.now();
  if (voice !== 'success' && now - lastAt < THROTTLE_MS) return;
  lastAt = now;
  const ac = context();
  if (!ac) return;
  try {
    if (ac.state === 'suspended') void ac.resume();
    // Perceived loudness: a gentle curve, and a low ceiling — these are cues, not notifications.
    const master = ac.createGain();
    master.gain.value = Math.pow(config.volume / 100, 1.5) * 0.6;
    const tone = ac.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 4200;
    tone.connect(master).connect(ac.destination);
    const t = ac.currentTime + 0.005;
    if (voice === 'tap') {
      // A soft, rounded tick: a short downward glide.
      note(ac, tone, t, { type: 'triangle', from: 1650, to: 1050, glide: 0.03, peak: 0.22, decay: 0.06 });
    } else if (voice === 'toggle') {
      // Two quick rising blips.
      note(ac, tone, t, { type: 'sine', from: 880, peak: 0.2, decay: 0.05 });
      note(ac, tone, t + 0.045, { type: 'sine', from: 1320, peak: 0.18, decay: 0.07 });
    } else {
      // A light two-note chime (a fifth).
      note(ac, tone, t, { type: 'sine', from: 1046.5, peak: 0.16, decay: 0.32 });
      note(ac, tone, t + 0.08, { type: 'sine', from: 1568, peak: 0.14, decay: 0.42 });
    }
  } catch {
    // Audio is a nicety: never break a click.
  }
}

function voiceFor(target: EventTarget | null): SoundVoice | null {
  if (!(target instanceof Element)) return null;
  if (target.closest('[data-sound="off"]')) return null;
  const el = target.closest(CLICKABLE);
  if (!el) return null;
  if (el.matches(TEXT_ENTRY)) return null;
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('fieldset:disabled')) return null;
  return el.matches(TOGGLES) ? 'toggle' : 'tap';
}

/** One delegated listener for the whole page; returns the cleanup. Safe to call during SSR (no-op). */
export function installClickSounds(): () => void {
  if (typeof document === 'undefined') return () => {};
  const onClick = (e: MouseEvent) => {
    const voice = voiceFor(e.target);
    if (voice) playSound(voice);
  };
  document.addEventListener('click', onClick, { capture: true, passive: true });
  return () => document.removeEventListener('click', onClick, { capture: true });
}
