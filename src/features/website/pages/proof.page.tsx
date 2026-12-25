import { ErrorState, LoadingRegion, Screen, SkForm } from '@/components/ui';
import { SectionedPage, SectionPanel } from '@/components/ui/Sectioned';
import { useSection } from '@/lib/useSection';
import { LIST_OF, useWebsiteProof } from '../api';
import { FactsForm } from '../components/FactsForm';
import { ProofList } from '../components/ProofList';
import { useT } from '../i18n';
import type { ProofKind } from '../types';
import { SECTION_IDS } from '@/app/deepLinks';

const SECTIONS = SECTION_IDS.proof;
const LISTS = ['testimonials', 'badges', 'results'] as const;
const KIND_OF: Record<Exclude<(typeof SECTIONS)[number], 'facts'>, ProofKind> = {
  testimonials: 'testimonial',
  badges: 'badge',
  results: 'result',
};

export default function ProofPage() {
  const t = useT();
  const proof = useWebsiteProof();
  const [section, setSection, sectionHref] = useSection(SECTIONS, 'facts');
  const data = proof.data;

  const published = (id: (typeof SECTIONS)[number]) =>
    id === 'facts' || !data ? 0 : data[LIST_OF[KIND_OF[id]]].filter((i) => i.published).length;

  return (
    <Screen max={1120} label={t('title')}>
      <p className="note" style={{ margin: 0 }}>
        {t('intro')}
      </p>
      {proof.error ? (
        <ErrorState error={proof.error} onRetry={() => void proof.refetch()} />
      ) : (
        <SectionedPage
          sections={SECTIONS.map((id) => {
            const n = published(id);
            return {
              id,
              label: t(`sections.${id}`),
              badge: n,
              ...(n ? { badgeLabel: t('sections.publishedBadge', { count: n }) } : {}),
            };
          })}
          active={section}
          onChange={setSection}
          label={t('sections.nav')}
          href={sectionHref}
        >
          {!data ? (
            <LoadingRegion>
              <SkForm groups={1} fields={4} />
            </LoadingRegion>
          ) : (
            <>
              <SectionPanel active={section === 'facts'}>
                <FactsForm facts={data.facts} liveSchools={data.live.schools} />
              </SectionPanel>
              {LISTS.map((id) => (
                <SectionPanel key={id} active={section === id}>
                  <ProofList kind={KIND_OF[id]} items={data[id]} />
                </SectionPanel>
              ))}
            </>
          )}
        </SectionedPage>
      )}
    </Screen>
  );
}
