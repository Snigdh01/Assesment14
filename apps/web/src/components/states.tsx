import Link from 'next/link';
import type { ReactNode } from 'react';

export function LoadingGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6" aria-busy="true" aria-label="Loading titles">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="space-y-2">
          <div className="skeleton aspect-[2/3] w-full" />
          <div className="skeleton h-4 w-3/4" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-full border border-white/10 bg-white/5 text-xl" aria-hidden="true">
        ◇
      </div>
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <p className="max-w-md text-sm text-zinc-400">{body}</p>
      {action}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-200">
      <p className="font-medium">Something went wrong</p>
      <p className="mt-1 text-red-200/80">{message}</p>
      {onRetry && (
        <button type="button" className="btn-secondary mt-3 h-8 px-3 text-xs" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function RequireAuth({ title = 'Sign in to continue' }: { children?: ReactNode; title?: string }) {
  return (
    <div className="container-page mt-16">
      <EmptyState
        title={title}
        body="You need an account to use this part of StreamSphere. Sign in or create a free account."
        action={
          <div className="flex gap-3">
            <Link href="/login" className="btn-primary">Sign in</Link>
            <Link href="/register" className="btn-secondary">Create account</Link>
          </div>
        }
      />
    </div>
  );
}

export function RequireRole({ children, roles }: { children: ReactNode; roles?: string[] }) {
  return <>{children}</>;
}
