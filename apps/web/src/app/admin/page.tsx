'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { AnalyticsOverview } from '@/lib/types';
import { ErrorNote } from '@/components/states';

export default function AdminOverviewPage() {
  const { hasRole } = useAuth();
  const canSeeAnalytics = hasRole('admin', 'content_editor');
  const overview = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => api.get<AnalyticsOverview>('/admin/analytics/overview?days=30'),
    enabled: canSeeAnalytics
  });

  const data = overview.data?.data;

  return (
    <div className="space-y-8">
      {!canSeeAnalytics && (
        <p className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-xs text-zinc-300">
          Media operators can use the Media jobs queue. Analytics is limited to editors and admins.
        </p>
      )}

      {canSeeAnalytics && overview.isLoading && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-24" />)}</div>}
      {canSeeAnalytics && overview.error && <ErrorNote message={errorMessage(overview.error)} onRetry={() => void overview.refetch()} />}

      {data && (
        <>
          <section aria-label="Key metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Playback starts', value: data.totals.playbackStarts, hint: `last ${data.rangeDays} days` },
              { label: 'Active viewers', value: data.totals.activeViewers, hint: 'unique accounts' },
              { label: 'Completion rate', value: `${Math.round(data.totals.completionRate * 100)}%`, hint: `${data.totals.completions} completions` },
              { label: 'Subscriptions', value: data.totals.activeSubscriptions, hint: `${data.totals.expiredSubscriptions} expired` }
            ].map((metric) => (
              <div key={metric.label} className="card p-5">
                <p className="text-xs uppercase tracking-wider text-zinc-500">{metric.label}</p>
                <p className="mt-2 text-3xl font-black tabular-nums">{metric.value}</p>
                <p className="mt-1 text-[11px] text-zinc-500">{metric.hint}</p>
              </div>
            ))}
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <h2 className="text-sm font-semibold text-white">Most watched</h2>
              {data.topTitles.length ? (
                <table className="mt-3 w-full text-left text-xs">
                  <thead className="text-zinc-500"><tr><th className="pb-2">Title</th><th className="pb-2 text-right">Views</th><th className="pb-2 text-right">Complete</th></tr></thead>
                  <tbody className="divide-y divide-white/5">
                    {data.topTitles.map((title) => (
                      <tr key={title.id}>
                        <td className="py-2"><Link href={`/titles/${title.slug}`} className="text-zinc-200 hover:text-ember-400">{title.name}</Link></td>
                        <td className="py-2 text-right tabular-nums text-zinc-400">{title.views}</td>
                        <td className="py-2 text-right tabular-nums text-zinc-400">{title.completions}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="mt-3 text-xs text-zinc-500">No playback events yet. Seed synthetic history from the API to populate this view.</p>}
            </div>

            <div className="card p-5">
              <h2 className="text-sm font-semibold text-white">Plan mix</h2>
              <ul className="mt-3 space-y-2 text-xs">
                {data.planMix.map((row) => (
                  <li key={row.plan} className="flex items-center justify-between gap-3">
                    <span className="text-zinc-300">{row.plan}</span>
                    <span className="tabular-nums text-zinc-400">{row.subscribers}</span>
                  </li>
                ))}
                {!data.planMix.length && <li className="text-zinc-500">No active subscriptions.</li>}
              </ul>
              <h3 className="mt-5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Processing jobs</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {Object.entries(data.processingJobs).map(([status, count]) => (
                  <li key={status} className="chip">{status}: {count}</li>
                ))}
              </ul>
              <div className="mt-5 flex gap-2">
                <Link href="/admin/jobs" className="btn-secondary h-9 px-4 text-xs">Open job queue</Link>
              </div>
            </div>
          </section>

          <section className="card p-5">
            <h2 className="text-sm font-semibold text-white">Daily playback starts</h2>
            {data.dailyStarts.length ? (
              <div className="mt-4 flex h-32 items-end gap-1" role="img" aria-label="Bar chart of daily playback starts">
                {data.dailyStarts.map((day) => {
                  const max = Math.max(...data.dailyStarts.map((d) => d.starts));
                  return (
                    <div key={day.day} className="flex flex-1 flex-col items-center gap-1" title={`${day.day}: ${day.starts}`}>
                      <div className="w-full rounded-t bg-ember-500/70" style={{ height: `${Math.max(4, (day.starts / max) * 100)}%` }} />
                    </div>
                  );
                })}
              </div>
            ) : <p className="mt-3 text-xs text-zinc-500">No events in range.</p>}
          </section>
        </>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        <Link href="/admin/titles" className="card p-5 hover:border-white/20"><h2 className="text-sm font-semibold text-white">Catalogue</h2><p className="mt-1 text-xs text-zinc-400">Create, publish and archive titles.</p></Link>
        <Link href="/admin/jobs" className="card p-5 hover:border-white/20"><h2 className="text-sm font-semibold text-white">Media jobs</h2><p className="mt-1 text-xs text-zinc-400">Inspect retries and dead letters.</p></Link>
        <Link href="/admin/audit" className="card p-5 hover:border-white/20"><h2 className="text-sm font-semibold text-white">Audit log</h2><p className="mt-1 text-xs text-zinc-400">Administrative actions, append-only.</p></Link>
      </section>
    </div>
  );
}
