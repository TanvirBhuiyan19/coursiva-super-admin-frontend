// The editor's form: every field a save sends. The server copy (`base`) and the form differ by the unsaved edits.
import type { BlogCta, BlogLocale, BlogPost, BlogPostInput } from '../../types';
import { slugify } from '../rules';

export interface Form {
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  seoTitle: string;
  seoDescription: string;
  categories: string[];
  tags: string[];
  /** '' = no author. */
  authorId: string;
  locale: BlogLocale;
  cta: BlogCta;
  featured: boolean;
  coverAlt: string;
  canonicalUrl: string;
  noindex: boolean;
}

export const formOf = (p: BlogPost | undefined): Form => ({
  title: p?.title ?? '',
  slug: p?.slug ?? '',
  excerpt: p?.excerpt ?? '',
  body: p?.body ?? '',
  seoTitle: p?.seoTitle ?? '',
  seoDescription: p?.seoDescription ?? '',
  categories: p?.categories ?? [],
  tags: p?.tags ?? [],
  authorId: p?.author?.id ?? '',
  locale: p?.locale ?? 'en',
  cta: p?.cta ?? 'trial',
  featured: p?.featured ?? false,
  coverAlt: p?.coverAlt ?? '',
  canonicalUrl: p?.canonicalUrl ?? '',
  noindex: p?.noindex ?? false,
});

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The fields of `form` that differ from `base`. */
export function changes(form: Form, base: Form): Partial<Form> {
  const keys = Object.keys(form) as (keyof Form)[];
  return Object.fromEntries(keys.filter((k) => !same(form[k], base[k])).map((k) => [k, form[k]]));
}

/** The request body for a set of changed fields. */
export function inputOf(patch: Partial<Form>): BlogPostInput {
  const { authorId, ...rest } = patch;
  const out: BlogPostInput = { ...rest };
  if (authorId !== undefined) out.authorId = authorId || null;
  if (patch.canonicalUrl !== undefined) out.canonicalUrl = patch.canonicalUrl.trim();
  if (patch.slug === '') delete out.slug;
  return out;
}

/** True while the slug still follows the title (a new or never-renamed draft). */
export const slugFollows = (form: Form) => !form.slug || form.slug === slugify(form.title);

export type SaveMode = 'autosave' | 'save';
export type FieldErrors = Record<string, string | undefined>;
export type Setter = <K extends keyof Form>(k: K, v: Form[K]) => void;
