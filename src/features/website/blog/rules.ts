// Pure marketing blog rules shared by the editor and the mock API (backend-golang/docs/marketing-blog-spec.md, which
// follows docs/blog-v2-spec.md §2 wherever the concepts match).
export const TITLE_MAX = 120;
export const SLUG_MAX = 80;
export const SEO_TITLE_MAX = 60;
export const SEO_DESC_MAX = 160;
export const EXCERPT_MAX = 300;
export const COVER_ALT_MAX = 200;
export const CANONICAL_MAX = 300;
export const TAG_MAX = 40;
export const TAGS_MAX = 10;
export const CATEGORY_MAX = 40;
export const CATEGORY_DESC_MAX = 300;
export const AUTHOR_NAME_MAX = 80;
export const AUTHOR_SLUG_MAX = 60;
export const AUTHOR_TITLE_MAX = 120;
export const AUTHOR_BIO_MAX = 2000;
export const AUTHOR_LINKS_MAX = 5;
export const LINK_LABEL_MAX = 40;
export const BULK_MAX = 100;
/** Quiet time before a draft autosaves. */
export const AUTOSAVE_MS = 2000;
/** Uploads (covers, social images, inline images, avatars): PublicImages rules. */
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;
/** When the summary hasn't loaded (or names none), the site serves English. */
export const DEFAULT_LOCALES: readonly string[] = ['en'];
/** A language's name in the viewer's language ("English"), or the code itself. */
export function languageName(code: string, uiLocale: string): string {
  try {
    return new Intl.DisplayNames([uiLocale], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const slugify = (s: string, max = 60) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, max)
    .replace(/-$/, '');

export const wordCount = (body: string) => (body.trim() ? body.trim().split(/\s+/).length : 0);
/** 200 words a minute, at least one. */
export const readMinutes = (words: number) => Math.max(1, Math.round(words / 200));

/** First text line of the body: the fallback search description. */
export const firstLine = (body: string) =>
  (
    body
      .trim()
      .split('\n')
      .find((l) => l.trim() && !l.startsWith('#') && !l.startsWith('!')) ?? ''
  )
    .replace(/[*_>#`]/g, '')
    .trim()
    .slice(0, 130);

/** A full https:// address (canonical URLs, author links). */
export const isHttps = (s: string, max = CANONICAL_MAX) => /^https:\/\/[^\s/]+\.[^\s]+$/i.test(s) && s.length <= max;
/** '' or a full https:// address. */
export const isCanonical = (s: string) => s === '' || isHttps(s);

/** Trimmed, de-duplicated (case-insensitive) tag names. */
export function cleanTags(names: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of names) {
    const n = raw.trim();
    if (n && !out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n);
  }
  return out;
}

/** "4:05" from seconds. */
export const readTime = (secs: number) => `${String(Math.floor(secs / 60))}:${String(secs % 60).padStart(2, '0')}`;
