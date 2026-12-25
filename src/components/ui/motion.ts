import { useLayoutEffect, type RefObject } from 'react';
import type * as ExitModule from './exit';

// Script-side motion helpers. CSS (styles/motion.css) does the work wherever it can; these cover what CSS can't: exits
// of conditionally rendered overlays, FLIP moves, skeleton swaps and "start when scrolled into view". Timings mirror the
// --dur-* / --ease-* tokens in motion.css. Every helper is a no-op when the user prefers reduced motion or the
// environment has no Web Animations API (jsdom), so correctness never depends on an animation running or finishing.

/** --dur-micro / --dur-short / --dur-medium / --dur-long / --dur-draw. */
export const DUR = { micro: 120, short: 180, medium: 240, long: 320, draw: 700 } as const;
/** Delay between items arriving together (`.fx-fresh` in motion.css). */
export const STAGGER = 40;
/** --ease-out / --ease-in. */
export const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';
/** Departures are shorter than arrivals (~65% of the matching entrance). */
export const EXIT = { short: Math.round(DUR.short * 0.65), medium: Math.round(DUR.medium * 0.65), long: Math.round(DUR.long * 0.65) };

const REDUCE = '(prefers-reduced-motion: reduce)';

/** True when motion is wanted and the Web Animations API exists. */
export function canAnimate(): boolean {
  if (typeof window === 'undefined' || typeof Element === 'undefined') return false;
  if (typeof Element.prototype.animate !== 'function') return false;
  return !(typeof window.matchMedia === 'function' && window.matchMedia(REDUCE).matches);
}

/* ---------- Exits (the copy-and-animate code lives in ./exit, loaded on first use) ---------- */

export type ExitKind = 'modal' | 'drawer' | 'popover';
let exitModule: typeof ExitModule | null = null;
let exitLoading: Promise<unknown> | null = null;
/** Starts loading the exit code (once) when an overlay opens; by the time it closes, it is there. */
function loadExits() {
  if (exitModule || exitLoading || !canAnimate()) return;
  exitLoading = import('./exit').then(
    (m) => (exitModule = m),
    () => (exitLoading = null),
  );
}
/** Plays the exit for `el` if the exit code has arrived (otherwise the overlay simply goes, as without motion). */
function exit(el: HTMLElement, kind: ExitKind) {
  if (exitModule && canAnimate()) exitModule.playExit(el, exitModule.exits[kind]);
}

/**
 * Plays an exit when the component unmounts, on a copy of the panel's parent (its backdrop), so scrim and panel leave
 * together. The element is resolved at mount, while the tree is attached.
 */
export function useBackdropExit(panel: RefObject<HTMLElement | null>, kind: ExitKind): void {
  useLayoutEffect(() => {
    const el = panel.current?.parentElement;
    loadExits();
    return () => {
      if (el) exit(el, kind);
    };
  }, [panel, kind]);
}

/** Ref callback (React 19 ref cleanup) for menus and popovers: fade back toward the anchor on close. Module-level, so stable. */
export const popoverExitRef = (el: HTMLElement | null) => {
  if (!el) return undefined;
  loadExits();
  return () => exit(el, 'popover');
};

/* ---------- List rows: every new set of rows opens top to bottom ---------- */

interface RowGroup {
  /** The group has shown rows before (its first batch has played). */
  primed: boolean;
  batch: HTMLElement[];
}
const rowGroups = new WeakMap<Node, RowGroup>();
const rowSeen = new WeakSet<HTMLElement>();
/** Rows from this index on are almost always below the fold: they appear without motion. */
export const ROW_ANIMATE_MAX = 24;
/** Each row opens 30ms after the one above it, up to this row; the rows after it open with it. */
export const ROW_STAGGER = 30;
export const ROW_STAGGER_CAP = 8;
/** A later batch smaller than this is a few new items after a refetch, not a new set of rows (a page, a filter result). */
export const ROW_SWAP_MIN = 4;

