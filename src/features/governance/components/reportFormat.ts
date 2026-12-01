import type { Tone } from '@/lib/domain';
import { t } from '../i18n';
import type { ModerationDecision, ModerationReport } from '../types';

export const DECISION_TONE: Record<ModerationDecision, Tone> = { removed: 'bad', kept: 'good', limited: 'flat' };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A short span: "45m", "5h", "2d 3h". */
export function span(ms: number): string {
  const abs = Math.abs(ms);
  if (abs < HOUR) return `${String(Math.max(1, Math.round(abs / MINUTE)))}m`;
  if (abs < DAY) return `${String(Math.round(abs / HOUR))}h`;
  const d = Math.floor(abs / DAY);
  const h = Math.round((abs - d * DAY) / HOUR);
  return h ? `${String(d)}d ${String(h)}h` : `${String(d)}d`;
}

/** The response deadline of an open report: "Due in 5h" (warn under 6h) or "Overdue by 2d" (bad); null once decided. */
export function dueLabel(
  r: Pick<ModerationReport, 'decision' | 'dueAt' | 'overdue'>,
  now = Date.now(),
): { text: string; tone: Tone } | null {
  if (r.decision === 'removed' || r.decision === 'kept') return null;
  const left = new Date(r.dueAt).getTime() - now;
  if (r.overdue || left <= 0) return { text: t('moderation.overdueBy', { time: span(left) }), tone: 'bad' };
  return { text: t('moderation.dueIn', { time: span(left) }), tone: left < 6 * HOUR ? 'warn' : 'flat' };
}

/** What a decision did, from the server's answer (the item hidden or restored, the reporter emailed). */
export const decisionToast = (decision: ModerationDecision, r: ModerationReport) => {
  const linked = r.contentType !== null && r.enforcement !== 'not_found';
  const base =
    decision === 'removed'
      ? t(linked ? 'moderation.toast.removed' : 'moderation.toast.removedNoRef', { kind: r.kind, tenant: r.tenantName })
      : decision === 'limited'
        ? t(linked ? 'moderation.toast.limited' : 'moderation.toast.limitedNoRef', { tenant: r.tenantName })
        : t(r.enforcement === 'restored' ? 'moderation.toast.keptRestored' : 'moderation.toast.kept');
  return r.reporterNotifiedAt && decision !== 'limited' ? base + t('moderation.toast.reporterNotified') : base;
};
