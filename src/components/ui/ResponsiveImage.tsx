import { useState, type CSSProperties } from 'react';
import type { ImageDescriptor } from '@/lib/api/types';

/**
 * An uploaded image (image pipeline; docs/api/README.md → Image descriptors). With a descriptor: the master as `src`,
 * the edge widths as `srcSet` + `sizes` (WebP; left out when `srcset` is null — edge delivery off, an animated GIF),
 * the master's pixel size as `width`/`height` (the box is reserved: no layout shift; CSS still sizes it) and its 16 px
 * placeholder as a soft background until the image has loaded (then dropped, so transparent logos stay clean).
 * Without one (a legacy file, an external URL): a plain `<img>` of `url`. Lazy unless `eager` (the LCP/hero image:
 * loaded at once with `fetchpriority="high"`). The edge URLs come from the API; this never builds one.
 *
 * Identical in tenant-dashboard and super-admin (src/components/ui/ResponsiveImage.tsx).
 */
export interface ResponsiveImageProps {
  image?: ImageDescriptor | null;
  url?: string | null;
  alt: string;
  /** How wide the image is drawn, for the browser's srcset pick, e.g. `(max-width: 720px) 100vw, 320px`. */
  sizes?: string;
  className?: string;
  style?: CSSProperties;
  /** Above the fold / the page's LCP image. */
  eager?: boolean;
  /**
   * The drawn size in CSS px (reserves the box). Default: the descriptor's master pixels, which only fix the aspect
   * ratio — then the caller's CSS must size the image (e.g. `width: 100%; height: auto`).
   */
  width?: number;
  height?: number;
  onError?: () => void;
}

export function ResponsiveImage({ image, url, alt, sizes, className, style, eager, width, height, onError }: ResponsiveImageProps) {
  // The master whose pixels have arrived (a new descriptor shows its own placeholder again).
  const [loaded, setLoaded] = useState<string | null>(null);
  const src = image?.src ?? url ?? '';
  if (!src) return null;
  const common = {
    className,
    loading: eager ? ('eager' as const) : ('lazy' as const),
    fetchPriority: eager ? ('high' as const) : undefined,
    decoding: 'async' as const,
    onError,
  };
  if (!image) return <img alt={alt} {...common} src={src} width={width} height={height} style={style} />;
  const placeholder = image.placeholder && loaded !== image.src ? image.placeholder : null;
  return (
    <img
      alt={alt}
      {...common}
      src={image.src}
      srcSet={image.srcset ?? undefined}
      sizes={image.srcset ? (sizes ?? '100vw') : undefined}
      width={width ?? image.width}
      height={height ?? image.height}
      data-placeholder={placeholder ? '' : undefined}
      style={
        placeholder
          ? {
              backgroundImage: `url(${JSON.stringify(placeholder)})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
              ...style,
            }
          : style
      }
      onLoad={() => {
        setLoaded(image.src);
      }}
    />
  );
}
