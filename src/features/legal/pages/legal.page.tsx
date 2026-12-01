// The legal document editor (`/governance/legal/{scope}/{key}`): title and sections with variable chips, live preview,
// missing-variable checklist, draft save/discard, publish (now or scheduled), version history and diff.
// `/governance/legal` itself is the Legal section of Governance → Policies & terms.
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { preloadRichTextEditor } from '@/components/editor';
import {
  Badge,
  ConfirmButton,
  Empty,
  ErrorState,
  Field,
  FormError,
  Input,
  Screen,
  SkeletonRows,
  Spinner,
  UnsavedChangesGuard,
  useDragReorder,
} from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { formatDate, formatDateTime, timeAgo } from '@/lib/format';
import { toast } from '@/store/ui';
import {
  useCancelLegalSchedule,
  useDiscardLegalDraft,
  useLegalDocument,
  useLegalVariables,
  useLegalVersion,
  usePublishLegalDraft,
  useSaveLegalDraft,
} from '../api';
import { HistoryPanel } from '../components/HistoryPanel';
import { listHref, SITE_LEGAL_HREF } from '../components/links';
import { PreviewPane } from '../components/PreviewPane';
import { PublishDialog } from '../components/PublishDialog';
import { SectionEditor, type EditableSection, type LegalTextField } from '../components/SectionEditor';
import { VariablePicker } from '../components/VariablePicker';
import { LegalVariablesContext } from '../editor/context';
import type { VariableInsertHandle } from '../editor/VariablesPlugin';
import { useT } from '../i18n';
import { LEGAL_SCOPES, type LegalDocDetail, type LegalScope, type LegalSection, type LegalVariable, type LegalVersion } from '../types';

const MAX_TITLE = 160;
const MAX_SECTIONS = 60;

let seq = 0;
const nextUid = () => `s${String((seq += 1))}`;
const editable = (sections: readonly LegalSection[]): EditableSection[] =>
  sections.map((s) => ({ id: s.id, heading: s.heading, summary: s.summary, body: s.body, uid: nextUid() }));
const plain = (sections: readonly EditableSection[]): LegalSection[] =>
  sections.map(({ id, heading, summary, body }) => ({ id, heading, summary, body }));
const snapshot = (title: string, sections: readonly EditableSection[]) => JSON.stringify({ title, sections: plain(sections) });

type SectionErrors = Record<string, { heading?: string; summary?: string; body?: string }>;

interface EditorProps {
  scope: LegalScope;
  detail: LegalDocDetail;
  /** The text the editor starts from: the draft, else the scheduled version, else the live one. */
  source: LegalVersion | null;
  variables: readonly LegalVariable[];
  /** After discard / publish / cancel: reload the editor from the server's text. */
  onReset: () => void;
}

