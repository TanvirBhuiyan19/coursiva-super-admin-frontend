import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { route } from '@/mocks/http';
import { server } from '@/mocks/server';
import { renderApp, signInAs } from '@/test/utils';

describe('table loading placeholder', () => {
  it('keeps the skeleton status region outside the table and hides the real table while pending', async () => {
    signInAs('Owner');
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    server.use(
      http.get(route('/platform/certificates'), async () => {
        await gate;
        return HttpResponse.json({ data: [], meta: { page: 1, perPage: 20, total: 0, lastPage: 1 } });
      }),
    );
    renderApp('/platform/certificates');
    const status = await screen.findByRole('status', { name: /loading/i });
    expect(status.closest('[role="table"]')).toBeNull();
    expect(screen.queryByRole('table', { name: 'Certificates' })).not.toBeInTheDocument();
    release();
    expect(await screen.findByRole('table', { name: 'Certificates' })).toBeInTheDocument();
  });
});
