import { useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { useDeepLinkTarget } from './deepLink';
import { enterRow } from './motion';

/** Below this, a screen is a narrow form page: same container, its content capped and kept on the shared left edge. */
const NARROW = 1000;

/**
 * Every screen shares one container width and gutter, so moving between pages never shifts the content sideways.
 * `max` only narrows form pages (under 1,000px); wider values are accepted for compatibility and use the shared width.
 */
export function Screen({ max, gap, children, label }: { max?: number; gap?: number; children: ReactNode; label?: string }) {
  // `#card-id` deep links: scroll to, focus and ring the card once it renders.
  useDeepLinkTarget();
  const narrow = max != null && max < NARROW;
  return (
    <div
      className={cx('screen', narrow && 'screen--narrow')}
      data-screen-label={label}
      style={{ gap, ...(narrow ? ({ '--screen-narrow': `${max}px` } as CSSProperties) : null) }}
    >
      {children}
    </div>
  );
}

interface CardProps {
  title?: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  className?: string;
  tight?: boolean;
  flush?: boolean;
  style?: CSSProperties;
  /** Stable, readable id that deep links target (`/path?section=x#this-id`; registry in `app/deepLinks.ts`). */
  id?: string;
  children?: ReactNode;
}

/** Surface container. A titled card renders as a <section> labelled by its heading. */
export function Card({ title, sub, right, className, tight, flush, style, id, children }: CardProps) {
  const headingId = useId();
  const hasHead = title != null || right != null || sub != null;
  const Tag = title != null ? 'section' : 'div';
  return (
    <Tag
      id={id}
      className={cx('card', tight && 'card--tight', flush && 'card--flush', className)}
      style={style}
      aria-labelledby={title != null ? headingId : undefined}
    >
      {hasHead && (
        <div className="card-head">
          {title != null && (
            <h2 className="card-title" id={headingId}>
              {title}
            </h2>
          )}
          {sub != null && <span className="card-sub">{sub}</span>}
          {right}
        </div>
      )}
      {children}
    </Tag>
  );
}

interface TRowProps {
  /** grid-template-columns value. */
  cols: string;
  /** Minimum width so the table scrolls instead of squashing on small screens. */
  min?: number;
  head?: boolean;
  onClick?: () => void;
  children: ReactNode;
  style?: CSSProperties;
  selected?: boolean;
  /** Deep-link target id (`…#order-123`). */
  id?: string;
}

/**
 * Grid-based table row. Put rows inside `.card.table-scroll`.
 * Motion: every new set of rows (first load, a page change, a new filter result) opens top to bottom with a capped
 * stagger; a few rows that are new after a refetch fade down like fresh items (see `enterRow`). Moved (re-sorted) rows
 * don't animate.
 */
export function TRow({ cols, min, head, onClick, children, style, selected, id }: TRowProps) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!head && ref.current) enterRow(ref.current);
  }, [head]);
  return (
    // Row click is a mouse shortcut; every clickable row also renders a link/button for keyboard and AT users.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus
    <div
      ref={ref}
      id={id}
      role="row"
      className={cx('trow', head && 'trow--head', onClick && 'trow--click', selected && 'is-selected')}
      onClick={onClick}
      style={{ gridTemplateColumns: cols, minWidth: min, ...style }}
    >
      {children}
    </div>
  );
}
