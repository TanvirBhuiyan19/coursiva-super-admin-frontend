import { useState } from 'react';
import { Badge, ErrorState, LoadingRegion, Modal, SkTableRows, SkText, Spinner } from '@/components/ui';
import { formatDateTime, timeAgo } from '@/lib/format';
import { toast } from '@/store/ui';
import { useRestoreRevision, useRevision, useRevisions } from '../api';
import { t as translate, useT } from '../i18n';
import type { BlogPost } from '../../types';
import { Panel } from './Panels';

/** Every save leaves a revision: a list (newest first); open one to read it and restore it. */
export function RevisionsPanel({ post, manage, onRestored }: { post: BlogPost; manage: boolean; onRestored: (p: BlogPost) => void }) {
  const t = useT();
  const list = useRevisions(post.id);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <Panel id="blog-panel-revisions" title={t('editor.panels.revisions')}>
      {list.isPending ? (
        <SkTableRows template="minmax(0,1fr) 60px" rows={3} rowStyle={{ padding: '10px 0' }} cells={['two', 50]} />
      ) : list.error ? (
        <ErrorState compact error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <p className="t-sm muted" style={{ margin: 0 }}>
          {t('editor.revisions.none')}
        </p>
      ) : (
        <ul className="plain-list stack" style={{ gap: 8 }} aria-label={t('editor.revisions.label')}>
          {list.data.map((r) => (
            <li key={r.id} className="hstack" style={{ gap: 8, alignItems: 'flex-start' }}>
              <div className="min0" style={{ flex: 1 }}>
                <div className="t-sm" title={formatDateTime(r.createdAt)}>
                  {timeAgo(r.createdAt)}
                </div>
                <div className="t-xs muted ellipsis">
                  {r.editorName
                    ? t('editor.revisions.by', { reason: t(`editor.revisions.reasons.${r.reason}`), name: r.editorName })
                    : t(`editor.revisions.reasons.${r.reason}`)}
                  {' · '}
                  {t('editor.revisions.words', { count: r.wordCount })}
                </div>
              </div>
              <button
                type="button"
                className="btn btn--sm"
                aria-label={t('editor.revisions.viewLabel', { time: formatDateTime(r.createdAt) })}
                onClick={() => setOpen(r.id)}
              >
                {t('editor.revisions.view')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open !== null && (
        <RevisionDialog
          post={post}
          rev={open}
          manage={manage}
          onClose={() => setOpen(null)}
          onRestored={(p) => {
            setOpen(null);
            onRestored(p);
          }}
        />
      )}
    </Panel>
  );
}

function RevisionDialog({
  post,
  rev,
  manage,
  onClose,
  onRestored,
}: {
  post: BlogPost;
  rev: number;
  manage: boolean;
  onClose: () => void;
  onRestored: (p: BlogPost) => void;
}) {
  const t = useT();
  const q = useRevision(post.id, rev);
  const restore = useRestoreRevision(post.id);
  const live = post.status === 'Published';
  const time = q.data ? formatDateTime(q.data.createdAt) : '';
  return (
    <Modal onClose={onClose} label={t('editor.revisions.dialog', { time })} width={720}>
      <div className="hstack" style={{ gap: 10, alignItems: 'flex-start' }}>
        <h2 className="modal-title min0" style={{ flex: 1 }}>
          {t('editor.revisions.dialog', { time })}
        </h2>
        {q.data && <Badge tone="flat">{t(`editor.revisions.reasons.${q.data.reason}`)}</Badge>}
        <button type="button" className="close-x" aria-label={t('editor.revisions.close')} onClick={onClose}>
          ×
        </button>
      </div>
      {q.isPending ? (
        <LoadingRegion>
          <SkText lines={6} />
        </LoadingRegion>
      ) : q.error ? (
        <ErrorState compact error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <div className="stack" style={{ gap: 12, marginTop: 10 }}>
          <h3 className="display" style={{ margin: 0, fontSize: 18, overflowWrap: 'anywhere' }}>
            {q.data.title}
          </h3>
          {q.data.excerpt && (
            <div>
              <div className="field-label">{t('editor.revisions.excerpt')}</div>
              <p className="t-sm muted" style={{ margin: 0 }}>
                {q.data.excerpt}
              </p>
            </div>
          )}
          <div>
            <div className="field-label">{t('editor.revisions.body')}</div>
            <pre className="wb-rev-body">{q.data.body}</pre>
          </div>
          {manage && live && (
            <div className="callout callout--warn" role="note">
              {t('editor.revisions.liveNote')}
            </div>
          )}
          {manage && (
            <div className="hstack" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                {t('editor.revisions.close')}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                disabled={restore.isPending}
                onClick={() =>
                  restore.mutate(rev, {
                    onSuccess: (p) => {
                      toast(translate('editor.revisions.restored'));
                      onRestored(p);
                    },
                  })
                }
              >
                {restore.isPending && <Spinner />} {live ? t('editor.revisions.restoreLive') : t('editor.revisions.restore')}
              </button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
