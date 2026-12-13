'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Playlist } from '@/lib/types';
import { EmptyState, ErrorNote, RequireAuth } from '@/components/states';

export default function PlaylistsPage() {
  const { user, ready } = useAuth();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const playlists = useQuery({
    queryKey: ['playlists'],
    queryFn: () => api.get<Playlist[]>('/playlists'),
    enabled: Boolean(user)
  });

  if (!ready) return <div className="container-page mt-10"><div className="skeleton h-64" /></div>;
  if (!user) return <RequireAuth title="Sign in to view your playlists" />;

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/playlists', { name: name.trim(), description: description.trim(), isPublic });
      setName('');
      setDescription('');
      setIsPublic(false);
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await api.delete(`/playlists/${id}`);
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  return (
    <div className="container-page mt-10">
      <header>
        <p className="text-xs uppercase tracking-[0.25em] text-ember-500">My list</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Playlists</h1>
        <p className="mt-2 max-w-xl text-sm text-zinc-400">Group titles by mood, franchise or watch party. Public playlists can be shared.</p>
      </header>

      <form onSubmit={create} className="card mt-7 grid gap-4 p-5 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end" aria-label="Create playlist">
        <div>
          <label htmlFor="name" className="label">Name</label>
          <input id="name" required minLength={2} maxLength={80} className="field" value={name} onChange={(event) => setName(event.target.value)} placeholder="Friday night sci-fi" />
        </div>
        <div>
          <label htmlFor="description" className="label">Description (optional)</label>
          <input id="description" maxLength={500} className="field" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Slow-burn space operas" />
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-zinc-400">
            <input type="checkbox" checked={isPublic} onChange={(event) => setIsPublic(event.target.checked)} className="accent-ember-500" />
            Public
          </label>
          <button type="submit" className="btn-primary h-10" disabled={busy}>{busy ? 'Creating…' : 'Create'}</button>
        </div>
      </form>
      {error && <p role="alert" className="mt-3 text-xs text-red-300">{error}</p>}

      <section className="mt-8" aria-label="Your playlists">
        {playlists.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-28" />)}</div>
        ) : playlists.error ? (
          <ErrorNote message={errorMessage(playlists.error)} onRetry={() => void playlists.refetch()} />
        ) : playlists.data?.data.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {playlists.data.data.map((playlist) => (
              <li key={playlist.id} className="card flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold text-white">{playlist.name}</h2>
                  <span className="chip">{playlist.isPublic ? 'Public' : 'Private'}</span>
                </div>
                <p className="mt-1 flex-1 text-xs text-zinc-400">{playlist.description || 'No description'}</p>
                <div className="mt-4 flex items-center justify-between text-[11px] text-zinc-500">
                  <span>{playlist.itemCount ?? playlist.items?.length ?? 0} titles</span>
                  <button type="button" className="text-red-300 hover:underline" onClick={() => void remove(playlist.id)}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No playlists yet" body="Create your first playlist above, then add titles from any title page." action={<Link href="/browse" className="btn-secondary">Browse catalogue</Link>} />
        )}
      </section>
    </div>
  );
}
