import type { Site } from '@/lib/types';
import { cn } from '@/lib/cn';
import { Badge, type Tone } from '@/components/ui/Badge';
import { UtilizationBar } from '@/components/ui/UtilizationBar';

const BAND_LABEL: Record<Site['band'], { label: string; tone: Tone }> = {
  high: { label: 'High', tone: 'ok' },
  normal: { label: 'Normal', tone: 'accent' },
  low: { label: 'Low', tone: 'warn' },
};

export function SiteRankRow({ site, rank }: { site: Site; rank: number }) {
  const b = BAND_LABEL[site.band];
  return (
    <div className="flex items-center gap-4 px-5 py-3 transition-colors hover:bg-surface-2">
      <span
        className={cn(
          'tnum flex size-6 shrink-0 items-center justify-center rounded-lg text-[12px] font-semibold',
          rank <= 3 ? 'bg-accent/10 text-accent' : 'bg-surface-2 text-faint',
        )}
      >
        {rank}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-ink">{site.name}</span>
          <span className="text-xs text-faint">· {site.region}</span>
        </div>
        <p className="mt-0.5 text-xs text-faint">{site.equipmentCount} units deployed</p>
      </div>
      <div className="hidden w-40 sm:block">
        <UtilizationBar value={site.avgUtil7d} band={site.band} size="sm" />
      </div>
      <Badge tone={b.tone} className="w-16 justify-center">
        {b.label}
      </Badge>
    </div>
  );
}
