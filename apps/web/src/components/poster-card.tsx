import Link from 'next/link';
import type { Title } from '@/lib/types';

function hueFor(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) % 360;
  return hash;
}

interface PosterCardProps {
  title: Pick<Title, 'slug' | 'name'> & {
    accessTier?: 'free' | 'premium';
    kind?: string;
    releaseYear?: number;
    posterUrl?: string | null;
  };
  progress?: { percent: number };
  priority?: boolean;
}

export function PosterCard({ title, progress }: PosterCardProps) {
  const hue = hueFor(title.slug);
  return (
    <article className="group w-[168px] shrink-0 sm:w-[196px]">
      <Link href={`/titles/${title.slug}`} className="block rounded-xl focus-visible:outline-none">
        <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-white/10 shadow-card">
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background: `linear-gradient(150deg, hsl(${hue} 55% 26%), hsl(${(hue + 45) % 360} 45% 12%) 60%, #0b0d14)`
            }}
          />
          <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(circle_at_25%_18%,rgba(255,255,255,0.22),transparent_45%)]" />
          <div className="absolute inset-0 flex flex-col justify-between p-3">
            <div className="flex justify-between">
              {title.accessTier === 'free' ? <span className="chip border-emerald-400/30 bg-emerald-500/15 text-emerald-300">Free</span> : <span />}
              {title.kind && <span className="chip">{title.kind === 'series' ? 'Series' : 'Film'}</span>}
            </div>
            <div>
              <p className="text-sm font-bold leading-tight text-white drop-shadow">{title.name}</p>
              {title.releaseYear && <p className="mt-1 text-[11px] text-zinc-300">{title.releaseYear}</p>}
            </div>
          </div>
          <div className="absolute inset-0 bg-ink-950/0 transition group-hover:bg-ink-950/20" />
        </div>
        {progress && (
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10" aria-label={`${progress.percent}% watched`}>
            <div className="h-full rounded-full bg-ember-500" style={{ width: `${Math.min(100, progress.percent)}%` }} />
          </div>
        )}
      </Link>
      <h3 className="mt-2 truncate text-sm font-medium text-zinc-200">
        <Link href={`/titles/${title.slug}`} className="hover:text-white">
          {title.name}
        </Link>
      </h3>
    </article>
  );
}
