import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Deep links: `path?section=<id>#<card-id>`. After the target renders (pages and sections are lazy, data loads after),
 * the element named by the hash is scrolled to the middle of the view (a tall card: its top), focused and briefly ringed
 * (`[data-deeplink-target]` in ui.css: a static ring under reduced motion, a system colour under forced colours).
 *
 * - A card (`<Card id>`) or any element with an id: focused with `tabIndex=-1` (no ring for that focus; base.css).
 * - A field (`<Field anchor>` / `<SettingRow anchor>`, marked `data-deeplink-field`): its first enabled control is focused.
 *
 * `Screen` and `SectionedPage` both call `useDeepLinkTarget`; each navigation is handled once.
 */

const CONTROL =
  'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), [role="switch"], [contenteditable="true"]';
const FOCUSABLE = `${CONTROL}, a[href], [tabindex]`;
/** Give up waiting for the element after this long (a stale link, or a section the viewer can't see). */
const WAIT_MS = 8000;
/** The element must stay put this long before scrolling to it (data above it may still be loading). */
const SETTLE_MS = 160;
/** How long the ring stays. */
export const DEEP_LINK_RING_MS = 2400;

let handled = '';

const isHidden = (el: HTMLElement) => !el.isConnected || !!el.closest('[hidden], [inert], [aria-busy="true"]');

/** Scroll `el` into view, focus it (or its control) and ring it. Exported for tests and same-page links. */
export function revealTarget(el: HTMLElement) {
  const field = el.hasAttribute('data-deeplink-field') ? el.querySelector<HTMLElement>(CONTROL) : null;
  if (!field && !el.matches(FOCUSABLE)) el.tabIndex = -1;
  // jsdom (tests) has no scrollIntoView. Instant: a smooth scroll can land wrong while content above still settles.
  // A card taller than most of the view is aligned to the top instead, so its heading is what the viewer sees.
  const tall = el.getBoundingClientRect().height > window.innerHeight * 0.8;
  if ('scrollIntoView' in el) el.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'nearest' });
  (field ?? el).focus({ preventScroll: true });
  el.removeAttribute('data-deeplink-target');
  // Restart the ring when the same target is linked twice in a row (a layout read between remove and set).
  el.getBoundingClientRect();
  el.setAttribute('data-deeplink-target', '');
  window.setTimeout(() => el.removeAttribute('data-deeplink-target'), DEEP_LINK_RING_MS);
}

/** Reveal the element named by `location.hash` once it is rendered and visible (see module comment). */
export function useDeepLinkTarget() {
  const { hash, key } = useLocation();
  useEffect(() => {
    let id = '';
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }
    const token = `${key}${hash}`;
    if (!id || handled === token) return;
    const started = performance.now();
    let frame = 0;
    let lastTop = Number.NaN;
    let stableSince = 0;
    const tick = (now: number) => {
      if (handled === token) return;
      const el = document.getElementById(id);
      if (el && !isHidden(el)) {
        const top = el.getBoundingClientRect().top;
        if (top !== lastTop) {
          lastTop = top;
          stableSince = now;
        } else if (now - stableSince >= SETTLE_MS) {
          handled = token;
          revealTarget(el);
          return;
        }
      }
      if (now - started > WAIT_MS) return;
      frame = requestAnimationFrame(tick);
    };
    // A frame first: the shell's own navigation effects (scroll to top, focus #main) run before this.
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [hash, key]);
}

/** Test helper: forget which navigation was handled. */
export function resetDeepLinkForTests() {
  handled = '';
}
