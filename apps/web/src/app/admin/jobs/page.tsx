'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import type { Job } from '@/lib/types';
import { ErrorNote } from '@/components/states';

export default function AdminJobsPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const jobs = useQuery({
    queryKey: ['admin', 'jobs', filter],
    queryFn: () => api.get<Job[]>(`/admin/jobs?limit=50${filter ? `&status=${filter}` : ''}`),
    refetchInterval: 15_000
  });

  async function runQueue() {
    setBusy(true);
    setNotice(null);
    try {
      const result = await api.post<{ processed: number }>('/admin/jobs/run', { limit: 10 });
      setNotice({ kind: 'ok', text: `Processed ${result.data.processed} due job(s). Python service is used when available; deterministic fallback otherwise.` });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'jobs'] });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  async function retry(id: string) {
    setNotice(null);
    try {
      await api.post(`/admin/jobs/${id}/retry`);
      setNotice({ kind: 'ok', text: 'Job re-queued with backoff; idempotency key prevents duplicate renditions.' });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'jobs'] });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Media processing queue</h2>
          <p className="mt-1 text-xs text-zinc-500">Transcode, thumbnail and metadata jobs with exponential backoff and a dead-letter state.</p>
        </div>
        <div className="flex items-end gap-2">
          <div>
            <label htmlFor="status-filter" className="label">Status</label>
            <select id="status-filter" className="field h-10 w-36" value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="">All</option>
              {['queued', 'running', 'succeeded', 'failed', 'dead'].map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </div>
          <button type="button" className="btn-primary h-10" disabled={busy} onClick={() => void runQueue()}>{busy ? 'Running…' : 'Run due jobs'}</button>
        </div>
      </div>

      {notice && (
        <p role="status" className={`rounded-xl border px-4 py-3 text-xs ${notice.kind === 'ok' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-red-500/30 bg-red-500/10 text-red-200'}`}>{notice.text}</p>
      )}

      <section className="card overflow-hidden">
        {jobs.isLoading ? (
          <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-10" />)}</div>
        ) : jobs.error ? (
          <div className="p-5"><ErrorNote message={errorMessage(jobs.error)} onRetry={() => void jobs.refetch()} /></div>
        ) : jobs.data?.data.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-500">
                <tr className="border-b border-white/5">
                  <th className="px-5 py-3 font-medium">Job</th>
                  <th className="px-3 py-3 font-medium">Asset</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Attempts</th>
                  <th className="px-3 py-3 font-medium">Last error</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {jobs.data.data.map((job) => (
                  <tr key={job.id}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-zinc-200">{job.type}</p>
                      <p className="font-mono text-[10px] text-zinc-600">{job.id}</p>
                    </td>
                    <td className="px-3 py-3 font-mono text-[10px] text-zinc-400">{job.assetId}</td>
                    <td className="px-3 py-3">
                      <span className={`chip ${job.status === 'succeeded' ? 'border-emerald-400/30 text-emerald-300' : job.status === 'dead' ? 'border-red-400/30 text-red-300' : job.status === 'failed' ? 'border-amber-400/30 text-amber-300' : ''}`}>{job.status}</span>
                    </td>
                    <td className="px-3 py-3 tabular-nums text-zinc-400">{job.attempts}/{job.maxAttempts}</td>
                    <td className="max-w-[260px] truncate px-3 py-3 text-zinc-500" title={job.lastError ?? ''}>{job.lastError ?? '—'}</td>
                    <td className="px-5 py-3 text-right">
                      {(job.status === 'failed' || job.status === 'dead') && (
                        <button type="button" className="btn-secondary h-7 px-3 text-[11px]" onClick={() => void retry(job.id)}>Retry</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-8 text-center text-xs text-zinc-500">No jobs match this filter. Upload an asset from the API to enqueue transcoding work.</p>
        )}
      </section>
    </div>
  );
}
