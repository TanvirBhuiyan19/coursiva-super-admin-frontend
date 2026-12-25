// Accessible drag-and-drop reordering of a list (native HTML5 drag and drop, no library), the pattern of dnd-kit /
// Atlassian's sortable lists: a visible drag handle on each row; pointer users drag the handle onto another row,
// keyboard users focus the handle, press Space/Enter to pick the row up, move it with the arrow keys, Space/Enter to
// drop and Escape to cancel, with every step announced in a live region. Keep ReorderButtons (or the row's own up/down
// buttons) beside it as the always-available fallback (WCAG 2.5.7). Identical in super-admin and tenant-dashboard.
import { useId, useLayoutEffect, useRef, useState, type DragEvent, type HTMLAttributes, type KeyboardEvent } from 'react';
import { cx } from '@/lib/cx';
import { useT as useCommonT } from '@/lib/i18n/common';

interface Options {
  /** Stable keys of the rows, in their current order. */
  keys: readonly string[];
  /** The row's name in announcements and the handle's label ("Section 2: Refunds"). */
  name: (index: number) => string;
  /** Move the row at `from` to `to` (the caller reorders, e.g. with moveItem). */
  onMove: (from: number, to: number) => void;
  disabled?: boolean;
}

type Over = { index: number; after: boolean } | null;
const DRAG_TYPE = 'application/x-coursiva-reorder';

const lowerHalf = (e: DragEvent<HTMLElement>) => {
  const r = e.currentTarget.getBoundingClientRect();
  return r.height > 0 && e.clientY > r.top + r.height / 2;
};

export function useDragReorder({ keys, name, onMove, disabled }: Options) {
  const tc = useCommonT();
  const [dragging, setDragging] = useState<string | null>(null);
  // The dragged row, set synchronously: the first dragover can arrive before React re-renders with `dragging`.
  const dragged = useRef<string | null>(null);
  const [over, setOver] = useState<Over>(null);
  /** Keyboard pick-up: the row's key and where it started (Escape puts it back there). */
  const [grabbed, setGrabbed] = useState<{ key: string; origin: number } | null>(null);
  const [message, setMessage] = useState('');
  const focusKey = useRef<string | null>(null);
  const instructionsId = useId();
  const count = keys.length;
  const announce = (text: string) => setMessage(text);

  // The moved row's handle keeps the focus however React reorders the DOM.
  useLayoutEffect(() => {
    const key = focusKey.current;
    if (!key) return;
    focusKey.current = null;
    document.querySelector<HTMLElement>(`[data-drag-handle="${CSS.escape(key)}"]`)?.focus();
  });

  const at = (key: string) => keys.indexOf(key);
  const reset = () => {
    dragged.current = null;
    setDragging(null);
    setOver(null);
  };

  const keyDown = (key: string) => (e: KeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    const i = at(key);
    const pos = (n: number) => ({ name: name(n), position: n + 1, count });
    if (!grabbed || grabbed.key !== key) {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setGrabbed({ key, origin: i });
        announce(tc('reorder.picked', pos(i)));
      }
      return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : e.key === 'Home' ? 0 : count - 1;
      if (to < 0 || to >= count || to === i) return;
      focusKey.current = key;
      onMove(i, to);
      announce(tc('reorder.moved', { name: name(i), position: to + 1, count }));
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      setGrabbed(null);
      announce(tc('reorder.dropped', pos(i)));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setGrabbed(null);
      if (i !== grabbed.origin) {
        focusKey.current = key;
        onMove(i, grabbed.origin);
      }
      announce(tc('reorder.cancelled', { name: name(i), position: grabbed.origin + 1, count }));
    } else if (e.key === 'Tab') {
      // Leaving the handle drops the row where it is.
      setGrabbed(null);
      announce(tc('reorder.dropped', pos(i)));
    }
  };

  /** Props for the drag handle button of the row `key`. */
  const handle = (key: string): HTMLAttributes<HTMLButtonElement> & { 'data-drag-handle': string } => {
    const i = at(key);
    const isGrabbed = grabbed?.key === key;
    return {
      'data-drag-handle': key,
      'aria-label': tc('reorder.handle', { name: name(i) }),
      'aria-roledescription': tc('reorder.roleDescription'),
      'aria-describedby': instructionsId,
      'aria-pressed': isGrabbed,
      draggable: !disabled,
      onKeyDown: keyDown(key),
      onBlur: () => {
        if (grabbed?.key !== key) return;
        // Focus moved away (a click elsewhere): the row stays where it was moved to.
        if (focusKey.current === key) return;
        setGrabbed(null);
      },
      onDragStart: (e) => {
        if (disabled) return;
        e.dataTransfer.effectAllowed = 'move';
        // A private type, not text: dropping on a field or an editor inside a row must never paste the row's name.
        e.dataTransfer.setData(DRAG_TYPE, key);
        const row = e.currentTarget.closest<HTMLElement>('[data-drag-row]');
        if (row) e.dataTransfer.setDragImage(row, 16, 16);
        dragged.current = key;
        setDragging(key);
        setGrabbed(null);
      },
      onDragEnd: reset,
    };
  };

  /** Props for the row `key` (the drop target): its class shows the dragged row and the drop line. */
  const row = (key: string): HTMLAttributes<HTMLElement> & { 'data-drag-row': string } => {
    const i = at(key);
    return {
      'data-drag-row': key,
      className: cx(
        dragging === key && 'drag-row--dragging',
        grabbed?.key === key && 'drag-row--grabbed',
        dragging != null && dragging !== key && over?.index === i && (over.after ? 'drag-row--after' : 'drag-row--before'),
      ),
      // Cancelling dragenter declares the row a drop target (HTML drag and drop).
      onDragEnter: (e) => {
        if (dragged.current != null) e.preventDefault();
      },
      onDragOver: (e) => {
        if (dragged.current == null) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const after = lowerHalf(e);
        if (over?.index !== i || over.after !== after) setOver({ index: i, after });
      },
      onDrop: (e) => {
        if (dragged.current == null) return;
        e.preventDefault();
        const from = at(dragged.current);
        const slot = i + (lowerHalf(e) ? 1 : 0);
        const to = from < slot ? slot - 1 : slot;
        reset();
        if (from < 0 || to === from) return;
        onMove(from, to);
        announce(tc('reorder.dropped', { name: name(from), position: to + 1, count }));
      },
    };
  };

  /** Render once next to the list: the handles' instructions and the live region. */
  const live = (
    <>
      <span id={instructionsId} className="sr-only">
        {tc('reorder.instructions')}
      </span>
      <span className="sr-only" role="status" aria-live="assertive" aria-atomic="true">
        {message}
      </span>
    </>
  );

  return { handle, row, live, grabbed: grabbed?.key ?? null, dragging };
}
