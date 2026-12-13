import Link from 'next/link';

export function Footer() {
  return (
    <footer className="border-t border-white/5 bg-ink-900/50">
      <div className="container-page flex flex-col gap-4 py-10 text-sm text-zinc-500 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold text-zinc-300">StreamSphere</p>
          <p className="mt-1 max-w-xl text-xs leading-relaxed">
            Educational OTT sandbox. Catalogue, playback, payment and media processing integrations use synthetic data and
            test services. No real payments or copyrighted media are processed.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-5 text-xs">
          <Link href="/browse" className="hover:text-white">Browse</Link>
          <Link href="/account" className="hover:text-white">Account</Link>
          <a href="http://localhost:4000/api/v1/docs" className="hover:text-white">API docs</a>
          <a href="http://localhost:4000/api/v1/health" className="hover:text-white">Status</a>
        </nav>
      </div>
    </footer>
  );
}
