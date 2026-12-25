import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QueryState } from './States';
import { Skeleton } from './Misc';
import { LoadingRegion, PageSkeleton, SkKpis, SkTable, SkTableRows, type PageKind } from './Skeletons';

const KINDS: PageKind[] = ['overview', 'table', 'cards', 'form', 'detail', 'report', 'list'];

describe('PageSkeleton', () => {
  it.each(KINDS)('renders exactly one status region for kind %s', (kind) => {
    render(<PageSkeleton kind={kind} />);
    const regions = screen.getAllByRole('status');
    expect(regions).toHaveLength(1);
    expect(regions[0]).toHaveAttribute('aria-busy', 'true');
    expect(regions[0]).toHaveAccessibleName(/loading/i);
  });

  it('renders no region when bare', () => {
    render(<PageSkeleton bare />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each(KINDS)('hides every shape from assistive tech (%s)', (kind) => {
    const { container } = render(<PageSkeleton kind={kind} />);
    const shapes = container.querySelectorAll('.skeleton');
    expect(shapes.length).toBeGreaterThan(0);
    shapes.forEach((s) => expect(s).toHaveAttribute('aria-hidden', 'true'));
  });
});

describe('SkTable', () => {
  it('renders header + rows with the given column widths', () => {
    const { container } = render(<SkTable cols={[240, '20%', 120]} rows={5} />);
    const rows = container.querySelectorAll('.trow');
    expect(rows).toHaveLength(6);
    rows.forEach((r) => expect(r.children).toHaveLength(3));
    expect((rows[0]!.children[0] as HTMLElement).style.width).toBe('240px');
    expect((rows[1]!.children[1] as HTMLElement).style.width).toBe('20%');
  });
});

describe('SkKpis', () => {
  it('renders count cards using .kpi', () => {
    const { container } = render(<SkKpis count={3} />);
    expect(container.querySelectorAll('.kpi')).toHaveLength(3);
  });
});

describe('QueryState', () => {
  it('shows children while refetching with data', () => {
    const query = { isPending: false, isFetching: true, data: { x: 1 }, error: null, refetch: () => Promise.resolve() as never };
    render(<QueryState query={query}>{(d) => <p>value {d.x}</p>}</QueryState>);
    expect(screen.getByText('value 1')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('SkTableRows', () => {
  it('renders rows on the given template, with one status region and no card', () => {
    const { container } = render(<SkTableRows template="1fr 80px" cells={['70%', 'two']} rows={3} />);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    const rows = container.querySelectorAll('.trow');
    expect(rows).toHaveLength(3);
    rows.forEach((r) => {
      expect((r as HTMLElement).style.gridTemplateColumns).toBe('1fr 80px');
      expect(r.children).toHaveLength(2);
    });
    expect(container.querySelector('.trow--head')).toBeNull();
    expect(container.querySelector('.card')).toBeNull();
  });

  it('adds a header row only when asked', () => {
    const { container } = render(<SkTableRows template="1fr 1fr" cells={[60, { w: 40, h: 33 }]} rows={2} head />);
    expect(container.querySelectorAll('.trow')).toHaveLength(3);
    expect(container.querySelectorAll('.trow--head')).toHaveLength(1);
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('renders rows without a region when bare, so a caller region can hold them with other shapes', () => {
    const { container } = render(
      <LoadingRegion>
        <Skeleton h={16} w="30%" />
        <SkTableRows bare template="1fr 80px" cells={['70%', 40]} rows={2} />
      </LoadingRegion>,
    );
    expect(container.querySelectorAll('.trow')).toHaveLength(2);
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });
});
