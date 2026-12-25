// A collapsible panel for setup guidance (webhook setup, provider steps, how-to guides): closed until the operator
// opens it, so a card leads with its fields and actions. The WAI-ARIA disclosure pattern: a button with
// aria-expanded/aria-controls inside a heading. The whole ≥ 52 px row toggles (Enter/Space natively); it shows an icon
// tile, the title, one plain-words status line with a coloured dot — warnings such as "No secret: deliveries are
// refused" stay visible while closed — and a chevron that turns on open. The content opens inside the same panel.
// Page-only: import from '@/components/ui/Disclosure' (kept out of the barrel, like Sectioned).
import { useId, useState, type ReactNode } from 'react';
import { cx } from '@/lib/cx';
import type { Tone } from '@/lib/domain';
import { toneFg } from '@/lib/format';

/** Icon paths (24×24, stroked) for the common kinds of setup guidance. */
const DISCLOSURE_ICONS = {
  webhook: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  guide: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  steps: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
  message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  checklist: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
} as const;

export interface DisclosureStatus {
  tone: Tone;
  text: string;
}

interface DisclosureProps {
  /** The row's title, sentence case ("Webhook setup", "How to connect Stripe"). */
  title: ReactNode;
  /** One status line under the title, in plain words with a coloured dot. Part of the button's name. */
  status?: DisclosureStatus;
  /** Icon in the tile: a key of DISCLOSURE_ICONS or SVG path data. */
  icon?: keyof typeof DISCLOSURE_ICONS | (string & {});
  /** Interactive controls on the row, outside the toggle (a button can't sit inside another button). */
  actions?: ReactNode;
  /** The heading level the title sits in, so the outline stays in order; `false` for no heading. */
  heading?: 2 | 3 | 4 | 5 | false;
  /** No border or fill of its own: the disclosure is a card's whole content (the card is the panel). */
  flush?: boolean;
  /** Starts open. Leave it out: setup guidance is closed by default. */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  id?: string;
  children: ReactNode;
}

export function Disclosure({
  title,
  status,
  icon = 'guide',
  actions,
  heading = 3,
  flush,
  defaultOpen = false,
  onOpenChange,
  className,
  id,
  children,
}: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = `${useId()}-panel`;
  const d = icon in DISCLOSURE_ICONS ? DISCLOSURE_ICONS[icon as keyof typeof DISCLOSURE_ICONS] : icon;
  const loud = status && (status.tone === 'bad' || status.tone === 'warn');
  const toggle = (
    <button
      type="button"
      className="disclosure-toggle"
      aria-expanded={open}
      aria-controls={panelId}
      onClick={() => {
        setOpen(!open);
        onOpenChange?.(!open);
      }}
    >
      <span className="disclosure-icon" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" focusable="false">
          <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="disclosure-text">
        <span className="disclosure-title">{title}</span>
        {/* A space so the button's name reads "title status", not "titlestatus" (flex drops it visually). */}
        {status && ' '}
        {status && (
          <span className="disclosure-status" style={loud ? { color: toneFg(status.tone) } : undefined}>
            <span className={`dot dot-${status.tone}`} aria-hidden="true" />
            <span>{status.text}</span>
          </span>
        )}
      </span>
      <svg className="disclosure-chevron" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
  const Heading = heading ? (`h${heading}` as const) : null;
  return (
    <div id={id} className={cx('disclosure', flush && 'disclosure--flush', open && 'is-open', className)}>
      <div className="disclosure-head">
        {Heading ? <Heading className="disclosure-heading">{toggle}</Heading> : <div className="disclosure-heading">{toggle}</div>}
        {actions && <div className="disclosure-actions">{actions}</div>}
      </div>
      <div id={panelId} className="disclosure-panel" hidden={!open}>
        {children}
      </div>
    </div>
  );
}
