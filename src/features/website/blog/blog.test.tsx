import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { delay, http, HttpResponse } from 'msw';
import { route } from '@/mocks/http';
import { server } from '@/mocks/server';
import { env } from '@/config/env';
import { api } from '@/lib/api/client';
import { audit } from '@/mocks/collections';
import { renderApp, signInAs } from '@/test/utils';
import { blogPosts, blogSubscribers, blogTags } from './mock';

const audited = (action: string) => audit.all().some((a) => a.action === action && a.category === 'Website');
const postsTable = () => screen.findByRole('table', { name: 'Blog posts' });
const png = () => new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'cover.png', { type: 'image/png' });

describe('website blog: posts list', () => {
  it('shows the KPIs and keeps every filter in the URL', async () => {
    signInAs('Owner');
    const { user, router } = renderApp('/website/blog?featured=1');
    const kpis = await screen.findByRole('region', { name: 'Blog figures' });
    expect(within(kpis).getByText('Active subscribers')).toBeInTheDocument();
    expect(within(kpis).getByText('How to price your first online course')).toBeInTheDocument();
    const table = await postsTable();
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2));
    expect(within(table).getByText('How to price your first online course')).toBeInTheDocument();
    // One site language: no language filter.
    expect(screen.queryByLabelText('Filter by language')).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Featured only' }));
    await user.selectOptions(screen.getByLabelText('Filter by category'), 'mc_seed_guides');
    await user.click(screen.getByRole('radio', { name: 'Draft' }));
    await waitFor(() => expect(router.state.location.search).toContain('category=mc_seed_guides'));
    expect(router.state.location.search).toContain('status=Draft');
    expect(router.state.location.search).not.toContain('featured');
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2));
    expect(within(table).getByText('Launch checklist: 12 things before you open enrolment')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search posts'), 'nothing-matches');
    expect(await screen.findByText('No posts match these filters.')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toContain('q=nothing-matches'));
  });

  it('runs a bulk action and reports the skipped posts', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/blog');
    const table = await postsTable();
    await user.click(within(table).getByLabelText('Select How to price your first online course'));
    await user.click(within(table).getByLabelText('Select Launch checklist: 12 things before you open enrolment'));
    const bar = screen.getByRole('region', { name: 'Bulk actions' });
    expect(bar).toHaveTextContent('2 posts selected');
    await user.click(within(bar).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('1 post updated. 1 skipped: Already published.')).toBeInTheDocument();
    expect(blogPosts.find('mp_seed_launch')?.status).toBe('Published');
    expect(audited('Bulk publish: 1 blog post')).toBe(true);
  });

  it('opens a post’s stats drawer from the row, with the period in the URL', async () => {
    signInAs('Owner');
    const { user, router } = renderApp('/website/blog');
    const table = await postsTable();
    await user.click(within(table).getByRole('button', { name: 'Stats for How to price your first online course' }));
    const drawer = await screen.findByRole('dialog', { name: 'Stats: How to price your first online course' });
    expect(router.state.location.search).toContain('stats=mp_seed_pricing');
    expect(await within(drawer).findByText('Top sources')).toBeInTheDocument();
    expect(within(drawer).getByText('Google')).toBeInTheDocument();
    expect(within(drawer).getByText('Newsletter subscribers')).toBeInTheDocument();
    expect(within(drawer).getByText('4:05')).toBeInTheDocument();
    await user.click(within(drawer).getByRole('radio', { name: '7 days' }));
    await waitFor(() => expect(router.state.location.search).toContain('days=7'));
    expect(within(drawer).getByRole('table', { hidden: true })).toHaveTextContent(/Views and reads per day, last 7 days/);
    await user.click(within(drawer).getByRole('button', { name: 'Close stats' }));
    await waitFor(() => expect(router.state.location.search).not.toContain('stats='));
  });
});

