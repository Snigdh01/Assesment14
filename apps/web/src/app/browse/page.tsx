'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import type { Title } from '@/lib/types';
import { PosterCard } from '@/components/poster-card';
import { EmptyState, ErrorNote, LoadingGrid } from '@/components/states';

interface Genre {
  id: string;
  name: string;
  slug: string;
  titleCount: number;
}

function BrowseContent() {
  const params = useSearchParams();
  const router = useRouter();
  const initialQuery = params.get('q') ?? '';
  const [query, setQuery] = useState(initialQuery);
  const [genre, setGenre] = useState(params.get('genre') ?? '');
  const [kind, setKind] = useState(params.get('kind') ?? '');
  const [sort, setSort] = useState(params.get('sort') ?? 'newest');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setQuery(initialQuery);
    setPage(1);
  }, [initialQuery]);

  const genres = useQuery({ queryKey: ['genres'], queryFn: () => api.get<Genre[]>('/catalog/genres') });
  const catalog = useQuery({
    queryKey: ['catalog', { query, genre, kind, sort, page }],
    queryFn: () => {
      const search = new URLSearchParams();
      if (query.trim()) search.set('q', query.trim());
      if (genre) search.set('genre', genre);
      if (kind) search.set('kind', kind);
      if (sort) search.set('sort', sort);
      search.set('page', String(page));
      search.set('limit', '12');
      return api.get<Title[]>(`/catalog/titles?${search.toString()}`);
    }
  });

  function applyFilters(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    const search = new URLSearchParams();
    if (query.trim()) search.set('q', query.trim());
    if (genre) search.set('genre', genre);
    if (kind) search.set('kind', kind);
    if (sort) search.set('sort', sort);
    router.replace(`/browse?${search.toString()}`);
  }

  const meta = catalog.data?.meta as { total?: number; pages?: number; page?: number } | undefined;

  return (
    <div className="container-page mt-10">
      <header className="max-w-2xl">
        <p className="text-xs uppercase tracking-[0.25em] text-ember-500">Catalogue</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
          {initialQuery ? `Results for “${initialQuery}”` : 'Find something worth staying up for'}
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Filter by genre, format and popularity. All titles below are published; drafts stay in the studio.
        </p>
      </header>

      <form onSubmit={applyFilters} className="card mt-7 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Catalogue filters">
        <div className="lg:col-span-2">
          <label className="label" htmlFor="q">Search</label>
          <input id="q" className="field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title, studio or keyword" />
        </div>
        <div>
          <label className="label" htmlFor="genre">Genre</label>
          <select id="genre" className="field" value={genre} onChange={(event) => setGenre(event.target.value)}>
            <option value="">All genres</option>
            {genres.data?.data.map((item) => (
              <option key={item.slug} value={item.slug}>{item.name} ({item.titleCount})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="kind">Format</label>
          <select id="kind" className="field" value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="">All formats</option>
            <option value="movie">Films</option>
            <option value="series">Series</option>
            <option value="documentary">Documentaries</option>
            <option value="animation">Animation</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="sort">Sort</label>
          <div className="flex gap-2">
            <select id="sort" className="field" value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="newest">Newest</option>
              <option value="views">Most watched</option>
              <option value="name">A–Z</option>
            </select>
            <button type="submit" className="btn-primary shrink-0 px-4">Apply</button>
          </div>
        </div>
      </form>

      <div className="mt-6 flex items-center justify-between text-xs text-zinc-500" aria-live="polite">
        <span>{catalog.isFetching ? 'Refreshing…' : `${meta?.total ?? 0} titles`}</span>
        {meta?.pages && meta.pages > 1 && <span>Page {meta.page} of {meta.pages}</span>}
      </div>

      <section className="mt-5" aria-label="Catalogue results">
        {catalog.isLoading ? (
          <LoadingGrid />
        ) : catalog.error ? (
          <ErrorNote message={errorMessage(catalog.error)} onRetry={() => void catalog.refetch()} />
        ) : catalog.data?.data.length ? (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
            {catalog.data.data.map((title) => (
              <li key={title.id}>
                <PosterCard title={title} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title="No titles matched"
            body="Try removing a filter, checking the spelling, or browsing the full catalogue."
            action={<button type="button" className="btn-secondary" onClick={() => { setQuery(''); setGenre(''); setKind(''); setSort('newest'); setPage(1); router.replace('/browse'); }}>Clear filters</button>}
          />
        )}
      </section>

      {meta?.pages && meta.pages > 1 && (
        <nav aria-label="Pagination" className="mt-10 flex items-center justify-center gap-2">
          <button type="button" className="btn-secondary h-9 px-4 text-xs" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            Previous
          </button>
          <span className="px-2 text-xs text-zinc-400">Page {page} of {meta.pages}</span>
          <button type="button" className="btn-secondary h-9 px-4 text-xs" disabled={page >= meta.pages} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </nav>
      )}
    </div>
  );
}

export default function BrowsePage() {
  return (
    <Suspense fallback={<div className="container-page mt-10"><LoadingGrid /></div>}>
      <BrowseContent />
    </Suspense>
  );
}
