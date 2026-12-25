import { Link } from 'react-router-dom';
import { Badge, Drawer, ErrorState, LoadingRegion, Skeleton } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { formatDateTime, timeAgo } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useAssistantTranscript } from '../api';
import { usd } from '../format';
import { useT } from '../i18n';
import { screenLabel } from '../labels';
import type { AssistantTranscript, AssistantTranscriptMessage } from '../types';
import { MarkdownPreview } from './MarkdownPreview';

function Message({ m }: { m: AssistantTranscriptMessage }) {
  const t = useT();
  const who = m.role === 'user' ? t('transcript.you') : t('transcript.assistant');
  const tools = m.tools.map((x) => (x.ok ? x.name : t('transcript.toolFailed', { name: x.name }))).join(', ');
  return (
    <li
      aria-label={who}
      className="card card--tight"
      style={{ background: m.role === 'user' ? 'var(--pg2)' : undefined, boxShadow: 'none', border: '1px solid var(--bd)' }}
    >
      <div className="hstack wrap" style={{ gap: 8, fontSize: 11.5 }}>
        <span style={{ fontWeight: 700 }}>{who}</span>
        <span className="faint" title={formatDateTime(m.createdAt)}>
          {timeAgo(m.createdAt)}
        </span>
        {m.screen && <span className="faint">{t('gaps.from', { screen: screenLabel(m.screen) })}</span>}
        {m.role === 'assistant' && !m.answered && <Badge tone="warn">{t('transcript.noAnswer')}</Badge>}
        {m.feedback && <Badge tone={m.feedback === 'up' ? 'good' : 'bad'}>{t(`transcript.rated.${m.feedback}`)}</Badge>}
      </div>
      <div style={{ marginTop: 6 }}>
        {m.role === 'assistant' ? <MarkdownPreview source={m.text} /> : <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{m.text}</p>}
      </div>
      {m.feedback === 'down' && (m.feedbackReason || m.feedbackNote) && (
        <p className="t-sm" style={{ margin: '6px 0 0' }}>
          {m.feedbackReason && <strong>{t(`reasons.${m.feedbackReason}`)}</strong>}
          {m.feedbackReason && m.feedbackNote && ' · '}
          {m.feedbackNote}
        </p>
      )}
      {m.sources.length > 0 && (
        <div className="hstack wrap" style={{ gap: 6, marginTop: 8 }}>
          <span className="t-xs muted">{t('transcript.sources')}</span>
          {m.sources.map((s) => (
            <span key={s.slug} className="badge badge--tag" title={s.slug}>
              {s.title}
            </span>
          ))}
        </div>
      )}
      {m.role === 'assistant' && (
        <div className="t-xs faint" style={{ marginTop: 6 }}>
          {tools && `${t('transcript.tools', { list: tools })} · `}
          {m.model && t('transcript.cost', { model: m.model, amount: usd(m.costMicros / 1_000_000) })}
        </div>
      )}
    </li>
  );
}

function Body({ data, onClose }: { data: AssistantTranscript; onClose: () => void }) {
  const t = useT();
  const tc = useCommonT();
  const can = useCan();
  const c = data.conversation;
  return (
    <>
      <div className="hstack" style={{ gap: 12, alignItems: 'flex-start' }}>
        <div className="min0" style={{ flex: 1 }}>
          <h2 className="display" style={{ fontWeight: 700, fontSize: 16, overflowWrap: 'anywhere' }}>
            {c.title}
          </h2>
          <div className="t-sm muted">{t('transcript.member', { name: c.memberName, school: c.schoolName })}</div>
        </div>
        <button type="button" className="close-x" onClick={onClose} aria-label={tc('actions.close')}>
          ×
        </button>
      </div>
      <div className="hstack wrap" style={{ gap: 6, marginTop: 10 }}>
        <Badge tone={c.status === 'escalated' ? 'warn' : 'flat'}>
          {c.status === 'escalated' ? t('transcript.escalated') : t('transcript.open')}
        </Badge>
        {c.ticketNumber != null &&
          (c.ticketId ? (
            <Link className="link t-sm" to={`/support?ticket=${encodeURIComponent(c.ticketId)}`}>
              {t('transcript.ticket', { number: c.ticketNumber })}
            </Link>
          ) : (
            <span className="t-sm muted">{t('transcript.ticket', { number: c.ticketNumber })}</span>
          ))}
        <span className="t-sm faint" title={formatDateTime(c.createdAt)}>
          {t('transcript.started', { time: timeAgo(c.createdAt) })}
        </span>
        {can('tenants.view') && (
          <Link className="link t-sm" to={`/tenants/${encodeURIComponent(c.tenantId)}`} style={{ marginLeft: 'auto' }}>
            {c.schoolName}
          </Link>
        )}
      </div>
      <p className="t-xs faint" style={{ margin: '10px 0 0' }}>
        {t('transcript.audited')}
      </p>
      <h3 className="drawer-section">{t('transcript.messages')}</h3>
      <ol className="plain-list stack" style={{ gap: 10 }} aria-label={t('transcript.messages')}>
        {data.messages.map((m) => (
          <Message key={m.id} m={m} />
        ))}
      </ol>
    </>
  );
}

/** A school member's conversation, for staff. Opening it is audited server-side. */
export function TranscriptDrawer({ conversationId, onClose }: { conversationId: string; onClose: () => void }) {
  const t = useT();
  const tc = useCommonT();
  const q = useAssistantTranscript(conversationId);
  return (
    <Drawer onClose={onClose} width={520} label={t('transcript.label')}>
      {q.isPending ? (
        <LoadingRegion>
          <div className="stack" style={{ gap: 14 }}>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton
                key={i}
                h={i % 2 ? 44 : 60}
                w={i % 2 ? '70%' : '85%'}
                r={12}
                style={i % 2 ? { alignSelf: 'flex-end' } : undefined}
              />
            ))}
          </div>
        </LoadingRegion>
      ) : q.error ? (
        <>
          <div className="hstack" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="close-x" onClick={onClose} aria-label={tc('actions.close')}>
              ×
            </button>
          </div>
          <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
        </>
      ) : (
        <Body data={q.data} onClose={onClose} />
      )}
    </Drawer>
  );
}
