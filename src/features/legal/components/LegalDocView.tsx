// A rendered document in the public pages' look (`.legal-doc`): "In short" callouts, generated tables, variables.
// The HTML is the server's sanitised rendering (raw HTML stripped, values escaped), never built from text here.
import { useT } from '../i18n';
import type { LegalRenderedSection } from '../types';

export function LegalDocView({ title, sections, label }: { title: string; sections: readonly LegalRenderedSection[]; label: string }) {
  const t = useT();
  return (
    <article className="legal-doc" aria-label={label}>
      <h2 className="legal-doc-title">{title}</h2>
      {sections.map((s) => (
        <section key={s.id} className="legal-doc-section" aria-label={s.heading}>
          <h3>{s.heading}</h3>
          {s.summary && (
            <p className="legal-doc-summary">
              <strong>{t('preview.inShort')}</strong> {s.summary}
            </p>
          )}
          {/* Sanitised server HTML (internal/legal render: raw HTML stripped, values escaped). */}
          <div className="legal-doc-body" dangerouslySetInnerHTML={{ __html: s.html }} />
        </section>
      ))}
    </article>
  );
}
