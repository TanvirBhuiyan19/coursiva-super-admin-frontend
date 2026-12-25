// Settings → "Export & import" (docs/api/monitoring.md → Settings → Export and import): download the settings as JSON
// (no secrets) and import such a file elsewhere: a dry run shows what changes, then "Apply import" writes it. Imports
// add and update, never delete. platform.manage; the import needs a recent password (423) and both are audited.
import { useId, useState } from 'react';
import { Badge, Card, Spinner } from '@/components/ui';
import { useLeaveWarning } from '@/components/ui/useLeaveWarning';
import { ApiError } from '@/lib/api/errors';
import { toast } from '@/store/ui';
import { exportMonitoringSettings, useImportSettings } from '../api';
import { useT } from '../i18n';
import type { MonitoringDiffSet, MonitoringFieldChange, MonitoringImportResult } from '../types';

/** The importer's limit (the server answers 413 above it). */
const MAX_BYTES = 1 << 20;
const DIFF_SETS = ['channels', 'rules', 'uptimeChecks', 'maintenance'] as const;

const readText = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
    r.onerror = () => reject(r.error ?? new Error('read failed'));
    r.readAsText(file);
  });

/** A downloaded export is the whole response (`{ data: … }`); the importer takes what's inside. */
function unwrap(raw: unknown): unknown {
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && !('version' in raw) && 'data' in raw) return raw.data;
  return raw;
}

const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'string' ? v : JSON.stringify(v));

function Changes({ title, list }: { title: string; list: MonitoringFieldChange[] }) {
  const t = useT();
  if (list.length === 0) return null;
  return (
    <div>
      <h4 className="field-label">{title}</h4>
      <ul className="plain-list stack t-sm" style={{ gap: 2 }} aria-label={title}>
        {list.map((c) => (
          <li key={c.key}>
            <code className="t-xs">{t('transfer.change', { key: c.key, from: show(c.from), to: show(c.to) })}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DiffSetView({ title, set }: { title: string; set: MonitoringDiffSet }) {
  const t = useT();
  if (set.add.length + set.update.length + set.unchanged.length === 0) return null;
  const groups = [
    ['add', 'good', set.add],
    ['update', 'info', set.update],
    ['unchanged', 'flat', set.unchanged],
  ] as const;
  return (
    <div>
      <h4 className="field-label">{title}</h4>
      <ul className="plain-list stack t-sm" style={{ gap: 2 }} aria-label={title}>
        {groups.flatMap(([kind, tone, labels]) =>
          labels.map((l) => (
            <li key={`${kind}:${l}`} className="hstack wrap" style={{ gap: 6 }}>
              <Badge tone={tone}>{t(`transfer.${kind}`)}</Badge>
              <span style={{ overflowWrap: 'anywhere' }}>{l}</span>
            </li>
          )),
        )}
      </ul>
    </div>
  );
}

function Preview({ result, name }: { result: MonitoringImportResult; name: string }) {
  const t = useT();
  const nothing =
    result.targets.length === 0 &&
    result.runtime.length === 0 &&
    DIFF_SETS.every((k) => result[k].add.length === 0 && result[k].update.length === 0);
  return (
    <section className="stack" style={{ gap: 10 }} aria-label={t('transfer.previewTitle', { name })}>
      <h3 className="card-title" style={{ fontSize: 15 }}>
        {t('transfer.previewTitle', { name })}
      </h3>
      <p className="muted t-xs" style={{ margin: 0 }}>
        {t('transfer.dryRunNote')}
      </p>
      {nothing && <p className="t-sm">{t('transfer.nothing')}</p>}
      {result.warnings.length > 0 && (
        <div className="callout callout--warn" role="status">
          <strong>{t('transfer.warnings')}</strong>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {result.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid-2" style={{ gap: 12 }}>
        <Changes title={t('transfer.targets')} list={result.targets} />
        <Changes title={t('transfer.runtime')} list={result.runtime} />
        {DIFF_SETS.map((k) => (
          <DiffSetView key={k} title={t(`transfer.${k}`)} set={result[k]} />
        ))}
      </div>
    </section>
  );
}

export function Transfer({ canManage }: { canManage: boolean }) {
  const t = useT();
  const inputId = useId();
  const imp = useImportSettings();
  useLeaveWarning(imp.isPending);
  const [exporting, setExporting] = useState(false);
  const [file, setFile] = useState<{ name: string; body: unknown } | null>(null);
  const [preview, setPreview] = useState<MonitoringImportResult | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const fieldErrors = imp.error instanceof ApiError ? Object.entries(imp.error.fieldErrors) : [];
  const general = imp.error instanceof ApiError && !imp.error.isValidation ? imp.error.message : undefined;

  const reset = () => {
    setFile(null);
    setPreview(null);
    setLocalError(null);
    imp.reset();
    setInputKey((k) => k + 1);
  };
  const onFile = async (f: File | undefined) => {
    setPreview(null);
    setLocalError(null);
    imp.reset();
    if (!f) return;
    if (f.size > MAX_BYTES) {
      setLocalError(t('transfer.tooLarge'));
      return;
    }
    let body: unknown;
    try {
      body = unwrap(JSON.parse(await readText(f)) as unknown);
    } catch {
      setLocalError(t('transfer.notJson'));
      return;
    }
    setFile({ name: f.name, body });
    imp.mutate({ file: body, dryRun: true }, { onSuccess: setPreview });
  };
  const apply = () => {
    if (!file) return;
    imp.mutate(
      { file: file.body, dryRun: false },
      {
        onSuccess: () => {
          toast(t('transfer.applied'));
          reset();
        },
      },
    );
  };
  const doExport = async () => {
    setExporting(true);
    try {
      const name = await exportMonitoringSettings();
      toast(t('transfer.exported', { name }));
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card
      id="mon-settings-transfer"
      title={t('transfer.title')}
      sub={t('transfer.sub')}
      right={
        canManage && (
          <button type="button" className="btn btn--sm" disabled={exporting} onClick={() => void doExport()}>
            {exporting && <Spinner />} {t('transfer.export')}
          </button>
        )
      }
    >
      {!canManage ? (
        <p className="muted t-sm" style={{ margin: 0 }}>
          {t('transfer.needsManage')}
        </p>
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          <div className="field">
            <label className="field-label" htmlFor={inputId}>
              {t('transfer.file')}
            </label>
            <input
              key={inputKey}
              id={inputId}
              type="file"
              accept="application/json,.json"
              aria-describedby={`${inputId}-hint`}
              disabled={imp.isPending}
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
            <div id={`${inputId}-hint`} className="muted t-xs" style={{ marginTop: 4 }}>
              {t('transfer.fileHint')}
            </div>
          </div>
          {imp.isPending && !preview && <Spinner />}
          {localError && (
            <div className="callout callout--bad" role="alert">
              {localError}
            </div>
          )}
          {general && (
            <div className="callout callout--bad" role="alert">
              {general}
            </div>
          )}
          {fieldErrors.length > 0 && (
            <div className="callout callout--bad" role="alert">
              <strong>{t('transfer.errorsTitle')}</strong>
              <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                {fieldErrors.map(([k, msgs]) => (
                  <li key={k}>
                    <code className="t-xs">{k}</code> {msgs[0]}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {preview && file && (
            <>
              <Preview result={preview} name={file.name} />
              <div className="hstack" style={{ gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn" disabled={imp.isPending} onClick={reset}>
                  {t('transfer.cancel')}
                </button>
                <button type="button" className="btn btn--primary" disabled={imp.isPending} onClick={apply}>
                  {imp.isPending && <Spinner />} {t('transfer.apply')}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
