import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Disclosure } from './Disclosure';

const WARNING = 'No secret: webhook deliveries are refused';

function renderOne(onOpenChange?: (open: boolean) => void) {
  return render(
    <Disclosure
      heading={4}
      title="Webhook"
      onOpenChange={onOpenChange}
      status={{ tone: 'bad', text: WARNING }}
      actions={
        <button type="button" onClick={() => undefined}>
          Hide
        </button>
      }
    >
      <p>Endpoint URL</p>
    </Disclosure>,
  );
}

describe('Disclosure', () => {
  it('is closed by default, with its title and warning badge visible on the row', () => {
    renderOne();
    const toggle = screen.getByRole('button', { name: `Webhook ${WARNING}` });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(toggle).getByText(WARNING)).toBeVisible();
    // The warning is words plus a dot, never colour alone.
    expect(toggle.querySelector('.dot-bad')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 4, name: `Webhook ${WARNING}` })).toContainElement(toggle);
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    expect(panel).not.toBeVisible();
    expect(screen.getByText('Endpoint URL')).not.toBeVisible();
    // Actions sit on the row but outside the toggle (no button in a button).
    expect(within(toggle).queryByRole('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Hide' })).toBeVisible();
  });

  it('opens and closes on click and reports it', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderOne(onOpenChange);
    const toggle = screen.getByRole('button', { name: /^Webhook/ });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Endpoint URL')).toBeVisible();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });

  it('toggles from the keyboard with Enter and Space', async () => {
    const user = userEvent.setup();
    renderOne();
    await user.tab();
    const toggle = screen.getByRole('button', { name: /^Webhook/ });
    expect(toggle).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps each disclosure independent', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Disclosure title="Stripe">
          <p>One</p>
        </Disclosure>
        <Disclosure title="Paddle">
          <p>Two</p>
        </Disclosure>
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'Stripe' }));
    expect(screen.getByRole('button', { name: 'Stripe' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Paddle' })).toHaveAttribute('aria-expanded', 'false');
  });
});
