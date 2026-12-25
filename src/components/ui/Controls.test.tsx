import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChipGroup, Seg, type Option } from './Controls';

function Harness<V extends string>({ options, initial, caption }: { options: readonly Option<V>[]; initial: V; caption?: string }) {
  const [value, setValue] = useState<V>(initial);
  return (
    <>
      <ChipGroup label="Filter by thing" caption={caption} options={options} value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </>
  );
}

describe('ChipGroup', () => {
  it('renders up to six options as a labelled radiogroup with a visible caption', async () => {
    const user = userEvent.setup();
    render(
      <Harness<'all' | 'Launch' | 'Growth' | 'Scale'>
        options={[['all', 'All'], 'Launch', 'Growth', 'Scale']}
        initial="all"
        caption="Plan"
      />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Filter by thing' });
    expect(screen.getByText('Plan')).toBeVisible();
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(screen.getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('radio', { name: 'Growth' }));
    expect(screen.getByRole('radio', { name: 'Growth' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'false');
    expect(group).toHaveClass('seg', 'seg--sm');
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('renders more than six options as a select with a visible caption label', async () => {
    const user = userEvent.setup();
    const options = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const;
    render(<Harness options={options} initial="a" caption="Category" />);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    const select = screen.getByRole('combobox', { name: 'Filter by thing' });
    expect(screen.getByText('Category').tagName).toBe('LABEL');
    expect(screen.getByText('Category')).toHaveAttribute('for', select.id);
    await user.selectOptions(select, 'e');
    expect(screen.getByTestId('value')).toHaveTextContent('e');
  });

  it('labels a long list with its accessible name when no caption is given', () => {
    render(<Harness options={['a', 'b', 'c', 'd', 'e', 'f', 'g']} initial="a" />);
    expect(screen.getByText('Filter by thing').tagName).toBe('LABEL');
  });
});

describe('Seg', () => {
  const options = [
    ['d7', '7 days'],
    ['d30', '30 days'],
    ['d90', '90 days'],
  ] as const;

  it('has one tab stop (the checked option) and arrow keys move and select, wrapping at the ends', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    function Wrapped() {
      const [v, setV] = useState<'d7' | 'd30' | 'd90'>('d30');
      return (
        <Seg
          size="sm"
          label="Period"
          options={options}
          value={v}
          onChange={(next) => {
            onChange(next);
            setV(next);
          }}
        />
      );
    }
    render(<Wrapped />);
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, 0, -1]);

    await user.tab();
    expect(screen.getByRole('radio', { name: '30 days' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: '90 days' })).toHaveFocus();
    expect(screen.getByRole('radio', { name: '90 days' })).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: '7 days' })).toHaveFocus();
    expect(screen.getByRole('radio', { name: '7 days' })).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('radio', { name: '90 days' })).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{Home}');
    expect(screen.getByRole('radio', { name: '7 days' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('radio', { name: '90 days' })).toHaveFocus();
    expect(onChange.mock.calls.map((c) => c[0] as string)).toEqual(['d90', 'd7', 'd90', 'd7', 'd90']);
    expect(screen.getAllByRole('radio').map((r) => r.tabIndex)).toEqual([-1, -1, 0]);
  });

  it('makes the first option the tab stop when nothing is checked', () => {
    render(<Seg<'d7' | 'd30' | 'd90' | ''> label="Period" options={options} value="" onChange={() => undefined} />);
    expect(screen.getAllByRole('radio').map((r) => r.tabIndex)).toEqual([0, -1, -1]);
  });
});
