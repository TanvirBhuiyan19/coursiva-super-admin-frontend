// Website → Legal pages (`/website/legal`, docs/api/legal.md), in three sections like the school dashboard's Legal pages:
// Documents (coursiva.com's legal documents), Legal details (the legal profile their variables fill in from) and
// Acceptance records (signup acceptances). The school templates stay on Governance → Policies & terms.
import { Link } from 'react-router-dom';
import { Screen } from '@/components/ui';
import { SectionedPage, SectionPanel } from '@/components/ui/Sectioned';
import { SECTION_IDS } from '@/app/deepLinks';
import { useSection } from '@/lib/useSection';
import { AcceptancesCard, DocumentsCard } from '../components/LegalSection';
import { listHref } from '../components/links';
import { ProfileCard } from '../components/ProfileCard';
import { useT } from '../i18n';

const SECTIONS = SECTION_IDS.sitelegal;

export default function SiteLegalPage() {
  const t = useT();
  const [section, setSection, sectionHref] = useSection(SECTIONS, 'documents');
  return (
    <Screen max={1120} label={t('site.title')}>
      <p className="note" style={{ margin: 0 }}>
        {t('site.intro')}
      </p>
      <div className="callout callout--warn" role="note">
        {t('notAdvice')}
      </div>
      <SectionedPage
        sections={SECTIONS.map((id) => ({ id, label: t(`site.sections.${id}`) }))}
        active={section}
        onChange={setSection}
        label={t('site.sections.nav')}
        href={sectionHref}
      >
        <SectionPanel active={section === 'documents'}>
          <DocumentsCard scope="platform" />
          <p className="t-sm muted" style={{ margin: 0 }}>
            {t('site.templates')}{' '}
            <Link to={listHref('template')} className="link">
              {t('site.templatesLink')}
            </Link>
          </p>
        </SectionPanel>
        <SectionPanel active={section === 'details'}>
          <ProfileCard />
        </SectionPanel>
        <SectionPanel active={section === 'acceptances'}>
          <AcceptancesCard />
        </SectionPanel>
      </SectionedPage>
    </Screen>
  );
}
