import { useState } from 'react';
import { Badge, Card, ConfirmButton, Empty, Icon, Toggle } from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { formatDate, money } from '@/lib/format';
import { toast } from '@/store/ui';
import { useDeleteProofItem, useReorderProof, useSetProofPublished } from '../api';
import { useT } from '../i18n';
import { CONSENT_KINDS, PROOF_MAX_PER_KIND, type ProofItem, type ProofKind } from '../types';
import { ItemEditor } from './ItemEditor';
import { titleOf } from './title';

const UP = 'M18 15l-6-6-6 6';
const DOWN = 'M6 9l6 6 6-6';
const EDIT = 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z';

/** The entry's main line and its detail line. */
function Summary({ item }: { item: ProofItem }) {
  const t = useT();
  if (item.kind === 'testimonial')
    return (
      <>
        <blockquote style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>{item.quote}</blockquote>
        <div className="t-xs muted" style={{ marginTop: 4 }}>
          <span style={{ fontWeight: 600 }}>{item.name}</span> · {item.role}
          {item.rating !== null && <> · {t('list.stars', { count: item.rating })}</>}
        </div>
      </>
    );
  if (item.kind === 'badge')
    return (
      <>
        <div style={{ fontWeight: 600, fontSize: 13 }}>
          {item.platform} · {item.label}
        </div>
        {item.url && (
          <a className="link t-xs" href={item.url} target="_blank" rel="noopener noreferrer" style={{ wordBreak: 'break-all' }}>
            {t('list.publicListing')} <span className="sr-only">{t('list.opensNewTab')}</span>
          </a>
        )}
      </>
    );
  return (
    <>
      <div style={{ fontWeight: 600, fontSize: 13 }}>
        {money(item.amount ?? 0)} {item.period ? t(`periods.${item.period}`) : null}
      </div>
      <div className="t-xs muted" style={{ marginTop: 2 }}>
        {item.who} · {item.summary}
      </div>
    </>
  );
}

function Row({
  item,
  index,
  total,
  manage,
  onMove,
  onEdit,
  moving,
}: {
  item: ProofItem;
  index: number;
  total: number;
  manage: boolean;
  onMove: (item: ProofItem, delta: -1 | 1) => void;
  onEdit: (item: ProofItem) => void;
  moving: boolean;
}) {
  const t = useT();
  const publish = useSetProofPublished();
  const remove = useDeleteProofItem();
  const title = titleOf(item);

  const setPublished = (published: boolean) =>
    publish.mutate(
      { item, published },
      { onSuccess: () => toast(published ? t('toasts.published', { title }) : t('toasts.unpublished', { title })) },
    );

  return (
    <li className="row wrap" style={{ gap: 12, padding: '12px 0', alignItems: 'flex-start' }}>
      <div className="min0" style={{ flex: '1 1 260px' }}>
        <Summary item={item} />
        <div className="hstack wrap" style={{ gap: 6, marginTop: 6 }}>
          <Badge xs tone={item.published ? 'good' : 'flat'}>
            {item.published ? t('list.published') : t('list.draft')}
          </Badge>
          <Badge xs tone="info">
            {item.locale ? t(`locales.${item.locale}`) : t('list.allLanguages')}
          </Badge>
          {CONSENT_KINDS.includes(item.kind) && item.consentAt && (
            <span className="t-xs faint">{t('list.consentOn', { date: formatDate(item.consentAt) })}</span>
          )}
        </div>
      </div>
      {manage && (
        <div className="hstack wrap" style={{ gap: 6, alignItems: 'center' }}>
          <Toggle on={item.published} label={t('list.publishLabel', { title })} disabled={publish.isPending} onChange={setPublished} />
          <button
            type="button"
            className="icon-btn"
            aria-label={t('list.moveUp', { title })}
            disabled={index === 0 || moving}
            onClick={() => onMove(item, -1)}
          >
            <Icon d={UP} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('list.moveDown', { title })}
            disabled={index === total - 1 || moving}
            onClick={() => onMove(item, 1)}
          >
            <Icon d={DOWN} />
          </button>
          <button type="button" className="icon-btn" aria-label={t('list.edit', { title })} onClick={() => onEdit(item)}>
            <Icon d={EDIT} />
          </button>
          <ConfirmButton
            className="btn btn--sm btn--danger"
            confirmLabel={t('list.confirmRemove')}
            pending={remove.isPending}
            onConfirm={() => remove.mutate(item, { onSuccess: () => toast(t('toasts.removed', { title })) })}
          >
            <span aria-hidden="true">{t('list.remove')}</span>
            <span className="sr-only">{t('list.removeLabel', { title })}</span>
          </ConfirmButton>
        </div>
      )}
    </li>
  );
}

/** One kind's entries: add, edit, publish, reorder, remove. */
export function ProofList({ kind, items }: { kind: ProofKind; items: ProofItem[] }) {
  const t = useT();
  const manage = useCan()('website.manage');
  const reorder = useReorderProof();
  // null = closed; 'new' = adding; otherwise the entry being edited.
  const [editing, setEditing] = useState<ProofItem | 'new' | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const full = items.length >= PROOF_MAX_PER_KIND;

  const move = (item: ProofItem, delta: -1 | 1) => {
    const from = items.findIndex((i) => i.id === item.id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= items.length) return;
    const ids = items.map((i) => i.id);
    ids.splice(from, 1);
    ids.splice(to, 0, item.id);
    reorder.mutate(
      { kind, ids },
      { onSuccess: () => setAnnouncement(t('list.moved', { title: titleOf(item), position: to + 1, total: items.length })) },
    );
  };

  return (
    <Card
      title={t(`list.label.${kind}`)}
      sub={
        <>
          {t(`list.sub.${kind}`)} · {t('list.count', { count: items.length, max: PROOF_MAX_PER_KIND })}
        </>
      }
      right={
        manage ? (
          <button type="button" className="btn btn--sm btn--primary" disabled={full} onClick={() => setEditing('new')}>
            {t(`list.add.${kind}`)}
          </button>
        ) : undefined
      }
    >
      {manage && full && <p className="note">{t('list.full', { max: PROOF_MAX_PER_KIND })}</p>}
      {items.length === 0 ? (
        <Empty>{t(`list.empty.${kind}`)}</Empty>
      ) : (
        <ol className="plain-list" aria-label={t(`list.label.${kind}`)}>
          {items.map((item, index) => (
            <Row
              key={item.id}
              item={item}
              index={index}
              total={items.length}
              manage={manage}
              moving={reorder.isPending}
              onMove={move}
              onEdit={setEditing}
            />
          ))}
        </ol>
      )}
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>
      {editing && <ItemEditor kind={kind} item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}
