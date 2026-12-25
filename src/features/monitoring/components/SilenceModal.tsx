import { useState } from 'react';
import { Field, Input, Modal, Select, Spinner, Textarea } from '@/components/ui';
import { ApiError } from '@/lib/api/errors';
import { toast } from '@/store/ui';
import { useCreateSilence } from '../api';
import { formatValue, matcherText } from '../format';
import { useT } from '../i18n';
import type { Matcher } from '../types';
import { K, U } from '../keys';

type Op = 'eq' | 'ne' | 're' | 'nre';
const opOf = (m: Matcher): Op => (m.isRegex ? (m.isEqual ? 're' : 'nre') : m.isEqual ? 'eq' : 'ne');
const fromOp = (op: Op) => ({ isRegex: op === 're' || op === 'nre', isEqual: op === 'eq' || op === 're' });
const DURATIONS = ['30', '60', '120', '240', '720', '1440', '4320', '10080'] as const;
type Duration = (typeof DURATIONS)[number];

/** Creates an Alertmanager silence (platform.manage, a recent password: the client asks for it on 423). */
export function SilenceModal({ initial, onClose, cancelLabel }: { initial: Matcher[]; onClose: () => void; cancelLabel: string }) {
  const t = useT();
  const create = useCreateSilence();
  const [matchers, setMatchers] = useState<Matcher[]>(initial);
  const [duration, setDuration] = useState<Duration>('120');
  const [comment, setComment] = useState('');
  const [initialMatchers] = useState(() => JSON.stringify(initial));
  const fieldErrors = create.error instanceof ApiError ? create.error.fieldErrors : {};
  const err = (k: string) => fieldErrors[k]?.[0];
  const general = create.error instanceof ApiError && !create.error.isValidation ? create.error.message : undefined;

  const set = (i: number, patch: Partial<Matcher>) => setMatchers((ms) => ms.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  const submit = () =>
    create.mutate(
      {
        matchers: matchers.map((m) => ({ name: m.name.trim(), value: m.value, isRegex: m.isRegex, isEqual: m.isEqual })),
        durationMinutes: Number(duration),
        comment,
      },
      {
        onSuccess: (s) => {
          toast(t('silenceForm.created', { matchers: matcherText(s.matchers), duration: formatValue(Number(duration) * 60, U.s) }));
          onClose();
        },
      },
    );

  return (
    <Modal
      onClose={onClose}
      label={t('silenceForm.title')}
      width={560}
      dirty={comment.trim() !== '' || duration !== '120' || JSON.stringify(matchers) !== initialMatchers}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2 className="card-title">{t('silenceForm.title')}</h2>
        <p className="muted t-sm">{t('silenceForm.intro')}</p>
        <fieldset style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
          <legend className="field-label">{t('alerts.matchers')}</legend>
          {err(K.matchers) && (
            <div className="field-error" role="alert">
              {err(K.matchers)}
            </div>
          )}
          <ul className="stack plain-list" style={{ gap: 8 }}>
            {matchers.map((m, i) => {
              const n = String(i + 1);
              const nameErr = err(`matchers.${i}.name`);
              const valueErr = err(`matchers.${i}.value`);
              return (
                <li key={i} className="hstack wrap" style={{ gap: 6, alignItems: 'flex-start' }}>
                  <Input
                    aria-label={t('silenceForm.matcherNameRow', { n })}
                    aria-invalid={nameErr ? true : undefined}
                    placeholder={t('silenceForm.matcherName')}
                    value={m.name}
                    onChange={(e) => set(i, { name: e.target.value })}
                    style={{ flex: '1 1 110px', minWidth: 0 }}
                  />
                  <Select
                    label={t('silenceForm.matcherOpRow', { n })}
                    className="select"
                    value={opOf(m)}
                    onChange={(op) => set(i, fromOp(op))}
                    options={(['eq', 'ne', 're', 'nre'] as const).map((o) => [o, t(`silenceForm.ops.${o}`)] as const)}
                    style={{ width: 70 }}
                  />
                  <Input
                    aria-label={t('silenceForm.matcherValueRow', { n })}
                    aria-invalid={valueErr ? true : undefined}
                    placeholder={t('silenceForm.matcherValue')}
                    value={m.value}
                    onChange={(e) => set(i, { value: e.target.value })}
                    style={{ flex: '2 1 160px', minWidth: 0 }}
                  />
                  {matchers.length > 1 && (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      aria-label={t('silenceForm.removeMatcher', { n })}
                      onClick={() => setMatchers((ms) => ms.filter((_, j) => j !== i))}
                    >
                      ×
                    </button>
                  )}
                  {(nameErr ?? valueErr) && (
                    <div className="field-error" role="alert" style={{ flexBasis: '100%' }}>
                      {nameErr ?? valueErr}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {matchers.length < 10 && (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              style={{ marginTop: 6 }}
              onClick={() => setMatchers((ms) => [...ms, { name: '', value: '', isRegex: false, isEqual: true }])}
            >
              {t('silenceForm.addMatcher')}
            </button>
          )}
        </fieldset>
        <Field label={t('silenceForm.duration')} error={err('durationMinutes')} style={{ marginTop: 12 }}>
          {(p) => (
            <Select
              id={p.id}
              className="select"
              value={duration}
              onChange={setDuration}
              options={DURATIONS.map((d) => [d, t(`silenceForm.durations.${d}`)] as const)}
            />
          )}
        </Field>
        <Field label={t('silenceForm.comment')} hint={t('silenceForm.commentHint')} error={err('comment')} style={{ marginTop: 12 }}>
          {(p) => <Textarea {...p} rows={2} value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} />}
        </Field>
        {general && (
          <div className="callout callout--bad" role="alert" style={{ marginTop: 12 }}>
            {general}
          </div>
        )}
        <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn" onClick={onClose}>
            {cancelLabel}
          </button>
          <button type="submit" className="btn btn--primary" disabled={create.isPending}>
            {create.isPending && <Spinner />} {t('silenceForm.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
