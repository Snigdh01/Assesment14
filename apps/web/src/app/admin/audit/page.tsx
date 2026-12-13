'use client';

import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { AuditEntry } from '@/lib/types';
import { ErrorNote } from '@/components/states';

export default function AdminAuditPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const audit = useQuery({
    queryKey: ['admin', 'audit'],
    queryFn: () => api.get<AuditEntry[]>('/admin/audit?limit=100'),
    enabled: isAdmin
  });

  if (!isAdmin) {
    return (
      <div className="card p-6 text-sm text-zinc-400">
        The append-only audit log is restricted to the <strong className="text-zinc-200">admin</strong> role. Editors and media operators can still publish titles and manage jobs.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-white">Audit log</h2>
        <p className="mt-1 text-xs text-zinc-500">Append-only record of administrative actions. Actor emails are synthetic demo accounts.</p>
      </div>
      <section className="card overflow-hidden">
        {audit.isLoading ? (
          <div className="space-y-2 p-5">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-9" />)}</div>
        ) : audit.error ? (
          <div className="p-5"><ErrorNote message={errorMessage(audit.error)} onRetry={() => void audit.refetch()} /></div>
        ) : audit.data?.data.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-500">
                <tr className="border-b border-white/5">
                  <th className="px-5 py-3 font-medium">When</th>
                  <th className="px-3 py-3 font-medium">Actor</th>
                  <th className="px-3 py-3 font-medium">Action</th>
                  <th className="px-3 py-3 font-medium">Entity</th>
                  <th className="px-5 py-3 font-medium">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {audit.data.data.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap px-5 py-3 text-zinc-500">{new Date(entry.created_at).toLocaleString()}</td>
                    <td className="px-3 py-3 text-zinc-300">{entry.actor_email ?? 'system'}</td>
                    <td className="px-3 py-3"><span className="chip">{entry.action}</span></td>
                    <td className="px-3 py-3 font-mono text-[10px] text-zinc-500">{entry.entity_type}:{entry.entity_id}</td>
                    <td className="max-w-[320px] truncate px-5 py-3 font-mono text-[10px] text-zinc-600" title={JSON.stringify(entry.metadata)}>{JSON.stringify(entry.metadata)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-8 text-center text-xs text-zinc-500">No audit entries yet.</p>
        )}
      </section>
    </div>
  );
}
