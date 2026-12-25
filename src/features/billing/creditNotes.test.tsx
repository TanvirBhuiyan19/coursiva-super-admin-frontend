import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { env } from '@/config/env';
import { api } from '@/lib/api/client';
import { audit, invoices, session, staff } from '@/mocks/collections';
import { useUi } from '@/store/ui';
import { renderApp, signInAs } from '@/test/utils';
import { parseUsdMinor } from './creditAmount';
import { creditNotes, refundBehaviour } from './creditNotes/mock';

const PEAK = 'Peak Fitness Cert Co';
const audited = (text: string) => audit.all().some((a) => a.category === 'Billing' && a.action === text);

/** Opens the credit dialog for a row of the invoices table. */
async function openCredit(number: string, tenant: string) {
  const { user } = renderApp('/revenue');
  const table = await screen.findByRole('table', { name: 'Latest invoices' });
  await user.click(await within(table).findByRole('button', { name: `Issue credit or refund for ${number} (${tenant})` }));
  const dialog = await screen.findByRole('dialog', { name: `Issue credit or refund · ${number}` });
  return { user, table, dialog };
}

describe('parseUsdMinor', () => {
  it('reads dollars strictly into cents', () => {
    expect(parseUsdMinor('120')).toBe(12000);
    expect(parseUsdMinor('120.5')).toBe(12050);
    expect(parseUsdMinor(' 1,200.00 ')).toBe(120000);
    expect(parseUsdMinor('0.01')).toBe(1);
    for (const bad of ['12.345', '1e3', '-1', 'abc', '', ' ', '$5', '1,23', '12,34.5', '1.2.3', '.5', '5.', 'Infinity', '0x10'])
      expect(parseUsdMinor(bad), bad).toBeNull();
  });
});

