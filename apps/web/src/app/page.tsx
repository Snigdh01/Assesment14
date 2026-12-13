'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDuration } from '@/lib/format';
import type { HomeData } from '@/lib/types';
import { Rail } from '@/components/rail';
import { ErrorNote, LoadingGrid } from '@/components/states';

export default function HomePage() {
  const { user, ready } = useAuth();
  const home = useQuery({ queryKey: ['home'], queryFn: () => api.get<HomeData>('/catalog/home') });
  const recommendations = useQuery({
    queryKey: ['recommendations', user?.id],
    queryFn: () => api.get<Array<{ id: string; slug: string; name: string; posterUrl: string | null; reason: string; genres: string[] }>>('/catalog/recommendations?limit=6'),
    enabled: Boolean(user)
  });

  if (home.isLoading) {
    return (
      <div className="container-page mt-10">
        <div className="skeleton h-[320px] w-full rounded-3xl" />
        <div className="mt-10"><LoadingGrid /></div>
      </div>
    );
  }
  if (home.error) {
    return (
      <div className="container-page mt-10">
        <ErrorNote message={errorMessage(home.error)} onRetry={() => void home.refetch()} />
      </div>
    );
  }

  const featured = home.data?.data.featured;
  return (
    <div className="pb-6">
      {featured && (
        <section aria-labelledby="featured-title" className="relative overflow-hidden border-b border-white/5">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(245,158,11,0.18),transparent_55%),linear-gradient(180deg,#12141d_0%,#07080d_90%)]"
          />
          <div className="container-page relative grid gap-8 py-14 lg:grid-cols-[1.2fr_0.8fr] lg:py-20">
            <div className="max-w-2xl">
              <p className="mb-3 flex flex-wrap items-center gap-2">
                <span className="chip border-ember-500/40 bg-ember-500/10 text-ember-400">Featured</span>
                {featured.genres.slice(0, 3).map((genre) => (
                  <span key={genre} className="chip">{genre}</span>
                ))}
                <span className="chip">{featured.maturityRating}</span>
              </p>
              <h1 id="featured-title" className="text-4xl font-black tracking-tight text-white sm:text-5xl lg:text-6xl">
                {featured.name}
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">{featured.synopsis}</p>
              <p className="mt-3 text-xs text-zinc-500">
                {featured.releaseYear} · {featured.kind === 'series' ? 'Series' : 'Film'} · {formatDuration(featured.runtimeSeconds)} ·{' '}
                {featured.accessTier === 'free' ? 'Free to watch' : 'Included with a subscription'}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href={`/titles/${featured.slug}`} className="btn-primary">
                  ▶ Watch now
                </Link>
                <Link href="/browse" className="btn-secondary">
                  Browse catalogue
                </Link>
              </div>
              {ready && !user && (
                <p className="mt-5 text-xs text-zinc-400">
                  <Link href="/register" className="text-ember-400 underline-offset-4 hover:underline">Create a free account</Link>{' '}
                  to save playlists and sync progress across devices.
                </p>
              )}
            </div>
            <div className="relative hidden min-h-[260px] overflow-hidden rounded-3xl border border-white/10 shadow-card lg:block" aria-hidden="true">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_20%,#f59e0b55,transparent_45%),linear-gradient(150deg,#1c1f2b,#07080d)]" />
              <div className="absolute inset-0 bg-[linear-gradient(115deg,transparent_40%,rgba(255,255,255,0.06)_40%,rgba(255,255,255,0.06)_41%,transparent_41%)]" />
              <div className="absolute bottom-6 left-6 right-6">
                <p className="text-xs uppercase tracking-[0.3em] text-ember-400">Now streaming</p>
                <p className="mt-2 text-2xl font-bold">{featured.studio ?? 'StreamSphere Originals'}</p>
              </div>
            </div>
          </div>
        </section>
      )}

      {user && (
        <section className="container-page mt-10">
          <div className="flex items-end justify-between">
            <h2 className="text-lg font-semibold tracking-tight sm:text-xl">Picked for you</h2>
            <span className="text-xs text-zinc-500">
              {recommendations.data?.meta?.strategy === 'local-popularity' ? 'Popular now' : 'Based on your history'}
            </span>
          </div>
          {recommendations.isLoading ? (
            <div className="mt-4"><LoadingGrid count={6} /></div>
          ) : recommendations.data?.data.length ? (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recommendations.data.data.map((item) => (
                <li key={item.id}>
                  <Link href={`/titles/${item.slug}`} className="card flex items-center justify-between gap-4 p-4 hover:border-white/20">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-white">{item.name}</p>
                      <p className="mt-1 truncate text-xs text-zinc-400">{item.reason}</p>
                    </div>
                    <span className="text-ember-500" aria-hidden="true">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-zinc-500">
              Watch a few titles to unlock personalized recommendations. The Python ranking service falls back safely for new viewers.
            </p>
          )}
        </section>
      )}

      {home.data?.data.rails.map((rail) => <Rail key={rail.id} rail={rail} />)}

      <section className="container-page mt-12">
        <div className="card flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold">Stream on your terms</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Up to 4 concurrent streams, 4K playback and short-lived signed URLs. Cancel anytime.
            </p>
          </div>
          <Link href={user ? '/account' : '/register'} className="btn-primary shrink-0">
            {user ? 'Manage subscription' : 'View plans'}
          </Link>
        </div>
      </section>
    </div>
  );
}
