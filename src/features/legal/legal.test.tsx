import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { audit, staff } from '@/mocks/collections';
import { server } from '@/mocks/server';
import { renderApp, signInAs } from '@/test/utils';
import { policies } from '@/features/governance/mock';
import { validatePublish } from './publish';
import { legalAcceptances, legalProfile, legalVersions } from './mock';

const LEGAL = '/website/legal';
const TEMPLATES = '/governance/policies?section=legal';
const audited = (text: RegExp) => audit.all().some((a) => text.test(a.action));
const table = (name: string) => screen.findByRole('table', { name });
const rowOf = async (tableName: string, text: string) => {
  const t = await table(tableName);
  const cell = await within(t).findByText(text);
  return cell.closest('[role="row"]') as HTMLElement;
};

describe('legal documents section', () => {
  it('lists coursiva.com documents on Website → Legal pages, with live, scheduled, draft and missing variables', async () => {
    signInAs('Owner');
    renderApp(LEGAL);
    expect(await screen.findByRole('link', { name: 'Governance → Policies & terms → Legal' })).toHaveAttribute(
      'href',
      '/governance/policies?section=legal#legal-templates',
    );
    expect(await screen.findByText(/not legal advice/)).toBeInTheDocument();
    const terms = await rowOf('coursiva.com documents', 'Terms of Service');
    expect(within(terms).getByText('v2')).toBeInTheDocument();
    expect(within(terms).getByText(/v3 scheduled/)).toBeInTheDocument();
    expect(await within(terms).findByRole('link', { name: '/legal/terms (opens in a new tab)' })).toHaveAttribute(
      'href',
      'https://coursiva.com/legal/terms',
    );
    // The live page and the hub open on coursiva.com.
    expect(within(terms).getByRole('link', { name: 'View Terms of Service on coursiva.com (opens in a new tab)' })).toHaveAttribute(
      'href',
      'https://coursiva.com/legal/terms',
    );
    expect(screen.getByRole('link', { name: /^View legal hub/ })).toHaveAttribute('href', 'https://coursiva.com/legal');
    const privacy = await rowOf('coursiva.com documents', 'Privacy Policy');
    expect(within(privacy).getByText('Draft')).toBeInTheDocument();
    // The DPA's live version uses {{privacy.dpo}}, which nothing provides yet.
    const dpa = await rowOf('coursiva.com documents', 'Data Processing Agreement');
    expect(within(dpa).getByText(/missing/)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'School templates' })).not.toBeInTheDocument();
  });

  it('lists the school templates on Governance → Policies & terms, pointing to Website for coursiva.com', async () => {
    signInAs('Owner');
    renderApp(TEMPLATES);
    expect(await screen.findByRole('link', { name: 'Website → Legal pages' })).toHaveAttribute('href', '/website/legal');
    const templateTerms = await rowOf('School templates', 'Terms of Use');
    expect(within(templateTerms).getByRole('link', { name: 'Edit Terms of Use' })).toHaveAttribute(
      'href',
      '/governance/legal/template/terms',
    );
  });

  it('has Documents, Legal details and Acceptance records tabs, and lands deep links on their cards', async () => {
    signInAs('Owner');
    const { user } = renderApp(`${LEGAL}?section=details#legal-profile`);
    expect(await screen.findByRole('region', { name: 'Legal profile' })).toHaveAttribute('id', 'legal-profile');
    // One tab at a time, like the school dashboard's Legal pages.
    expect(screen.queryByRole('table', { name: 'coursiva.com documents' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Acceptance records' }));
    expect(await screen.findByRole('table', { name: 'Signup acceptance records' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Legal profile' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Documents' }));
    expect(await screen.findByRole('table', { name: 'coursiva.com documents' })).toBeInTheDocument();
  });

  it('saves the legal profile, shows field errors and links settings that live elsewhere', async () => {
    signInAs('Owner');
    const { user } = renderApp(`${LEGAL}?section=details`);
    const card = await screen.findByRole('region', { name: 'Legal profile' });
    const dpo = await within(card).findByRole('textbox', { name: 'Data Protection Officer' });
    await user.type(dpo, 'Ada Lovelace, DPO');
    const privacy = within(card).getByRole('textbox', { name: 'Privacy contact email' });
    await user.clear(privacy);
    await user.type(privacy, 'not-an-email');
    await user.click(within(card).getByRole('button', { name: 'Save profile' }));
    expect(await within(card).findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(legalProfile.get().values['privacy.dpo']).toBeUndefined();

    await user.clear(privacy);
    await user.type(privacy, 'dpo@coursiva.com');
    await user.click(within(card).getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(legalProfile.get().values['privacy.dpo']).toBe('Ada Lovelace, DPO'));
    expect(legalProfile.get().values['privacy.email']).toBe('dpo@coursiva.com');
    expect(audited(/^Updated the legal profile$/)).toBe(true);

    const linked = within(card).getByRole('list', { name: 'From console settings' });
    expect(within(linked).getByRole('link', { name: 'Edit Legal entity name in Settings' })).toHaveAttribute(
      'href',
      '/settings?section=legal#setting-legal-company-name',
    );
    expect(within(linked).getByRole('link', { name: 'Edit Support email in Settings' })).toHaveAttribute(
      'href',
      '/settings?section=platform#setting-support-email',
    );
  });

  it('filters signup acceptance records by document and email', async () => {
    signInAs('Owner');
    const { user } = renderApp(`${LEGAL}?section=acceptances#legal-acceptances`);
    const t = await table('Signup acceptance records');
    await waitFor(() => expect(within(t).getAllByRole('row').length).toBe(26)); // header + 25
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by document' }), 'dpa');
    const dpaRows = legalAcceptances.where((r) => r.docKey === 'dpa').length;
    await waitFor(() => expect(within(t).getAllByRole('row').length).toBe(dpaRows + 1));
    const email = within(t).getAllByRole('row')[1]!.querySelector('[role="cell"]')!.textContent;
    await user.type(screen.getByRole('searchbox', { name: 'Search by email' }), email);
    await waitFor(() => expect(within(t).getAllByRole('row').length).toBe(2));
  });

  it('keeps Read-only staff to viewing', async () => {
    staff.update('st_dana', { status: 'Active' });
    signInAs('Read-only');
    renderApp(`${LEGAL}?section=details#legal-profile`);
    const card = await screen.findByRole('region', { name: 'Legal profile' });
    expect(await within(card).findByRole('textbox', { name: 'Data Protection Officer' })).toBeDisabled();
    expect(within(card).queryByRole('button', { name: 'Save profile' })).not.toBeInTheDocument();
  });
});

describe('legal document editor', () => {
  it('shows chips for variables, the scheduled version and the live preview', async () => {
    const previews = vi.fn();
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/legal/preview')) previews();
    });
    signInAs('Owner');
    renderApp('/governance/legal/platform/terms');
    expect((await screen.findAllByRole('heading', { name: 'Terms of Service', level: 2 }))[0]).toBeInTheDocument();
    expect(screen.getByText(/not legal advice/)).toBeInTheDocument();
    expect(screen.getByText(/Version 3 takes effect/)).toBeInTheDocument();
    // Without a draft the editor starts from the scheduled text.
    expect(await screen.findAllByRole('button', { name: /^Variable Legal entity name/ })).not.toHaveLength(0);
    const preview = await screen.findByRole('article', { name: 'Preview' });
    await waitFor(() => expect(previews).toHaveBeenCalled());
    expect(within(preview).getByRole('heading', { name: 'Terms of Service', level: 2 })).toBeInTheDocument();
    expect(within(preview).getAllByText('Coursiva Inc.').length).toBeGreaterThan(0);
    server.events.removeAllListeners();
  });

  it('inserts a variable from the picker and saves the draft', async () => {
    signInAs('Owner');
    const { user } = renderApp('/governance/legal/platform/imprint');
    await screen.findAllByRole('button', { name: /^Variable / });
    await user.click(screen.getByRole('button', { name: 'Insert a variable in section 1' }));
    const dialog = await screen.findByRole('dialog', { name: 'Insert a variable' });
    await user.type(within(dialog).getByRole('searchbox', { name: 'Search variables' }), 'country');
    await user.click(within(dialog).getByRole('button', { name: /^Country of establishment/ }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Insert a variable' })).not.toBeInTheDocument());
    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => {
      const draft = legalVersions.where((r) => r.scope === 'platform' && r.docKey === 'imprint' && r.status === 'draft')[0];
      expect(draft?.sections[0]?.body).toContain('{{company.country}}');
    });
    expect(await screen.findByText('All changes saved')).toBeInTheDocument();
  });

  it('shows the server’s field errors on the section', async () => {
    signInAs('Owner');
    const { user } = renderApp('/governance/legal/platform/imprint');
    const heading = (await screen.findAllByRole('textbox', { name: 'Heading' }))[0]!;
    await user.clear(heading);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Give the section a heading.')).toBeInTheDocument();
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
    expect(legalVersions.where((r) => r.docKey === 'imprint')).toHaveLength(0);
  });

  it('validates and publishes the draft as the next version, re-opening the agreement for a material change', async () => {
    signInAs('Owner');
    const { user } = renderApp('/governance/legal/platform/privacy');
    await user.click(await screen.findByRole('button', { name: 'Publish…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publish version 2' });
    await user.click(within(dialog).getByRole('button', { name: 'Publish version 2' }));
    expect(await within(dialog).findByText('Summarise what changed — readers see it in the version history.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'What changed' }), 'Names our DPO and EU representative.');
    await user.click(within(dialog).getByRole('switch', { name: 'Material change' }));
    await user.click(within(dialog).getByRole('button', { name: 'Publish version 2' }));
    await waitFor(() => {
      const v2 = legalVersions.where((r) => r.docKey === 'privacy' && r.scope === 'platform' && r.number === 2)[0];
      expect(v2?.status).toBe('published');
      expect(v2?.material).toBe(true);
    });
    expect(audited(/^Published Privacy Policy version 2 \(a material change, effective now\)$/)).toBe(true);
    expect(await screen.findByText(/Published version 2 of Privacy Policy/)).toBeInTheDocument();
    // Privacy isn't an agreement schools accept: no governance policy row.
    expect(policies.where((p) => p.version === 'v2' && !!p.note?.startsWith('Names our DPO'))).toHaveLength(0);
  });

  it('cancels a scheduled version back into a draft', async () => {
    signInAs('Owner');
    const { user } = renderApp('/governance/legal/platform/terms');
    await user.click(await screen.findByRole('button', { name: 'Cancel scheduled version' }));
    await user.click(screen.getByRole('button', { name: 'Confirm cancel' }));
    await waitFor(() =>
      expect(legalVersions.where((r) => r.docKey === 'terms' && r.scope === 'platform' && r.status === 'draft')).toHaveLength(1),
    );
    expect(audited(/^Cancelled the scheduled version of Terms of Service$/)).toBe(true);
  });

  it('compares versions word by word', async () => {
    signInAs('Owner');
    const { user } = renderApp('/governance/legal/platform/dpa');
    await user.click(await screen.findByRole('button', { name: 'Changes in version 2' }));
    const drawer = await screen.findByRole('dialog', { name: 'Changes from Version 1 to Version 2' });
    const ins = await within(drawer).findByText((_, el) => el?.tagName === 'INS' && /privacy\.dpo/.test(el.textContent));
    expect(ins).toBeInTheDocument();
  });

  it('is read-only for staff who can only view', async () => {
    staff.update('st_dana', { status: 'Active' });
    signInAs('Read-only');
    renderApp('/governance/legal/platform/privacy');
    expect(await screen.findByText(/Editing and publishing need/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish…' })).not.toBeInTheDocument();
  });

  it('sends unknown legal routes to the legal section, and unknown documents to a not-found state', async () => {
    signInAs('Owner');
    const { router } = renderApp('/governance/legal');
    await waitFor(() => expect(router.state.location.pathname).toBe('/website/legal'));
    renderApp('/governance/legal/platform/nope');
    expect(await screen.findByText('That legal document doesn’t exist.')).toBeInTheDocument();
  });
});

describe('publish validation', () => {
  it('requires a summary under 500 characters and a future date within a year', () => {
    const now = Date.parse('2026-11-24T12:00:00Z');
    expect(validatePublish('', 'now', '', now).changeSummary).toMatch(/Summarise/);
    expect(validatePublish('x'.repeat(501), 'now', '', now).changeSummary).toMatch(/under 500/);
    expect(validatePublish('Fine', 'now', '', now)).toEqual({});
    expect(validatePublish('Fine', 'later', '', now).effectiveAt).toMatch(/Choose the date/);
    expect(validatePublish('Fine', 'later', '2026-11-01T10:00', now).effectiveAt).toMatch(/future/);
    expect(validatePublish('Fine', 'later', '2028-01-01T10:00', now).effectiveAt).toMatch(/within a year/);
    expect(validatePublish('Fine', 'later', '2026-12-24T10:00', now)).toEqual({});
  });
});
