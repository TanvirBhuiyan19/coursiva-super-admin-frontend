import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FULL, RichTextEditor } from '@/components/editor';
import {
  Badge,
  Empty,
  ErrorState,
  FormError,
  Screen,
  Skeleton,
  LoadingRegion,
  Spinner,
  Textarea,
  UnsavedChangesGuard,
} from '@/components/ui';
import { useCan } from '@/features/auth/useCan';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { cx } from '@/lib/cx';
import { intlLocale } from '@/lib/i18n';
import { toast } from '@/store/ui';
import { blogKeys, uploadInlineImage, useCreatePost, usePost, useUpdatePost } from '../api';
import { t as translate, useT } from '../i18n';
import { AUTOSAVE_MS, EXCERPT_MAX, TITLE_MAX, readMinutes, slugify, wordCount } from '../rules';
import type { BlogPost, BlogPostStatus } from '../../types';
import { changes, formOf, inputOf, slugFollows, type FieldErrors, type Form, type SaveMode } from './draft';
import { CoverPanel, CtaPanel, OrganisePanel, Panel, PublishPanel, SeoPanel } from './Panels';
import { RevisionsPanel } from './RevisionsPanel';
import '../blog.css';

const BLOG = '/website/blog';
const postPath = (id: string) => `/website/blog/posts/${id}`;
const TONE: Record<BlogPostStatus, 'good' | 'info' | 'flat'> = { Published: 'good', Scheduled: 'info', Draft: 'flat' };

type SaveState =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: number }
  | { kind: 'failed'; error: string; mode: SaveMode }
  | { kind: 'invalid' }
  | { kind: 'needsTitle' };

const clock = (ms: number) => new Intl.DateTimeFormat(intlLocale(), { hour: 'numeric', minute: '2-digit' }).format(new Date(ms));

/** `/website/blog/posts/new` and `/website/blog/posts/:id`. A new post keeps its editor when it gets its address. */
export default function PostEditorRoute() {
  const { id = 'new' } = useParams();
  const [alias, setAlias] = useState<{ from: string; to: string } | null>(null);
  const key = alias && alias.to === id ? alias.from : id;
  return <EditorLoader key={key} id={id} onCreated={(to) => setAlias({ from: key, to })} />;
}

