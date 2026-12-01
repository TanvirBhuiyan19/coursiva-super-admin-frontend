// The legal editor's "In short" line with variable chips (InlineEditor + the shared VariableNode / picker), and
// drag-and-drop section reordering from the keyboard (DragReorder), keeping the up/down buttons (docs/legal-pages.md §9).
import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp, signInAs } from '@/test/utils';
import { legalVersions } from './mock';

const draftOf = (key: string) => legalVersions.where((r) => r.scope === 'platform' && r.docKey === key && r.status === 'draft')[0];

describe('"In short" with variables', () => {
  it('inserts a chip from its own picker (no tables), saves it as {{token}} text and removes it with Backspace', async () => {
    signInAs('Owner');
    const { user } = renderApp('/governance/legal/platform/imprint');
    const summary = (await screen.findAllByRole('textbox', { name: 'In short (optional)' }))[0]!;
    expect(summary).toHaveAttribute('aria-multiline', 'false');
    expect(summary.getAttribute('aria-describedby')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Insert a variable in the “In short” line of section 1' }));
    const dialog = await screen.findByRole('dialog', { name: 'Insert a variable' });
    const search = within(dialog).getByRole('searchbox', { name: 'Search variables' });
    await user.type(search, 'table');
    expect(within(dialog).queryByRole('button', { name: /table/i })).not.toBeInTheDocument();
    await user.clear(search);
    await user.type(search, 'country');
    await user.click(within(dialog).getByRole('button', { name: /^Country of establishment/ }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Insert a variable' })).not.toBeInTheDocument());

    // The chip sits in the line, keyboard-focusable, with its state.
    const chip = await within(summary).findByRole('button', { name: /^Variable Country of establishment/ });
    expect(chip.closest('.rte-var')?.className).toMatch(/is-(ok|missing)/);
    expect(summary.querySelectorAll('p')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(draftOf('imprint')?.sections[0]?.summary).toContain('{{company.country}}'));

    act(() => chip.focus());
    await user.keyboard('{Backspace}');
    await waitFor(() => expect(within(summary).queryByRole('button', { name: /^Variable Country/ })).not.toBeInTheDocument());
    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();
  });
});

describe('section reordering', () => {
  it('picks a section up with Space, moves it with the arrows, drops it with Space and cancels with Escape', async () => {
    signInAs('Owner');
    const { user } = renderApp('/governance/legal/platform/imprint');
    const handles = await screen.findAllByRole('button', { name: /^Drag to reorder section / });
    expect(handles.length).toBeGreaterThan(1);
    const first = handles[0]!;
    const firstName = first
      .getAttribute('aria-label')!
      .replace('Drag to reorder ', '')
      .replace(/^section 1, /, '');
    expect(document.getElementById(first.getAttribute('aria-describedby')!)).toHaveTextContent(/Escape to cancel/);

    act(() => first.focus());
    await user.keyboard('{Enter}');
    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText(/^Picked up section 1, .*position 1 of/)).toBeInTheDocument();
    await user.keyboard('{ArrowDown}');
    expect(await screen.findByText(/moved to position 2 of/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(await screen.findByText(/^Reorder cancelled\..* back at position 1 of/)).toBeInTheDocument();
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();

    act(() => screen.getAllByRole('button', { name: /^Drag to reorder section / })[0]!.focus());
    await user.keyboard(' ');
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');
    expect(await screen.findByText(/dropped at position 2 of/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Drag to reorder section / })[1]).toHaveAccessibleName(
      `Drag to reorder section 2, ${firstName}`,
    );
    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();
    // The buttons stay as the fallback.
    expect(screen.getByRole('button', { name: 'Move section 1 down' })).toBeEnabled();
  });
});
