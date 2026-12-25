// The legal lists (docs/api/legal.md): Website → Legal pages has coursiva.com's documents, the legal profile and signup
// acceptance records; Governance → Policies → Legal (`?section=legal`) has the school templates.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ChipGroup, Empty, ErrorState, Pagination, SkTableRows, TRow } from '@/components/ui';
import { formatDate, formatDateTime, timeAgo } from '@/lib/format';
import { useDebounced } from '@/lib/useDebounced';
import { useUrlState } from '@/lib/useUrlState';
import { useLegalAcceptances, useLegalDocuments, useLegalVariables } from '../api';
import { useT } from '../i18n';
import type { LegalDocStatus, LegalScope } from '../types';
import { editorPath, SITE_LEGAL_HREF } from './links';

const DOC_COLS = 'minmax(200px, 1.6fr) minmax(120px, 0.9fr) minmax(150px, 1fr) minmax(110px, 0.8fr) 180px';

function DocumentRow({ d, publicUrl }: { d: LegalDocStatus; publicUrl: string | null }) {
  const t = useT();
  const live = d.live;
  return (
    <TRow cols={DOC_COLS} min={780}>
      <div role="cell" className="min0">
        <Link to={editorPath(d.scope, d.key)} className="t-strong row-link">
          {d.title}
        </Link>
        <div className="t-xs faint mono ellipsis">
          {publicUrl ? (
            <a href={`${publicUrl}${d.path}`} className="link link--muted" target="_blank" rel="noreferrer">
              {d.path} <span className="sr-only">{t('list.opensNewTab')}</span>
            </a>
          ) : (
            d.path
          )}
        </div>
      </div>
      <div role="cell">
        {live ? (
          <>
            <div className="t-sm t-strong">{t('list.version', { n: live.number })}</div>
            <div className="t-xs faint">
              {live.effectiveAt ? (
                <time dateTime={live.effectiveAt} title={formatDateTime(live.effectiveAt)}>
                  {t('list.effective', { date: formatDate(live.effectiveAt) })}
                </time>
              ) : (
                '—'
              )}
            </div>
          </>
        ) : (
          <span className="muted">{t('list.notPublished')}</span>
        )}
      </div>
      <div role="cell" className="hstack wrap" style={{ gap: 6 }}>
        {d.upcoming?.effectiveAt && (
          <Badge tone="info" title={d.upcoming.changeSummary ?? undefined}>
            {t('list.scheduled', { n: d.upcoming.number, date: formatDate(d.upcoming.effectiveAt) })}
          </Badge>
        )}
        {d.draft && (
          <Badge tone="warn" title={d.draft.updatedAt ? t('list.draftSaved', { when: timeAgo(d.draft.updatedAt) }) : undefined}>
            {t('list.draft')}
          </Badge>
        )}
        {!d.upcoming && !d.draft && <span className="t-xs faint">{t('list.upToDate')}</span>}
      </div>
      <div role="cell">
        {d.missing.length > 0 ? (
          <Badge tone="warn" title={d.missing.join(', ')}>
            {t('list.missing', { count: d.missing.length })}
          </Badge>
        ) : (
          <span className="t-xs faint">{t('list.allSet')}</span>
        )}
      </div>
      <div role="cell" className="hstack" style={{ gap: 8, justifyContent: 'flex-end' }}>
        {/* The live page on coursiva.com (only once a version is published). */}
        {publicUrl && live && (
          <a
            href={`${publicUrl}${d.path}`}
            className="btn btn--sm btn--ghost"
            target="_blank"
            rel="noreferrer"
            aria-label={t('list.viewLabel', { title: d.title })}
          >
            {t('list.view')}
          </a>
        )}
        <Link to={editorPath(d.scope, d.key)} className="btn btn--sm" aria-label={t('list.openLabel', { title: d.title })}>
          {t('list.open')}
        </Link>
      </div>
    </TRow>
  );
}

export function DocumentsCard({ scope }: { scope: LegalScope }) {
  const t = useT();
  const q = useLegalDocuments();
  // coursiva.com's address comes from the deployment (the `platform.url` variable), never hard-coded here.
  const vars = useLegalVariables('platform');
  const publicUrl = scope === 'platform' ? (vars.data?.find((v) => v.key === 'platform.url')?.value ?? null) : null;
  const docs = q.data?.filter((d) => d.scope === scope) ?? [];
  const title = t(scope === 'platform' ? 'list.platformTitle' : 'list.templatesTitle');
  return (
    <Card
      id={scope === 'platform' ? 'legal-platform' : 'legal-templates'}
      title={title}
      sub={t(scope === 'platform' ? 'list.platformSub' : 'list.templatesSub')}
      right={
        publicUrl ? (
          <a href={`${publicUrl}/legal`} className="btn btn--sm" target="_blank" rel="noreferrer">
            {t('list.viewHub')} <span className="sr-only">{t('list.opensNewTab')}</span>
          </a>
        ) : undefined
      }
      className="table-scroll"
    >
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
      ) : (
        <>
          {q.isPending && (
            <SkTableRows
              template={DOC_COLS}
              min={780}
              head
              rows={4}
              cells={['two', 70, { w: 70, h: 22, r: 11 }, 50, { w: 120, h: 30, r: 7 }]}
            />
          )}
          <div role="table" aria-label={title} aria-busy={q.isFetching} hidden={q.isPending}>
            <TRow cols={DOC_COLS} min={780} head>
              <div role="columnheader">{t('list.document')}</div>
              <div role="columnheader">{t('list.live')}</div>
              <div role="columnheader">{t('list.status')}</div>
              <div role="columnheader">{t('list.variables')}</div>
              <div role="columnheader">
                <span className="sr-only">{t('list.actions')}</span>
              </div>
            </TRow>
            {q.isPending ? null : docs.length === 0 ? (
              <Empty>{t('list.empty')}</Empty>
            ) : (
              docs.map((d) => <DocumentRow key={d.key} d={d} publicUrl={publicUrl} />)
            )}
          </div>
        </>
      )}
    </Card>
  );
}