function EditorLoader({ id, onCreated }: { id: string; onCreated: (id: string) => void }) {
  const t = useT();
  const isNew = id === 'new';
  const query = usePost(isNew ? null : id);
  if (isNew) return <Editor initial={undefined} onCreated={onCreated} />;
  if (query.isPending) return <EditorSkeleton />;
  if (query.error)
    return (
      <Screen label={t('editor.loading')}>
        <Link to={BLOG} className="btn btn--sm" style={{ alignSelf: 'flex-start' }}>
          {t('editor.back')}
        </Link>
        {query.error instanceof ApiError && query.error.isNotFound ? (
          <Empty>{t('editor.notFound')}</Empty>
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </Screen>
    );
  return <Editor initial={query.data} onCreated={onCreated} />;
}

function EditorSkeleton() {
  const t = useT();
  return (
    <Screen label={t('editor.loading')}>
      <LoadingRegion>
        <div className="stack" style={{ gap: 16 }}>
          <Skeleton h={34} w="40%" />
          <div className="wb-ed-grid">
            <div className="stack" style={{ gap: 14 }}>
              <Skeleton h={44} r={8} />
              <Skeleton h={320} r={8} />
            </div>
            <div className="stack" style={{ gap: 14 }}>
              <Skeleton h={120} r={8} />
              <Skeleton h={120} r={8} />
            </div>
          </div>
        </div>
      </LoadingRegion>
    </Screen>
  );
}

/** The editor's "Upload image": stores the file, returns its URL (field errors become the message). */
const uploadImage = (file: File) =>
  uploadInlineImage(file).catch((err: unknown) => {
    throw new Error(err instanceof ApiError ? (err.field('file') ?? err.message) : translate('editor.imageFailed'));
  });

function Editor({ initial, onCreated }: { initial: BlogPost | undefined; onCreated: (id: string) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const manage = useCan()('website.manage');
  const create = useCreatePost();
  const update = useUpdatePost();
  const [postId, setPostId] = useState(initial?.id ?? null);
  const query = usePost(postId);
  const post = query.data ?? initial;
  const live = post?.status === 'Published';
  // A new post's URL follows its title until it is first saved (the server makes it unique); after that the slug changes
  // only when someone edits it under SEO & social, so a save never sends a slug the author didn't choose.
  const hasPost = !!post;

  const [base, setBase] = useState(() => formOf(initial));
  const [form, setForm] = useState(base);
  const patch = useMemo(() => changes(form, base), [form, base]);
  const dirty = Object.keys(patch).length > 0;
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [nowLive, setNowLive] = useState(false);
  const blocked = save.kind === 'failed' || save.kind === 'invalid';

  const set = useCallback(
    <K extends keyof Form>(k: K, v: Form[K]) => {
      setForm((f) => {
        const next = { ...f, [k]: v };
        // A draft's URL follows its title until someone edits the slug; a published URL never changes by itself.
        if (k === 'title' && !hasPost && slugFollows(f)) next.slug = slugify(String(v));
        return next;
      });
      setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
      setSave((s) => (s.kind === 'failed' || s.kind === 'invalid' || s.kind === 'needsTitle' ? { kind: 'idle' } : s));
    },
    [hasPost],
  );

  // The latest values for a save, which outlives the render that started it.
  const latest = useRef({ form, base, post });
  useLayoutEffect(() => {
    latest.current = { form, base, post };
  });
  const inflight = useRef<Promise<BlogPost | null> | null>(null);
  /** The address this editor is about to move to itself (a created post, a deleted one): not "leaving". */
  const selfNav = useRef<string | null>(null);

  const persist = useCallback(
    async (mode: SaveMode): Promise<BlogPost | null> => {
      // Saves run one at a time. `latest` is written synchronously when a save lands (not on the next render), so a save
      // queued behind another (Ctrl+S or Publish during the first autosave) sees the created post and never creates twice.
      while (inflight.current) await inflight.current;
      const { form: f, base: b, post: p } = latest.current;
      const diff = changes(f, b);
      if (p && !Object.keys(diff).length) return p;
      if (!f.title.trim()) {
        setErrors((e) => ({ ...e, title: translate('editor.titleRequired') }));
        setSave({ kind: 'needsTitle' });
        return null;
      }
      const run = async (): Promise<BlogPost | null> => {
        setSave({ kind: 'saving' });
        setFormError(null);
        try {
          let result: BlogPost;
          if (p) {
            result = await update.mutateAsync({ id: p.id, ...inputOf(diff), ...(mode === 'autosave' ? { autosave: true } : {}) });
            latest.current = { ...latest.current, base: { ...latest.current.base, ...diff }, post: result };
            setBase((x) => ({ ...x, ...diff }));
          } else {
            const input = inputOf(changes(f, formOf(undefined)));
            // A slug that only follows the title is the server's to make unique (`-2`, `-3`…).
            if (slugFollows(f)) delete input.slug;
            result = await create.mutateAsync(input);
            const server = formOf(result);
            // The server may have made the slug unique and credits the author: take those unless edited meanwhile.
            const adopt = (x: Form): Form => ({
              ...x,
              slug: x.slug === f.slug ? result.slug : x.slug,
              authorId: x.authorId || server.authorId,
            });
            latest.current = { form: adopt(latest.current.form), base: server, post: result };
            setBase(server);
            setForm(adopt);
            setPostId(result.id);
            selfNav.current = postPath(result.id);
            onCreated(result.id);
            void navigate(postPath(result.id), { replace: true });
          }
          setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in diff) && k !== 'title')));
          setSave({ kind: 'saved', at: Date.now() });
          return result;
        } catch (err) {
          if (err instanceof ApiError && err.status === 409 && mode === 'autosave') {
            // Published meanwhile (its schedule came due, or someone else): stop autosaving, keep the edits.
            setNowLive(true);
            setSave({ kind: 'idle' });
            if (p) await qc.invalidateQueries({ queryKey: blogKeys.detail(p.id) });
          } else if (err instanceof ApiError && err.isValidation) {
            setErrors((e) => ({ ...e, ...Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0]])) }));
            setSave({ kind: 'invalid' });
          } else setSave({ kind: 'failed', error: errorMessage(err), mode });
          return null;
        }
      };
      const promise = run();
      inflight.current = promise;
      void promise.finally(() => {
        if (inflight.current === promise) inflight.current = null;
      });
      return promise;
    },
    [create, update, qc, navigate, onCreated],
  );

  // Drafts and scheduled posts autosave 2 s after the last edit. Published posts change only on Update.
  useEffect(() => {
    if (!manage || live || !dirty || blocked || !form.title.trim()) return undefined;
    const timer = setTimeout(() => void persist('autosave'), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [form, base, manage, live, dirty, blocked, persist]);

  const explicitSave = useCallback(() => {
    void persist('save').then((p) => {
      if (p) toast(translate(p.status === 'Published' ? 'editor.updated' : 'editor.draftSaved'));
    });
  }, [persist]);

  // Ctrl/⌘+S saves (a draft now; a published post's Update).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (manage) explicitSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [explicitSave, manage]);

  const errorList = Object.entries(errors).filter((e): e is [string, string] => !!e[1]);
  const words = wordCount(form.body);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  // The title grows with its text (no scrollbar, no fixed rows).
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${String(el.scrollHeight)}px`;
  }, [form.title]);

  const status = post?.status ?? 'Draft';
  const heading = post ? t('editor.editHeading') : t('editor.newHeading');

  return (
    <Screen label={heading}>
      <UnsavedChangesGuard when={manage && (dirty || save.kind === 'saving')} allow={(p) => p === selfNav.current} />
      <header className="wb-ed-bar">
        <Link to={BLOG} className="btn btn--sm">
          {t('editor.back')}
        </Link>
        <h2 className="wb-ed-h">{heading}</h2>
        <Badge tone={TONE[status]}>{t(`status.${status}`)}</Badge>
        {manage && (
          <SaveIndicator
            save={save}
            dirty={dirty}
            live={live}
            hasPost={!!post}
            titled={!!form.title.trim()}
            onRetry={(m) => void persist(m)}
          />
        )}
        <span style={{ flex: 1 }} />
        {manage && live && (
          <button
            type="button"
            className="btn btn--sm btn--primary"
            aria-label={t('editor.updateLabel')}
            disabled={!dirty || save.kind === 'saving'}
            onClick={explicitSave}
          >
            {save.kind === 'saving' && <Spinner />} {t('editor.update')}
          </button>
        )}
        {manage && !live && (
          <a href="#blog-panel-publish" className="btn btn--sm btn--primary wb-ed-jump">
            {t('editor.publishOptions')}
          </a>
        )}
      </header>
      {!manage && (
        <div className="callout" role="note">
          {t('editor.readOnly')}
        </div>
      )}
      {nowLive && live && (
        <div className="callout callout--accent" role="status">
          {t('editor.nowLive')}
        </div>
      )}
      {save.kind === 'invalid' && errorList.length > 0 && (
        <div className="callout callout--bad" role="alert" aria-labelledby="wb-errors-h">
          <div id="wb-errors-h" style={{ fontWeight: 600 }}>
            {t('editor.save.invalid')}
          </div>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {errorList.map(([k, message]) => (
              <li key={k}>{message}</li>
            ))}
          </ul>
        </div>
      )}
      <FormError>{formError}</FormError>
      <div className="wb-ed-grid">
        <div className="wb-ed-main card">
          <label className="sr-only" htmlFor="wb-title">
            {t('editor.title')}
          </label>
          <textarea
            ref={titleRef}
            id="wb-title"
            className="wb-title"
            rows={1}
            placeholder={t('editor.title')}
            maxLength={TITLE_MAX}
            value={form.title}
            readOnly={!manage}
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? 'wb-title-err' : undefined}
            onChange={(e) => set('title', e.target.value.replace(/\n/g, ' '))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                document.getElementById('wb-excerpt')?.focus();
              }
            }}
          />
          {errors.title && (
            <div id="wb-title-err" className="field-error" role="alert">
              {errors.title}
            </div>
          )}
          <div>
            <label className="field-label" htmlFor="wb-excerpt">
              {t('editor.excerpt')}
            </label>
            <Textarea
              id="wb-excerpt"
              rows={2}
              maxLength={EXCERPT_MAX}
              placeholder={t('editor.excerptPh')}
              value={form.excerpt}
              readOnly={!manage}
              aria-invalid={errors.excerpt ? true : undefined}
              aria-describedby="wb-excerpt-msg"
              onChange={(e) => set('excerpt', e.target.value)}
            />
            <div id="wb-excerpt-msg" className={errors.excerpt ? 'field-error' : 'field-hint'} role={errors.excerpt ? 'alert' : undefined}>
              {errors.excerpt ?? t('editor.count', { n: form.excerpt.length, max: EXCERPT_MAX })}
            </div>
          </div>
          <div>
            <RichTextEditor
              aria-label={t('editor.body')}
              {...(errors.body ? { 'aria-invalid': true } : {})}
              features={FULL}
              minHeight={420}
              placeholder={t('editor.bodyPh')}
              value={form.body}
              disabled={!manage}
              onChange={(v) => set('body', v)}
              {...(manage ? { onUploadImage: uploadImage } : {})}
            />
            {errors.body && (
              <div className="field-error" role="alert">
                {errors.body}
              </div>
            )}
          </div>
          <div className="hstack wrap t-xs faint" style={{ gap: 14 }}>
            <span>{t('editor.words', { count: words })}</span>
            <span>{t('editor.readMin', { count: readMinutes(words) })}</span>
            {manage && <span>{t('editor.shortcut')}</span>}
          </div>
        </div>
        <aside className="wb-ed-side" aria-label={t('editor.panels.publish')}>
          <PublishPanel
            post={post}
            manage={manage}
            dirty={dirty}
            persist={persist}
            onDeleted={() => {
              selfNav.current = BLOG;
              void navigate(BLOG);
            }}
            onError={setFormError}
            setErrors={setErrors}
            errors={errors}
          />
          <CoverPanel post={post} form={form} set={set} errors={errors} manage={manage} />
          <OrganisePanel form={form} set={set} errors={errors} manage={manage} />
          <CtaPanel form={form} set={set} errors={errors} manage={manage} />
          <SeoPanel post={post} form={form} set={set} errors={errors} manage={manage} />
          {post ? (
            <RevisionsPanel
              post={post}
              manage={manage}
              onRestored={(p) => {
                const restored = { title: p.title, excerpt: p.excerpt, body: p.body };
                setForm((f) => ({ ...f, ...restored }));
                setBase((b) => ({ ...b, ...restored }));
              }}
            />
          ) : (
            <Panel id="blog-panel-revisions" title={t('editor.panels.revisions')}>
              <p className="t-sm muted" style={{ margin: 0 }}>
                {t('editor.revisions.empty')}
              </p>
            </Panel>
          )}
        </aside>
      </div>
    </Screen>
  );
}

function SaveIndicator({
  save,
  dirty,
  live,
  hasPost,
  titled,
  onRetry,
}: {
  save: SaveState;
  dirty: boolean;
  live: boolean;
  hasPost: boolean;
  titled: boolean;
  onRetry: (mode: SaveMode) => void;
}) {
  const t = useT();
  const [state, text] =
    save.kind === 'saving'
      ? ['saving', t('editor.save.saving')]
      : save.kind === 'failed'
        ? ['failed', t('editor.save.failed')]
        : save.kind === 'invalid'
          ? ['failed', t('editor.save.invalid')]
          : save.kind === 'needsTitle'
            ? ['unsaved', t('editor.save.needsTitle')]
            : dirty
              ? ['unsaved', titled ? t('editor.save.unsaved') : t('editor.save.needsTitle')]
              : live
                ? ['saved', t('editor.save.live')]
                : save.kind === 'saved'
                  ? ['saved', t('editor.save.saved', { time: clock(save.at) })]
                  : hasPost
                    ? ['saved', t('editor.save.savedPlain')]
                    : ['idle', ''];
  return (
    <span className="hstack" style={{ gap: 8 }}>
      <span className={cx('wb-save', `is-${state}`)} role="status" title={save.kind === 'failed' ? save.error : undefined}>
        {text && <span className="wb-save-dot" aria-hidden="true" />}
        {text}
      </span>
      {save.kind === 'failed' && (
        <button type="button" className="link t-xs" onClick={() => onRetry(save.mode)}>
          {t('editor.save.retry')}
        </button>
      )}
    </span>
  );
}
