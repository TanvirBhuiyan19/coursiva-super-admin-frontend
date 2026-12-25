// Publish the saved draft as the next version: what changed (required), whether it is a material change, and when it
// takes effect (now, or a date within a year).
import { useId, useState, type SyntheticEvent } from 'react';
import { Field, FormError, Modal, Seg, Spinner, Textarea, ToggleRow } from '@/components/ui';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { useT } from '../i18n';
import { MAX_CHANGE, validatePublish, YEAR_MS, type PublishErrors } from '../publish';
import { runes } from '../text';
import type { LegalPublishInput } from '../types';

/** `YYYY-MM-DDTHH:mm` in local time, for a datetime-local input. */
const localInput = (ms: number) => {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
};

interface Props {
  title: string;
  nextNumber: number;
  /** The document is an agreement schools accept (terms, DPA, AUP, template terms): material changes ask them again. */
  reaccept: boolean;
  pending: boolean;
  onPublish: (input: LegalPublishInput, onError: (err: unknown) => void) => void;
  onClose: () => void;
}

export function PublishDialog({ title, nextNumber, reaccept, pending, onPublish, onClose }: Props) {
  const t = useT();
  const dateId = useId();
  const [summary, setSummary] = useState('');
  const [material, setMaterial] = useState(false);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [at, setAt] = useState('');
  const [errors, setErrors] = useState<PublishErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  // When the dialog opened: the date picker's bounds.
  const [now] = useState(() => Date.now());

  const submit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found = validatePublish(summary, when, at);
    setErrors(found);
    setFormError(null);
    if (found.changeSummary || found.effectiveAt) return;
    onPublish({ changeSummary: summary.trim(), material, effectiveAt: when === 'later' ? new Date(at).toISOString() : null }, (err) => {
      if (err instanceof ApiError && err.isValidation) {
        const next = { changeSummary: err.field('changeSummary'), effectiveAt: err.field('effectiveAt') };
        setErrors(next);
        if (!next.changeSummary && !next.effectiveAt) setFormError(err.field('draft') ?? err.message);
      } else setFormError(errorMessage(err));
    });
  };

  const label = t('publish.title', { n: nextNumber });
  return (
    <Modal onClose={onClose} label={label} width={560} dirty={summary.trim() !== '' || material || when !== 'now' || at !== ''}>
      <form onSubmit={submit} noValidate aria-label={label}>
        <h2 className="modal-title">{label}</h2>
        <p className="t-sm muted" style={{ margin: '4px 0 14px' }}>
          {t('publish.intro', { title })}
        </p>
        <div style={{ display: 'grid', gap: 14 }}>
          <Field
            label={t('publish.summary')}
            error={errors.changeSummary}
            hint={t('publish.summaryHint', { count: runes(summary.trim()), max: MAX_CHANGE })}
          >
            {(p) => <Textarea {...p} rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} data-autofocus />}
          </Field>
          <ToggleRow
            label={t('publish.material')}
            sub={reaccept ? t('publish.materialReaccept') : t('publish.materialNotify')}
            on={material}
            onChange={setMaterial}
          />
          <div>
            <div className="field-label" id={`${dateId}-when`}>
              {t('publish.when')}
            </div>
            <Seg<'now' | 'later'>
              label={t('publish.when')}
              options={[
                ['now', t('publish.now')],
                ['later', t('publish.later')],
              ]}
              value={when}
              onChange={setWhen}
            />
          </div>
          {when === 'later' && (
            <Field label={t('publish.date')} error={errors.effectiveAt} hint={t('publish.dateHint')}>
              {(p) => (
                <input
                  {...p}
                  className="input"
                  type="datetime-local"
                  value={at}
                  min={localInput(now)}
                  max={localInput(now + YEAR_MS)}
                  onChange={(e) => setAt(e.target.value)}
                />
              )}
            </Field>
          )}
          {when === 'now' && errors.effectiveAt && (
            <div className="field-error" role="alert">
              {errors.effectiveAt}
            </div>
          )}
        </div>
        <FormError>{formError}</FormError>
        <div className="hstack" style={{ justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
          <button type="button" className="btn" onClick={onClose}>
            {t('publish.cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={pending}>
            {pending && <Spinner />}{' '}
            {when === 'later' ? t('publish.confirmLater', { n: nextNumber }) : t('publish.confirm', { n: nextNumber })}
          </button>
        </div>
      </form>
    </Modal>
  );
}
