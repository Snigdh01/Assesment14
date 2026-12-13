'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { AdminTitle } from '@/lib/types';
import { ErrorNote } from '@/components/states';

interface TitleListMeta {
  total: number;
  page: number;
  pages: number;
}

export default function AdminTitlesPage() {
  const { hasRole } = useAuth();
  const canEdit = hasRole('admin', 'content_editor');
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', kind: 'movie', releaseYear: 2026, accessTier: 'premium', synopsis: '', studio: '' });

  const titles = useQuery({
    queryKey: ['admin', 'titles'],
    queryFn: () => api.get<AdminTitle[]>('/admin/titles?limit=50&sort=name')
  });

  async function create(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    try {
      await api.post('/admin/titles', {
        name: form.name.trim(),
        kind: form.kind,
        releaseYear: Number(form.releaseYear),
        accessTier: form.accessTier,
        synopsis: form.synopsis.trim() || undefined,
        studio: form.studio.trim() || undefined
      });
      setForm({ ...form, name: '', synopsis: '', studio: '' });
      setNotice({ kind: 'ok', text: 'Draft created. Add a media asset and publish once renditions are ready.' });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'titles'] });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    }
  }

  async function transition(id: string, action: 'publish' | 'archive') {
    setBusyId(id + action);
    setNotice(null);
    try {
      await api.post(`/admin/titles/${id}/${action}`);
      setNotice({ kind: 'ok', text: action === 'publish' ? 'Title published.' : 'Title archived and removed from the public catalogue.' });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'titles'] });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setBusyId(null);
    }
  }

  const meta = titles.data?.meta as unknown as TitleListMeta | undefined;

  return (
    <div className="space-y-6">
      {notice && (
        <p role="status" className={`rounded-xl border px-4 py-3 text-xs ${notice.kind === 'ok' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-red-500/30 bg-red-500/10 text-red-200'}`}>{notice.text}</p>
      )}

      {canEdit && (
        <form onSubmit={create} className="card grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-6" aria-label="Create title">
          <div className="lg:col-span-2">
            <label className="label" htmlFor="title-name">Name</label>
            <input id="title-name" required className="field" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="title-kind">Format</label>
            <select id="title-kind" className="field" value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}>
              <option value="movie">Film</option>
              <option value="series">Series</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="title-year">Year</label>
            <input id="title-year" type="number" min={1900} max={2100} className="field" value={form.releaseYear} onChange={(event) => setForm({ ...form, releaseYear: Number(event.target.value) })} />
          </div>
          <div>
            <label className="label" htmlFor="title-tier">Tier</label>
            <select id="title-tier" className="field" value={form.accessTier} onChange={(event) => setForm({ ...form, accessTier: event.target.value })}>
              <option value="premium">Premium</option>
              <option value="free">Free</option>
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn-primary h-10 w-full">Create draft</button>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="label" htmlFor="title-synopsis">Synopsis</label>
            <input id="title-synopsis" className="field" value={form.synopsis} onChange={(event) => setForm({ ...form, synopsis: event.target.value })} placeholder="Short editorial synopsis" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="title-studio">Studio</label>
            <input id="title-studio" className="field" value={form.studio} onChange={(event) => setForm({ ...form, studio: event.target.value })} />
          </div>
        </form>
      )}

      <section className="card overflow-hidden">
        <header className="flex items-center justify-between border-b border-white/5 px-5 py-3">
          <h2 className="text-sm font-semibold text-white">Catalogue</h2>
          <span className="text-xs text-zinc-500">{meta?.total ?? titles.data?.data.length ?? 0} titles</span>
        </header>
        {titles.isLoading ? (
          <div className="space-y-2 p-5">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-10" />)}</div>
        ) : titles.error ? (
          <div className="p-5"><ErrorNote message={errorMessage(titles.error)} onRetry={() => void titles.refetch()} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-500">
                <tr className="border-b border-white/5">
                  <th className="px-5 py-3 font-medium">Title</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Tier</th>
                  <th className="px-3 py-3 font-medium">Year</th>
                  <th className="px-3 py-3 font-medium">Views</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {titles.data?.data.map((title) => (
                  <tr key={title.id}>
                    <td className="px-5 py-3">
                      <Link href={`/titles/${title.slug}`} className="font-medium text-zinc-200 hover:text-ember-400">{title.name}</Link>
                      <p className="text-[10px] text-zinc-600">{title.id}</p>
                    </td>
                    <td className="px-3 py-3"><span className={`chip ${title.status === 'published' ? 'border-emerald-400/30 text-emerald-300' : title.status === 'archived' ? 'text-zinc-500' : 'border-amber-400/30 text-amber-300'}`}>{title.status ?? 'draft'}</span></td>
                    <td className="px-3 py-3 text-zinc-400">{title.accessTier}</td>
                    <td className="px-3 py-3 tabular-nums text-zinc-400">{title.releaseYear}</td>
                    <td className="px-3 py-3 tabular-nums text-zinc-400">{title.viewCount}</td>
                    <td className="px-5 py-3 text-right">
                      {canEdit && title.status !== 'published' && (
                        <button type="button" className="btn-secondary h-7 px-3 text-[11px]" disabled={busyId !== null} onClick={() => void transition(title.id, 'publish')}>
                          {busyId === title.id + 'publish' ? 'Publishing…' : 'Publish'}
                        </button>
                      )}
                      {canEdit && title.status === 'published' && (
                        <button type="button" className="btn-danger h-7 px-3 text-[11px]" disabled={busyId !== null} onClick={() => void transition(title.id, 'archive')}>
                          {busyId === title.id + 'archive' ? 'Archiving…' : 'Archive'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
