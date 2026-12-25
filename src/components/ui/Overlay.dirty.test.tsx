// A dialog holding unsaved input asks before Escape or a backdrop click throws it away, and arms the
// browser's leave prompt; a clean one closes straight away.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Drawer, Modal } from './Overlay';

const unload = () => {
  const e = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};

describe('Modal / Drawer dirty close', () => {
  it('closes a clean dialog on Escape without asking', async () => {
    const onClose = vi.fn();
    render(
      <Modal onClose={onClose} label="Edit">
        <input aria-label="Name" />
      </Modal>,
    );
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Discard changes?')).toBeNull();
    expect(unload()).toBe(false);
  });

  it('asks before Escape discards a dirty dialog; Keep editing keeps it, Discard closes', async () => {
    const onClose = vi.fn();
    render(
      <Modal onClose={onClose} label="Edit" dirty>
        <input aria-label="Name" />
      </Modal>,
    );
    expect(unload()).toBe(true);
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Discard changes?' })).toBeInTheDocument();
    // Escape inside the prompt only dismisses the prompt.
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks before a backdrop click closes a dirty drawer', async () => {
    const onClose = vi.fn();
    render(
      <Drawer onClose={onClose} label="Details" dirty>
        <textarea aria-label="Notes" />
      </Drawer>,
    );
    await userEvent.pointer({ keys: '[MouseLeft]', target: screen.getByRole('dialog', { name: 'Details' }).parentElement! });
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
