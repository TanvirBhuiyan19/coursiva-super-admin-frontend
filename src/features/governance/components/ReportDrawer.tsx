import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Badge, ConfirmButton, Drawer, ErrorState, Field, LoadingRegion, Skeleton, SkText, Textarea } from '@/components/ui';
import { useSession } from '@/features/auth/api';
import { useCan } from '@/features/auth/useCan';
import { errorMessage } from '@/lib/api/errors';
import type { Tone } from '@/lib/domain';
import { formatDateTime, sevTone, timeAgo } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { toast } from '@/store/ui';
import { useAddReportNote, useAssignReport, useDecideReport, useReport } from '../api';
import { t as tStatic, useT } from '../i18n';
import type { ModerationDecision, ModerationReport, ModerationReportDetail, ReportEvent } from '../types';
import { decisionToast, DECISION_TONE, dueLabel } from './reportFormat';

/** The shortest statement of reasons the API accepts for a removal or limit. */
const MIN_REASON = 10;

/**
 * One report, everything needed to decide it (docs/governance.md → Report review): what was reported and the item as it
 * is now in the school, every reporter and their track record, the school's standing, the decision with the reason the
 * school will read, the school's notice and appeal, internal notes, the timeline and other reports on the school.
 */
export function ReportDrawer({ id, onOpen, onClose }: { id: string; onOpen: (id: string) => void; onClose: () => void }) {
  const t = useT();
  const q = useReport(id);
  // Unsent text in the decision reason or the note box: closing the drawer asks first.
  const [drafts, setDrafts] = useState<Record<string, boolean>>({});
  // Stable: the sections' effects depend on it, so a new function each render would loop.
  const setDraft = useCallback((key: string, has: boolean) => setDrafts((d) => (d[key] === has ? d : { ...d, [key]: has })), []);
  const label = q.data
    ? t('moderation.detail.label', { kind: q.data.kind, tenant: q.data.tenantName })
    : t('moderation.detail.fallbackLabel');
  return (
    <Drawer onClose={onClose} width={560} label={label} dirty={Object.values(drafts).some(Boolean)}>
      {q.isPending ? (
        <LoadingRegion>
          <div className="stack" style={{ gap: 18 }}>
            <Skeleton h={22} w="55%" />
            <div className="hstack" style={{ gap: 8 }}>
              <Skeleton h={22} w={70} r={11} />
              <Skeleton h={22} w={90} r={11} />
            </div>
            <SkText lines={4} />
            <Skeleton h={90} r={8} />
            <SkText lines={3} />
            <Skeleton h={34} w={140} r={8} />
          </div>
        </LoadingRegion>
      ) : q.error ? (
        <>
          <CloseRow onClose={onClose} />
          <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
        </>
      ) : (
        <Body r={q.data} onOpen={onOpen} onClose={onClose} onDraft={setDraft} />
      )}
    </Drawer>
  );
}

function CloseRow({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <div className="hstack" style={{ justifyContent: 'flex-end' }}>
      <button type="button" className="close-x" onClick={onClose} aria-label={t('moderation.detail.close')}>
        ×
      </button>
    </div>
  );
}

