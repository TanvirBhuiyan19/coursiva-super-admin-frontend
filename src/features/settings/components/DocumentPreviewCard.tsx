import { useState } from 'react';
import { Card, Spinner } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { toast } from '@/store/ui';
import { downloadDocumentPreview, type DocumentPreviewKind } from '../api';
import { useT } from '../i18n';

const KINDS: readonly DocumentPreviewKind[] = ['invoice', 'credit_note'];

/**
 * Billing documents: a sample invoice or credit note drawn with the saved brand, legal and document settings
 * (`GET /settings/documents/preview`). Shown under Branding, Legal and Billing, the sections that change them.
 */
export function DocumentPreviewCard() {
  const t = useT();
  const [pending, setPending] = useState<DocumentPreviewKind | null>(null);
  const preview = (kind: DocumentPreviewKind) => {
    setPending(kind);
    downloadDocumentPreview(kind)
      .catch((err: unknown) => toast(t('documents.failed', { message: errorMessage(err) }), 'error'))
      .finally(() => setPending(null));
  };
  return (
    <Card title={t('documents.title')}>
      <p className="t-sm muted" style={{ margin: 0 }}>
        {t('documents.intro')}
      </p>
      <div className="hstack wrap" style={{ gap: 8, marginTop: 12 }}>
        {KINDS.map((kind) => (
          <button key={kind} type="button" className="btn" disabled={pending !== null} onClick={() => preview(kind)}>
            {pending === kind && <Spinner />}{' '}
            {pending === kind ? t('documents.loading') : kind === 'invoice' ? t('documents.invoice') : t('documents.creditNote')}
          </button>
        ))}
      </div>
      <p className="note" style={{ margin: '8px 0 0' }}>
        {t('documents.savedOnly')}
      </p>
    </Card>
  );
}
