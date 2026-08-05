import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Sparkles, TrendingUp, Truck, X } from 'lucide-react';
import type { ReallocationRec } from '@/lib/types';
import { money } from '@/lib/format';
import { api } from '@/lib/mockApi';
import { cn } from '@/lib/cn';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export function ReallocationCard({ rec }: { rec: ReallocationRec }) {
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const resolved = rec.status !== 'pending';

  const respond = async (accept: boolean) => {
    setBusy(accept ? 'accept' : 'decline');
    try {
      await api.respondReallocation(rec.id, accept);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="flex flex-col overflow-hidden p-5">
      {/* header: AI tag + benefit */}
      <div className="flex items-start justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent">
          <Sparkles className="size-3" /> AI recommendation
        </span>
        <div className="text-right">
          <p className="text-eyebrow uppercase text-faint">Net benefit</p>
          <p className="tnum text-h3 text-ok">+{money(rec.netBenefit)}/mo</p>
        </div>
      </div>

      {/* route */}
      <div className="mt-4 flex items-center gap-2">
        <div className="min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3 py-2.5">
          <p className="text-eyebrow uppercase text-faint">From</p>
          <p className="mt-0.5 truncate text-sm font-medium text-ink">{rec.fromSite}</p>
        </div>
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent">
          <ArrowRight className="size-4" />
        </span>
        <div className="min-w-0 flex-1 rounded-xl border border-accent/30 bg-accent/[0.06] px-3 py-2.5">
          <p className="text-eyebrow uppercase text-accent/70">To</p>
          <p className="mt-0.5 truncate text-sm font-medium text-ink">{rec.toSite}</p>
        </div>
      </div>

      {/* meta chips */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-muted">
        <span className="tnum inline-flex items-center gap-1.5">
          <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted">{rec.model}</span>
          {rec.equipmentId}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <TrendingUp className="size-3.5 text-ok" /> +{rec.utilLift} pts util
        </span>
        <span className="tnum inline-flex items-center gap-1.5">
          <Truck className="size-3.5 text-faint" /> {rec.distanceKm} km
        </span>
      </div>

      <p className="mt-3 text-[13px] leading-relaxed text-muted">{rec.reason}</p>

      {/* actions / resolved state */}
      <div className="mt-4 border-t border-line pt-4">
        {resolved ? (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            className={cn(
              'flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium',
              rec.status === 'accepted' ? 'bg-ok/10 text-ok' : 'bg-surface-2 text-muted',
            )}
          >
            {rec.status === 'accepted' ? <Check className="size-4" /> : <X className="size-4" />}
            {rec.status === 'accepted' ? 'Relocation approved — dispatch scheduled' : 'Recommendation dismissed'}
          </motion.div>
        ) : (
          <div className="flex gap-2.5">
            <Button variant="primary" className="flex-1" loading={busy === 'accept'} onClick={() => respond(true)}>
              Accept
            </Button>
            <Button
              variant="secondary"
              className="flex-1"
              loading={busy === 'decline'}
              onClick={() => respond(false)}
            >
              Decline
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
