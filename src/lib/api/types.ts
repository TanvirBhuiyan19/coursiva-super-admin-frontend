// Laravel JSON resource envelopes (after camelCase conversion).
export interface Resource<T> {
  data: T;
}

export interface PaginationMeta {
  currentPage: number;
  lastPage: number;
  perPage: number;
  total: number;
  from: number | null;
  to: number | null;
}

export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

/** Query-string params for list endpoints. `sort` uses Laravel/Spatie style: `mrr` asc, `-mrr` desc. */
export interface ListParams {
  page?: number;
  perPage?: number;
  search?: string;
  sort?: string;
  [filter: string]: string | number | boolean | undefined;
}

/** Keyset ("before") cursor meta: pass `nextCursor` back as `?before=` for the next older window (null = no more). */
export interface CursorMeta {
  hasMore: boolean;
  nextCursor: string | null;
}

/** A newest-first keyset window: `{ data, meta: { has_more, next_cursor } }`. */
export interface CursorPage<T> {
  data: T[];
  meta: CursorMeta;
}

/**
 * An uploaded image's descriptor (image pipeline; docs/api/README.md → Image descriptors): the master (`src`, its
 * pixel size), the edge widths (`srcset`, WebP; null while edge delivery is off, for an animated GIF or when no width
 * fits) and a 16 px WebP data-URI `placeholder`. Sent beside every `*_url` as `*_image` (null for none or a legacy file).
 */
export interface ImageDescriptor {
  src: string;
  width: number;
  height: number;
  srcset: string | null;
  placeholder: string;
}
