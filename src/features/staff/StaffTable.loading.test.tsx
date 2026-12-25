import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, signInAs } from '@/test/utils';
import { StaffTable } from './components/StaffTable';

describe('StaffTable loading', () => {
  it('shows one status region beside a hidden table', () => {
    signInAs('Owner');
    renderWithProviders(<StaffTable rows={undefined} loading highlight="" />);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    // The skeleton is a sibling: the status region is never inside the table.
    expect(screen.getByRole('status').closest('[role="table"]')).toBeNull();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(document.querySelector('[role="table"]')).toHaveAttribute('hidden');
  });

  it('shows only the table once loaded', () => {
    signInAs('Owner');
    renderWithProviders(<StaffTable rows={[]} loading={false} highlight="" />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('table')).toBeVisible();
  });
});
