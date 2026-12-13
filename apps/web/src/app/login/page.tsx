'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DEMO_ACCOUNTS } from '@/lib/demo';

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      router.push(params.get('next') ?? '/');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function useDemo(demoEmail: string) {
    setEmail(demoEmail);
    setPassword(DEMO_ACCOUNTS[0].password);
  }

  return (
    <div className="container-page mt-12 max-w-md">
      <h1 className="text-3xl font-black tracking-tight">Welcome back</h1>
      <p className="mt-2 text-sm text-zinc-400">Sign in to continue watching, manage playlists and your subscription.</p>

      <form onSubmit={submit} className="card mt-7 space-y-4 p-6" aria-label="Sign in form">
        {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{error}</p>}
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" type="email" required autoComplete="email" className="field" value={email} onChange={(event) => setEmail(event.target.value)} />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <input id="password" type="password" required autoComplete="current-password" className="field" value={password} onChange={(event) => setPassword(event.target.value)} />
        </div>
        <button type="submit" className="btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="text-center text-xs text-zinc-500">
          New here? <Link href="/register" className="text-ember-400 hover:underline">Create an account</Link>
        </p>
      </form>

      <div className="card mt-4 p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Demo accounts</p>
        <p className="mt-1 text-[11px] text-zinc-500">Synthetic users seeded for assessment. Password: {DEMO_ACCOUNTS[0].password}</p>
        <ul className="mt-3 space-y-1">
          {DEMO_ACCOUNTS.map((account) => (
            <li key={account.email}>
              <button type="button" onClick={() => useDemo(account.email)} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/5">
                <span className="text-zinc-300">{account.role}</span>
                <span className="text-zinc-500">{account.email}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="container-page mt-12 max-w-md"><div className="skeleton h-72" /></div>}>
      <LoginForm />
    </Suspense>
  );
}
