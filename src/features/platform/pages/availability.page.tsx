import { Link } from 'react-router-dom';
import { Badge, Card, ChipGroup, Dot, Empty, QueryState, Screen, enterRowRef, LoadingRegion, Skeleton } from '@/components/ui';
import { pathOf } from '@/app/screens';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { hasBrandLogo } from '@/components/ui/brandMarks';
import { num } from '@/lib/format';
import { useT as useCommonT } from '@/lib/i18n/common';
import { useUrlState } from '@/lib/useUrlState';
import { useAvailability, usePlatformConnections } from '../api';
import { useT } from '../i18n';
import { AvailabilityToggle } from '../components/AvailabilityToggle';
import type { Availability, Capability, PlatformConnection } from '../types';

const FILTERS = ['all', 'available', 'off', 'notConnected'] as const;
type Filter = (typeof FILTERS)[number];
type Status = Exclude<Filter, 'all'>;

/** The switch decides "Off"; a switched-on capability whose services aren't connected is "Not connected". */
const statusOf = (c: Capability): Status => (!c.on ? 'off' : c.available ? 'available' : 'notConnected');
const TONE = { available: 'good', off: 'flat', notConnected: 'warn' } as const;

const matches = (c: Capability, q: string) =>
  !q || [c.label, c.key, c.description, ...c.modules, ...c.requires.map((r) => r.label)].some((s) => s.toLowerCase().includes(q));

/** The brand behind a provider switch (`live_zoom`, `ads_google` → Google Ads, `app_google-sheets`), when it has a logo. */
function brandOf(key: string): string | null {
  const m = /^(live|ads|app|signin)_(.+)$/.exec(key);
  if (!m?.[2]) return null;
  const brand = m[1] === 'ads' ? `${m[2]}-ads` : m[2];
  return hasBrandLogo(brand) ? brand : null;
}

/**
 * The card to connect the first missing service on: its Connections tab and card (`?section=<kind>#conn-<key>`).
 * Media-screen services (storage, DRM, Mux) aren't on Connections: Mux is a card in Video & storage → DRM.
 */
function connectHref(keys: string[], connections: PlatformConnection[] | undefined) {
  const c = connections?.find((x) => keys.includes(x.key));
  if (c) return `${pathOf('connections')}?section=${c.kind}#conn-${c.key}`;
  if (keys.includes('mux')) return `${pathOf('media')}?section=drm#conn-mux`;
  return connections ? pathOf('media') : pathOf('connections');
}

function Row({ c, connections }: { c: Capability; connections: PlatformConnection[] | undefined }) {
  const t = useT();
  const status = statusOf(c);
  const missing = c.requires.filter((r) => !r.connected);
  const names = missing.map((r) => r.label).join(', ');
  const brand = brandOf(c.key);
  return (
    <li id={`avail-cap-${c.key}`} ref={enterRowRef} className="row" style={{ alignItems: 'flex-start', gap: 14, padding: '12px 0' }}>
      <div className="min0" style={{ flex: 1 }}>
        <div className="hstack wrap" style={{ gap: '4px 8px' }}>
          {brand && <BrandLogo brand={brand} size={16} />}
          <h3 style={{ fontWeight: 650, fontSize: 13, margin: 0 }}>{c.label}</h3>
          <Badge tone={TONE[status]} xs pill style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Dot tone={TONE[status]} size={6} />
            {t(`availability.status.${status}`)}
          </Badge>
        </div>
        <p className="t-xs muted" style={{ margin: '3px 0 0', lineHeight: 1.45 }}>
          {c.description}
        </p>
        <div className="t-xs faint hstack wrap" style={{ gap: '2px 14px', marginTop: 5 }}>
          <span>{c.schoolsUsing == null ? t('availability.usageUnknown') : t('availability.usedBy', { count: c.schoolsUsing })}</span>
          {!!c.payingSchools && <span>{t('availability.paying', { count: c.payingSchools })}</span>}
          {status === 'notConnected' && missing.length > 0 && (
            <Link
              className="link"
              to={connectHref(
                missing.map((r) => r.key),
                connections,
              )}
            >
              {c.requiresAny ? t('availability.connectAny', { names }) : t('availability.connect', { names })}
            </Link>
          )}
        </div>
      </div>
      <div style={{ paddingTop: 1 }}>
        <AvailabilityToggle capability={c} />
      </div>
    </li>
  );
}

function Group({
  id,
  label,
  list,
  connections,
}: {
  id: string;
  label: string;
  list: Capability[];
  connections: PlatformConnection[] | undefined;
}) {
  const t = useT();
  const total = list.length;
  const on = list.filter((c) => c.on).length;
  return (
    <Card
      id={`avail-${id}`}
      title={label}
      right={
        <span className="t-xs muted nowrap" style={{ fontWeight: 600 }}>
          {t('availability.groupOn', { on: num(on), total: num(total) })}
        </span>
      }
    >
      <ul className="plain-list">
        {list.map((c) => (
          <Row key={c.key} c={c} connections={connections} />
        ))}
      </ul>
    </Card>
  );
}

