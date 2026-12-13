'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatMoney } from '@/lib/format';
import type { Plan, SubscriptionInfo } from '@/lib/types';
import { ErrorNote, RequireAuth } from '@/components/states';

export default function AccountPage() {
  const { user, ready, logout } = useAuth();
  const queryClient = useQueryClient();
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api.get<Plan[]>('/plans') });
  const subscription = useQuery({
    queryKey: ['subscription'],
    queryFn: () => api.get<SubscriptionInfo>('/subscriptions/me'),
    enabled: Boolean(user)
  });

  if (!ready) return <div className="container-page mt-10"><div className="skeleton h-64" /></div>;
  if (!user) return <RequireAuth title="Sign in to manage your account" />;

  const entitlement = subscription.data?.data.entitlement;
  const current = subscription.data?.data.subscription;

  async function act(path: string, body?: unknown, planCode?: string) {
    setBusyPlan(planCode ?? path);
    setNotice(null);
    try {
      await api.post(path, body);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['subscription'] }),
        queryClient.invalidateQueries({ queryKey: ['home'] })
      ]);
      setNotice({ kind: 'ok', text: 'Subscription updated.' });
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) });
    } finally {
      setBusyPlan(null);
    }
  }

  return (
    <div className="container-page mt-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-ember-500">Account</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">{user.displayName}</h1>
          <p className="mt-1 text-sm text-zinc-400">{user.email} · {user.role.replace('_', ' ')}</p>
        </div>
        <button type="button" className="btn-secondary" onClick={() => void logout()}>Sign out</button>
      </header>

      {notice && (
        <p role="status" className={`mt-5 rounded-xl border px-4 py-3 text-xs ${notice.kind === 'ok' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-red-500/30 bg-red-500/10 text-red-200'}`}>
          {notice.text}
        </p>
      )}

      <section className="mt-8 grid gap-4 lg:grid-cols-3" aria-labelledby="membership-heading">
        <div className="card p-5 lg:col-span-1">
          <h2 id="membership-heading" className="text-sm font-semibold text-white">Membership</h2>
          {subscription.isLoading ? (
            <div className="skeleton mt-4 h-24" />
          ) : subscription.error ? (
            <div className="mt-4"><ErrorNote message={errorMessage(subscription.error)} onRetry={() => void subscription.refetch()} /></div>
          ) : (
            <>
              <p className="mt-3 text-2xl font-black">
                {entitlement?.active ? (entitlement.planCode ?? 'active').toUpperCase() : 'Free tier'}
              </p>
              <dl className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between gap-4"><dt className="text-zinc-500">Status</dt><dd className="text-zinc-300">{entitlement?.status ?? 'none'}{entitlement?.inGrace ? ' (grace)' : ''}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-zinc-500">Renews</dt><dd className="text-zinc-300">{current ? formatDate(current.currentPeriodEnd) : '—'}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-zinc-500">Concurrent streams</dt><dd className="text-zinc-300">{entitlement?.maxStreams ?? 1}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-zinc-500">Max quality</dt><dd className="text-zinc-300">{entitlement?.maxQuality ?? '720p'}</dd></div>
              </dl>
              {current && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {current.cancelAtPeriodEnd ? (
                    <button type="button" className="btn-primary h-9 px-4 text-xs" disabled={busyPlan !== null} onClick={() => void act('/subscriptions/me/resume')}>Resume plan</button>
                  ) : (
                    <button type="button" className="btn-danger h-9 px-4 text-xs" disabled={busyPlan !== null} onClick={() => void act('/subscriptions/me/cancel', { immediate: false })}>Cancel at period end</button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="lg:col-span-2">
          <h2 className="text-sm font-semibold text-white">Plans</h2>
          <p className="mt-1 text-xs text-zinc-500">Checkout is simulated against the sandbox payment adapter; no card data is collected or stored.</p>
          {plans.isLoading ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-40" />)}</div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {plans.data?.data.map((plan) => {
                const isCurrent = current?.planCode === plan.code && entitlement?.active;
                return (
                  <article key={plan.id} className={`card flex flex-col p-5 ${isCurrent ? 'border-ember-500/50' : ''}`}>
                    <p className="text-xs uppercase tracking-wider text-zinc-400">{plan.name}</p>
                    <p className="mt-2 text-2xl font-black">{formatMoney(plan.price_cents, plan.currency)}<span className="text-xs font-normal text-zinc-500">/{plan.billing_interval}</span></p>
                    <ul className="mt-3 flex-1 space-y-1 text-[11px] text-zinc-400">
                      <li>{plan.max_streams} concurrent streams</li>
                      <li>Up to {plan.max_quality}</li>
                      {plan.trial_days > 0 && <li>{plan.trial_days}-day free trial</li>}
                    </ul>
                    <button
                      type="button"
                      className={isCurrent ? 'btn-secondary mt-4 h-9 text-xs' : 'btn-primary mt-4 h-9 text-xs'}
                      disabled={isCurrent || busyPlan !== null}
                      onClick={() => void act('/subscriptions/checkout/complete', { planCode: plan.code }, plan.code)}
                    >
                      {isCurrent ? 'Current plan' : busyPlan === plan.code ? 'Processing…' : 'Choose plan'}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section className="mt-10 grid gap-4 sm:grid-cols-2" aria-label="Shortcuts">
        <Link href="/playlists" className="card p-5 hover:border-white/20">
          <h2 className="text-sm font-semibold text-white">Your playlists</h2>
          <p className="mt-1 text-xs text-zinc-400">Curate titles and keep them in sync across devices.</p>
        </Link>
        <Link href="/browse" className="card p-5 hover:border-white/20">
          <h2 className="text-sm font-semibold text-white">Continue browsing</h2>
          <p className="mt-1 text-xs text-zinc-400">Explore the full published catalogue.</p>
        </Link>
      </section>
    </div>
  );
}
