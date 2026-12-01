// The deep-link mechanism end to end in the real app: `path?section=x#card` opens the section, then scrolls to, focuses
// and rings the card (or a field's control) once it has rendered (components/ui/deepLink.ts).
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDeepLinkForTests } from '@/components/ui/deepLink';
import { renderApp, signInAs } from './utils';

const target = (id: string) => document.getElementById(id);

describe('deep links to a card or field', () => {
  beforeEach(() => {
    resetDeepLinkForTests();
    signInAs('Owner');
  });

  it('a field: the assistant settings budget input is focused and its field ringed', async () => {
    renderApp('/support/assistant/settings#assistant-budget');
    await waitFor(() => expect(target('assistant-budget')).toHaveAttribute('data-deeplink-target'), { timeout: 5000 });
    expect(document.activeElement).toBe(screen.getByLabelText('Monthly budget (USD)'));
  });

  it('a card in a lazy section: Connections → AI → Anthropic is focused (tabIndex -1) and ringed', async () => {
    renderApp('/platform/connections?section=ai#conn-anthropic');
    await waitFor(() => expect(target('conn-anthropic')).toHaveAttribute('data-deeplink-target'), { timeout: 5000 });
    const card = target('conn-anthropic');
    expect(card).toHaveAttribute('tabindex', '-1');
    expect(document.activeElement).toBe(card);
    expect(screen.getByRole('link', { name: /^AI/, current: 'page' })).toBeInTheDocument();
  });

  it('a setting row: Settings → Security → staff 2FA switch is focused', async () => {
    renderApp('/settings?section=security#setting-require-staff-two-factor');
    await waitFor(() => expect(target('setting-require-staff-two-factor')).toHaveAttribute('data-deeplink-target'), { timeout: 5000 });
    expect(target('setting-require-staff-two-factor')?.contains(document.activeElement)).toBe(true);
  });

  it('a link inside the app lands on the card: the overview dunning item opens Revenue → Failed payments', async () => {
    const { user } = renderApp('/');
    const link = await screen.findByRole('link', { name: /Failed payments/ }, { timeout: 5000 });
    await user.click(link);
    await waitFor(() => expect(target('revenue-dunning')).toHaveAttribute('data-deeplink-target'), { timeout: 5000 });
    expect(document.activeElement).toBe(target('revenue-dunning'));
  });
});