const ACC_COLS = 'minmax(200px, 1.5fr) minmax(150px, 1fr) 80px 100px 80px minmax(110px, 0.8fr)';

export function AcceptancesCard() {
  const t = useT();
  const docs = useLegalDocuments();
  const [f, setF] = useUrlState({ legalDoc: 'all', legalQ: '', legalPage: '' });
  const [search, setSearch] = useState(f.legalQ);
  const debounced = useDebounced(search, 300);
  useEffect(() => {
    if (debounced !== f.legalQ) setF({ legalQ: debounced, legalPage: '' });
  }, [debounced, f.legalQ, setF]);
  const q = useLegalAcceptances({
    page: Number(f.legalPage) || 1,
    docKey: f.legalDoc === 'all' ? undefined : f.legalDoc,
    search: f.legalQ || undefined,
  });
  const platformDocs = docs.data?.filter((d) => d.scope === 'platform') ?? [];
  const titleOf = (key: string) => platformDocs.find((d) => d.key === key)?.title ?? key;
  const title = t('acceptances.title');
  return (
    <Card id="legal-acceptances" title={title} sub={t('acceptances.sub')} className="table-scroll">
      <div className="toolbar" style={{ marginBottom: 10 }}>
        <div className="toolbar-group">
          <ChipGroup<string>
            label={t('acceptances.filterLabel')}
            caption={t('acceptances.filterCaption')}
            options={[['all', t('acceptances.allDocs')] as const, ...platformDocs.map((d) => [d.key, d.title] as const)]}
            value={f.legalDoc}
            onChange={(legalDoc) => setF({ legalDoc, legalPage: '' })}
          />
        </div>
        <div className="toolbar-group">
          <input
            className="input"
            type="search"
            style={{ width: 240, maxWidth: '100%' }}
            placeholder={t('acceptances.searchPlaceholder')}
            aria-label={t('acceptances.searchLabel')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      {q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />
      ) : (
        <>
          {q.isPending && <SkTableRows template={ACC_COLS} min={760} head rows={6} cells={['two', '70%', 40, 60, 60, '60%']} />}
          <div
            role="table"
            aria-label={title}
            aria-busy={q.isFetching}
            hidden={q.isPending}
            style={{ opacity: q.isPlaceholderData ? 0.6 : 1 }}
          >
            <TRow cols={ACC_COLS} min={760} head>
              <div role="columnheader">{t('acceptances.account')}</div>
              <div role="columnheader">{t('acceptances.document')}</div>
              <div role="columnheader">{t('acceptances.version')}</div>
              <div role="columnheader">{t('acceptances.context')}</div>
              <div role="columnheader">{t('acceptances.ip')}</div>
              <div role="columnheader">{t('acceptances.accepted')}</div>
            </TRow>
            {q.isPending ? null : q.data.data.length === 0 ? (
              <Empty>{f.legalQ || f.legalDoc !== 'all' ? t('acceptances.noMatch') : t('acceptances.empty')}</Empty>
            ) : (
              q.data.data.map((a) => (
                <TRow key={a.id} cols={ACC_COLS} min={760}>
                  <div role="cell" className="ellipsis t-strong">
                    {a.accountEmail ?? t('acceptances.deletedAccount')}
                  </div>
                  <div role="cell" className="ellipsis muted">
                    {titleOf(a.docKey)}
                  </div>
                  <div role="cell" className="mono t-sm">
                    {t('list.version', { n: a.versionNumber })}
                  </div>
                  <div role="cell">
                    <Badge tone={a.context === 'signup' ? 'flat' : 'info'}>{t(`acceptances.contexts.${a.context}`)}</Badge>
                  </div>
                  <div role="cell" className="t-xs muted">
                    {a.ipRecorded ? t('acceptances.ipHashed') : '—'}
                  </div>
                  <div role="cell" className="muted t-sm">
                    <time dateTime={a.acceptedAt} title={formatDateTime(a.acceptedAt)}>
                      {timeAgo(a.acceptedAt)}
                    </time>
                  </div>
                </TRow>
              ))
            )}
          </div>
        </>
      )}
      {q.data && q.data.meta.lastPage > 1 && (
        <Pagination meta={q.data.meta} onPage={(p) => setF({ legalPage: String(p) })} noun={t('acceptances.noun')} />
      )}
    </Card>
  );
}

/** The Legal section of Governance → Policies & terms: the school templates (coursiva.com's are on Website). */
export default function LegalSection() {
  const t = useT();
  return (
    <>
      <div className="callout callout--warn" role="note">
        {t('notAdvice')}
      </div>
      <p className="t-sm muted" style={{ margin: 0 }}>
        {t('templatesOnly.text')}{' '}
        <Link to={SITE_LEGAL_HREF} className="link">
          {t('templatesOnly.link')}
        </Link>
      </p>
      <DocumentsCard scope="template" />
    </>
  );
}
