'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { RequireAuth } from '@/components/states';

const tabs = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/titles', label: 'Catalogue' },
  { href: '/admin/jobs', label: 'Media jobs' },
  { href: '/admin/audit', label: 'Audit log' }
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, ready, hasRole } = useAuth();
  const pathname = usePathname();

  if (!ready) return <div className="container-page mt-10"><div className="skeleton h-48" /></div>;
  if (!user) return <RequireAuth title="Sign in to open the studio" />;
  if (!hasRole('admin', 'content_editor', 'media_ops')) {
    return (
      <div className="container-page mt-10">
        <div role="alert" className="card p-6">
          <h1 className="text-lg font-semibold text-white">Studio access required</h1>
          <p className="mt-2 text-sm text-zinc-400">
            Your role ({user.role.replace('_', ' ')}) does not include content or media administration. The API enforces this with RBAC; this page is only a convenience gate.
          </p>
          <Link href="/" className="btn-secondary mt-4">Back to browsing</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container-page mt-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-ember-500">Studio</p>
          <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Content &amp; operations</h1>
        </div>
        <span className="chip">{user.role.replace('_', ' ')}</span>
      </header>
      <nav aria-label="Studio" className="mt-6 flex flex-wrap gap-1 border-b border-white/10 pb-2">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={pathname === tab.href ? 'page' : undefined}
            className={`rounded-full px-3 py-1.5 text-sm ${pathname === tab.href ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-white'}`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <div className="mt-6">{children}</div>
    </div>
  );
}