describe('issue a credit or refund on a paid invoice', () => {
  it('prefills what is left, refuses bad amounts, and sends integer cents', async () => {
    signInAs('Owner');
    useUi.setState({ toasts: [] });
    const { user, table, dialog } = await openCredit('CV-20260815', PEAK);
    const amount = within(dialog).getByLabelText('Amount (USD)');
    expect(amount).toHaveValue('899.00');
    expect(within(dialog).getByRole('radio', { name: /Account credit/ })).toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Credit $899.00' })).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Reason'), 'Service credit for the August outage.');
    expect(within(dialog).getByText('37/500 characters')).toBeInTheDocument();

    const bad: [string, string][] = [
      ['12.345', 'Enter a dollar amount with at most two decimals, like 120 or 120.50.'],
      ['1e3', 'Enter a dollar amount with at most two decimals, like 120 or 120.50.'],
      ['-1', 'Enter a dollar amount with at most two decimals, like 120 or 120.50.'],
      ['abc', 'Enter a dollar amount with at most two decimals, like 120 or 120.50.'],
      ['0', 'The amount must be more than zero.'],
      ['899.01', 'You can credit at most $899.00 on CV-20260815.'],
    ];
    for (const [text, message] of bad) {
      await user.clear(amount);
      await user.type(amount, text);
      await user.click(within(dialog).getByRole('button', { name: /^(Credit|Issue credit)/ }));
      expect(await within(dialog).findByText(message)).toBeInTheDocument();
      expect(amount).toHaveAttribute('aria-invalid', 'true');
    }
    await user.clear(amount);
    await user.click(within(dialog).getByRole('button', { name: 'Issue credit' }));
    expect(await within(dialog).findByText('Enter an amount.')).toBeInTheDocument();
    expect(creditNotes.where((n) => n.invoiceId === 'in_20260815')).toHaveLength(0);

    await user.type(amount, '120.50');
    await user.click(within(dialog).getByRole('button', { name: 'Credit $120.50' }));
    expect(await screen.findByText('Credit note CN-1002 issued — $120.50 credited to Peak Fitness Cert Co’s account')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Issue credit or refund/ })).not.toBeInTheDocument();
    const note = creditNotes.where((n) => n.invoiceId === 'in_20260815')[0]!;
    expect(note).toMatchObject({ amountMinor: 12050, method: 'credit', status: 'issued', reason: 'Service credit for the August outage.' });
    expect(audited('Credited $120.50 on CV-20260815 to Peak Fitness Cert Co’s account')).toBe(true);
    // The list refreshes: the invoice now reads part-credited.
    const row = within(table).getByText(PEAK).closest('[role="row"]') as HTMLElement;
    expect(await within(row).findByText('Partially credited')).toBeInTheDocument();
  });

  it('requires a reason', async () => {
    signInAs('Owner');
    const { user, dialog } = await openCredit('CV-20260815', PEAK);
    await user.click(within(dialog).getByRole('button', { name: 'Credit $899.00' }));
    expect(await within(dialog).findByText('Give a reason — it’s shown to the school on the credit note.')).toBeInTheDocument();
    expect(creditNotes.where((n) => n.invoiceId === 'in_20260815')).toHaveLength(0);
  });

  it('disables both methods, with the reasons, for an invoice a merchant of record billed', async () => {
    signInAs('Owner');
    const { dialog } = await openCredit('CV-20260801A', 'Amplify Coaching');
    const refund = within(dialog).getByRole('radio', { name: /Refund to card/ });
    expect(refund).toBeDisabled();
    expect(refund).toHaveAccessibleDescription(
      'Paddle billed CV-20260801A: refund it in the Paddle dashboard. The refund is recorded here when Paddle reports it.',
    );
    expect(within(dialog).getByRole('radio', { name: /Account credit/ })).toBeDisabled();
    expect(
      within(dialog).getByText('Paddle bills this school, so account credit wouldn’t be used. Refund it in Paddle instead.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Credit $399.00' })).toBeDisabled();
  });

  it('asks for the password on 423, then retries and issues the refund', async () => {
    signInAs('Owner');
    useUi.setState({ toasts: [] });
    const { user, dialog } = await openCredit('CV-20260815', PEAK);
    session.patch({ passwordConfirmedAt: null });
    const amount = within(dialog).getByLabelText('Amount (USD)');
    await user.clear(amount);
    await user.type(amount, '100');
    await user.click(within(dialog).getByRole('radio', { name: /Refund to card/ }));
    await user.type(within(dialog).getByLabelText('Reason'), 'Charged twice.');
    await user.click(within(dialog).getByRole('button', { name: 'Refund $100.00' }));
    const prompt = await screen.findByRole('dialog', { name: 'Confirm your password' });
    expect(creditNotes.where((n) => n.invoiceId === 'in_20260815')).toHaveLength(0);
    await user.type(within(prompt).getByLabelText('Password'), 'password');
    await user.click(within(prompt).getByRole('button', { name: 'Confirm and continue' }));
    expect(await screen.findByText('Credit note CN-1002 issued — $100 refunded to Peak Fitness Cert Co’s card')).toBeInTheDocument();
    expect(creditNotes.where((n) => n.invoiceId === 'in_20260815')[0]).toMatchObject({ amountMinor: 10000, method: 'refund' });
    expect(audited('Refunded $100 of CV-20260815 to Peak Fitness Cert Co’s card')).toBe(true);
  });

  it('shows a 422 field error inline and a 409 as a form error', async () => {
    signInAs('Owner');
    const { user, dialog } = await openCredit('CV-20260815', PEAK);
    await user.type(within(dialog).getByLabelText('Reason'), 'Outage credit.');
    // Someone else credits most of it meanwhile: the server refuses what the dialog still thinks is left.
    creditNotes.insert({
      ...creditNotes.find('icn_seed1')!,
      id: 'icn_other',
      number: 'CN-1500',
      invoiceId: 'in_20260815',
      amountMinor: 85000,
    });
    await user.click(within(dialog).getByRole('button', { name: 'Credit $899.00' }));
    expect(await within(dialog).findByText('You can credit at most $49 on CV-20260815.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Amount (USD)')).toHaveAttribute('aria-invalid', 'true');

    const amount = within(dialog).getByLabelText('Amount (USD)');
    await user.clear(amount);
    await user.type(amount, '10');
    invoices.update('in_20260815', { status: 'Void' });
    await user.click(within(dialog).getByRole('button', { name: 'Credit $10.00' }));
    expect(await within(dialog).findByText('CV-20260815 isn’t paid: only a paid invoice can be credited or refunded.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Issue credit or refund · CV-20260815' })).toBeInTheDocument();
  });

  it('says so when Stripe hasn’t confirmed a refund yet (202) and closes', async () => {
    refundBehaviour.set({ pending: true });
    signInAs('Owner');
    useUi.setState({ toasts: [] });
    const { user, dialog } = await openCredit('CV-20260815', PEAK);
    await user.click(within(dialog).getByRole('radio', { name: /Refund to card/ }));
    await user.type(within(dialog).getByLabelText('Reason'), 'Cancelled in the first week.');
    await user.click(within(dialog).getByRole('button', { name: 'Refund $899.00' }));
    expect(
      await screen.findByText(
        'Stripe hasn’t confirmed the $899 refund on CV-20260815 yet. It’s retried automatically and never refunded twice.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Issue credit or refund/ })).not.toBeInTheDocument();
    expect(creditNotes.where((n) => n.invoiceId === 'in_20260815')[0]).toMatchObject({ status: 'pending', number: null });
  });
});

