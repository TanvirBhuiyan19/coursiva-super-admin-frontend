// API resources for /website/proof (docs/api/website.md). These types are the contract the Laravel
// WebsiteProofController / MarketingProofItemResource must match.

import type { ImageDescriptor } from '@/lib/api/types';

export const PROOF_KINDS = ['testimonial', 'badge', 'result'] as const;
export type ProofKind = (typeof PROOF_KINDS)[number];

export const RESULT_PERIODS = ['year', 'month', 'total'] as const;
export type ResultPeriod = (typeof RESULT_PERIODS)[number];

/** Languages the marketing site can show an entry in (`null` on an item = every language). */
export const PROOF_LOCALES = ['en', 'de', 'fr', 'es'] as const;
export type ProofLocale = (typeof PROOF_LOCALES)[number];

/** At most this many entries per kind. */
export const PROOF_MAX_PER_KIND = 50;

/** Kinds that can record the customer's written permission (`consent: true`, optional): testimonials and results. */
export const CONSENT_KINDS: readonly ProofKind[] = ['testimonial', 'result'];

export interface ProofRating {
  /** 1.0–5.0, one decimal. */
  value: number;
  /** Number of reviews, ≥ 1. */
  count: number;
  /** 1–4 review-site names (≤ 40 characters each). */
  sources: string[];
}

/** Site-wide facts. Every field is optional: `null` = not shown on the site. */
export interface ProofFacts {
  /** 1990–this year. */
  foundedYear: number | null;
  /** 1–100000. */
  teamSize: number | null;
  /** Countries with customers, 1–250. */
  countries: number | null;
  /** Last 90 days, from the status page: 90–100, two decimals. */
  uptimePct: number | null;
  /** Lifetime sales by creators on Coursiva, whole USD ≥ 0. */
  earnedTotal: number | null;
  /** The site shows the live school count (`live.schools`); off = hidden. */
  showSchoolCount: boolean;
  rating: ProofRating | null;
}

/** Computed, never stored. */
export interface ProofLive {
  /** Tenants in state `ready` (any plan, trials included; suspended and deleted excluded). */
  schools: number;
}

