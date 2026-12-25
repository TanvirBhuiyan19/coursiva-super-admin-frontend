import { useRef, useState } from 'react';
import { Spinner } from '@/components/ui';
import { ResponsiveImage } from '@/components/ui/ResponsiveImage';
import { useLeaveWarning } from '@/components/ui/useLeaveWarning';
import { ApiError, errorMessage } from '@/lib/api/errors';
import type { ImageDescriptor } from '@/lib/api/types';
import { cx } from '@/lib/cx';
import { t as translate, useT } from '../i18n';
import { IMAGE_MAX_BYTES, IMAGE_TYPES } from '../rules';

interface Props {
  url: string | null;
  /** The image's descriptor (image pipeline), when it has one. */
  image?: ImageDescriptor | null;
  /** The file input's accessible name. */
  fileLabel: string;
  /** The drop zone's text. */
  drop: string;
  /** The preview image's alt text. */
  alt: string;
  /** Stores the file (resolves when saved; rejects with the error to show). */
  onUpload: (file: File) => Promise<unknown>;
  onRemove: () => Promise<unknown>;
  disabled?: boolean;
  /** Square preview (author photos). */
  round?: boolean;
}

/**
 * An image that uploads straight away (a post's cover or social image, an author photo): the image with Replace /
 * Remove, or a drop zone. Type and size are checked here first; the server re-checks the bytes.
 */
export function ImageDrop({ url, image, fileLabel, drop, alt, onUpload, onRemove, disabled, round }: Props) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  useLeaveWarning(busy === 'upload');
  const off = disabled || busy !== null;

  const pick = (file: File | undefined) => {
    if (!file) return;
    const problem = !IMAGE_TYPES.includes(file.type)
      ? translate('editor.cover.type')
      : file.size > IMAGE_MAX_BYTES
        ? translate('editor.cover.size')
        : null;
    setError(problem);
    if (problem) return;
    setBusy('upload');
    onUpload(file)
      .catch((err: unknown) => setError(err instanceof ApiError ? (err.field('file') ?? err.message) : errorMessage(err)))
      .finally(() => setBusy(null));
  };
  const remove = () => {
    setBusy('remove');
    setError(null);
    onRemove()
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setBusy(null));
  };

  return (
    <div className="stack" style={{ gap: 6 }}>
      <input
        ref={input}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        className="sr-only"
        tabIndex={-1}
        aria-label={fileLabel}
        disabled={off}
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {url ? (
        <ResponsiveImage
          className={cx('wb-img', round && 'wb-img--round')}
          image={image}
          url={url}
          alt={alt}
          sizes={round ? '96px' : '(max-width: 720px) 100vw, 360px'}
          style={round ? undefined : { height: 'auto' }}
        />
      ) : (
        <button
          type="button"
          className={cx('wb-drop t-xs muted', over && 'is-over', round && 'wb-drop--round')}
          disabled={off}
          aria-busy={busy === 'upload' || undefined}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            if (!off) setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            if (!off) pick(e.dataTransfer.files[0]);
          }}
        >
          {busy === 'upload' ? (
            <>
              <Spinner /> {t('editor.cover.uploading')}
            </>
          ) : (
            drop
          )}
        </button>
      )}
      {url && !disabled && (
        <div className="hstack" style={{ gap: 12 }}>
          <button type="button" className="link t-xs" disabled={off} onClick={() => input.current?.click()}>
            {busy === 'upload' ? t('editor.cover.uploading') : t('editor.cover.replace')}
          </button>
          <button type="button" className="link t-xs" disabled={off} onClick={remove}>
            {busy === 'remove' && <Spinner size={10} />} {t('editor.cover.remove')}
          </button>
        </div>
      )}
      {error && (
        <div className="field-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