describe('website blog: editor', () => {
  it('creates a draft that autosaves after a pause and gets its own address', async () => {
    signInAs('Owner');
    const { user, router } = renderApp('/website/blog/posts/new');
    const title = await screen.findByLabelText('Post title');
    await user.type(title, 'Autosaved idea');
    expect(await screen.findByText(/^Saved · /, {}, { timeout: 6000 })).toBeInTheDocument();
    const row = blogPosts.where((p) => p.title === 'Autosaved idea')[0];
    expect(row?.status).toBe('Draft');
    expect(row?.slug).toBe('autosaved-idea');
    // Sam's own author profile is credited by default.
    expect(row?.authorId).toBe('ma_seed_sam');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/website/blog/posts/${row!.id}`));
    // Autosaves aren't audited; the create is.
    expect(audited('Created blog post “Autosaved idea” (draft)')).toBe(true);
  }, 15_000);

  it('publishes a draft, then changes to a published post wait for Update', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/blog/posts/mp_seed_launch');
    await screen.findByDisplayValue('Launch checklist: 12 things before you open enrolment');
    await user.click(screen.getByRole('button', { name: 'Publish now' }));
    expect(await screen.findByText('Published on the marketing site')).toBeInTheDocument();
    expect(blogPosts.find('mp_seed_launch')?.status).toBe('Published');
    const update = await screen.findByRole('button', { name: 'Update the published post' });
    expect(update).toBeDisabled();

    const excerpt = screen.getByLabelText('Excerpt');
    await user.clear(excerpt);
    await user.type(excerpt, 'Updated excerpt.');
    expect(await screen.findAllByText('Unsaved changes')).not.toHaveLength(0);
    // No autosave on a published post.
    await new Promise((r) => setTimeout(r, 2300));
    expect(blogPosts.find('mp_seed_launch')?.excerpt).not.toBe('Updated excerpt.');
    await user.click(update);
    expect(await screen.findByText('Post updated on the marketing site')).toBeInTheDocument();
    expect(blogPosts.find('mp_seed_launch')?.excerpt).toBe('Updated excerpt.');
    expect(audited('Updated blog post “Launch checklist: 12 things before you open enrolment”')).toBe(true);
  }, 15_000);

  it('accepts only the languages the marketing site serves', async () => {
    signInAs('Owner');
    const summary = await api.get<{ data: { locales: string[] } }>('/website/blog/summary');
    expect(summary.data.locales).toEqual(['en']);
    await expect(api.post('/website/blog/posts', { title: 'Auf Deutsch', locale: 'de' })).rejects.toMatchObject({
      status: 422,
      fieldErrors: { locale: ["Choose one of the site's languages."] },
    });
    await expect(api.patch('/website/blog/posts/mp_seed_launch', { locale: 'fr' })).rejects.toMatchObject({ status: 422 });
    // With one language the editor has no language select.
    renderApp('/website/blog/posts/mp_seed_launch');
    await screen.findByDisplayValue('Launch checklist: 12 things before you open enrolment');
    expect(screen.queryByLabelText('Language')).not.toBeInTheDocument();
  });

  it('never creates a post twice when Ctrl+S lands during the first autosave', async () => {
    signInAs('Owner');
    let creates = 0;
    // Slow creates down (then fall through to the mock) so the first autosave is still in flight.
    server.use(
      http.post(route('/website/blog/posts'), async () => {
        creates += 1;
        await delay(700);
      }),
    );
    const { user } = renderApp('/website/blog/posts/new');
    await user.type(await screen.findByLabelText('Post title'), 'Race condition');
    expect(await screen.findByText('Saving…', {}, { timeout: 5000 })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Excerpt'), 'Typed meanwhile');
    await user.keyboard('{Control>}s{/Control}');
    expect(await screen.findByText('Draft saved', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(creates).toBe(1);
    const rows = blogPosts.where((p) => p.title === 'Race condition');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.excerpt).toBe('Typed meanwhile');
  }, 15_000);

  it('opens the panel holding a field error and lists the errors at the top', async () => {
    signInAs('Owner');
    server.use(
      http.patch(route('/website/blog/posts/:id'), () =>
        HttpResponse.json(
          { message: 'Use a full https:// address.', errors: { canonical_url: ['Use a full https:// address.'] } },
          { status: 422 },
        ),
      ),
    );
    const { user } = renderApp('/website/blog/posts/mp_seed_launch');
    const excerpt = await screen.findByLabelText('Excerpt');
    const seo = screen.getByRole('button', { name: 'SEO & social panel' });
    expect(seo).toHaveAttribute('aria-expanded', 'false');
    await user.type(excerpt, '!');
    await user.keyboard('{Control>}s{/Control}');
    await waitFor(() => expect(seo).toHaveAttribute('aria-expanded', 'true'));
    expect(screen.getByLabelText('Canonical URL')).toHaveAttribute('aria-invalid', 'true');
    const summary = screen.getAllByRole('alert').find((el) => el.textContent.includes('Fix the highlighted fields to save'));
    expect(summary).toHaveTextContent('Use a full https:// address.');
  });

  it('adds what was typed on Enter unless a suggestion was chosen with the arrow keys', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/blog/posts/mp_seed_launch');
    const combo = await screen.findByRole('combobox', { name: 'Tags' });
    // "Co" suggests Cohorts, but Enter without the arrows adds "Co" itself.
    await user.type(combo, 'Co');
    expect(screen.getByRole('option', { name: 'Cohorts' })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove tag Co' })).toBeInTheDocument();
    // An existing tag typed in another case keeps its own spelling.
    await user.type(combo, 'video{Enter}');
    expect(screen.getByRole('button', { name: 'Remove tag Video' })).toBeInTheDocument();
    // A suggestion chosen with the arrow keys wins.
    await user.type(combo, 'Co');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(screen.getByRole('button', { name: 'Remove tag Cohorts' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove tag Co ' })).not.toBeInTheDocument();
  });

  it('answers 409 to an autosave of a published post', async () => {
    signInAs('Owner');
    await expect(api.patch('/website/blog/posts/mp_seed_pricing', { excerpt: 'x', autosave: true })).rejects.toMatchObject({
      status: 409,
      message: 'Published posts change only when you update them.',
    });
  });

  it('uploads a cover', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/blog/posts/mp_seed_launch');
    const file = await screen.findByLabelText('Cover image file');
    await user.upload(file, png());
    expect(await screen.findByText('Cover uploaded')).toBeInTheDocument();
    expect(blogPosts.find('mp_seed_launch')?.coverUrl).toMatch(/^data:image\/png;base64,/);
    expect(await screen.findByRole('img', { name: /Cover of Launch checklist/ })).toBeInTheDocument();
    expect(audited('Uploaded the cover of blog post “Launch checklist: 12 things before you open enrolment”')).toBe(true);
  });

  it('creates a tag from the combobox and saves it with Ctrl+S', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/blog/posts/mp_seed_launch');
    const combo = await screen.findByRole('combobox', { name: 'Tags' });
    await user.type(combo, 'Launch week');
    expect(screen.getByRole('option', { name: 'Create “Launch week”' })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove tag Launch week' })).toBeInTheDocument();
    await user.keyboard('{Control>}s{/Control}');
    expect(await screen.findByText('Draft saved')).toBeInTheDocument();
    expect(blogPosts.find('mp_seed_launch')?.tags).toEqual(['Marketing', 'Launch week']);
    expect(blogTags.where((t) => t.name === 'Launch week')[0]?.slug).toBe('launch-week');
  });

  it('restores a revision of a published post', async () => {
    signInAs('Owner');
    await api.patch('/website/blog/posts/mp_seed_pricing', { title: 'Pricing, edited' });
    const { user } = renderApp('/website/blog/posts/mp_seed_pricing');
    await screen.findByDisplayValue('Pricing, edited');
    await user.click(screen.getByRole('button', { name: 'Revisions panel' }));
    const list = await screen.findByRole('list', { name: 'Revisions' });
    await user.click(within(list).getAllByRole('button', { name: /^View the revision/ })[0]!);
    const dialog = await screen.findByRole('dialog', { name: /^Revision from / });
    expect(await within(dialog).findByText('How to price your first online course')).toBeInTheDocument();
    expect(within(dialog).getByText('This post is published: restoring puts this version live.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Restore and publish' }));
    expect(await screen.findByText('Revision restored')).toBeInTheDocument();
    expect(blogPosts.find('mp_seed_pricing')?.title).toBe('How to price your first online course');
    expect(await screen.findByDisplayValue('How to price your first online course')).toBeInTheDocument();
  });

  it('uploads inline images to the blog image store', async () => {
    signInAs('Owner');
    const body = new FormData();
    body.append('file', png());
    const r = await api.post<{ data: { url: string } }>('/website/blog/images', body);
    expect(r.data.url).toMatch(/^https:\/\/.+\/marketing\/inline\/.+\.png$/);
  });
});

describe('website blog: authors and subscribers', () => {
  it('refuses to delete an author who still has posts', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/blog?section=authors');
    const list = await screen.findByRole('list', { name: 'Author profiles' });
    const sam = within(list).getByRole('listitem', { name: 'Sam Ortega' });
    await user.click(within(sam).getByRole('button', { name: 'Delete' }));
    await user.click(within(sam).getByRole('button', { name: 'Delete?' }));
    expect(await within(sam).findByRole('alert')).toHaveTextContent('Reassign this author’s posts first.');

    const jordan = within(list).getByRole('listitem', { name: 'Jordan Reyes' });
    await user.click(within(jordan).getByRole('button', { name: 'Delete' }));
    await user.click(within(jordan).getByRole('button', { name: 'Delete?' }));
    expect(await screen.findByText('Author Jordan Reyes deleted')).toBeInTheDocument();
  });

  it('adds an author with a link', async () => {
    signInAs('Owner');
    const { user } = renderApp('/website/blog?section=authors');
    await user.click(await screen.findByRole('button', { name: 'Add author' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add an author' });
    await user.type(within(dialog).getByLabelText('Name'), 'Mia Chen');
    await user.click(within(dialog).getByRole('button', { name: 'Add link' }));
    await user.type(within(dialog).getByLabelText('Link 1 label'), 'Site');
    await user.type(within(dialog).getByLabelText('Link 1 address'), 'http://insecure.example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Add author' }));
    expect(await within(dialog).findByText('Give each link a label and a full https:// address.')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Link 1 address'));
    await user.type(within(dialog).getByLabelText('Link 1 address'), 'https://mia.example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Add author' }));
    expect(await screen.findByText('Author Mia Chen added')).toBeInTheDocument();
    expect(await screen.findByRole('listitem', { name: 'Mia Chen' })).toHaveTextContent('/blog/author/mia-chen');
  });

  it('exports the subscribers and erases one', async () => {
    signInAs('Owner');
    const download = vi.spyOn(api, 'download').mockResolvedValue('blog-subscribers-2026-11-24.csv');
    const { user, router } = renderApp('/website/blog?section=subscribers');
    const table = await screen.findByRole('table', { name: 'Newsletter subscribers' });
    await user.click(screen.getByRole('radio', { name: 'Unsubscribed' }));
    await waitFor(() => expect(router.state.location.search).toContain('subStatus=unsubscribed'));
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(download).toHaveBeenCalledWith('/website/blog/subscribers/export', undefined, 'blog-subscribers.csv');
    expect(await screen.findByText('Downloaded blog-subscribers-2026-11-24.csv')).toBeInTheDocument();

    await user.click(within(table).getByRole('button', { name: 'Erase' }));
    await user.click(within(table).getByRole('button', { name: 'Erase for good?' }));
    expect(await screen.findByText('Subscriber erased')).toBeInTheDocument();
    expect(blogSubscribers.find('ms_seed_6')).toBeUndefined();
    expect(audit.all().some((a) => a.action.includes('old.friend@example.com'))).toBe(false);
    download.mockRestore();
  });

  it('exports only active subscribers as CSV', async () => {
    signInAs('Owner');
    const res = await fetch(`http://localhost${env.apiPrefix}/website/blog/subscribers/export`);
    expect(res.headers.get('content-type')).toContain('text/csv');
    const text = await res.text();
    const lines = text.trim().split('\n');
    expect(lines[0]).toBe('email,locale,confirmed_at,source_post');
    expect(lines).toHaveLength(1 + blogSubscribers.where((x) => x.status === 'active').length);
    expect(text).toContain('maria.k@example.com,en,');
    expect(text).not.toContain('new.reader@example.net');
  });
});

describe('website blog: permissions', () => {
  it('is read-only with website.view', async () => {
    signInAs('Read-only');
    const { unmount } = renderApp('/website/blog');
    const table = await postsTable();
    expect(screen.queryByRole('link', { name: 'New post' })).not.toBeInTheDocument();
    expect(within(table).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: /^Duplicate/ })).not.toBeInTheDocument();
    unmount();

    renderApp('/website/blog/posts/mp_seed_launch');
    expect(await screen.findByText(/Editing needs the Manage website content permission/)).toBeInTheDocument();
    expect(screen.getByLabelText('Post title')).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Publish now' })).not.toBeInTheDocument();
    await expect(api.post('/website/blog/posts', { title: 'Nope' })).rejects.toMatchObject({ status: 403 });
  });
});
