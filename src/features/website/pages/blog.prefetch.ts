import type { QueryClient } from '@tanstack/react-query';
import { warm } from '@/lib/queryClient';
import { blogQueries } from '../blog/api';

export function prefetch(qc: QueryClient) {
  warm(qc.query(blogQueries.summary()));
}