function DocumentEditor({ scope, detail, source, variables, onReset }: EditorProps) {
  const t = useT();
  const manage = useCan()('governance.manage');
  const save = useSaveLegalDraft(scope, detail.key);
  const discard = useDiscardLegalDraft(scope, detail.key);
  const publish = usePublishLegalDraft(scope, detail.key);
  const cancel = useCancelLegalSchedule(scope, detail.key);

  const [title, setTitle] = useState(() => source?.title ?? detail.title);
  const [sections, setSections] = useState<EditableSection[]>(() => editable(source?.sections ?? []));
  const [baseline, setBaseline] = useState(() => snapshot(source?.title ?? detail.title, editable(source?.sections ?? [])));
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [titleError, setTitleError] = useState<string | undefined>();
  const [sectionErrors, setSectionErrors] = useState<SectionErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ uid: string; field: LegalTextField } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const handles = useRef(new Map<string, VariableInsertHandle>());

  const dirty = snapshot(title, sections) !== baseline;
  const draft = detail.draft;
  const upcoming = detail.upcoming;
  const nextNumber = Math.max(0, ...detail.history.map((v) => v.number)) + 1;
  const busy = save.isPending || discard.isPending || publish.isPending || cancel.isPending;
  const byKey = new Map(variables.map((v) => [v.key, v]));

  const patch = (uid: string, p: Partial<LegalSection>) => setSections((list) => list.map((s) => (s.uid === uid ? { ...s, ...p } : s)));
  const moveTo = (from: number, to: number) =>
    setSections((list) => {
      if (to < 0 || to >= list.length) return list;
      const next = [...list];
      const [s] = next.splice(from, 1);
      if (s) next.splice(to, 0, s);
      return next;
    });
  const move = (i: number, dir: -1 | 1) => moveTo(i, i + dir);
  // Drag the grip (pointer), or focus it and press Space, the arrows and Space again (keyboard); the up/down buttons stay.
  const dnd = useDragReorder({
    keys: sections.map((s) => s.uid),
    name: (i) => t('sections.dragName', { n: i + 1, heading: sections[i]?.heading.trim() || t('sections.untitled') }),
    onMove: moveTo,
    disabled: !manage,
  });
  const add = () => {
    const uid = nextUid();
    setSections((list) => [...list, { uid, id: '', heading: '', summary: '', body: '' }]);
    // Focus the new section's heading once it renders.
    setTimeout(() => document.querySelector<HTMLInputElement>(`[data-section="${uid}"] input`)?.focus(), 0);
  };

  const onSave = () => {
    setTitleError(undefined);
    setSectionErrors({});
    setFormError(null);
    const sent = sections;
    save.mutate(
      { title, sections: plain(sent) },
      {
        onSuccess: (d) => {
          const saved = d.draft;
          if (saved) {
            // The server trims and assigns anchors: adopt them, keep the local keys (and so the editors).
            const next = sent.map((s, i) => ({ ...s, ...(saved.sections[i] ?? {}) }));
            setTitle(saved.title);
            setSections(next);
            setBaseline(snapshot(saved.title, next));
          }
          toast(t('editor.saved', { title: detail.title }));
        },
        onError: (err) => {
          if (!(err instanceof ApiError) || !err.isValidation) {
            setFormError(errorMessage(err));
            return;
          }
          const next: SectionErrors = {};
          for (const [field, msgs] of Object.entries(err.fieldErrors)) {
            const m = /^sections\.(\d+)\.(heading|summary|body)$/.exec(field);
            const uid = m ? sent[Number(m[1])]?.uid : undefined;
            if (m && uid) next[uid] = { ...next[uid], [m[2] as 'heading']: msgs[0] };
          }
          setSectionErrors(next);
          setTitleError(err.field('title'));
          setCollapsed((c) => new Set([...c].filter((uid) => !next[uid])));
          setFormError(err.field('sections') ?? (Object.keys(next).length || err.field('title') ? t('editor.fixErrors') : err.message));
        },
      },
    );
  };

  const insertVariable = (v: LegalVariable) => {
    const at = picker;
    setPicker(null);
    if (at) handles.current.get(`${at.uid}:${at.field}`)?.insert(v.key, at.field === 'body' && v.kind === 'table');
  };

  const sectionsLabel = t('editor.sectionsLabel');
  return (
    <Screen max={1400} label={t('editor.screenLabel', { title: detail.title })}>
      <UnsavedChangesGuard when={manage && dirty} />
      <div className="card" style={{ padding: '16px 18px' }}>
        <div className="hstack wrap" style={{ gap: 12, alignItems: 'flex-start' }}>
          <div className="min0" style={{ flex: 1 }}>
            <Link to={listHref(scope)} className="link t-sm">
              {t(scope === 'platform' ? 'editor.backPlatform' : 'editor.backTemplates')}
            </Link>
            <h2 className="card-title" style={{ marginTop: 6 }}>
              {detail.title}
            </h2>
            <div className="hstack wrap t-xs muted" style={{ gap: 8, marginTop: 4 }}>
              <span>{t(`editor.scope.${scope}`)}</span>
              <span className="mono">{detail.path}</span>
              {detail.live && <Badge tone="good">{t('editor.liveVersion', { n: detail.live.number })}</Badge>}
              {draft && (
                <Badge tone="warn" title={draft.updatedAt ? formatDateTime(draft.updatedAt) : undefined}>
                  {draft.authorName
                    ? t('editor.draftBy', { when: timeAgo(draft.updatedAt), name: draft.authorName })
                    : t('editor.draftSaved', { when: timeAgo(draft.updatedAt) })}
                </Badge>
              )}
              <span role="status" className={dirty ? 't-strong fg-warn' : undefined}>
                {dirty ? t('editor.unsaved') : draft ? t('editor.allSaved') : ''}
              </span>
            </div>
          </div>
          {manage && (
            <div className="hstack wrap" style={{ gap: 8 }}>
              <button type="button" className="btn btn--sm" disabled={!dirty || busy} onClick={onReset}>
                {t('editor.discardChanges')}
              </button>
              {draft && (
                <ConfirmButton
                  className="btn btn--sm btn--danger"
                  confirmLabel={t('editor.confirmDiscardDraft')}
                  pending={discard.isPending}
                  disabled={busy}
                  onConfirm={() =>
                    discard.mutate(undefined, {
                      onSuccess: () => {
                        toast(t('editor.draftDiscarded', { title: detail.title }));
                        onReset();
                      },
                    })
                  }
                >
                  {t('editor.discardDraft')}
                </ConfirmButton>
              )}
              <button type="button" className="btn btn--sm" disabled={!dirty || busy} onClick={onSave}>
                {save.isPending && <Spinner />} {t('editor.saveDraft')}
              </button>
              <button
                type="button"
                className="btn btn--sm btn--primary"
                disabled={!draft || dirty || !!upcoming || busy}
                title={
                  upcoming
                    ? t('editor.publishBlockedScheduled')
                    : dirty
                      ? t('editor.publishBlockedDirty')
                      : !draft
                        ? t('editor.publishBlockedNoDraft')
                        : undefined
                }
                onClick={() => setPublishing(true)}
              >
                {t('editor.publish')}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="callout callout--warn" role="note">
        {t('notAdvice')}
      </div>

      {upcoming?.effectiveAt && (
        <div className="callout callout--accent" role="status" style={{ alignItems: 'center' }}>
          <div className="min0" style={{ flex: 1 }}>
            <strong>{t('editor.scheduledTitle', { n: upcoming.number, date: formatDateTime(upcoming.effectiveAt) })}</strong>
            {upcoming.changeSummary && <div className="t-sm">{upcoming.changeSummary}</div>}
            {draft && manage && <div className="t-xs muted">{t('editor.cancelNeedsNoDraft')}</div>}
          </div>
          {manage && (
            <ConfirmButton
              className="btn btn--sm"
              confirmLabel={t('editor.confirmCancelScheduled')}
              pending={cancel.isPending}
              disabled={busy || !!draft || dirty}
              onConfirm={() =>
                cancel.mutate(undefined, {
                  onSuccess: () => {
                    toast(t('editor.scheduleCancelled', { n: upcoming.number }));
                    onReset();
                  },
                })
              }
            >
              {t('editor.cancelScheduled')}
            </ConfirmButton>
          )}
        </div>
      )}

      {!manage && (
        <div className="callout" role="note">
          {t('editor.readOnly')}
        </div>
      )}

      <LegalVariablesContext value={{ byKey }}>
        <div
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 460px), 1fr))', gap: 16, alignItems: 'start' }}
        >
          <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
            <div className="card" style={{ padding: '14px 16px' }}>
              <Field label={t('editor.title')} error={titleError}>
                {(p) => <Input {...p} value={title} maxLength={MAX_TITLE} disabled={!manage} onChange={(e) => setTitle(e.target.value)} />}
              </Field>
            </div>
            {sections.length === 0 ? (
              <Empty>{t('editor.noSections')}</Empty>
            ) : (
              <ol className="plain-list" aria-label={sectionsLabel} style={{ display: 'grid', gap: 12 }}>
                {sections.map((s, i) => (
                  <SectionEditor
                    key={s.uid}
                    section={s}
                    index={i}
                    total={sections.length}
                    errors={sectionErrors[s.uid] ?? {}}
                    collapsed={collapsed.has(s.uid)}
                    disabled={!manage}
                    onChange={(p) => patch(s.uid, p)}
                    onMove={(dir) => move(i, dir)}
                    onRemove={() => setSections((list) => list.filter((x) => x.uid !== s.uid))}
                    onToggle={() =>
                      setCollapsed((c) => {
                        const next = new Set(c);
                        if (next.has(s.uid)) next.delete(s.uid);
                        else next.add(s.uid);
                        return next;
                      })
                    }
                    onPick={(field) => setPicker({ uid: s.uid, field })}
                    drag={{ row: dnd.row(s.uid), handle: dnd.handle(s.uid) }}
                    handle={(field) => (h) => {
                      if (h) handles.current.set(`${s.uid}:${field}`, h);
                      else handles.current.delete(`${s.uid}:${field}`);
                    }}
                  />
                ))}
              </ol>
            )}
            {dnd.live}
            {manage && (
              <div className="hstack wrap" style={{ gap: 8 }}>
                <button type="button" className="btn btn--sm" disabled={sections.length >= MAX_SECTIONS} onClick={add}>
                  {t('editor.addSection')}
                </button>
                <div className="spacer" />
                <button
                  type="button"
                  className="link t-xs"
                  onClick={() => setCollapsed(collapsed.size === sections.length ? new Set() : new Set(sections.map((s) => s.uid)))}
                >
                  {collapsed.size === sections.length ? t('editor.expandAll') : t('editor.collapseAll')}
                </button>
              </div>
            )}
            <FormError>{formError}</FormError>
          </div>
          <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
            <PreviewPane scope={scope} docKey={detail.key} title={title} sections={plain(sections)} />
            <HistoryPanel scope={scope} docKey={detail.key} history={detail.history} current={{ title, sections: plain(sections) }} />
          </div>
        </div>
      </LegalVariablesContext>

      {picker && (
        <VariablePicker
          // The "In short" line is plain text: generated tables only go in a body.
          variables={picker.field === 'summary' ? variables.filter((v) => v.kind !== 'table') : variables}
          onPick={insertVariable}
          onClose={() => setPicker(null)}
        />
      )}
      {publishing && (
        <PublishDialog
          title={detail.title}
          nextNumber={nextNumber}
          reaccept={!!detail.family}
          pending={publish.isPending}
          onClose={() => setPublishing(false)}
          onPublish={(input, onError) =>
            publish.mutate(input, {
              onSuccess: () => {
                setPublishing(false);
                toast(
                  input.effectiveAt
                    ? t('editor.publishedLater', { n: nextNumber, title: detail.title, date: formatDate(input.effectiveAt) })
                    : t('editor.publishedNow', { n: nextNumber, title: detail.title }),
                );
                onReset();
              },
              onError,
            })
          }
        />
      )}
    </Screen>
  );
}

