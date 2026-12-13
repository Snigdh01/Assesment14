'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register(displayName.trim(), email.trim(), password);
      router.push('/');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container-page mt-12 max-w-md">
      <h1 className="text-3xl font-black tracking-tight">Create your account</h1>
      <p className="mt-2 text-sm text-zinc-400">Free to join. Upgrade any time to unlock premium titles and 4K.</p>
      <form onSubmit={submit} className="card mt-7 space-y-4 p-6" aria-label="Create account form">
        {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{error}</p>}
        <div>
          <label htmlFor="displayName" className="label">Display name</label>
          <input id="displayName" required minLength={2} maxLength={60} className="field" value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
        </div>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" type="email" required autoComplete="email" className="field" value={email} onChange={(event) => setEmail(event.target.value)} />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <input id="password" type="password" required minLength={8} autoComplete="new-password" className="field" value={password} onChange={(event) => setPassword(event.target.value)} />
          <p className="mt-1.5 text-[11px] text-zinc-500">At least 8 characters with a number and an uppercase letter.</p>
        </div>
        <button type="submit" className="btn-primary w-full" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        <p className="text-center text-xs text-zinc-500">
          Already a member? <Link href="/login" className="text-ember-400 hover:underline">Sign in</Link>
        </p>
      </form>
    </div>
  );
}
