import type { QueryClient } from '@tanstack/react-query';
import { warm } from '@/lib/queryClient';
import { websiteQueries } from '../api';

export function prefetch(qc: QueryClient) {
  warm(qc.query(websiteQueries.proof()));
}
