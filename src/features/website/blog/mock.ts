// Mock implementation of /website/blog… (backend-golang/docs/marketing-blog-spec.md §3): coursiva.com's blog. Laravel
// is canonical; Go answers the same JSON, status codes and messages. Every staff write is audited under Website and
// revalidates the marketing site (`m:posts`, `m:post:<slug>`, the old slug on a rename); autosaves do neither.
import { http, HttpResponse } from 'msw';
import { staff } from '@/mocks/collections';
import { ago, collection, fromNow, id } from '@/mocks/db';
import {
  authorize,
  handle,
  HttpError,
  invalid,
  noContent,
  notFound,
  ok,
  paginate,
  query,
  readBody,
  recordAudit,
  route,
} from '@/mocks/http';
import {
  BLOG_BULK_ACTIONS,
  BLOG_CTAS,
  BLOG_STATS_DAYS,
  BLOG_SUBSCRIBER_STATUSES,
  type BlogAuthor,
  type BlogAuthorInput,
  type BlogAuthorLink,
  type BlogBulkAction,
  type BlogBulkResult,
  type BlogCategory,
  type BlogCategoryInput,
  type BlogCta,
  type BlogLocale,
  type BlogPost,
  type BlogPostInput,
  type BlogPostStats,
  type BlogPostStatus,
  type BlogPostSummary,
  type BlogRevision,
  type BlogRevisionReason,
  type BlogRevisionSummary,
  type BlogSubscriber,
  type BlogSubscriberStatus,
  type BlogSummary,
  type BlogTag,
  type BlogTagInput,
} from '../types';
import {
  AUTHOR_BIO_MAX,
  AUTHOR_LINKS_MAX,
  AUTHOR_NAME_MAX,
  AUTHOR_SLUG_MAX,
  AUTHOR_TITLE_MAX,
  BULK_MAX,
  CATEGORY_DESC_MAX,
  CATEGORY_MAX,
  COVER_ALT_MAX,
  EXCERPT_MAX,
  IMAGE_MAX_BYTES,
  IMAGE_TYPES,
  LINK_LABEL_MAX,
  SEO_DESC_MAX,
  SEO_TITLE_MAX,
  SLUG_MAX,
  SLUG_RE,
  TAG_MAX,
  TAGS_MAX,
  TITLE_MAX,
  isCanonical,
  isHttps,
  readMinutes,
  slugify,
  wordCount,
} from './rules';

/** The marketing site in demo data (a deployment's host comes from its configuration, never from the console). */
const SITE = 'https://coursiva.com';
/** The languages the marketing site serves (its next-intl routing); only these are valid post locales. */
export const SITE_LOCALES = ['en'];
const sitePath = (locale: BlogLocale, path: string) => `${SITE}${locale === 'en' ? '' : `/${locale}`}/${path}`;

// ---------- Rows ----------
interface PostRow {
  id: string;
  title: string;
  slug: string;
  locale: BlogLocale;
  status: BlogPostStatus;
  publishedAt: string | null;
  scheduledFor: string | null;
  excerpt: string;
  body: string;
  seoTitle: string;
  seoDescription: string;
  categories: string[];
  tags: string[];
  authorId: string | null;
  cta: BlogCta;
  coverUrl: string | null;
  coverAlt: string;
  ogImageUrl: string | null;
  featured: boolean;
  canonicalUrl: string;
  noindex: boolean;
  contentUpdatedAt: string | null;
  /** Lifetime figures and the last two 30-day windows (deterministic demo stats). */
  views: number;
  views30d: number;
  viewsPrev30d: number;
  avgReadSeconds: number | null;
  topSource: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RevisionRow {
  id: string;
  rev: number;
  postId: string;
  editorId: string | null;
  reason: BlogRevisionReason;
  createdAt: string;
  title: string;
  excerpt: string;
  body: string;
}

interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  position: number;
}
interface TagRow {
  id: string;
  name: string;
  slug: string;
}
interface AuthorRow {
  id: string;
  name: string;
  slug: string;
  title: string;
  bio: string;
  avatarUrl: string | null;
  links: BlogAuthorLink[];
  platformUserId: string | null;
}
interface SubscriberRow {
  id: string;
  email: string;
  status: BlogSubscriberStatus;
  locale: string | null;
  sourcePostId: string | null;
  confirmedAt: string | null;
  createdAt: string;
}
/** An old slug of a renamed published post (`marketing_post_slugs`); id = the old slug. */
interface OldSlugRow {
  id: string;
  postId: string;
  createdAt: string;
}