function DocumentRoute() {
  const t = useT();
  const params = useParams();
  const scope = LEGAL_SCOPES.find((s) => s === params.scope);
  const key = params.key ?? '';
  const [revision, setRevision] = useState(0);
  // The editor chunk also carries the preview's styles: start it with the data.
  useEffect(() => preloadRichTextEditor(), []);
  const doc = useLegalDocument(scope ?? 'platform', key);
  const vars = useLegalVariables(scope ?? 'platform');
  const d = doc.data;
  // No draft but a scheduled version: edit from the scheduled text (the newest), not the live one.
  const upcomingN = d && !d.draft && d.upcoming ? d.upcoming.number : null;
  const upcoming = useLegalVersion(scope ?? 'platform', key, upcomingN);

  if (!scope)
    return (
      <Screen>
        <Empty action={<Link to={SITE_LEGAL_HREF}>{t('editor.backToLegal')}</Link>}>{t('editor.notFound')}</Empty>
      </Screen>
    );
  const error = doc.error ?? vars.error ?? upcoming.error;
  if (error)
    return (
      <Screen>
        {error instanceof ApiError && error.isNotFound ? (
          <Empty action={<Link to={listHref(scope)}>{t('editor.backToLegal')}</Link>}>{t('editor.notFound')}</Empty>
        ) : (
          <ErrorState
            error={error}
            onRetry={() => {
              void doc.refetch();
              void vars.refetch();
            }}
          />
        )}
      </Screen>
    );
  if (!d || !vars.data || (upcomingN != null && !upcoming.data))
    return (
      <Screen>
        <div className="card">
          <SkeletonRows rows={10} h={24} />
        </div>
      </Screen>
    );
  const source = d.draft ?? upcoming.data ?? d.liveVersion;
  return (
    <DocumentEditor
      key={`${scope}/${key}#${String(revision)}`}
      scope={scope}
      detail={d}
      source={source}
      variables={vars.data}
      onReset={() => setRevision((r) => r + 1)}
    />
  );
}

/** `/governance/legal/{scope}/{key}`; anything else under `/governance/legal` is the Legal section of Policies. */
export default function LegalPage() {
  return (
    <Routes>
      <Route path=":scope/:key" element={<DocumentRoute />} />
      <Route path="*" element={<Navigate to={SITE_LEGAL_HREF} replace />} />
    </Routes>
  );
}
