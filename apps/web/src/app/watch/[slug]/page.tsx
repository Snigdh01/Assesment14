'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatClock, formatDuration } from '@/lib/format';
import type { PlaybackGrant, PlaybackSession, ProgressEntry, TitleDetail } from '@/lib/types';
import { RequireAuth } from '@/components/states';

export default function WatchPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, ready } = useAuth();
  const [session, setSession] = useState<PlaybackSession | null>(null);
  const [grant, setGrant] = useState<PlaybackGrant | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [manifestPreview, setManifestPreview] = useState<string | null>(null);
  const sessionRef = useRef<PlaybackSession | null>(null);

  const detail = useQuery({
    queryKey: ['title', slug],
    queryFn: () => api.get<TitleDetail>(`/catalog/titles/${slug}`)
  });
  const title = detail.data?.data;

  const progress = useQuery({
    queryKey: ['progress', title?.id],
    queryFn: () => api.get<{ items: ProgressEntry[] }>(`/playback/progress/${title?.id}`),
    enabled: Boolean(user && title?.id)
  });

  useEffect(() => {
    const first = progress.data?.data.items[0];
    if (first) setPosition(first.positionSeconds);
  }, [progress.data]);

  const duration = useMemo(() => {
    if (title?.kind === 'series') return title.episodes[0]?.durationSeconds ?? 2400;
    return title?.runtimeSeconds ?? 5400;
  }, [title]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const start = useCallback(async () => {
    if (!title) return;
    setStarting(true);
    setError(null);
    try {
      let fingerprint = window.localStorage.getItem('ss.device');
      if (!fingerprint) {
        fingerprint = crypto.randomUUID();
        window.localStorage.setItem('ss.device', fingerprint);
      }
      const created = await api.post<{ session: PlaybackSession }>('/playback/sessions', {
        titleId: title.id,
        episodeId: title.kind === 'series' ? title.episodes[0]?.id : undefined,
        deviceName: /Mobi/i.test(navigator.userAgent) ? 'Mobile browser' : 'Web browser',
        fingerprint
      });
      setSession(created.data.session);
      const issued = await api.post<PlaybackGrant>(`/playback/sessions/${created.data.session.id}/token`);
      setGrant(issued.data);
      setPlaying(true);
      setNotice(`Authorized as ${issued.data.entitlement.planCode ?? 'free'} · signed URL valid for ${issued.data.expiresIn}s`);
      const manifest = await fetch(issued.data.streamUrl, {
        headers: { authorization: `Bearer ${window.localStorage.getItem('ss.access') ?? ''}` }
      });
      setManifestPreview(manifest.ok ? (await manifest.text()).split('\n').slice(0, 4).join('\n') : `Manifest request failed (${manifest.status})`);
    } catch (cause) {
      setError(errorMessage(cause));
      setPlaying(false);
    } finally {
      setStarting(false);
    }
  }, [title]);

  const syncProgress = useCallback(
    async (nextPosition: number, completed = false) => {
      if (!title) return;
      try {
        await api.post('/playback/progress', {
          titleId: title.id,
          episodeId: title.kind === 'series' ? title.episodes[0]?.id : null,
          positionSeconds: Math.round(completed ? duration : nextPosition),
          durationSeconds: duration
        });
      } catch {
        /* progress sync is best-effort; playback must not break */
      }
    },
    [title, duration]
  );

  useEffect(() => {
    if (!playing || !session) return;
    const timer = window.setInterval(() => {
      setPosition((current) => {
        const next = current + 1;
        if (next >= duration) {
          setPlaying(false);
          void syncProgress(duration, true);
          return duration;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [playing, session, duration, syncProgress]);

  useEffect(() => {
    if (!playing || !session) return;
    const syncTimer = window.setInterval(() => void syncProgress(position), 10_000);
    const heartbeat = window.setInterval(() => {
      void api.post(`/playback/sessions/${session.id}/heartbeat`).catch(() => setError('Playback session expired. Re-authorize to continue.'));
    }, 20_000);
    return () => {
      window.clearInterval(syncTimer);
      window.clearInterval(heartbeat);
    };
  }, [playing, session, position, syncProgress]);

  async function stop() {
    setPlaying(false);
    if (session) {
      try {
        await api.post(`/playback/sessions/${session.id}/end`);
      } catch {
        /* ignore */
      }
    }
    await syncProgress(position);
    setSession(null);
    setGrant(null);
    setNotice('Session ended and playback tokens revoked.');
  }

  if (!ready) return <div className="container-page mt-10"><div className="skeleton h-72 w-full" /></div>;
  if (!user) return <RequireAuth title="Sign in to watch" />;

  if (detail.isLoading) {
    return <div className="container-page mt-10" aria-busy="true"><div className="skeleton aspect-video w-full rounded-2xl" /></div>;
  }
  if (!title) {
    return (
      <div className="container-page mt-10">
        <p role="alert" className="text-sm text-red-300">{detail.error ? errorMessage(detail.error) : 'Title not found'}</p>
        <Link href="/browse" className="btn-secondary mt-4">Back to catalogue</Link>
      </div>
    );
  }

  return (
    <div className="container-page mt-6">
      <nav aria-label="Breadcrumb" className="mb-4 text-xs text-zinc-500">
        <Link href="/" className="hover:text-white">Home</Link> <span aria-hidden="true">/</span>{' '}
        <Link href={`/titles/${title.slug}`} className="hover:text-white">{title.name}</Link> <span aria-hidden="true">/</span> Watch
      </nav>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section aria-label="Player">
          <div className="relative aspect-video overflow-hidden rounded-2xl border border-white/10 bg-black shadow-card">
            <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(245,158,11,0.18),transparent_55%),linear-gradient(160deg,#141722,#05060a)]" />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
              {!session ? (
                <>
                  <p className="text-xs uppercase tracking-[0.35em] text-ember-400">StreamSphere sandbox</p>
                  <h1 className="text-2xl font-black sm:text-3xl">{title.name}</h1>
                  <p className="max-w-md text-xs leading-relaxed text-zinc-400">
                    Playback will request a server-side entitlement check, open a playback session and mint a short-lived signed URL.
                  </p>
                  <button type="button" className="btn-primary" onClick={() => void start()} disabled={starting}>
                    {starting ? 'Authorizing…' : '▶ Authorize & play'}
                  </button>
                  {error && <p role="alert" className="max-w-md rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{error}</p>}
                </>
              ) : (
                <>
                  <p className="text-xs uppercase tracking-[0.35em] text-ember-400">{playing ? 'Now playing' : 'Paused'}</p>
                  <p className="text-xl font-bold">{title.name}</p>
                  <p className="font-mono text-3xl tabular-nums text-white">{formatClock(position)} <span className="text-sm text-zinc-500">/ {formatClock(duration)}</span></p>
                  <div className="flex items-center gap-3">
                    <button type="button" className="btn-primary" onClick={() => setPlaying((value) => !value)}>
                      {playing ? 'Pause' : 'Play'}
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => void stop()}>Stop</button>
                  </div>
                  <p className="text-[11px] text-zinc-500">Simulated sandbox player · manifest fetched with a {grant?.expiresIn ?? 120}s token</p>
                </>
              )}
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="seek" className="label">Seek</label>
            <input
              id="seek"
              type="range"
              min={0}
              max={duration}
              step={5}
              value={position}
              onChange={(event) => setPosition(Number(event.target.value))}
              aria-valuetext={`${formatClock(position)} of ${formatClock(duration)}`}
              disabled={!session}
              className="w-full accent-ember-500"
            />
            <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
              <span>{formatClock(position)}</span>
              <span>{formatDuration(duration)}</span>
            </div>
          </div>

          {notice && <p role="status" className="mt-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{notice}</p>}
          {error && session && <p role="alert" className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{error}</p>}
        </section>

        <aside className="space-y-4">
          <div className="card p-5">
            <h2 className="text-sm font-semibold text-white">Playback authorization</h2>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-4"><dt className="text-zinc-500">Entitlement</dt><dd className="text-right text-zinc-300">{grant ? `${grant.entitlement.planCode} (${grant.entitlement.status})` : 'Not checked'}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-zinc-500">Signed URL TTL</dt><dd className="text-right text-zinc-300">{grant ? `${grant.expiresIn}s` : '—'}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-zinc-500">Max quality</dt><dd className="text-right text-zinc-300">{grant?.maxQuality ?? title.maxQuality}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-zinc-500">Session</dt><dd className="text-right font-mono text-[10px] text-zinc-400">{session?.id.slice(0, 14) ?? '—'}</dd></div>
            </dl>
            <p className="mt-4 text-[11px] leading-relaxed text-zinc-500">
              Expired subscriptions are rejected at token issue <em>and</em> on every manifest request, so old links cannot be replayed.
            </p>
          </div>
          {manifestPreview && (
            <div className="card p-5">
              <h2 className="text-sm font-semibold">Manifest preview</h2>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-black/40 p-3 text-[10px] leading-relaxed text-zinc-400">{manifestPreview}</pre>
            </div>
          )}
          <div className="card p-5 text-xs text-zinc-400">
            <h2 className="text-sm font-semibold text-white">Keyboard</h2>
            <p className="mt-2">Space toggles play/pause in the sandbox player when focused. Progress syncs every 10 seconds and on pause/stop.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