describe('invoice detail drawer', () => {
  it('lists the credit notes, what is left, downloads a PDF and opens the credit dialog', async () => {
    signInAs('Owner');
    const download = vi.spyOn(api, 'download').mockResolvedValue('CN-1001.pdf');
    const { user } = renderApp('/revenue');
    const table = await screen.findByRole('table', { name: 'Latest invoices' });
    await user.click(await within(table).findByRole('button', { name: 'Details for CV-20260728 (Kodo Design School)' }));
    const drawer = await screen.findByRole('dialog', { name: 'Invoice CV-20260728' });
    expect(await within(drawer).findByText('CN-1001')).toBeInTheDocument();
    expect(within(drawer).getByText('Partially credited')).toBeInTheDocument();
    expect(within(drawer).getByText('Account credit')).toBeInTheDocument();
    expect(within(drawer).getByText('$79.00')).toBeInTheDocument(); // left to credit
    expect(within(drawer).getByText('Launch plan — monthly')).toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: 'Download CN-1001 PDF' }));
    expect(download).toHaveBeenCalledWith('/billing/invoices/in_20260728/credit-notes/icn_seed1/pdf', undefined, 'CN-1001.pdf');
    // The invoice itself (GET /billing/invoices/{id}/pdf; the console route that used to be missing).
    await user.click(within(drawer).getByRole('button', { name: 'Download CV-20260728 PDF' }));
    expect(download).toHaveBeenCalledWith('/billing/invoices/in_20260728/pdf', undefined, 'CV-20260728.pdf');
    download.mockRestore();

    await user.click(within(drawer).getByRole('button', { name: 'Issue credit or refund' }));
    const dialog = await screen.findByRole('dialog', { name: 'Issue credit or refund · CV-20260728' });
    expect(within(dialog).getByLabelText('Amount (USD)')).toHaveValue('79.00');
  });

  it('serves an issued credit note as a PDF, and 404 for one that isn’t this invoice’s', async () => {
    signInAs('Owner');
    const res = await fetch(`http://localhost${env.apiPrefix}/billing/invoices/in_20260728/credit-notes/icn_seed1/pdf`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/pdf');
    expect(res.headers.get('content-disposition')).toContain('CN-1001.pdf');
    expect((await res.text()).startsWith('%PDF-')).toBe(true);
    await expect(api.get('/billing/invoices/in_20260815/credit-notes/icn_seed1/pdf')).rejects.toMatchObject({ status: 404 });
  });

  it('lets read-only staff see the detail but not issue credits', async () => {
    staff.update('st_dana', { status: 'Active' });
    signInAs('Read-only');
    const { user } = renderApp('/revenue');
    const table = await screen.findByRole('table', { name: 'Latest invoices' });
    await within(table).findByText(PEAK);
    expect(within(table).queryByRole('button', { name: /Issue credit or refund/ })).not.toBeInTheDocument();
    await user.click(within(table).getByRole('button', { name: 'Details for CV-20260728 (Kodo Design School)' }));
    const drawer = await screen.findByRole('dialog', { name: 'Invoice CV-20260728' });
    await within(drawer).findByText('CN-1001');
    expect(within(drawer).queryByRole('button', { name: 'Issue credit or refund' })).not.toBeInTheDocument();
    await expect(api.post('/billing/invoices/in_20260815/credit', { amount: 100, reason: 'x', method: 'credit' })).rejects.toMatchObject({
      status: 403,
    });
  });

  it('filters the list to credited invoices', async () => {
    signInAs('Owner');
    const res = await api.get<{ data: { number: string; status: string; credited: number; creditable: number }[] }>('/billing/invoices', {
      query: { status: 'Credited' },
    });
    expect(res.data).toEqual([
      expect.objectContaining({ number: 'CV-20260728', status: 'Partially credited', credited: 20, creditable: 79 }),
    ]);
  });
});