function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section aria-label={title} id={id}>
      <h3 className="drawer-section">{title}</h3>
      {children}
    </section>
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl style={{ margin: 0 }}>
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="row t-sm"
          style={{ padding: '5px 0', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}
        >
          <dt className="muted" style={{ flexShrink: 0 }}>
            {label}
          </dt>
          <dd style={{ margin: 0, fontWeight: 600, textAlign: 'right', overflowWrap: 'anywhere' }}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const Muted = ({ children }: { children: ReactNode }) => (
  <p className="t-sm muted" style={{ margin: 0 }}>
    {children}
  </p>
);

function Body({
  r,
  onOpen,
  onClose,
  onDraft,
}: {
  r: ModerationReportDetail;
  onOpen: (id: string) => void;
  onClose: () => void;
  onDraft: (key: string, has: boolean) => void;
}) {
  const t = useT();
  const can = useCan();
  const open = r.decision === null || r.decision === 'limited';
  const [status, tone]: [string, Tone] = r.decision
    ? [t(`moderation.decision.${r.decision}`), DECISION_TONE[r.decision]]
    : [t('moderation.priority', { severity: t(`enums.severity.${r.severity}`) }), sevTone(r.severity)];
  const due = dueLabel(r);
  const copy = () => {
    void navigator.clipboard
      .writeText(r.id)
      .then(() => toast(t('moderation.detail.copied')))
      .catch(() => undefined);
  };

  return (
    <>
      <div className="hstack" style={{ gap: 12, alignItems: 'flex-start' }}>
        <div className="min0" style={{ flex: 1 }}>
          <h2 className="display" style={{ fontWeight: 700, fontSize: 18, margin: 0 }}>
            {r.kind}
          </h2>
          <div className="t-sm muted ellipsis">{r.tenantName}</div>
        </div>
        <button type="button" className="close-x" onClick={onClose} aria-label={t('moderation.detail.close')}>
          ×
        </button>
      </div>
      <div className="hstack wrap" style={{ gap: 6, marginTop: 10 }}>
        <Badge tone={tone}>{status}</Badge>
        {r.decision && r.severity === 'High' && <Badge tone="bad">{t('enums.severity.High')}</Badge>}
        {due && <Badge tone={due.tone}>{due.text}</Badge>}
        <button
          type="button"
          className="btn btn--ghost btn--xs mono"
          onClick={copy}
          aria-label={t('moderation.detail.copy')}
          title={t('moderation.detail.copy')}
        >
          {r.id}
        </button>
      </div>

      <Section title={t('moderation.detail.sections.report')}>
        <p style={{ fontSize: 13.5, lineHeight: 1.55, margin: '0 0 8px', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{r.detail}</p>
        <Facts
          rows={[
            [t('moderation.detail.facts.received'), formatDateTime(r.receivedAt)],
            [t('moderation.detail.facts.due'), formatDateTime(r.dueAt)],
            [t('moderation.detail.facts.source'), r.source],
            ...(r.category
              ? ([[t('moderation.detail.facts.category'), t(`moderation.category.${r.category}`)]] as [string, ReactNode][])
              : []),
            [t('moderation.detail.facts.severity'), t(`enums.severity.${r.severity}`)],
            [
              t('moderation.detail.facts.strike'),
              r.countsAsStrike ? t('moderation.detail.facts.strikeYes') : t('moderation.detail.facts.strikeNo'),
            ],
          ]}
        />
      </Section>

      <ContentSection r={r} />
      <ReportersSection r={r} />
      <DecisionSection r={r} open={open} canManage={can('governance.manage')} onDraft={onDraft} />
      <NoticeSection r={r} />
      <NotesSection r={r} canManage={can('governance.manage')} onDraft={onDraft} />
      <SchoolSection r={r} canViewTenant={can('tenants.view')} />
      <TimelineSection events={r.timeline} />
      <RelatedSection r={r} onOpen={onOpen} />
    </>
  );
}

function ContentSection({ r }: { r: ModerationReportDetail }) {
  const t = useT();
  const c = r.content;
  const site = r.siteUrl && (
    <a className="btn btn--sm" href={r.siteUrl} target="_blank" rel="noopener noreferrer" style={{ marginTop: 10 }}>
      {t('moderation.detail.content.openOnSite')}
    </a>
  );
  return (
    <Section title={t('moderation.detail.sections.content')}>
      {c === null ? (
        <Muted>{t('moderation.detail.content.noItem')}</Muted>
      ) : (
        <div className="card card--tight" style={{ padding: 12 }}>
          <div className="hstack wrap" style={{ gap: 6 }}>
            <Badge tone="flat" xs>
              {t(`moderation.content.${c.type}`)}
            </Badge>
            {r.enforcement && (
              <Badge tone={r.enforcement === 'hidden' ? 'warn' : 'flat'} xs>
                {t(`moderation.enforcement.${r.enforcement}`)}
              </Badge>
            )}
            {c.status && <span className="t-xs muted">{t('moderation.detail.content.status', { status: c.status })}</span>}
          </div>
          {c.title && <div style={{ fontWeight: 700, marginTop: 8, overflowWrap: 'anywhere' }}>{c.title}</div>}
          {c.unavailable ? (
            <Muted>{t('moderation.detail.content.unavailable')}</Muted>
          ) : !c.exists ? (
            <Muted>{t('moderation.detail.content.missing')}</Muted>
          ) : r.category === 'csam' ? (
            <p className="t-sm fg-bad" style={{ margin: '6px 0 0' }}>
              {t('moderation.detail.content.csamWithheld')}
            </p>
          ) : (
            c.excerpt && (
              <blockquote
                className="t-sm"
                style={{ margin: '8px 0 0', paddingLeft: 10, borderLeft: '3px solid var(--bd)', overflowWrap: 'anywhere' }}
              >
                {c.excerpt}
              </blockquote>
            )
          )}
          <div className="hstack wrap t-xs muted" style={{ gap: 10, marginTop: 8 }}>
            {c.author && (
              <span>
                {t('moderation.detail.content.by', { name: c.author.email ? `${c.author.name} <${c.author.email}>` : c.author.name })}
              </span>
            )}
            {c.createdAt && <span>{t('moderation.detail.content.created', { date: formatDateTime(c.createdAt) })}</span>}
            {c.path && <span className="mono">{t('moderation.detail.content.path', { path: c.path })}</span>}
          </div>
        </div>
      )}
      {site}
      {!r.siteUrl && c === null && (
        <div className="t-xs faint mono" style={{ marginTop: 6, overflowWrap: 'anywhere' }}>
          {r.location}
        </div>
      )}
    </Section>
  );
}

function ReportersSection({ r }: { r: ModerationReportDetail }) {
  const t = useT();
  return (
    <Section title={`${t('moderation.detail.sections.reporters')} · ${String(r.reporters.length)}`}>
      {r.reporters.length === 0 ? (
        <Muted>{t('moderation.detail.reporters.none')}</Muted>
      ) : (
        <ul className="plain-list stack" style={{ margin: 0, gap: 8 }}>
          {r.reporters.map((p, i) => (
            <li key={`${p.email ?? 'anon'}-${String(i)}`} className="card card--tight" style={{ padding: 10 }}>
              <div className="hstack wrap" style={{ gap: 8, justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{p.name ?? t('moderation.detail.reporters.unnamed')}</span>
                <span className="t-xs muted">
                  {p.history.reports > 1
                    ? t('moderation.detail.reporters.history', { reports: p.history.reports, upheld: p.history.upheld })
                    : t('moderation.detail.reporters.firstReport')}
                </span>
              </div>
              {p.email && (
                <div className="t-sm mono" style={{ overflowWrap: 'anywhere' }}>
                  {p.email}
                </div>
              )}
              <div className="hstack wrap t-xs muted" style={{ gap: 6, marginTop: 4 }}>
                <span>{p.source}</span>
                {p.category && (
                  <Badge tone="flat" xs>
                    {t(`moderation.category.${p.category as 'spam'}`)}
                  </Badge>
                )}
                {p.receivedAt && <span>{t('moderation.detail.reporters.received', { date: formatDateTime(p.receivedAt) })}</span>}
                {p.email && (
                  <Badge tone={p.confirmedAt ? 'good' : 'flat'} xs>
                    {p.confirmedAt ? t('moderation.detail.reporters.confirmed') : t('moderation.detail.reporters.unconfirmed')}
                  </Badge>
                )}
                {p.notifiedAt && <span>{t('moderation.detail.reporters.notified', { date: formatDateTime(p.notifiedAt) })}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function DecisionSection({
  r,
  open,
  canManage,
  onDraft,
}: {
  r: ModerationReportDetail;
  open: boolean;
  canManage: boolean;
  onDraft: (key: string, has: boolean) => void;
}) {
  const t = useT();
  const decide = useDecideReport();
  const assign = useAssignReport();
  const { data: me } = useSession();
  const [reason, setReason] = useState('');
  useEffect(() => {
    onDraft('reason', reason.trim() !== '');
    return () => onDraft('reason', false);
  }, [reason, onDraft]);
  const [error, setError] = useState<string | null>(null);
  const pending = decide.isPending;
  const mine = !!me && r.assignee?.id === me.id;

  const act = (decision: ModerationDecision) => {
    const text = reason.trim();
    if (decision !== 'kept' && text.length < MIN_REASON) {
      setError(t('moderation.detail.decision.reasonShort'));
      return;
    }
    setError(null);
    decide.mutate(
      { id: r.id, decision, ...(text ? { reason: text } : {}) },
      {
        onSuccess: (next: ModerationReport) => {
          setReason('');
          toast(decisionToast(decision, next));
        },
        onError: (err) => setError(errorMessage(err)),
      },
    );
  };
  const toggleAssign = (take: boolean) =>
    assign.mutate(
      { id: r.id, assign: take },
      {
        onSuccess: () => toast(take ? t('moderation.detail.decision.assigned') : t('moderation.detail.decision.released')),
        onError: (err) => toast(errorMessage(err), 'error'),
      },
    );

  return (
    <Section title={t('moderation.detail.sections.decision')} id="report-decision">
      <div className="hstack wrap" style={{ gap: 8, marginBottom: 10 }}>
        <span className="t-sm">
          {r.assignee ? t('moderation.assignedTo', { name: r.assignee.name }) : <span className="muted">{t('moderation.unassigned')}</span>}
        </span>
        {canManage &&
          (mine ? (
            <button type="button" className="btn btn--xs" disabled={assign.isPending} onClick={() => toggleAssign(false)}>
              {t('moderation.detail.decision.release')}
            </button>
          ) : (
            <button type="button" className="btn btn--xs" disabled={assign.isPending} onClick={() => toggleAssign(true)}>
              {r.assignee ? t('moderation.detail.decision.takeOver', { name: r.assignee.name }) : t('moderation.detail.decision.take')}
            </button>
          ))}
      </div>
      {r.decidedAt && r.decidedBy && r.decision && (
        <p className="t-sm" style={{ margin: '0 0 8px' }}>
          {t('moderation.detail.decision.decidedBy', {
            decision: t(`moderation.decision.${r.decision}`),
            name: r.decidedBy,
            date: formatDateTime(r.decidedAt),
          })}
        </p>
      )}
      {r.reason && (
        <div className="card card--tight" style={{ padding: 10, marginBottom: 10 }}>
          <div className="t-xs muted">{t('moderation.detail.decision.reasonGiven')}</div>
          <div className="t-sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {r.reason}
          </div>
        </div>
      )}
      {open &&
        (canManage ? (
          <>
            <Field
              label={t('moderation.detail.decision.reason')}
              hint={t('moderation.detail.decision.reasonHint')}
              error={error ?? undefined}
            >
              {(a) => (
                <Textarea
                  {...a}
                  rows={3}
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (error) setError(null);
                  }}
                />
              )}
            </Field>
            <div className="hstack wrap" style={{ gap: 8, marginTop: 10 }}>
              <ConfirmButton
                className="btn btn--sm btn--danger"
                confirmLabel={t('moderation.confirmRemoval')}
                pending={pending && decide.variables.decision === 'removed'}
                disabled={pending}
                onConfirm={() => act('removed')}
              >
                {t('moderation.removeContent')}
              </ConfirmButton>
              {r.decision !== 'limited' && (
                <button type="button" className="btn btn--sm" disabled={pending} onClick={() => act('limited')}>
                  {t('moderation.limitAccess')}
                </button>
              )}
              <button type="button" className="btn btn--sm" disabled={pending} onClick={() => act('kept')}>
                {t('moderation.noViolation')}
              </button>
            </div>
          </>
        ) : (
          <Muted>{t('moderation.detail.decision.readOnly')}</Muted>
        ))}
    </Section>
  );
}

function NoticeSection({ r }: { r: ModerationReportDetail }) {
  const t = useT();
  const n = r.notice;
  return (
    <Section title={t('moderation.detail.sections.notice')}>
      {n === null ? (
        <Muted>{t('moderation.detail.notice.none')}</Muted>
      ) : (
        <div className="card card--tight" style={{ padding: 10 }}>
          <div className="t-sm" style={{ fontWeight: 700 }}>
            {t('moderation.detail.notice.issued', { kind: n.kind, date: n.issuedAt ? formatDateTime(n.issuedAt) : '—' })}
          </div>
          <div className="t-xs muted" style={{ marginTop: 2 }}>
            {n.where}
          </div>
          <p className="t-sm" style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {n.detail}
          </p>
          {n.appealedAt ? (
            <div style={{ marginTop: 8 }}>
              <Badge tone="warn" xs>
                {t('moderation.detail.notice.appealed', { date: formatDateTime(n.appealedAt), name: n.appealedBy ?? '—' })}
              </Badge>
              {n.appealText && (
                <blockquote
                  className="t-sm"
                  style={{ margin: '6px 0 0', paddingLeft: 10, borderLeft: '3px solid var(--bd)', whiteSpace: 'pre-wrap' }}
                >
                  {n.appealText}
                </blockquote>
              )}
            </div>
          ) : (
            <div className="t-xs muted" style={{ marginTop: 6 }}>
              {t('moderation.detail.notice.notAppealed')}
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

function NotesSection({
  r,
  canManage,
  onDraft,
}: {
  r: ModerationReportDetail;
  canManage: boolean;
  onDraft: (key: string, has: boolean) => void;
}) {
  const t = useT();
  const add = useAddReportNote();
  const [body, setBody] = useState('');
  useEffect(() => {
    onDraft('note', body.trim() !== '');
    return () => onDraft('note', false);
  }, [body, onDraft]);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const text = body.trim();
    if (!text) return;
    add.mutate(
      { id: r.id, body: text },
      {
        onSuccess: () => {
          setBody('');
          setError(null);
          toast(t('moderation.detail.notes.added'));
        },
        onError: (err) => setError(errorMessage(err)),
      },
    );
  };
  return (
    <Section title={`${t('moderation.detail.sections.notes')} · ${String(r.notes.length)}`}>
      {r.notes.length === 0 ? (
        <Muted>{t('moderation.detail.notes.empty')}</Muted>
      ) : (
        <ul className="plain-list stack" style={{ margin: 0, gap: 8 }}>
          {r.notes.map((n) => (
            <li key={n.id} className="card card--tight" style={{ padding: 10 }}>
              <div className="hstack t-xs muted" style={{ justifyContent: 'space-between', gap: 8 }}>
                <b style={{ color: 'var(--tx)' }}>{n.authorName}</b>
                {n.createdAt && (
                  <time dateTime={n.createdAt} title={formatDateTime(n.createdAt)}>
                    {timeAgo(n.createdAt)}
                  </time>
                )}
              </div>
              <p className="t-sm" style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {n.body}
              </p>
            </li>
          ))}
        </ul>
      )}
      {canManage && (
        <form
          style={{ marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Field label={t('moderation.detail.notes.label')} hint={t('moderation.detail.notes.hint')} error={error ?? undefined}>
            {(a) => (
              <Textarea
                {...a}
                rows={2}
                maxLength={2000}
                placeholder={t('moderation.detail.notes.placeholder')}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            )}
          </Field>
          <button type="submit" className="btn btn--sm" style={{ marginTop: 8 }} disabled={add.isPending || body.trim() === ''}>
            {t('moderation.detail.notes.add')}
          </button>
        </form>
      )}
    </Section>
  );
}

function SchoolSection({ r, canViewTenant }: { r: ModerationReportDetail; canViewTenant: boolean }) {
  const t = useT();
  const tc = useCommonT();
  const s = r.school;
  return (
    <Section title={t('moderation.detail.sections.school')}>
      <Facts
        rows={[
          [t('moderation.detail.school.plan'), tc(`enums.plan.${s.plan as 'Growth'}`)],
          [t('moderation.detail.school.state'), s.state],
          [
            t('moderation.detail.school.strikes'),
            <span key="strikes" className={s.publishingSuspended ? 'fg-bad' : undefined}>
              {t('moderation.detail.school.strikesValue', { strikes: s.strikes, limit: s.strikeLimit })}
              {s.publishingSuspended && ` · ${t('moderation.detail.school.suspended')}`}
            </span>,
          ],
          [t('moderation.detail.school.open'), String(s.openReports)],
          [t('moderation.detail.school.total'), String(s.totalReports)],
          [t('moderation.detail.school.upheld'), String(s.upheldReports)],
        ]}
      />
      {canViewTenant && (
        <Link className="btn btn--sm" to={`/tenants/${s.id}`} style={{ marginTop: 8 }}>
          {t('moderation.detail.school.openTenant')}
        </Link>
      )}
    </Section>
  );
}

const eventText = (e: ReportEvent): string => {
  const actor = e.actor ?? '—';
  const detail = e.detail ?? '';
  switch (e.type) {
    case 'limited':
      return e.actor ? tStatic('moderation.detail.events.limitedBy', { actor }) : tStatic('moderation.detail.events.limited');
    case 'appealed':
      return e.actor ? tStatic('moderation.detail.events.appealedBy', { actor }) : tStatic('moderation.detail.events.appealed');
    case 'decided':
      return tStatic('moderation.detail.events.decided', {
        detail: detail === 'removed' || detail === 'kept' ? tStatic(`moderation.decision.${detail}`) : detail,
        actor,
      });
    default:
      return tStatic(`moderation.detail.events.${e.type}`, { actor, detail });
  }
};

function TimelineSection({ events }: { events: ReportEvent[] }) {
  const t = useT();
  return (
    <Section title={t('moderation.detail.sections.timeline')}>
      <ol className="plain-list" style={{ margin: 0, borderLeft: '2px solid var(--bd)', paddingLeft: 12 }}>
        {events.map((e, i) => (
          <li key={`${e.type}-${String(i)}`} className="t-sm" style={{ padding: '4px 0' }}>
            <div>{eventText(e)}</div>
            {e.at && (
              <time className="t-xs faint" dateTime={e.at}>
                {formatDateTime(e.at)}
              </time>
            )}
          </li>
        ))}
      </ol>
    </Section>
  );
}

function RelatedSection({ r, onOpen }: { r: ModerationReportDetail; onOpen: (id: string) => void }) {
  const t = useT();
  return (
    <Section title={t('moderation.detail.sections.related')}>
      {r.related.length === 0 ? (
        <Muted>{t('moderation.detail.related.none')}</Muted>
      ) : (
        <ul className="plain-list" style={{ margin: 0 }}>
          {r.related.map((x) => (
            <li key={x.id} style={{ borderBottom: '1px solid var(--bd2)' }}>
              <button
                type="button"
                className="row t-sm"
                style={{
                  width: '100%',
                  padding: '8px 0',
                  gap: 8,
                  background: 'none',
                  border: 0,
                  cursor: 'pointer',
                  textAlign: 'left',
                  color: 'inherit',
                }}
                onClick={() => onOpen(x.id)}
              >
                <span className="min0" style={{ flex: 1 }}>
                  <span style={{ fontWeight: 600 }}>{x.kind}</span>
                  <span className="t-xs muted ellipsis" style={{ display: 'block' }}>
                    {x.location}
                  </span>
                </span>
                {x.sameContent && (
                  <Badge tone="warn" xs>
                    {t('moderation.detail.related.same')}
                  </Badge>
                )}
                <Badge tone={x.decision ? DECISION_TONE[x.decision] : sevTone(x.severity)} xs>
                  {x.decision ? t(`moderation.decision.${x.decision}`) : t('moderation.detail.related.open')}
                </Badge>
                {x.receivedAt && <span className="t-xs faint">{timeAgo(x.receivedAt)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
