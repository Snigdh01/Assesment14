import { PosterCard } from './poster-card';
import type { HomeRail } from '@/lib/types';

export function Rail({ rail }: { rail: HomeRail }) {
  return (
    <section aria-labelledby={`rail-${rail.id}`} className="container-page mt-10">
      <div className="mb-4 flex items-end justify-between">
        <h2 id={`rail-${rail.id}`} className="text-lg font-semibold tracking-tight text-white sm:text-xl">
          {rail.title}
        </h2>
        <span className="text-xs text-zinc-500">{rail.items.length} titles</span>
      </div>
      <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        {rail.items.map((item) => (
          <div key={`${rail.id}-${item.id}`} className="snap-start">
            <PosterCard
              title={{
                slug: item.slug,
                name: item.name,
                accessTier: item.accessTier,
                kind: item.kind,
                releaseYear: item.releaseYear,
                posterUrl: item.posterUrl
              }}
              progress={item.progress ? { percent: item.progress.percent } : undefined}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
