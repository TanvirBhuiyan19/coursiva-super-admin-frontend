import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLeaveWarning } from './useLeaveWarning';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useBackdropExit } from './motion';

/** Open overlays, innermost last: only the top one answers Escape and traps Tab (a prompt over a dialog). */
const stack: symbol[] = [];

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal behaviour: Escape closes, Tab is trapped inside the panel, the page behind stops scrolling,
 * initial focus goes to the first field (or [data-autofocus]) and returns to the trigger on close.
 */
function useOverlay(onClose: () => void) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = panel.current;
    const self = Symbol('overlay');
    stack.push(self);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== self) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    const target = el?.querySelector<HTMLElement>('[data-autofocus]') ?? el?.querySelector<HTMLElement>('input, select, textarea') ?? el;
    target?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      stack.splice(stack.indexOf(self), 1);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus({ preventScroll: true });
    };
  }, []);
  return panel;
}

interface OverlayProps {
  onClose: () => void;
  children: ReactNode;
  /** Accessible name for the dialog. */
  label: string;
  width?: number;
  /**
   * The panel holds input that hasn't been saved. Escape and a backdrop click then ask "Discard changes?"
   * instead of closing, and closing the tab shows the browser's leave prompt. Buttons that call onClose
   * themselves (Cancel, Save) are deliberate and close straight away.
   */
  dirty?: boolean;
}

/** Escape/backdrop close for an overlay: straight through, or via the discard prompt while `dirty`. */
function useGuardedClose(onClose: () => void, dirty: boolean | undefined) {
  const [asking, setAsking] = useState(false);
  useLeaveWarning(!!dirty);
  const request = () => (dirty ? setAsking(true) : onClose());
  const prompt = asking ? <DiscardPrompt onKeep={() => setAsking(false)} onDiscard={onClose} /> : null;
  return { request, prompt };
}

function DiscardPrompt({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  const tc = useCommonT();
  return (
    <Modal onClose={onKeep} label={tc('unsaved.closeTitle')} width={400}>
      <h2 className="modal-title">{tc('unsaved.closeTitle')}</h2>
      <p className="t-sm muted" style={{ margin: '6px 0 18px' }}>
        {tc('unsaved.closeBody')}
      </p>
      <div className="hstack" style={{ justifyContent: 'flex-end', gap: 10 }}>
        <button type="button" className="btn btn--lg" data-autofocus onClick={onKeep}>
          {tc('unsaved.keepEditing')}
        </button>
        <button type="button" className="btn btn--danger btn--lg" onClick={onDiscard}>
          {tc('unsaved.discardClose')}
        </button>
      </div>
    </Modal>
  );
}

/** Motion: enters with modalIn (motion.css); on close an inert copy fades and shrinks out (`exits.modal`, ./exit). */
export function Modal({ onClose, width = 460, children, label, top, dirty }: OverlayProps & { top?: boolean }) {
  const close = useGuardedClose(onClose, dirty);
  const panel = useOverlay(close.request);
  useBackdropExit(panel, 'modal');
  return createPortal(
    // Backdrop click closes; keyboard users close with Escape (handled in useOverlay).
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div className={top ? 'scrim scrim--top' : 'scrim scrim--center'} onMouseDown={(e) => e.target === e.currentTarget && close.request()}>
      <div ref={panel} tabIndex={-1} className="modal" role="dialog" aria-modal="true" aria-label={label} style={{ width }}>
        {children}
      </div>
      {close.prompt}
    </div>,
    document.body,
  );
}

/** Motion: glides in from the edge (motion.css); on close an inert copy slides back out (`exits.drawer`, ./exit). */
export function Drawer({ onClose, width = 400, children, label, dirty }: OverlayProps) {
  const close = useGuardedClose(onClose, dirty);
  const panel = useOverlay(close.request);
  useBackdropExit(panel, 'drawer');
  return createPortal(
    // Backdrop click closes; keyboard users close with Escape (handled in useOverlay).
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div className="scrim scrim--right" onMouseDown={(e) => e.target === e.currentTarget && close.request()}>
      <div ref={panel} tabIndex={-1} className="drawer" role="dialog" aria-modal="true" aria-label={label} style={{ width }}>
        {children}
      </div>
      {close.prompt}
    </div>,
    document.body,
  );
}
