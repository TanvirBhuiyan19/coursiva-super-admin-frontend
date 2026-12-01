// The visible grip of a draggable row (DragReorder.tsx). Identical in super-admin and tenant-dashboard.
import type { HTMLAttributes } from 'react';
import { cx } from '@/lib/cx';
import { Icon } from './Icon';

/** The visible grip of a draggable row; spread `useDragReorder().handle(key)` on it. */
export function DragHandle({ className, ...props }: HTMLAttributes<HTMLButtonElement> & { 'data-drag-handle': string }) {
  return (
    <button type="button" className={cx('drag-handle', className)} {...props}>
      <Icon d="M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01" size={14} stroke={2.6} />
    </button>
  );
}