/** One entry. `kind` decides which fields apply; the others are `null`. */
export interface ProofItem {
  /** `mpi_…` */
  id: string;
  kind: ProofKind;
  /** Testimonial: 20–600 characters. */
  quote: string | null;
  /** Testimonial: 2–80. */
  name: string | null;
  /** Testimonial: 2–120 (title, organisation). */
  role: string | null;
  /** Testimonial: 1–5 stars, optional. */
  rating: number | null;
  /** Badge: review site, 2–40 (e.g. "G2"). */
  platform: string | null;
  /** Badge: 2–60 ("High Performer · 2026"). */
  label: string | null;
  /** Badge: the public `https://` listing that proves it, ≤ 500. */
  url: string | null;
  /** Result: 2–80 ("Orthodontics · UK"). */
  who: string | null;
  /** Result: whole USD 1–1e9. */
  amount: number | null;
  period: ResultPeriod | null;
  /** Result: 2–160 ("training dental teams"). */
  summary: string | null;
  /** `null` = every language. */
  locale: ProofLocale | null;
  published: boolean;
  /** Ascending order within its kind. */
  position: number;
  /** When the customer's permission was recorded (testimonial and result; `null` for badges). */
  consentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** `GET /website/proof`: every entry, published or not, each list by `position`. */
export interface WebsiteProof {
  facts: ProofFacts;
  live: ProofLive;
  testimonials: ProofItem[];
  badges: ProofItem[];
  results: ProofItem[];
}

/** The editable fields of an entry (only the ones of its kind are sent). */
export interface ProofItemFields {
  quote?: string;
  name?: string;
  role?: string;
  rating?: number | null;
  platform?: string;
  label?: string;
  url?: string;
  who?: string;
  amount?: number;
  period?: ResultPeriod;
  summary?: string;
  locale?: ProofLocale | null;
  published?: boolean;
  /** Required `true` to save a testimonial or result (and to edit its content). */
  consent?: boolean;
}

/** `POST /website/proof/items` body. */
export interface NewProofItem extends ProofItemFields {
  kind: ProofKind;
}

/** `PATCH /website/proof/items/{id}` body: any of the item's fields, not `kind`. */
export type ProofItemUpdate = ProofItemFields;

/** `PUT /website/proof/order` body: the full ordered list of one kind's ids. */
export interface ProofOrder {
  kind: ProofKind;
  ids: string[];
}

// ---------- Marketing blog (backend-golang/docs/marketing-blog-spec.md §3) ----------
// The console's `/website/blog…` API: the same shapes as the school blog's staff API (docs/blog-v2-spec.md §3), with
// a post `locale`, author profiles instead of workspace members, a `trial | newsletter | none` call to action, and no
// comments. Read: `website.view`; write: `website.manage`; every write is audited under Website.

export const BLOG_POST_STATUSES = ['Published', 'Scheduled', 'Draft'] as const;
export type BlogPostStatus = (typeof BLOG_POST_STATUSES)[number];

/** `trial`: the marketing site's trial band; `newsletter`: the double opt-in box crediting the post; `none`. */
export const BLOG_CTAS = ['trial', 'newsletter', 'none'] as const;
export type BlogCta = (typeof BLOG_CTAS)[number];

/** A post's language: one of the locales the marketing site serves (`GET /website/blog/summary` → `locales`; `en` today). */
export type BlogLocale = string;

export interface BlogAuthorRef {
  /** `ma_…` */
  id: string;
  name: string;
}

export interface BlogPostSummary {
  /** `mp_…` */
  id: string;
  title: string;
  slug: string;
  locale: BlogLocale;
  status: BlogPostStatus;
  publishedAt: string | null;
  scheduledFor: string | null;
  /** Category names. */
  categories: string[];
  /** Tag names, by name. */
  tags: string[];
  /** The author profile; null when none is set (or it was deleted). */
  author: BlogAuthorRef | null;
  /** Lifetime views (published posts only). */
  views: number;
  /** Newsletter subscribers who signed up from the post. */
  signups: number;
  avgReadSeconds: number | null;
  topSource: string | null;
  updatedAt: string;
  /** Absolute URL of the uploaded cover, null without one. */
  coverUrl: string | null;
  /** The cover's descriptor (README → Image descriptors). */
  coverImage?: ImageDescriptor | null;
  featured: boolean;
  /** The post on the marketing site while it reads as Published, else null. */
  liveUrl: string | null;
}

export interface BlogPost extends BlogPostSummary {
  excerpt: string;
  /** Markdown. */
  body: string;
  seoTitle: string;
  seoDescription: string;
  cta: BlogCta;
  wordCount: number;
  readMinutes: number;
  coverAlt: string;
  /** The social image override; when null the cover is the social image. */
  ogImageUrl: string | null;
  ogImage?: ImageDescriptor | null;
  /** '' or an https URL. */
  canonicalUrl: string;
  noindex: boolean;
  /** Last change of title, excerpt, body or cover while Published. */
  contentUpdatedAt: string | null;
  revisionCount: number;
}

/** `POST /website/blog/posts` (always a draft) and `PATCH /website/blog/posts/{id}` body. */
export interface BlogPostInput {
  /** 1–120 characters. */
  title?: string;
  /** Lowercase letters, numbers and hyphens, unique, ≤ 80. */
  slug?: string;
  /** ≤ 300 characters. */
  excerpt?: string;
  body?: string;
  /** ≤ 60 characters. */
  seoTitle?: string;
  /** ≤ 160 characters. */
  seoDescription?: string;
  /** Category names (must exist). */
  categories?: string[];
  /** Tag names (max 10, each 1–40 characters); unknown names are created. */
  tags?: string[];
  /** A marketing author profile, or null for none. */
  authorId?: string | null;
  locale?: BlogLocale;
  cta?: BlogCta;
  /** ≤ 200 characters. */
  coverAlt?: string;
  featured?: boolean;
  /** '' or an https URL ≤ 300. */
  canonicalUrl?: string;
  noindex?: boolean;
  /** Autosave of a Draft or Scheduled post: not audited, no revalidation; 409 on a Published post. */
  autosave?: boolean;
}

/** `POST /website/blog/posts/{id}/publish`. */
export interface BlogPublishInput {
  /** ISO time in the future to schedule; omit to publish now. */
  scheduledFor?: string | null;
}

/** `GET /website/blog/summary`: the blog home's KPIs. */
export interface BlogSummary {
  views30d: number;
  /** % change against the previous 30 days; null without history. */
  viewsChangePct: number | null;
  /** Confirmed newsletter subscribers. */
  subscribersActive: number;
  /** Subscribers who confirmed in the last 30 days. */
  subscribers30d: number;
  topPost: { id: string; title: string; views: number } | null;
  postsPublished: number;
  /** The languages the marketing site serves, default first (e.g. `["en"]`): the only valid post locales. */
  locales: string[];
}

export interface BlogCategory {
  /** `mc_…` */
  id: string;
  name: string;
  slug: string;
  description: string;
  /** Display order (0 first). */
  position: number;
  postCount: number;
}

/** `POST /website/blog/categories`. */
export interface BlogCategoryCreate {
  /** 1–40 characters, unique. */
  name: string;
}

/** `PATCH /website/blog/categories/{id}`. `position` moves the category to that index (the others shift). */
export interface BlogCategoryInput {
  name?: string;
  slug?: string;
  /** ≤ 300 characters. */
  description?: string;
  position?: number;
}

export interface BlogTag {
  /** `mt_…` */
  id: string;
  name: string;
  slug: string;
  postCount: number;
}

export interface BlogTagInput {
  name?: string;
  slug?: string;
}

export const BLOG_REVISION_REASONS = ['autosave', 'save', 'publish', 'restore'] as const;
export type BlogRevisionReason = (typeof BLOG_REVISION_REASONS)[number];

export interface BlogRevisionSummary {
  id: number;
  reason: BlogRevisionReason;
  /** null when the editor's account is gone. */
  editorName: string | null;
  createdAt: string;
  title: string;
  wordCount: number;
}

export interface BlogRevision {
  id: number;
  reason: BlogRevisionReason;
  editorName: string | null;
  createdAt: string;
  title: string;
  excerpt: string;
  /** Markdown. */
  body: string;
}

/** A signed link to the draft on the marketing site (`/blog/preview/<token>`, 30 minutes). */
export interface BlogPreviewLink {
  url: string;
  expiresAt: string;
}

/** An uploaded inline body image (`marketing/inline/<ulid>`). */
export interface BlogImage {
  url: string;
  width: number;
  height: number;
}

export const BLOG_IMAGE_KINDS = ['cover', 'og'] as const;
export type BlogImageKind = (typeof BLOG_IMAGE_KINDS)[number];

export const BLOG_STATS_DAYS = [7, 30, 90] as const;

/** `GET /website/blog/posts/{id}/stats?days=7|30|90`. */
export interface BlogPostStats {
  /** One row per day, oldest first, zero days included. */
  daily: { day: string; views: number; reads: number }[];
  /** Top sources, most views first. */
  sources: { source: string; views: number }[];
  /** Newsletter subscribers who signed up from the post in the window. */
  signups: number;
  avgReadSeconds: number | null;
}

export const BLOG_BULK_ACTIONS = ['publish', 'unpublish', 'delete', 'feature', 'unfeature', 'add_category', 'remove_category'] as const;
export type BlogBulkAction = (typeof BLOG_BULK_ACTIONS)[number];

export interface BlogBulkInput {
  /** 1–100 post ids. */
  ids: string[];
  action: BlogBulkAction;
  /** Category name for add_category / remove_category. */
  category?: string;
}

export interface BlogBulkResult {
  done: number;
  /** Posts already in that state (not failures). */
  skipped: { id: string; reason: string }[];
}

export interface BlogAuthorLink {
  /** 1–40 characters. */
  label: string;
  /** https only, ≤ 300. */
  url: string;
}

/** A marketing author profile (staff or guest). */
export interface BlogAuthor {
  /** `ma_…` */
  id: string;
  name: string;
  slug: string;
  title: string;
  bio: string;
  avatarUrl: string | null;
  avatarImage?: ImageDescriptor | null;
  /** At most 5. */
  links: BlogAuthorLink[];
  /** The linked platform staff member, if any. */
  platformUserId: string | null;
  postCount: number;
}

/** `POST /website/blog/authors` (name required) and `PATCH /website/blog/authors/{id}`. */
export interface BlogAuthorInput {
  /** 1–80 characters. */
  name?: string;
  /** Lowercase letters, numbers and hyphens, unique, ≤ 60 (from the name when left out on create). */
  slug?: string;
  /** ≤ 120 characters. */
  title?: string;
  /** ≤ 2000 characters. */
  bio?: string;
  links?: BlogAuthorLink[];
  /** A platform staff member, or null to unlink. */
  platformUserId?: string | null;
}

export const BLOG_SUBSCRIBER_STATUSES = ['pending', 'active', 'unsubscribed'] as const;
export type BlogSubscriberStatus = (typeof BLOG_SUBSCRIBER_STATUSES)[number];

export interface BlogSubscriber {
  /** `ms_…` */
  id: string;
  email: string;
  status: BlogSubscriberStatus;
  locale: string | null;
  /** The post the address signed up from. */
  sourcePost: { id: string; title: string } | null;
  confirmedAt: string | null;
  createdAt: string;
}
