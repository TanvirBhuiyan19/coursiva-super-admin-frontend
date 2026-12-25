import { Badge, Card, ChipGroup, Empty, ErrorState, Pagination, SkTableRows, TRow } from '@/components/ui';
import { formatDateTime, timeAgo } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useUrlState } from '@/lib/useUrlState';
import { useAssistantGaps } from '../api';
import { TranscriptDrawer } from '../components/TranscriptDrawer';
import { useT } from '../i18n';
import { screenLabel } from '../labels';
import { GAP_KINDS, type AssistantGap, type GapKind } from '../types';

const COLS = 'minmax(0,2.4fr) minmax(0,1.1fr) minmax(0,1fr) minmax(0,0.7fr) 110px';
const KIND_TONE = { no_answer: 'warn', down: 'bad' } as const;

function GapRow({ g, onOpen }: { g: AssistantGap; onOpen: () => void }) {
  const t = useT();
  return (
    <TRow cols={COLS} min={760} style={{ gap: 12, padding: '12px 0', fontSize: 12.5, alignItems: 'start' }}>
      <div role="cell" className="min0">
        <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{g.question}</div>
        <div className="faint" style={{ fontSize: 11.5, marginTop: 3, overflowWrap: 'anywhere' }}>
          {g.answerExcerpt}
        </div>
      </div>
      <div role="cell" className="min0">
        <Badge tone={KIND_TONE[g.kind]}>{t(`gaps.${g.kind}`)}</Badge>
        {(g.reason || g.note) && (
          <div className="muted" style={{ fontSize: 11.5, marginTop: 4, overflowWrap: 'anywhere' }}>
            {g.reason && g.note
              ? t('gaps.reasonNote', { reason: t(`reasons.${g.reason}`), note: g.note })
              : g.reason
                ? t(`reasons.${g.reason}`)
                : g.note}
          </div>
        )}
      </div>
      <div role="cell" className="min0">
        <div className="ellipsis">{g.schoolName}</div>
        {g.screen && (
          <div className="faint ellipsis" style={{ fontSize: 11 }}>
            {t('gaps.from', { screen: screenLabel(g.screen) })}
          </div>
        )}
      </div>
      <div role="cell" className="muted nowrap" title={formatDateTime(g.createdAt)}>
        {timeAgo(g.createdAt)}
      </div>
      <div role="cell" style={{ textAlign: 'right' }}>
        <button type="button" className="btn btn--sm" onClick={onOpen} aria-label={t('gaps.viewLabel', { question: g.question })}>
          {t('gaps.view')}
        </button>
      </div>
    </TRow>
  );
}

/** Content-gap worklist: unanswered questions and 👎 answers, newest first (`?kind=`, `?page=`, `?conversation=` in the URL). */
export default function GapsView() {
  const t = useT();
  const tc = useCommonT();
  const [f, setF] = useUrlState({ kind: 'all', page: '1', conversation: '' });
  const kind = (GAP_KINDS as readonly string[]).includes(f.kind) ? (f.kind as GapKind) : undefined;
  const q = useAssistantGaps({ page: Number(f.page) || 1, perPage: 25, ...(kind ? { kind } : {}) });

  return (
    <>
      <p className="t-sm muted" style={{ margin: 0 }}>
        {t('gaps.intro')}
      </p>
      <div className="toolbar">
        <ChipGroup<GapKind | 'all'>
          label={t('gaps.filterLabel')}
          caption={tc('filters.kind')}
          options={[['all', t('gaps.all')], ...GAP_KINDS.map((k) => [k, t(`gaps.${k}`)] as const)]}
          value={kind ?? 'all'}
          onChange={(k) => setF({ kind: k })}
        />
      </div>
      <Card className="table-scroll">
        {q.isPending ? (
          <SkTableRows
            template={COLS}
            min={760}
            head
            rows={8}
            rowStyle={{ gap: 12, padding: '12px 0' }}
            cells={['two', '70%', '60%', 40, { w: 90, h: 30, r: 7 }]}
          />
        ) : q.error ? (
          <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.data.length === 0 ? (
          <Empty>{t('gaps.empty')}</Empty>
        ) : (
          <>
            <div
              role="table"
              aria-label={t('gaps.label')}
              aria-busy={q.isPlaceholderData}
              style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}
            >
              <TRow cols={COLS} min={760} head style={{ gap: 12 }}>
                <div role="columnheader">{t('gaps.question')}</div>
                <div role="columnheader">{t('gaps.feedback')}</div>
                <div role="columnheader">{t('gaps.school')}</div>
                <div role="columnheader">{t('gaps.asked')}</div>
                <div role="columnheader" aria-label={t('gaps.view')} />
              </TRow>
              {q.data.data.map((g) => (
                <GapRow key={g.id} g={g} onOpen={() => setF({ conversation: g.conversationId, page: f.page })} />
              ))}
            </div>
            <Pagination meta={q.data.meta} onPage={(p) => setF({ page: String(p) })} noun={t('gaps.noun')} />
          </>
        )}
      </Card>
      {f.conversation && <TranscriptDrawer conversationId={f.conversation} onClose={() => setF({ conversation: '', page: f.page })} />}
    </>
  );
}