function openRows(rows: HTMLElement[]) {
  rows.forEach((row, i) => {
    if (!row.isConnected || i >= ROW_ANIMATE_MAX) return;
    row.animate(
      [
        { opacity: 0, transform: 'translateY(4px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: DUR.medium, delay: Math.min(i, ROW_STAGGER_CAP) * ROW_STAGGER, easing: EASE_OUT, fill: 'backwards' },
    );
  });
}

function freshRows(rows: HTMLElement[]) {
  rows.forEach((row, i) => {
    if (!row.isConnected) return;
    row.animate(
      [
        { opacity: 0, transform: 'translateY(-6px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: DUR.long, delay: i * STAGGER, easing: EASE_OUT, fill: 'backwards' },
    );
  });
}

/**
 * Registers a list row that just mounted. Rows mounting in the same commit form a batch per parent (a table body, a
 * list), in document order:
 * - the parent's first batch (first load, a tab switch that mounts a new table) opens top to bottom: each row fades and
 *   rises in 30ms after the one above it (capped at 8 rows of delay; rows from index 24 on appear without motion);
 * - a later large batch (a page change, a new filter or search result) opens top to bottom the same way;
 * - a later small batch (a few new items after a refetch) gets the dashboard's "fresh" fade-down.
 * Rows that only move (sorting) don't remount, so they never animate. Nothing plays under reduced motion.
 */
export function enterRow(el: HTMLElement): void {
  if (rowSeen.has(el)) return; // StrictMode re-runs effects and ref callbacks
  rowSeen.add(el);
  const parent = el.parentNode;
  if (!parent) return;
  let group = rowGroups.get(parent);
  if (!group) {
    group = { primed: false, batch: [] };
    rowGroups.set(parent, group);
  }
  group.batch.push(el);
  if (group.batch.length > 1) return;
  const g = group;
  queueMicrotask(() => {
    const rows = g.batch;
    g.batch = [];
    const first = !g.primed;
    g.primed = true;
    if (!canAnimate()) return;
    if (first || rows.length >= ROW_SWAP_MIN) openRows(rows);
    else freshRows(rows);
  });
}

/**
 * Ref callback giving a row that isn't a `TRow` (a `<tr>`, an `<li>` in a table-like list) the same entrance as
 * `enterRow`. Module-level, so stable: React calls it once when the row mounts.
 */
export const enterRowRef = (el: HTMLElement | null): void => {
  if (el) enterRow(el);
};

/* ---------- Skeleton → content ---------- */

/**
 * When the skeleton in `ref` unmounts, whatever replaces it in the same parent fades in (--dur-short). Elements already
 * running an entrance (the page cascade) are left to it; a skeleton whose parent left too does nothing.
 */
export function useSkeletonSwap(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (!el || !canAnimate()) return;
      const parent = el.parentElement;
      if (!parent) return;
      const before = new Set(parent.children);
      queueMicrotask(() => {
        if (el.isConnected || !parent.isConnected) return;
        const fresh = [...parent.children].filter((c): c is HTMLElement => !before.has(c) && c instanceof HTMLElement);
        // Reads (running animations) for every element, then the writes.
        const idle = fresh.filter((c) => !c.getAnimations().length);
        for (const c of idle) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DUR.short, easing: EASE_OUT });
      });
    };
  }, [ref]);
}

/* ---------- Start an intro when scrolled into view ---------- */

// One IntersectionObserver for every waiting chart/meter. An element waits with `data-fx-wait` (its CSS intro is paused
// at the first frame); when it scrolls into view the attribute comes off and it is no longer observed. The observer is
// disconnected as soon as nothing is waiting. Without motion (or without IO) nothing waits.
let io: IntersectionObserver | null = null;
const waiting = new Set<Element>();

function release(el: Element) {
  el.removeAttribute('data-fx-wait');
  waiting.delete(el);
  io?.unobserve(el);
  if (!waiting.size) {
    io?.disconnect();
    io = null;
  }
}

/** Ref callback: hold this element's CSS intro until it is on screen. Module-level, so stable across renders. */
export const revealRef = (el: Element | null) => {
  if (!el || typeof IntersectionObserver !== 'function' || !canAnimate()) return undefined;
  io ??= new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) release(e.target);
  });
  el.setAttribute('data-fx-wait', '');
  waiting.add(el);
  io.observe(el);
  return () => {
    if (waiting.has(el)) release(el);
  };
};
