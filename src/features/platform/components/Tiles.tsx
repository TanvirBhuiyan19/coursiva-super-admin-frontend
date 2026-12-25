import { KpiRow, LoadingRegion, SkKpis, type KpiItem } from '@/components/ui';
import { useT } from '../i18n';

/** Compact KPI tiles used across the platform-settings screens, with a skeleton while loading. */
export function Tiles({ items, count = 4 }: { items: KpiItem[] | undefined; count?: number }) {
  const t = useT();
  if (items) return <KpiRow items={items} />;
  return (
    <LoadingRegion label={t('tiles.loading')}>
      <SkKpis count={count} />
    </LoadingRegion>
  );
}
