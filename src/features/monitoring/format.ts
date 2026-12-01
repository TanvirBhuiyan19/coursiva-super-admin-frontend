// Number formatting for monitoring units (the server's `unit`, Grafana's names). Locale-aware through Intl.
import { intlLocale } from '@/lib/i18n';
import { t } from './i18n';
import type { Matcher } from './types';

const nf = (opts: Intl.NumberFormatOptions) => new Intl.NumberFormat(intlLocale(), opts);

/** A compact number: 3 significant digits, k/M suffixes from 10,000. */
function compact(n: number) {
  const abs = Math.abs(n);
  if (abs !== 0 && abs < 0.01) return nf({ maximumSignificantDigits: 2 }).format(n);
  if (abs >= 10_000) return nf({ notation: 'compact', maximumSignificantDigits: 3 }).format(n);
  return nf({ maximumFractionDigits: abs < 10 ? 2 : abs < 100 ? 1 : 0 }).format(n);
}

function bytes(n: number, perSecond: boolean) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = Math.abs(n);
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  const out = `${nf({ maximumFractionDigits: v < 10 ? 1 : 0 }).format(Math.sign(n) * v)} ${units[i] ?? 'B'}`;
  return perSecond ? t('units.perSecond', { value: out }) : out;
}

function seconds(n: number) {
  const abs = Math.abs(n);
  if (abs < 1) return t('units.ms', { value: nf({ maximumFractionDigits: abs < 0.01 ? 2 : abs < 0.1 ? 1 : 0 }).format(n * 1000) });
  if (abs < 120) return t('units.s', { value: nf({ maximumFractionDigits: abs < 10 ? 2 : 1 }).format(n) });
  if (abs < 7200) return t('units.min', { value: nf({ maximumFractionDigits: 1 }).format(n / 60) });
  if (abs < 172_800) return t('units.h', { value: nf({ maximumFractionDigits: 1 }).format(n / 3600) });
  return t('units.d', { value: nf({ maximumFractionDigits: 1 }).format(n / 86_400) });
}

/** Formats a value in its unit; null → an em dash. */
export function formatValue(v: number | null | undefined, unit: string): string {
  if (v == null || !Number.isFinite(v)) return '—';
  switch (unit) {
    case 'percentunit': {
      const p = v * 100;
      const digits = Math.abs(p) >= 99 && Math.abs(p) < 100 ? 3 : Math.abs(p) < 1 && p !== 0 ? 2 : 1;
      return `${nf({ maximumFractionDigits: digits }).format(p)}%`;
    }
    case 's':
      return seconds(v);
    case 'ms':
      return seconds(v / 1000);
    case 'd':
      return t('units.days', { value: nf({ maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0 }).format(v) });
    case 'bytes':
      return bytes(v, false);
    case 'Bps':
      return bytes(v, true);
    case 'reqps':
      return t('units.reqps', { value: compact(v) });
    case 'ops':
    case 'qps':
      return t('units.perSecond', { value: compact(v) });
    default:
      return compact(v);
  }
}

/** Short axis tick text (same rules, tighter). */
export const formatTick = (v: number, unit: string) => formatValue(v, unit);

/** A burn rate: "2.4×". */
export const formatBurn = (v: number | null) => (v == null ? '—' : `${nf({ maximumFractionDigits: v < 10 ? 1 : 0 }).format(v)}×`);

/** A duration in milliseconds for traces: 0.42 ms, 12 ms, 1.3 s. */
export const formatMs = (ms: number) => seconds(ms / 1000);

/** Time of day for an ISO time or Unix nanoseconds (logs, alerts). */
export function formatClock(iso: string, withSeconds = true) {
  return new Intl.DateTimeFormat(intlLocale(), {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
  }).format(new Date(iso));
}

/** Elapsed time in words: 45 s, 12 min, 1 h 42 min, 2 d 3 h. */
export function durationWords(sec: number) {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return t('units.s', { value: String(s) });
  const m = Math.floor(s / 60);
  if (m < 60) return t('units.min', { value: String(m) });
  const h = Math.floor(m / 60);
  if (h < 24)
    return m % 60
      ? `${t('units.h', { value: String(h) })} ${t('units.min', { value: String(m % 60) })}`
      : t('units.h', { value: String(h) });
  const d = Math.floor(h / 24);
  return h % 24 ? `${t('units.d', { value: String(d) })} ${t('units.h', { value: String(h % 24) })}` : t('units.d', { value: String(d) });
}

/** How long ago an ISO date was, in words. */
export const since = (iso: string, now = Date.now()) => durationWords((now - new Date(iso).getTime()) / 1000);

/** Alertmanager's matcher text: alertname="X", env=~"prod.*". */
export const matcherText = (ms: Matcher[]) =>
  ms.map((m) => `${m.name}${m.isRegex ? (m.isEqual ? '=~' : '!~') : m.isEqual ? '=' : '!='}"${m.value}"`).join(', ');
