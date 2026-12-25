import { ResponsiveImage } from '@/components/ui/ResponsiveImage';
import type { ImageDescriptor } from '@/lib/api/types';

/** The uploaded platform logo, or the built-in "C" square when there is none (decorative: the name shows beside it). */
export function BrandMark({ logo, logoImage, name }: { logo: string | null; logoImage?: ImageDescriptor | null; name: string }) {
  return logo ? (
    // 32 px high (.brand-logo); the PNG master is 512 px high, so the logo widths 128/256/512 cover 1x–3x screens.
    <ResponsiveImage
      className="brand-logo"
      image={logoImage?.src === logo ? logoImage : null}
      url={logo}
      alt={name}
      sizes="150px"
      eager
      width={logoImage ? Math.round((32 * logoImage.width) / Math.max(1, logoImage.height)) : undefined}
      height={logoImage ? 32 : undefined}
    />
  ) : (
    <div className="sb-logo" aria-hidden="true">
      C
    </div>
  );
}