/** Placeholder for `Catalogue`: the finder card, then two groups of three-line capability rows (about 80 px each). */
function SkCatalogue() {
  return (
    <LoadingRegion>
      <div className="stack" style={{ gap: 16 }}>
        <Card tight>
          <div className="hstack" style={{ gap: 10 }}>
            <Skeleton h={34} w={300} r={8} />
            <Skeleton h={34} w={280} r={8} style={{ marginLeft: 'auto' }} />
          </div>
        </Card>
        {[0, 1].map((g) => (
          <Card key={g}>
            <Skeleton h={16} w="25%" style={{ marginBottom: 6 }} />
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="row" style={{ alignItems: 'flex-start', gap: 14, padding: '12px 0' }}>
                <div className="stack" style={{ flex: 1, gap: 0, minWidth: 0 }}>
                  <Skeleton h={16} w="35%" />
                  <Skeleton h={13} w="70%" style={{ marginTop: 3 }} />
                  <Skeleton h={11} w="30%" style={{ marginTop: 5 }} />
                </div>
                <Skeleton h={20} w={36} r={10} />
              </div>
            ))}
          </Card>
        ))}
      </div>
    </LoadingRegion>
  );
}

function Catalogue({ a }: { a: Availability }) {
  const t = useT();
  const tc = useCommonT();
  const connections = usePlatformConnections().data;
  const [f, setF] = useUrlState({ q: '', show: 'all' });
  const show: Filter = (FILTERS as readonly string[]).includes(f.show) ? (f.show as Filter) : 'all';
  const q = f.q.trim().toLowerCase();
  const counts = Object.fromEntries(FILTERS.map((k) => [k, k === 'all' ? a.capabilities.length : 0])) as Record<Filter, number>;
  a.capabilities.forEach((c) => (counts[statusOf(c)] += 1));
  const shown = a.capabilities.filter((c) => matches(c, q) && (show === 'all' || statusOf(c) === show));
  const groups = a.groups.map((g) => ({ ...g, list: shown.filter((c) => c.group === g.key) })).filter((g) => g.list.length);
  return (
    <>
      {/* The finder stays in view while the long list scrolls under it. */}
      <div style={{ position: 'sticky', top: 0, zIndex: 4, background: 'var(--pg)', margin: '-12px 0 -4px', padding: '12px 0 4px' }}>
        <Card tight>
          <div className="toolbar">
            <ChipGroup
              label={t('availability.filterLabel')}
              caption={tc('filters.show')}
              options={FILTERS.map(
                (k) => [k, t('availability.filterCount', { label: t(`availability.filter.${k}`), count: num(counts[k]) })] as const,
              )}
              value={show}
              onChange={(v) => setF({ show: v })}
            />
            <input
              className="input"
              type="search"
              style={{ flex: '0 1 280px', minWidth: 0, padding: '8px 11px', fontSize: 12.5 }}
              value={f.q}
              onChange={(e) => setF({ q: e.target.value })}
              placeholder={t('availability.findPlaceholder')}
              aria-label={t('availability.findLabel')}
            />
          </div>
          {/* The filter options carry the counts on screen; screen readers hear how many rows the finder left. */}
          <div className="sr-only" aria-live="polite">
            {t('availability.summary', { shown: num(shown.length), total: num(a.capabilities.length) })}
          </div>
        </Card>
      </div>
      {groups.length ? (
        groups.map((g) => <Group key={g.key} id={g.key} label={g.label} list={g.list} connections={connections} />)
      ) : (
        <Card>
          <Empty
            action={
              <button type="button" className="btn btn--sm" onClick={() => setF({ q: '', show: 'all' })}>
                {t('availability.clear')}
              </button>
            }
          >
            {q ? t('availability.noMatches', { q: f.q.trim() }) : t('availability.noMatchesFilter')}
          </Empty>
        </Card>
      )}
    </>
  );
}

export default function AvailabilityPage() {
  const t = useT();
  const query = useAvailability();
  return (
    <Screen max={1100} label={t('availability.screenLabel')}>
      <Card>
        <p className="t-sm muted" style={{ margin: 0, lineHeight: 1.55 }}>
          {t('availability.intro')}{' '}
          <Link to={pathOf('connections')} className="link">
            {t('availability.connectionsLink')}
          </Link>
        </p>
      </Card>
      <QueryState query={query} skeleton={<SkCatalogue />}>
        {(a) => <Catalogue a={a} />}
      </QueryState>
    </Screen>
  );
}
