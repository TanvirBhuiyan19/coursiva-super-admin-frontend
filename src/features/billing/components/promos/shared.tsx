import type { ReactNode } from 'react';
import { Badge } from '@/components/ui';
import type { Tone } from '@/lib/domain';
import { toast } from '@/store/ui';
import { useT } from '../../i18n';
import type { PromoBatchStatus, PromoStatus } from '../../types';

/** The status is always spelled out in the badge (never colour alone). */
const TONE: Record<PromoStatus, Tone> = { active: 'good', scheduled: 'info', paused: 'warn', expired: 'flat', archived: 'flat' };

export function PromoStatusBadge({ status }: { status: PromoStatus }) {
  const t = useT();
  return (
    <Badge tone={TONE[status]} pill xs>
      {t(`promos.status.${status}`)}
    </Badge>
  );
}

export function BatchStatusBadge({ status }: { status: PromoBatchStatus }) {
  const t = useT();
  return (
    <Badge tone={TONE[status]} pill xs>
      {t(`promos.batches.status.${status}`)}
    </Badge>
  );
}

/** Copies a code; the button names the code it copies. */
export function CopyCodeButton({ code, className = 'btn btn--ghost btn--sm promo-icon-btn' }: { code: string; className?: string }) {
  const t = useT();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast(t('promos.copied', { code }));
    } catch {
      toast(t('promos.copyFailed'), 'error');
    }
  };
  return (
    <button
      type="button"
      className={className}
      aria-label={t('promos.copy', { code })}
      title={t('promos.copy', { code })}
      onClick={() => void copy()}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="9" y="9" width="11" height="11" rx="2" />
        <path d="M5 15V5a2 2 0 0 1 2-2h10" />
      </svg>
    </button>
  );
}

/** A drawer section with its heading (h3 under the drawer's h2). */
export function DrawerSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="drawer-section">{title}</h3>
      {children}
    </section>
  );
}
