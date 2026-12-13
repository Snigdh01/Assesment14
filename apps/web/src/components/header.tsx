'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useAuth } from '@/lib/auth';
import { initials } from '@/lib/format';

const links = [
  { href: '/', label: 'Home' },
  { href: '/browse', label: 'Browse' },
  { href: '/playlists', label: 'My list' }
];

export function Header() {
  const { user, ready, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    router.push(q.length >= 2 ? `/browse?q=${encodeURIComponent(q)}` : '/browse');
  }

  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-ink-950/85 backdrop-blur">
      <div className="container-page flex h-16 items-center gap-4">
        <Link href="/" className="flex items-center gap-2" aria-label="StreamSphere home">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-ember-500 text-sm font-black text-ink-950">S</span>
          <span className="hidden text-lg font-bold tracking-tight sm:block">StreamSphere</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={pathname === link.href ? 'page' : undefined}
              className={`rounded-full px-3 py-1.5 text-sm transition ${
                pathname === link.href ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {link.label}
            </Link>
          ))}
          {user && ['admin', 'content_editor', 'media_ops'].includes(user.role) && (
            <Link
              href="/admin"
              className={`rounded-full px-3 py-1.5 text-sm transition ${
                pathname.startsWith('/admin') ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Studio
            </Link>
          )}
        </nav>

        <form onSubmit={onSearch} role="search" className="ml-auto hidden w-64 sm:block">
          <label htmlFor="global-search" className="sr-only">
            Search titles
          </label>
          <input
            id="global-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search films, series…"
            className="field h-10 rounded-full bg-white/5 py-1.5"
          />
        </form>

        <div className="relative ml-auto flex items-center gap-2 sm:ml-0">
          {!ready ? (
            <span className="skeleton h-9 w-24" />
          ) : user ? (
            <>
              <Link href="/account" className="btn-secondary h-9 px-3 text-xs">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-ember-500/20 text-[10px] font-bold text-ember-400">
                  {initials(user.displayName)}
                </span>
                <span className="hidden sm:block">{user.displayName.split(' ')[0]}</span>
              </Link>
              <button type="button" className="btn-ghost h-9 px-3 text-xs" onClick={() => void logout()}>
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="btn-ghost h-9 px-3 text-xs">
                Sign in
              </Link>
              <Link href="/register" className="btn-primary h-9 px-4 text-xs">
                Start watching
              </Link>
            </>
          )}
          <button
            type="button"
            className="btn-ghost h-9 w-9 p-0 md:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label="Toggle navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            ☰
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-white/5 px-4 pb-4 pt-2 md:hidden">
          <div className="flex flex-col gap-1">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className="rounded-lg px-3 py-2 text-sm text-zinc-300 hover:bg-white/5" onClick={() => setMenuOpen(false)}>
                {link.label}
              </Link>
            ))}
            {user && ['admin', 'content_editor', 'media_ops'].includes(user.role) && (
              <Link href="/admin" className="rounded-lg px-3 py-2 text-sm text-zinc-300 hover:bg-white/5" onClick={() => setMenuOpen(false)}>
                Studio
              </Link>
            )}
            <Link href="/account" className="rounded-lg px-3 py-2 text-sm text-zinc-300 hover:bg-white/5" onClick={() => setMenuOpen(false)}>
              Account
            </Link>
          </div>
          <form onSubmit={onSearch} className="mt-3">
            <label htmlFor="mobile-search" className="sr-only">
              Search titles
            </label>
            <input
              id="mobile-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search titles"
              className="field"
            />
          </form>
        </nav>
      )}
    </header>
  );
}
