'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDuration } from '@/lib/format';
import type { Playlist, ProgressEntry, TitleDetail } from '@/lib/types';
import { ErrorNote } from '@/components/states';

export default function TitleDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, authenticated } = useAuth();
  const queryClient = useQueryClient();
  const [playlistId, setPlaylistId] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const detail = useQuery({
    queryKey: ['title', slug],
    queryFn: () => api.get<TitleDetail>(`/catalog/titles/${slug}`)
  });
  const progress = useQuery({
    queryKey: ['progress', detail.data?.data.id],
    queryFn: () => api.get<{ last: string | null; items: ProgressEntry[] }>(`/playback/progress/${detail.data?.data.id}`),
    enabled: Boolean(user && detail.data?.data.id)
  });
  const playlists = useQuery({
    queryKey: ['playlists'],
    queryFn: () => api.get<Playlist[]>('/playlists'),
    enabled: authenticated
  });

  const title = detail.data?.data;
  const resume = progress.data?.data.items[0];

  async function addToPlaylist() {
    if (!playlistId || !title) return;
    setBusy(true);
    setNotice(null);
    try {
      await api.post(`/playlists/${playlistId}/items`, { titleId: title.id });
      setNotice({ kind: 'ok', text: 'Added to your playlist.' });
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  if (detail.isLoading) {
    return (
      <div className="container-page mt-10" aria-busy="true">
        <div className="skeleton h-[300px] w-full rounded-3xl" />
        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          <div className="skeleton h-24 lg:col-span-2" />
          <div className="skeleton h-24" />
        </div>
      </div>
    );
  }
  if (detail.error || !title) {
    return (
      <div className="container-page mt-10">
        <ErrorNote message={detail.error ? errorMessage(detail.error) : 'Title not found'} onRetry={() => void detail.refetch()} />
      </div>
    );
  }

  return (
    <article>
      <header className="relative overflow-hidden border-b border-white/5">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(245,158,11,0.15),transparent_55%),linear-gradient(180deg,#12141d,#07080d)]" />
        <div className="container-page relative grid gap-8 py-12 lg:grid-cols-[220px_1fr]">
          <div className="relative aspect-[2/3] w-[180px] overflow-hidden rounded-2xl border border-white/10 bg-[linear-gradient(150deg,#2b2136,#0b0d14)] shadow-card lg:w-full">
            <div className="absolute inset-0 flex flex-col justify-between p-4">
              <span className="chip self-start">{title.maturityRating}</span>
              <div>
                <p className="text-lg font-black leading-tight">{title.name}</p>
                <p className="mt-1 text-xs text-zinc-400">{title.releaseYear}</p>
              </div>
            </div>
          </div>
          <div className="max-w-3xl">
            <div className="flex flex-wrap gap-2">
              {title.genres.map((genre) => <span key={genre} className="chip">{genre}</span>)}
              <span className="chip">{title.kind === 'series' ? 'Series' : 'Film'}</span>
              <span className={`chip ${title.accessTier === 'free' ? 'border-emerald-400/30 text-emerald-300' : 'border-ember-500/40 text-ember-400'}`}>
                {title.accessTier === 'free' ? 'Free' : 'Premium'}
              </span>
            </div>
            <h1 className="mt-4 text-4xl font-black tracking-tight sm:text-5xl">{title.name}</h1>
            <p className="mt-4 text-sm leading-relaxed text-zinc-300 sm:text-base">{title.synopsis}</p>
            <p className="mt-3 text-xs text-zinc-500">
              {formatDuration(title.runtimeSeconds)} · {title.language.toUpperCase()} · {title.studio ?? 'StreamSphere'} · Up to {title.maxQuality}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              {title.playable ? (
                <Link href={`/watch/${title.slug}`} className="btn-primary">▶ {resume ? 'Resume' : 'Play'}</Link>
              ) : (
                <Link href={user ? '/account' : '/login'} className="btn-primary">
                  {user ? 'Subscribe to watch' : 'Sign in to watch'}
                </Link>
              )}
              <Link href="/browse" className="btn-secondary">Back to catalogue</Link>
            </div>

            {!title.playable && (
              <p className="mt-4 rounded-xl border border-ember-500/25 bg-ember-500/10 px-4 py-3 text-xs text-ember-200">
                Playback authorization is enforced by the API. This account does not currently hold an active entitlement for premium titles.
              </p>
            )}

            {resume && (
              <p className="mt-4 text-xs text-zinc-400">
                You stopped at {formatDuration(resume.positionSeconds)} of {formatDuration(resume.durationSeconds)}
                {resume.completed ? ' · Completed' : ''}
              </p>
            )}

            {authenticated && (
              <div className="mt-7 flex flex-wrap items-end gap-3 border-t border-white/5 pt-5">
                <div>
                  <label htmlFor="playlist" className="label">Add to playlist</label>
                  <select id="playlist" className="field h-10 w-56" value={playlistId} onChange={(event) => setPlaylistId(event.target.value)}>
                    <option value="">Choose a playlist…</option>
                    {playlists.data?.data.map((playlist) => (
                      <option key={playlist.id} value={playlist.id}>{playlist.name}</option>
                    ))}
                  </select>
                </div>
                <button type="button" className="btn-secondary h-10" disabled={!playlistId || busy} onClick={() => void addToPlaylist()}>
                  Add
                </button>
                {playlists.data?.data.length === 0 && (
                  <Link href="/playlists" className="text-xs text-ember-400 hover:underline">Create your first playlist</Link>
                )}
                {notice && (
                  <p role="status" className={`text-xs ${notice.kind === 'ok' ? 'text-emerald-300' : 'text-red-300'}`}>{notice.text}</p>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {title.episodes.length > 0 && (
        <section className="container-page mt-10" aria-labelledby="episodes-heading">
          <h2 id="episodes-heading" className="text-xl font-semibold">Episodes</h2>
          <ul className="mt-4 divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10">
            {title.episodes.map((episode) => (
              <li key={episode.id} className="flex flex-col gap-1 bg-ink-900/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-white">
                    <span className="mr-2 text-zinc-500">S{episode.season} · E{episode.episodeNumber}</span>
                    {episode.name}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">{episode.synopsis}</p>
                </div>
                <span className="text-xs text-zinc-400">{formatDuration(episode.durationSeconds)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="container-page mt-10" aria-labelledby="availability-heading">
        <h2 id="availability-heading" className="text-xl font-semibold">Playback availability</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {title.renditions.map((rendition) => (
            <div key={rendition.id} className="card p-4">
              <p className="text-sm font-semibold text-white">{rendition.resolution}</p>
              <p className="mt-1 text-xs text-zinc-400">{Math.round(rendition.bitrateKbps / 1000)} Mbps · {rendition.codec.toUpperCase()}</p>
              <p className="mt-2 text-[11px] text-zinc-500">Short-lived signed HLS</p>
            </div>
          ))}
        </div>
      </section>
    </article>
  );
}