/** A branded gradient tile as the demo cover (a real backend stores an uploaded file). */
const tile = (a: string, b: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 16 9"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="16" height="9" fill="url(#g)"/></svg>`,
  )}`;

// ---------- Seed (sample content) ----------
export const blogAuthors = collection<AuthorRow>('marketingBlogAuthors', () => [
  {
    id: 'ma_seed_sam',
    name: 'Sam Ortega',
    slug: 'sam-ortega',
    title: 'Co-founder, Coursiva',
    bio: 'Sam writes about pricing, launches and the business side of teaching online.',
    avatarUrl: null,
    links: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/in/example-sam' }],
    platformUserId: 'st_sam',
  },
  {
    id: 'ma_seed_priya',
    name: 'Priya Shah',
    slug: 'priya-shah',
    title: 'Head of Customer Success',
    bio: 'Priya helps schools move to Coursiva and shares what the best ones do differently.',
    avatarUrl: null,
    links: [],
    platformUserId: 'st_priya',
  },
  {
    id: 'ma_seed_guest',
    name: 'Ava Lindqvist',
    slug: 'ava-lindqvist',
    title: 'Learning designer (guest author)',
    bio: 'Ava designs cohort programmes for professional training providers.',
    avatarUrl: null,
    links: [{ label: 'Website', url: 'https://ava.example.com' }],
    platformUserId: null,
  },
  {
    id: 'ma_seed_jordan',
    name: 'Jordan Reyes',
    slug: 'jordan-reyes',
    title: 'Course creator (guest author)',
    bio: '',
    avatarUrl: null,
    links: [],
    platformUserId: null,
  },
]);

export const blogCategories = collection<CategoryRow>('marketingBlogCategories', () => [
  { id: 'mc_seed_guides', name: 'Guides', slug: 'guides', description: 'Step-by-step help for running an online school.', position: 0 },
  { id: 'mc_seed_product', name: 'Product', slug: 'product', description: 'What’s new in Coursiva.', position: 1 },
  { id: 'mc_seed_stories', name: 'Creator stories', slug: 'creator-stories', description: 'Schools that grew on Coursiva.', position: 2 },
]);

export const blogTags = collection<TagRow>('marketingBlogTags', () => [
  { id: 'mt_seed_pricing', name: 'Pricing', slug: 'pricing' },
  { id: 'mt_seed_marketing', name: 'Marketing', slug: 'marketing' },
  { id: 'mt_seed_cohorts', name: 'Cohorts', slug: 'cohorts' },
  { id: 'mt_seed_certificates', name: 'Certificates', slug: 'certificates' },
  { id: 'mt_seed_video', name: 'Video', slug: 'video' },
]);

function seedPost(key: string, title: string, status: BlogPostStatus, days: number | null, fields: Partial<PostRow>): PostRow {
  const created = ago({ d: Math.abs(days ?? 2) + 3 });
  return {
    id: `mp_seed_${key}`,
    title,
    slug: slugify(title),
    locale: 'en',
    status,
    publishedAt: status === 'Published' && days !== null ? ago({ d: days }) : null,
    scheduledFor: status === 'Scheduled' && days !== null ? fromNow({ d: -days }) : null,
    excerpt: '',
    body: '',
    seoTitle: '',
    seoDescription: '',
    categories: [],
    tags: [],
    authorId: 'ma_seed_sam',
    cta: 'trial',
    coverUrl: null,
    coverAlt: '',
    ogImageUrl: null,
    featured: false,
    canonicalUrl: '',
    noindex: false,
    contentUpdatedAt: null,
    views: 0,
    views30d: 0,
    viewsPrev30d: 0,
    avgReadSeconds: null,
    topSource: null,
    createdBy: 'st_sam',
    createdAt: created,
    updatedAt: created,
    ...fields,
  };
}

export const blogPosts = collection<PostRow>('marketingBlogPosts', () => [
  seedPost('pricing', 'How to price your first online course', 'Published', 20, {
    excerpt: 'Three pricing models that work for new schools, and how to pick one without guessing.',
    body: '## Start with the outcome\n\nPrice the result your learners get, not the hours of video.\n\n## Three models\n\n- One-off price\n- Payment plan\n- Membership\n\n## Test it\n\nRaise the price for the next cohort and watch conversion.',
    categories: ['Guides'],
    tags: ['Pricing', 'Marketing'],
    featured: true,
    coverUrl: tile('#4f46e5', '#06b6d4'),
    coverAlt: 'Price tags on a desk',
    views: 4820,
    views30d: 1910,
    viewsPrev30d: 1520,
    avgReadSeconds: 245,
    topSource: 'Google',
  }),
  seedPost('stories', 'How Example Clinics trained 400 dental nurses', 'Published', 40, {
    excerpt: 'A training provider moved its whole academy in a weekend. Here is what they changed first.',
    body: '## The problem\n\nThree tools, no single record of who finished what.\n\n## The move\n\nOne school, cohorts and certificates in one place.',
    categories: ['Creator stories'],
    tags: ['Cohorts', 'Certificates'],
    authorId: 'ma_seed_priya',
    cta: 'newsletter',
    coverUrl: tile('#0f766e', '#84cc16'),
    coverAlt: 'A training room',
    views: 2310,
    views30d: 640,
    viewsPrev30d: 830,
    avgReadSeconds: 198,
    topSource: 'LinkedIn',
  }),
  seedPost('german', 'Selling courses in Germany: VAT and invoices', 'Published', 9, {
    excerpt: 'What schools selling to German learners need at checkout, for VAT and on their invoices.',
    body: '## Checkout\n\nShow prices with VAT included.\n\n## Invoices\n\nAutomatic, with sequential numbers.',
    categories: ['Guides'],
    tags: ['Pricing'],
    authorId: 'ma_seed_guest',
    views: 380,
    views30d: 380,
    viewsPrev30d: 0,
    avgReadSeconds: 172,
    topSource: 'Direct',
  }),
  seedPost('certificates', 'Certificates that learners actually share', 'Scheduled', -3, {
    excerpt: 'Design, wording and timing that turn a certificate into word-of-mouth.',
    body: '## Make it worth sharing\n\nName the skill, not the course.',
    categories: ['Product'],
    tags: ['Certificates'],
    cta: 'newsletter',
  }),
  seedPost('launch', 'Launch checklist: 12 things before you open enrolment', 'Draft', null, {
    excerpt: 'The list we run through with every school before launch day.',
    body: '## Before launch\n\n1. Test checkout with a real card\n2. Send yourself every email',
    categories: ['Guides'],
    tags: ['Marketing'],
    authorId: 'ma_seed_guest',
  }),
]);

const revisionsTable = collection<RevisionRow>('marketingBlogRevisions', () =>
  ['pricing', 'stories', 'german'].map((key, i) => {
    const p = blogPosts.find(`mp_seed_${key}`)!;
    return {
      id: `mr_seed_${key}`,
      rev: i + 1,
      postId: p.id,
      editorId: 'st_sam',
      reason: 'publish' as const,
      createdAt: p.publishedAt ?? p.createdAt,
      title: p.title,
      excerpt: p.excerpt,
      body: p.body,
    };
  }),
);
let revSeq = 100;

const oldSlugs = collection<OldSlugRow>('marketingBlogOldSlugs', () => []);

export const blogSubscribers = collection<SubscriberRow>('marketingBlogSubscribers', () => {
  const row = (
    n: number,
    email: string,
    status: BlogSubscriberStatus,
    days: number,
    post: string | null,
    locale = 'en',
  ): SubscriberRow => ({
    id: `ms_seed_${String(n)}`,
    email,
    status,
    locale,
    sourcePostId: post ? `mp_seed_${post}` : null,
    confirmedAt: status === 'pending' ? null : ago({ d: days - 0.1 }),
    createdAt: ago({ d: days }),
  });
  return [
    row(1, 'maria.k@example.com', 'active', 2, 'pricing'),
    row(2, 'teach.with.tom@example.org', 'active', 6, 'pricing'),
    row(3, 'hello@example-academy.com', 'active', 12, 'stories'),
    row(4, 'jonas@example.de', 'active', 8, 'german'),
    row(5, 'new.reader@example.net', 'pending', 1, 'stories'),
    row(6, 'old.friend@example.com', 'unsubscribed', 75, null),
    row(7, 'coach.lee@example.com', 'active', 48, null),
    row(8, 'studio@example.io', 'active', 33, 'pricing'),
  ];
});

// ---------- Derived ----------
/** A Scheduled post reads as Published once its time passes (the publish_due job only announces it). */
function effective(r: PostRow): PostRow {
  if (r.status === 'Scheduled' && r.scheduledFor && Date.parse(r.scheduledFor) <= Date.now())
    return { ...r, status: 'Published', publishedAt: r.scheduledFor, scheduledFor: null };
  return r;
}

const authorRef = (authorId: string | null) => {
  const a = authorId ? blogAuthors.find(authorId) : undefined;
  return a ? { id: a.id, name: a.name } : null;
};

const signupsOf = (postId: string) => blogSubscribers.where((s) => s.sourcePostId === postId && s.status !== 'pending').length;

function toSummary(row: PostRow): BlogPostSummary {
  const r = effective(row);
  const live = r.status === 'Published';
  return {
    id: r.id,
    title: r.title,
    slug: r.slug,
    locale: r.locale,
    status: r.status,
    publishedAt: r.publishedAt,
    scheduledFor: r.scheduledFor,
    categories: r.categories,
    tags: r.tags,
    author: authorRef(r.authorId),
    views: live ? r.views : 0,
    signups: signupsOf(r.id),
    avgReadSeconds: live ? r.avgReadSeconds : null,
    topSource: live ? r.topSource : null,
    updatedAt: r.updatedAt,
    coverUrl: r.coverUrl,
    featured: r.featured,
    liveUrl: live ? sitePath(r.locale, `blog/${r.slug}`) : null,
  };
}

function toPost(row: PostRow): BlogPost {
  const r = effective(row);
  const words = wordCount(r.body);
  return {
    ...toSummary(row),
    excerpt: r.excerpt,
    body: r.body,
    seoTitle: r.seoTitle,
    seoDescription: r.seoDescription,
    cta: r.cta,
    wordCount: words,
    readMinutes: readMinutes(words),
    coverAlt: r.coverAlt,
    ogImageUrl: r.ogImageUrl,
    canonicalUrl: r.canonicalUrl,
    noindex: r.noindex,
    contentUpdatedAt: r.contentUpdatedAt,
    revisionCount: revisionsTable.where((v) => v.postId === r.id).length,
  };
}

const DAY = 86_400_000;

function summary(): BlogSummary {
  const pub = blogPosts
    .all()
    .map(effective)
    .filter((r) => r.status === 'Published');
  const views = pub.reduce((n, r) => n + r.views30d, 0);
  const prev = pub.reduce((n, r) => n + r.viewsPrev30d, 0);
  const top = [...pub].sort((a, b) => b.views - a.views)[0];
  const since = Date.now() - 30 * DAY;
  const active = blogSubscribers.where((s) => s.status === 'active');
  return {
    views30d: views,
    viewsChangePct: prev ? Math.round(((views - prev) / prev) * 100) : null,
    subscribersActive: active.length,
    subscribers30d: active.filter((s) => s.confirmedAt && Date.parse(s.confirmedAt) >= since).length,
    topPost: top ? { id: top.id, title: top.title, views: top.views } : null,
    postsPublished: pub.length,
    locales: [...SITE_LOCALES],
  };
}

const hash = (s: string) => {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

/** Deterministic daily figures from the post's two 30-day windows. */
function stats(row: PostRow, days: number): BlogPostStats {
  const r = effective(row);
  const pub = r.status === 'Published' && r.publishedAt;
  const start = pub ? Date.parse(r.publishedAt!) : Infinity;
  const today = Date.parse(new Date().toISOString().slice(0, 10));
  const seed = hash(r.id);
  const daily = Array.from({ length: days }, (_, i) => {
    const at = today - (days - 1 - i) * DAY;
    const back = days - 1 - i;
    const perDay = (back < 30 ? r.views30d : r.viewsPrev30d) / 30;
    const wobble = 0.6 + (((seed >> (i % 16)) + i * 7) % 9) / 10;
    const views = !pub || at < start - DAY ? 0 : Math.round(perDay * wobble);
    return { day: new Date(at).toISOString().slice(0, 10), views, reads: Math.round(views * 0.58) };
  });
  const total = daily.reduce((n, d) => n + d.views, 0);
  const sources = !total
    ? []
    : (
        [
          [r.topSource ?? 'Google', 0.46],
          ['Direct', 0.22],
          [r.topSource === 'Newsletter' ? 'Google' : 'Newsletter', 0.18],
          [r.topSource === 'LinkedIn' ? 'X' : 'LinkedIn', 0.14],
        ] as const
      ).map(([source, f]) => ({ source, views: Math.round(total * f) }));
  const since = Date.now() - days * DAY;
  return {
    daily,
    sources,
    signups: blogSubscribers.where((s) => s.sourcePostId === r.id && s.status !== 'pending' && Date.parse(s.createdAt) >= since).length,
    avgReadSeconds: total ? r.avgReadSeconds : null,
  };
}

// ---------- Validation ----------
const isText = (v: unknown, min: number, max: number): v is string =>
  typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
type Errors = Record<string, string>;

function validatePost(b: BlogPostInput, selfId: string | null): Errors {
  const e: Errors = {};
  if (b.title !== undefined && !isText(b.title, 1, TITLE_MAX)) e.title = 'Give the post a title first.';
  if (b.slug !== undefined) {
    if (typeof b.slug !== 'string' || !SLUG_RE.test(b.slug) || b.slug.length > SLUG_MAX)
      e.slug = 'Use lowercase letters, numbers and hyphens only.';
    else if (
      blogPosts.where((p) => p.slug === b.slug && p.id !== selfId).length ||
      oldSlugs.where((s) => s.id === b.slug && s.postId !== selfId).length
    )
      e.slug = 'Another post already uses this URL.';
  }
  if (b.excerpt !== undefined && !isText(b.excerpt, 0, EXCERPT_MAX))
    e.excerpt = `Keep the excerpt under ${String(EXCERPT_MAX)} characters.`;
  if (b.seoTitle !== undefined && !isText(b.seoTitle, 0, SEO_TITLE_MAX))
    e.seoTitle = `The meta title must be ${String(SEO_TITLE_MAX)} characters or fewer.`;
  if (b.seoDescription !== undefined && !isText(b.seoDescription, 0, SEO_DESC_MAX))
    e.seoDescription = `The meta description must be ${String(SEO_DESC_MAX)} characters or fewer.`;
  if (b.body !== undefined && (typeof b.body !== 'string' || b.body.length > 100_000)) e.body = 'The post is too long.';
  if (b.cta !== undefined && !BLOG_CTAS.includes(b.cta)) e.cta = 'Choose a call to action.';
  if (b.locale !== undefined && !SITE_LOCALES.includes(b.locale)) e.locale = "Choose one of the site's languages.";
  for (const k of ['featured', 'noindex', 'autosave'] as const)
    if (b[k] !== undefined && typeof b[k] !== 'boolean') e[k] = 'Must be on or off.';
  if (b.categories !== undefined) {
    const names = blogCategories.all().map((c) => c.name);
    if (!Array.isArray(b.categories) || !b.categories.every((c) => names.includes(c))) e.categories = 'Pick categories from the list.';
  }
  if (b.authorId !== undefined && b.authorId !== null && !blogAuthors.find(b.authorId)) e.authorId = 'Choose one of the author profiles.';
  if (b.coverAlt !== undefined && !isText(b.coverAlt, 0, COVER_ALT_MAX))
    e.coverAlt = `Keep the alt text under ${String(COVER_ALT_MAX)} characters.`;
  if (b.canonicalUrl !== undefined && (typeof b.canonicalUrl !== 'string' || !isCanonical(b.canonicalUrl.trim())))
    e.canonicalUrl = 'Use a full https:// address.';
  if (b.tags !== undefined) {
    if (!Array.isArray(b.tags) || b.tags.length > TAGS_MAX) e.tags = `Use up to ${String(TAGS_MAX)} tags.`;
    else if (!b.tags.every((t) => isText(t, 1, TAG_MAX))) e.tags = `Keep each tag between 1 and ${String(TAG_MAX)} characters.`;
  }
  return e;
}

function uniqueSlug(name: string, taken: (s: string) => boolean, fallback: string, max = 60) {
  const base = slugify(name, max) || fallback;
  let s = base;
  for (let n = 2; taken(s); n++) s = `${base}-${String(n)}`;
  return s;
}

/** Tag names as stored: existing tags keep their own spelling; unknown names are created. */
function resolveTags(names: string[]): string[] {
  const out: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (out.some((x) => x.toLowerCase() === name.toLowerCase())) continue;
    const found = blogTags.where((t) => t.name.toLowerCase() === name.toLowerCase())[0];
    if (found) out.push(found.name);
    else {
      const row = blogTags.insert({
        id: id('mt'),
        name,
        slug: uniqueSlug(name, (s) => blogTags.where((t) => t.slug === s).length > 0, 'tag'),
      });
      out.push(row.name);
    }
  }
  return out;
}

const STRIP = new Set(['autosave']);
const clean = (b: BlogPostInput) =>
  Object.fromEntries(
    Object.entries(b)
      .filter(([k, v]) => v !== undefined && !STRIP.has(k))
      .map(([k, v]) => [k, typeof v === 'string' && k !== 'body' ? v.trim() : v]),
  ) as Partial<PostRow>;

const findPost = (pid: unknown) => {
  const row = blogPosts.find(String(pid));
  if (!row) throw notFound('Post');
  return row;
};
const conflict = (message: string) => new HttpError(409, message);

// ---------- Revisions ----------
const REVISIONS_KEPT = 50;
const COALESCE_MS = 10 * 60_000;
const CONTENT = ['title', 'excerpt', 'body'] as const;
const changesContent = (row: PostRow, patch: Partial<PostRow>) => CONTENT.some((k) => patch[k] !== undefined && patch[k] !== row[k]);

/** Records `row`'s content as a revision (an autosave by the same editor within 10 minutes updates in place). */
function revise(row: PostRow, reason: BlogRevisionReason, editorId: string | null) {
  const now = new Date().toISOString();
  const content = { title: row.title, excerpt: row.excerpt, body: row.body };
  const newest = () =>
    revisionsTable.where((v) => v.postId === row.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.rev - a.rev);
  const last = newest()[0];
  if (
    reason === 'autosave' &&
    last?.reason === 'autosave' &&
    last.editorId === editorId &&
    Date.now() - Date.parse(last.createdAt) < COALESCE_MS
  ) {
    revisionsTable.update(last.id, { ...content, createdAt: now });
    return;
  }
  revSeq += 1;
  revisionsTable.insert({ id: `mr_${String(revSeq)}`, rev: revSeq, postId: row.id, editorId, reason, createdAt: now, ...content });
  const all = newest();
  const keepPublish = all.find((v) => v.reason === 'publish')?.id;
  for (const old of all.slice(REVISIONS_KEPT)) if (old.id !== keepPublish) revisionsTable.remove(old.id);
}

const findRevision = (postId: string, rev: unknown) => {
  const row = revisionsTable.where((v) => v.postId === postId && String(v.rev) === String(rev))[0];
  if (!row) throw notFound('Revision');
  return row;
};
const editorName = (editorId: string | null) => (editorId ? (staff.find(editorId)?.name ?? null) : null);

/** Publishes now (publish and bulk): records the content being published. */
function publishNow(row: PostRow, editorId: string) {
  const now = new Date().toISOString();
  revise(row, 'publish', editorId);
  return blogPosts.update(row.id, { status: 'Published', publishedAt: now, scheduledFor: null, updatedAt: now })!;
}

// ---------- Images ----------
const toBase64 = (buf: ArrayBuffer) => {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
};

/** Multipart `file`: PNG, JPEG or WebP, ≤ 2 MB (PublicImages rules). Returns a URL the console can show. */
async function readImage(request: Request): Promise<{ url: string; file: File }> {
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') throw invalid({ file: 'Choose an image to upload.' });
  if (!IMAGE_TYPES.includes(file.type)) throw invalid({ file: 'Upload a PNG, JPEG or WebP image.' });
  if (file.size > IMAGE_MAX_BYTES) throw invalid({ file: 'That image is too large (max 2 MB).' });
  // A real backend stores the file on the public disk and returns its URL; the mock keeps small files as data URLs.
  const url = file.size <= 256 * 1024 ? `data:${file.type};base64,${toBase64(await file.arrayBuffer())}` : URL.createObjectURL(file);
  return { url, file };
}

// ---------- Categories, tags, authors ----------
const sortedCategories = () => blogCategories.all().sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
const toCategory = (c: CategoryRow): BlogCategory => ({
  ...c,
  postCount: blogPosts.where((p) => p.categories.includes(c.name)).length,
});
const toTag = (t: TagRow): BlogTag => ({ ...t, postCount: blogPosts.where((p) => p.tags.includes(t.name)).length });
const toAuthor = (a: AuthorRow): BlogAuthor => ({ ...a, postCount: blogPosts.where((p) => p.authorId === a.id).length });

function validateAuthor(b: BlogAuthorInput, selfId: string | null, creating: boolean): Errors {
  const e: Errors = {};
  if ((creating || b.name !== undefined) && !isText(b.name, 1, AUTHOR_NAME_MAX))
    e.name = `Enter a name of 1–${String(AUTHOR_NAME_MAX)} characters.`;
  if (b.slug !== undefined) {
    if (typeof b.slug !== 'string' || !SLUG_RE.test(b.slug) || b.slug.length > AUTHOR_SLUG_MAX)
      e.slug = 'Use lowercase letters, numbers and hyphens only.';
    else if (blogAuthors.where((a) => a.slug === b.slug && a.id !== selfId).length) e.slug = 'Another author already uses this URL.';
  }
  if (b.title !== undefined && !isText(b.title, 0, AUTHOR_TITLE_MAX))
    e.title = `Keep the title under ${String(AUTHOR_TITLE_MAX)} characters.`;
  if (b.bio !== undefined && !isText(b.bio, 0, AUTHOR_BIO_MAX)) e.bio = `Keep the bio under ${String(AUTHOR_BIO_MAX)} characters.`;
  if (b.links !== undefined) {
    if (!Array.isArray(b.links) || b.links.length > AUTHOR_LINKS_MAX) e.links = `Add up to ${String(AUTHOR_LINKS_MAX)} links.`;
    else
      b.links.forEach((l, i) => {
        if (!isText(l.label, 1, LINK_LABEL_MAX))
          e[`links.${String(i)}.label`] = `Give each link a label of 1–${String(LINK_LABEL_MAX)} characters.`;
        if (typeof l.url !== 'string' || !isHttps(l.url.trim())) e[`links.${String(i)}.url`] = 'Use a full https:// address.';
      });
  }
  if (b.platformUserId !== undefined && b.platformUserId !== null && !staff.find(b.platformUserId))
    e.platformUserId = 'Choose a platform staff member.';
  else if (b.platformUserId && blogAuthors.where((a) => a.platformUserId === b.platformUserId && a.id !== selfId).length)
    e.platformUserId = 'That staff member already has an author profile.';
  return e;
}
const findAuthor = (aid: unknown) => {
  const row = blogAuthors.find(String(aid));
  if (!row) throw notFound('Author');
  return row;
};

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

type P = { id: string };
type PK = { id: string; kind: string };
type PR = { id: string; rev: string };

export const handlers = [
  http.get(
    route('/website/blog/summary'),
    handle(() => {
      authorize('website.view');
      return ok(summary());
    }),
  ),

  // ---------- Posts ----------
  http.get(
    route('/website/blog/posts'),
    handle(({ request }) => {
      authorize('website.view');
      const { get, search } = query(request);
      const status = get('status');
      const locale = get('locale');
      const category = get('category') ? blogCategories.find(get('category')!)?.name : undefined;
      const tag = get('tag') ? blogTags.find(get('tag')!)?.name : undefined;
      const featured = get('featured') === '1' || get('featured') === 'true';
      // An unknown category or tag matches nothing.
      const noMatch = (get('category') && !category) || (get('tag') && !tag);
      const rows = blogPosts
        .all()
        .map(effective)
        .filter(() => !noMatch)
        .filter((r) => !status || status === 'all' || r.status === status)
        .filter((r) => !locale || locale === 'all' || r.locale === locale)
        .filter((r) => !category || r.categories.includes(category))
        .filter((r) => !tag || r.tags.includes(tag))
        .filter((r) => !featured || r.featured)
        .filter((r) => !search || `${r.title} ${r.excerpt} ${r.tags.join(' ')}`.toLowerCase().includes(search))
        .sort((a, b) => (b.publishedAt ?? b.scheduledFor ?? b.updatedAt).localeCompare(a.publishedAt ?? a.scheduledFor ?? a.updatedAt));
      return paginate(
        rows.map((r) => toSummary(blogPosts.find(r.id)!)),
        request,
      );
    }),
  ),

  http.post(
    route('/website/blog/posts'),
    handle(async ({ request }) => {
      const user = authorize('website.manage');
      const body = await readBody<BlogPostInput>(request);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const slug = body.slug ?? uniqueSlug(title, (s) => blogPosts.where((p) => p.slug === s).length > 0, 'post');
      const e = validatePost({ ...body, title, slug }, null);
      if (!title) e.title = 'Give the post a title first.';
      if (Object.keys(e).length) throw invalid(e);
      const now = new Date().toISOString();
      const mine = blogAuthors.where((a) => a.platformUserId === user.id)[0];
      const row = blogPosts.insert({
        ...seedPost('', title, 'Draft', null, { authorId: mine?.id ?? null, cta: 'trial', createdBy: user.id }),
        ...clean(body),
        ...(body.tags ? { tags: resolveTags(body.tags) } : {}),
        id: id('mp'),
        title,
        slug,
        status: 'Draft',
        publishedAt: null,
        scheduledFor: null,
        createdAt: now,
        updatedAt: now,
      });
      recordAudit(`Created blog post “${row.title}” (draft)`, 'Website');
      return ok(toPost(row), 201);
    }),
  ),

  http.get(
    route('/website/blog/posts/:id'),
    handle<P>(({ params }) => {
      authorize('website.view');
      return ok(toPost(findPost(params.id)));
    }),
  ),

  http.patch(
    route('/website/blog/posts/:id'),
    handle<P>(async ({ params, request }) => {
      const user = authorize('website.manage');
      const row = findPost(params.id);
      const body = await readBody<BlogPostInput>(request);
      const live = effective(row).status === 'Published';
      if (body.autosave === true && live) throw conflict('Published posts change only when you update them.');
      const e = validatePost(body, row.id);
      if (Object.keys(e).length) throw invalid(e);
      const patch = clean(body);
      if (body.tags) patch.tags = resolveTags(body.tags);
      const now = new Date().toISOString();
      if (changesContent(row, patch)) {
        revise(row, body.autosave ? 'autosave' : 'save', user.id);
        if (live) patch.contentUpdatedAt = now;
      }
      if (live && patch.slug && patch.slug !== row.slug && !oldSlugs.find(row.slug))
        oldSlugs.insert({ id: row.slug, postId: row.id, createdAt: now });
      const next = blogPosts.update(row.id, { ...patch, updatedAt: now })!;
      // Autosaves are neither audited nor revalidated (spec §2).
      if (!body.autosave) recordAudit(`Updated blog post “${next.title}”`, 'Website');
      return ok(toPost(next));
    }),
  ),

  http.delete(
    route('/website/blog/posts/:id'),
    handle<P>(({ params }) => {
      authorize('website.manage');
      const row = findPost(params.id);
      blogPosts.remove(row.id);
      for (const v of revisionsTable.where((v) => v.postId === row.id)) revisionsTable.remove(v.id);
      for (const s of blogSubscribers.where((s) => s.sourcePostId === row.id)) blogSubscribers.update(s.id, { sourcePostId: null });
      recordAudit(`Deleted blog post “${row.title}”`, 'Website');
      return noContent();
    }),
  ),

  http.post(
    route('/website/blog/posts/bulk'),
    handle(async ({ request }) => {
      const user = authorize('website.manage');
      const { ids, action, category } = await readBody<{ ids?: unknown; action?: unknown; category?: unknown }>(request);
      const e: Errors = {};
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > BULK_MAX || !ids.every((x) => typeof x === 'string'))
        e.ids = `Pick between 1 and ${String(BULK_MAX)} posts.`;
      if (typeof action !== 'string' || !(BLOG_BULK_ACTIONS as readonly string[]).includes(action)) e.action = 'Choose a bulk action.';
      const needsCategory = action === 'add_category' || action === 'remove_category';
      const cat = needsCategory && typeof category === 'string' ? blogCategories.where((c) => c.name === category)[0] : undefined;
      if (needsCategory && !cat) e.category = 'Pick categories from the list.';
      if (Object.keys(e).length) throw invalid(e);
      const rows = (ids as string[]).map((x) => blogPosts.find(x));
      if (rows.some((r) => !r)) throw notFound('Post');
      const result: BlogBulkResult = { done: 0, skipped: [] };
      const skip = (pid: string, reason: string) => result.skipped.push({ id: pid, reason });
      const now = new Date().toISOString();
      for (const raw of rows as PostRow[]) {
        const r = effective(raw);
        switch (action as BlogBulkAction) {
          case 'publish':
            if (r.status === 'Published') skip(r.id, 'Already published.');
            else if (!r.title.trim()) skip(r.id, 'Give the post a title first.');
            else {
              publishNow(r, user.id);
              result.done++;
            }
            break;
          case 'unpublish':
            if (r.status === 'Draft') skip(r.id, 'Already a draft.');
            else {
              blogPosts.update(r.id, { status: 'Draft', publishedAt: null, scheduledFor: null, updatedAt: now });
              result.done++;
            }
            break;
          case 'delete':
            blogPosts.remove(r.id);
            for (const v of revisionsTable.where((v) => v.postId === r.id)) revisionsTable.remove(v.id);
            result.done++;
            break;
          case 'feature':
          case 'unfeature': {
            const want = action === 'feature';
            if (r.featured === want) skip(r.id, want ? 'Already featured.' : 'Not featured.');
            else {
              blogPosts.update(r.id, { featured: want, updatedAt: now });
              result.done++;
            }
            break;
          }
          case 'add_category':
          case 'remove_category': {
            const has = r.categories.includes(cat!.name);
            if (action === 'add_category' ? has : !has) skip(r.id, has ? 'Already in this category.' : 'Not in this category.');
            else {
              blogPosts.update(r.id, {
                categories: has ? r.categories.filter((c) => c !== cat!.name) : [...r.categories, cat!.name],
                updatedAt: now,
              });
              result.done++;
            }
            break;
          }
        }
      }
      if (result.done)
        recordAudit(
          `Bulk ${String(action).replace('_', ' ')}${cat ? ` “${cat.name}”` : ''}: ${String(result.done)} blog post${result.done === 1 ? '' : 's'}`,
          'Website',
        );
      return ok(result);
    }),
  ),

  http.post(
    route('/website/blog/posts/:id/publish'),
    handle<P>(async ({ params, request }) => {
      const user = authorize('website.manage');
      const row = effective(findPost(params.id));
      const { scheduledFor } = await readBody<{ scheduledFor?: unknown }>(request);
      if (!row.title.trim()) throw invalid({ title: 'Give the post a title first.' });
      const now = new Date().toISOString();
      if (scheduledFor !== undefined && scheduledFor !== null) {
        const at = typeof scheduledFor === 'string' ? new Date(scheduledFor).getTime() : Number.NaN;
        if (Number.isNaN(at) || at <= Date.now()) throw invalid({ scheduledFor: 'Pick a time in the future.' });
        const next = blogPosts.update(row.id, {
          status: 'Scheduled',
          scheduledFor: new Date(at).toISOString(),
          publishedAt: null,
          updatedAt: now,
        })!;
        recordAudit(`Scheduled blog post “${row.title}”`, 'Website');
        return ok(toPost(next));
      }
      if (row.status === 'Published') throw conflict('This post is already published.');
      const next = publishNow(row, user.id);
      recordAudit(`Published blog post “${row.title}”`, 'Website');
      return ok(toPost(next));
    }),
  ),

  http.post(
    route('/website/blog/posts/:id/unpublish'),
    handle<P>(({ params }) => {
      authorize('website.manage');
      const row = effective(findPost(params.id));
      if (row.status === 'Draft') throw conflict('This post is already a draft.');
      const next = blogPosts.update(row.id, {
        status: 'Draft',
        publishedAt: null,
        scheduledFor: null,
        updatedAt: new Date().toISOString(),
      })!;
      recordAudit(`Unpublished blog post “${row.title}”`, 'Website');
      return ok(toPost(next));
    }),
  ),

  http.post(
    route('/website/blog/posts/:id/duplicate'),
    handle<P>(({ params }) => {
      const user = authorize('website.manage');
      const row = findPost(params.id);
      const title = `${row.title} (copy)`.slice(0, TITLE_MAX);
      const slug = uniqueSlug(title, (s) => blogPosts.where((p) => p.slug === s).length > 0, 'post');
      const now = new Date().toISOString();
      const copy = blogPosts.insert({
        ...row,
        id: id('mp'),
        title,
        slug,
        status: 'Draft',
        publishedAt: null,
        scheduledFor: null,
        // Images belong to the original post's folder: the copy starts without them.
        coverUrl: null,
        ogImageUrl: null,
        featured: false,
        contentUpdatedAt: null,
        views: 0,
        views30d: 0,
        viewsPrev30d: 0,
        avgReadSeconds: null,
        topSource: null,
        createdBy: user.id,
        createdAt: now,
        updatedAt: now,
      });
      recordAudit(`Duplicated blog post “${row.title}”`, 'Website');
      return ok(toPost(copy), 201);
    }),
  ),

  http.post(
    route('/website/blog/posts/:id/images/:kind'),
    handle<PK>(async ({ params, request }) => {
      authorize('website.manage');
      const row = findPost(params.id);
      const kind = params.kind;
      if (kind !== 'cover' && kind !== 'og') throw notFound('Image');
      const { url } = await readImage(request);
      const live = effective(row).status === 'Published';
      const now = new Date().toISOString();
      const next = blogPosts.update(
        row.id,
        kind === 'cover'
          ? { coverUrl: url, updatedAt: now, ...(live ? { contentUpdatedAt: now } : {}) }
          : { ogImageUrl: url, updatedAt: now },
      )!;
      recordAudit(`Uploaded the ${kind === 'cover' ? 'cover' : 'social image'} of blog post “${row.title}”`, 'Website');
      return ok(toPost(next));
    }),
  ),

  http.delete(
    route('/website/blog/posts/:id/images/:kind'),
    handle<PK>(({ params }) => {
      authorize('website.manage');
      const row = findPost(params.id);
      const kind = params.kind;
      if (kind !== 'cover' && kind !== 'og') throw notFound('Image');
      const live = effective(row).status === 'Published';
      const now = new Date().toISOString();
      const next = blogPosts.update(
        row.id,
        kind === 'cover'
          ? { coverUrl: null, updatedAt: now, ...(live && row.coverUrl ? { contentUpdatedAt: now } : {}) }
          : { ogImageUrl: null, updatedAt: now },
      )!;
      recordAudit(`Removed the ${kind === 'cover' ? 'cover' : 'social image'} of blog post “${row.title}”`, 'Website');
      return ok(toPost(next));
    }),
  ),

  http.post(
    route('/website/blog/images'),
    handle(async ({ request }) => {
      authorize('website.manage');
      const { file } = await readImage(request);
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const name = id('img').toLowerCase().replace(/^img_/, '');
      // The editor only inserts https images; a real backend answers the public disk URL of `marketing/inline/<ulid>`.
      return ok({ url: `https://cdn.coursiva.com/marketing/inline/${name}.${ext}`, width: 1600, height: 900 }, 201);
    }),
  ),

  // ---------- Revisions ----------
  http.get(
    route('/website/blog/posts/:id/revisions'),
    handle<P>(({ params }) => {
      authorize('website.view');
      const row = findPost(params.id);
      const list: BlogRevisionSummary[] = revisionsTable
        .where((v) => v.postId === row.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.rev - a.rev)
        .map((v) => ({
          id: v.rev,
          reason: v.reason,
          editorName: editorName(v.editorId),
          createdAt: v.createdAt,
          title: v.title,
          wordCount: wordCount(v.body),
        }));
      return ok(list);
    }),
  ),

  http.get(
    route('/website/blog/posts/:id/revisions/:rev'),
    handle<PR>(({ params }) => {
      authorize('website.view');
      const row = findPost(params.id);
      const v = findRevision(row.id, params.rev);
      const out: BlogRevision = {
        id: v.rev,
        reason: v.reason,
        editorName: editorName(v.editorId),
        createdAt: v.createdAt,
        title: v.title,
        excerpt: v.excerpt,
        body: v.body,
      };
      return ok(out);
    }),
  ),

  http.post(
    route('/website/blog/posts/:id/revisions/:rev/restore'),
    handle<PR>(({ params }) => {
      const user = authorize('website.manage');
      const row = findPost(params.id);
      const v = findRevision(row.id, params.rev);
      revise(row, 'restore', user.id);
      const now = new Date().toISOString();
      const live = effective(row).status === 'Published';
      const next = blogPosts.update(row.id, {
        title: v.title,
        excerpt: v.excerpt,
        body: v.body,
        updatedAt: now,
        ...(live ? { contentUpdatedAt: now } : {}),
      })!;
      recordAudit(`Restored a revision of blog post “${next.title}”`, 'Website');
      return ok(toPost(next));
    }),
  ),

  // ---------- Preview & stats ----------
  http.post(
    route('/website/blog/posts/:id/preview'),
    handle<P>(({ params }) => {
      authorize('website.view');
      const row = findPost(params.id);
      const exp = Date.now() + 30 * 60_000;
      // Laravel/Go: HMAC-SHA256 over "mp_…|exp" with the app key.
      const token = `${btoa(`${row.id}|${String(Math.floor(exp / 1000))}`).replace(/=+$/, '')}.${hash(`${row.id}|${String(exp)}`).toString(16)}`;
      return ok({ url: `${SITE}/blog/preview/${token}`, expiresAt: new Date(exp).toISOString() });
    }),
  ),

  http.get(
    route('/website/blog/posts/:id/stats'),
    handle<P>(({ params, request }) => {
      authorize('website.view');
      const row = findPost(params.id);
      const raw = Number(query(request).get('days') ?? 30);
      if (!(BLOG_STATS_DAYS as readonly number[]).includes(raw)) throw invalid({ days: 'Choose 7, 30 or 90 days.' });
      return ok(stats(row, raw));
    }),
  ),

  // ---------- Categories ----------
  http.get(
    route('/website/blog/categories'),
    handle(() => {
      authorize('website.view');
      return ok(sortedCategories().map(toCategory));
    }),
  ),

  http.post(
    route('/website/blog/categories'),
    handle(async ({ request }) => {
      authorize('website.manage');
      const { name } = await readBody<{ name?: unknown }>(request);
      if (!isText(name, 1, CATEGORY_MAX)) throw invalid({ name: 'Name the category (40 characters max).' });
      if (blogCategories.where((c) => c.name.toLowerCase() === name.trim().toLowerCase()).length)
        throw invalid({ name: `${name.trim()} already exists.` });
      const position = Math.max(-1, ...blogCategories.all().map((c) => c.position)) + 1;
      const row = blogCategories.insert({
        id: id('mc'),
        name: name.trim(),
        slug: uniqueSlug(name, (s) => blogCategories.where((c) => c.slug === s).length > 0, 'category'),
        description: '',
        position,
      });
      recordAudit(`Added blog category ${row.name}`, 'Website');
      return ok(toCategory(row), 201);
    }),
  ),

  http.patch(
    route('/website/blog/categories/:id'),
    handle<P>(async ({ params, request }) => {
      authorize('website.manage');
      const row = blogCategories.find(params.id);
      if (!row) throw notFound('Category');
      const b = await readBody<BlogCategoryInput>(request);
      const e: Errors = {};
      if (b.name !== undefined) {
        if (!isText(b.name, 1, CATEGORY_MAX)) e.name = 'Name the category (40 characters max).';
        else if (blogCategories.where((c) => c.id !== row.id && c.name.toLowerCase() === b.name!.trim().toLowerCase()).length)
          e.name = `${b.name.trim()} already exists.`;
      }
      if (b.slug !== undefined) {
        if (typeof b.slug !== 'string' || !SLUG_RE.test(b.slug)) e.slug = 'Use lowercase letters, numbers and hyphens only.';
        else if (blogCategories.where((c) => c.id !== row.id && c.slug === b.slug).length)
          e.slug = 'Another category already uses this URL.';
      }
      if (b.description !== undefined && !isText(b.description, 0, CATEGORY_DESC_MAX))
        e.description = `Keep the description under ${String(CATEGORY_DESC_MAX)} characters.`;
      if (b.position !== undefined && (!Number.isInteger(b.position) || b.position < 0)) e.position = 'Use a position of 0 or more.';
      if (Object.keys(e).length) throw invalid(e);
      const name = b.name?.trim();
      if (name && name !== row.name)
        for (const p of blogPosts.where((p) => p.categories.includes(row.name)))
          blogPosts.update(p.id, { categories: p.categories.map((c) => (c === row.name ? name : c)) });
      blogCategories.update(row.id, {
        ...(name ? { name } : {}),
        ...(b.slug !== undefined ? { slug: b.slug } : {}),
        ...(b.description !== undefined ? { description: b.description.trim() } : {}),
      });
      if (b.position !== undefined) {
        // Moves the category to that index; the others shift (positions stay 0…n-1).
        const order = sortedCategories().filter((c) => c.id !== row.id);
        order.splice(Math.min(b.position, order.length), 0, blogCategories.find(row.id)!);
        order.forEach((c, i) => blogCategories.update(c.id, { position: i }));
      }
      const next = blogCategories.find(row.id)!;
      recordAudit(
        b.position !== undefined && Object.keys(b).length === 1
          ? `Reordered blog category ${next.name}`
          : `Updated blog category ${next.name}`,
        'Website',
      );
      return ok(toCategory(next));
    }),
  ),

  http.delete(
    route('/website/blog/categories/:id'),
    handle<P>(({ params }) => {
      authorize('website.manage');
      const row = blogCategories.find(params.id);
      if (!row) throw notFound('Category');
      blogCategories.remove(row.id);
      for (const p of blogPosts.where((p) => p.categories.includes(row.name)))
        blogPosts.update(p.id, { categories: p.categories.filter((c) => c !== row.name) });
      sortedCategories().forEach((c, i) => blogCategories.update(c.id, { position: i }));
      recordAudit(`Removed blog category ${row.name}`, 'Website');
      return noContent();
    }),
  ),

  // ---------- Tags ----------
  http.get(
    route('/website/blog/tags'),
    handle(() => {
      authorize('website.view');
      return ok(
        blogTags
          .all()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(toTag),
      );
    }),
  ),

  http.patch(
    route('/website/blog/tags/:id'),
    handle<P>(async ({ params, request }) => {
      authorize('website.manage');
      const row = blogTags.find(params.id);
      if (!row) throw notFound('Tag');
      const b = await readBody<BlogTagInput>(request);
      const e: Errors = {};
      if (b.name !== undefined) {
        if (!isText(b.name, 1, TAG_MAX)) e.name = `Name the tag (${String(TAG_MAX)} characters max).`;
        else if (blogTags.where((t) => t.id !== row.id && t.name.toLowerCase() === b.name!.trim().toLowerCase()).length)
          e.name = `${b.name.trim()} already exists.`;
      }
      if (b.slug !== undefined) {
        if (typeof b.slug !== 'string' || !SLUG_RE.test(b.slug)) e.slug = 'Use lowercase letters, numbers and hyphens only.';
        else if (blogTags.where((t) => t.id !== row.id && t.slug === b.slug).length) e.slug = 'Another tag already uses this URL.';
      }
      if (Object.keys(e).length) throw invalid(e);
      const name = b.name?.trim();
      if (name && name !== row.name)
        for (const p of blogPosts.where((p) => p.tags.includes(row.name)))
          blogPosts.update(p.id, { tags: p.tags.map((t) => (t === row.name ? name : t)) });
      const next = blogTags.update(row.id, { ...(name ? { name } : {}), ...(b.slug !== undefined ? { slug: b.slug } : {}) })!;
      recordAudit(`Updated blog tag ${next.name}`, 'Website');
      return ok(toTag(next));
    }),
  ),

  http.delete(
    route('/website/blog/tags/:id'),
    handle<P>(({ params }) => {
      authorize('website.manage');
      const row = blogTags.find(params.id);
      if (!row) throw notFound('Tag');
      blogTags.remove(row.id);
      for (const p of blogPosts.where((p) => p.tags.includes(row.name)))
        blogPosts.update(p.id, { tags: p.tags.filter((t) => t !== row.name) });
      recordAudit(`Removed blog tag ${row.name}`, 'Website');
      return noContent();
    }),
  ),

  // ---------- Authors ----------
  http.get(
    route('/website/blog/authors'),
    handle(() => {
      authorize('website.view');
      return ok(
        blogAuthors
          .all()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(toAuthor),
      );
    }),
  ),

  http.post(
    route('/website/blog/authors'),
    handle(async ({ request }) => {
      authorize('website.manage');
      const b = await readBody<BlogAuthorInput>(request);
      const e = validateAuthor(b, null, true);
      if (Object.keys(e).length) throw invalid(e);
      const name = b.name!.trim();
      const row = blogAuthors.insert({
        id: id('ma'),
        name,
        slug: b.slug ?? uniqueSlug(name, (s) => blogAuthors.where((a) => a.slug === s).length > 0, 'author', AUTHOR_SLUG_MAX),
        title: b.title?.trim() ?? '',
        bio: b.bio?.trim() ?? '',
        avatarUrl: null,
        links: (b.links ?? []).map((l) => ({ label: l.label.trim(), url: l.url.trim() })),
        platformUserId: b.platformUserId ?? null,
      });
      recordAudit(`Added blog author ${row.name}`, 'Website');
      return ok(toAuthor(row), 201);
    }),
  ),

  http.patch(
    route('/website/blog/authors/:id'),
    handle<P>(async ({ params, request }) => {
      authorize('website.manage');
      const row = findAuthor(params.id);
      const b = await readBody<BlogAuthorInput>(request);
      const e = validateAuthor(b, row.id, false);
      if (Object.keys(e).length) throw invalid(e);
      const next = blogAuthors.update(row.id, {
        ...(b.name !== undefined ? { name: b.name.trim() } : {}),
        ...(b.slug !== undefined ? { slug: b.slug } : {}),
        ...(b.title !== undefined ? { title: b.title.trim() } : {}),
        ...(b.bio !== undefined ? { bio: b.bio.trim() } : {}),
        ...(b.links !== undefined ? { links: b.links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })) } : {}),
        ...(b.platformUserId !== undefined ? { platformUserId: b.platformUserId } : {}),
      })!;
      recordAudit(`Updated blog author ${next.name}`, 'Website');
      return ok(toAuthor(next));
    }),
  ),

  http.delete(
    route('/website/blog/authors/:id'),
    handle<P>(({ params }) => {
      authorize('website.manage');
      const row = findAuthor(params.id);
      if (blogPosts.where((p) => p.authorId === row.id).length) throw conflict('Reassign this author’s posts first.');
      blogAuthors.remove(row.id);
      recordAudit(`Removed blog author ${row.name}`, 'Website');
      return noContent();
    }),
  ),

  http.post(
    route('/website/blog/authors/:id/avatar'),
    handle<P>(async ({ params, request }) => {
      authorize('website.manage');
      const row = findAuthor(params.id);
      const { url } = await readImage(request);
      const next = blogAuthors.update(row.id, { avatarUrl: url })!;
      recordAudit(`Uploaded the photo of blog author ${row.name}`, 'Website');
      return ok(toAuthor(next));
    }),
  ),

  http.delete(
    route('/website/blog/authors/:id/avatar'),
    handle<P>(({ params }) => {
      authorize('website.manage');
      const row = findAuthor(params.id);
      const next = blogAuthors.update(row.id, { avatarUrl: null })!;
      recordAudit(`Removed the photo of blog author ${row.name}`, 'Website');
      return ok(toAuthor(next));
    }),
  ),

  // ---------- Subscribers ----------
  http.get(
    route('/website/blog/subscribers'),
    handle(({ request }) => {
      authorize('website.view');
      const { get } = query(request);
      const status = get('status');
      if (status && status !== 'all' && !(BLOG_SUBSCRIBER_STATUSES as readonly string[]).includes(status))
        throw invalid({ status: 'Choose pending, active or unsubscribed.' });
      const q = (get('q') ?? '').trim().toLowerCase();
      const rows: BlogSubscriber[] = blogSubscribers
        .all()
        .filter((s) => !status || status === 'all' || s.status === status)
        .filter((s) => !q || s.email.toLowerCase().includes(q))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((s) => {
          const p = s.sourcePostId ? blogPosts.find(s.sourcePostId) : undefined;
          return {
            id: s.id,
            email: s.email,
            status: s.status,
            locale: s.locale,
            sourcePost: p ? { id: p.id, title: p.title } : null,
            confirmedAt: s.confirmedAt,
            createdAt: s.createdAt,
          };
        });
      return paginate(rows, request);
    }),
  ),

  http.get(
    route('/website/blog/subscribers/export'),
    handle(() => {
      authorize('website.view');
      const lines = [
        'email,locale,confirmed_at,source_post',
        ...blogSubscribers
          .where((s) => s.status === 'active')
          .sort((a, b) => (a.confirmedAt ?? '').localeCompare(b.confirmedAt ?? ''))
          .map((s) =>
            [s.email, s.locale ?? '', s.confirmedAt ?? '', s.sourcePostId ? (blogPosts.find(s.sourcePostId)?.slug ?? '') : '']
              .map(csvCell)
              .join(','),
          ),
      ];
      recordAudit('Exported the blog newsletter subscribers', 'Website');
      return new HttpResponse(`${lines.join('\n')}\n`, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="blog-subscribers-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }),
  ),

  http.delete(
    route('/website/blog/subscribers/:id'),
    handle<P>(({ params }) => {
      authorize('website.manage');
      const row = blogSubscribers.find(params.id);
      if (!row) throw notFound('Subscriber');
      blogSubscribers.remove(row.id);
      // The address itself never goes into the audit log: it was erased.
      recordAudit('Erased a blog newsletter subscriber', 'Website');
      return noContent();
    }),
  ),
];
