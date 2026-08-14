import { useState } from 'react';
import { CheckCircle2, Clock, Inbox, ListChecks } from 'lucide-react';
import type { QueueRequest } from '@/lib/types';
import { api } from '@/lib/mockApi';
import { num, shortDate } from '@/lib/format';
import { useAsync } from '@/hooks/useAsync';
import { Card, CardHeader } from '@/components/ui/Card';
import { Stat } from '@/components/ui/Stat';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';

const PRIORITY: Record<QueueRequest['priority'], Tone> = { high: 'critical', medium: 'warn', low: 'neutral' };
const STATUS: Record<QueueRequest['status'], Tone> = { pending: 'accent', approved: 'ok', fulfilled: 'neutral' };

export default function Queue() {
  const q = useAsync(api.getQueue);
  const rows = q.data ?? [];
  const count = (s: QueueRequest['status']) => rows.filter((r) => r.status === s).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card raised className="p-5">
          <Stat label="Open requests" value={num(rows.length)} icon={<ListChecks className="size-4" />} />
        </Card>
        <Card raised className="p-5">
          <Stat label="Pending" value={num(count('pending'))} icon={<Clock className="size-4" />} hint="awaiting approval" />
        </Card>
        <Card raised className="p-5">
          <Stat label="Approved" value={num(count('approved'))} icon={<CheckCircle2 className="size-4" />} />
        </Card>
        <Card raised className="p-5">
          <Stat label="Fulfilled" value={num(count('fulfilled'))} icon={<Inbox className="size-4" />} />
        </Card>
      </div>

      <Card raised>
        <CardHeader title="Equipment request queue" subtitle="Incoming rental & dispatch requests" />
        <div className="overflow-x-auto border-t border-line">
          {q.loading && !q.data ? (
            <div className="flex flex-col gap-3 p-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-6 w-full" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState icon={<Inbox className="size-6" />} title="Queue is empty" hint="New requests will appear here." />
          ) : (
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="text-eyebrow uppercase text-faint [&>th]:px-5 [&>th]:py-3 [&>th]:font-semibold">
                  <th>Requester</th>
                  <th>Site</th>
                  <th>Type</th>
                  <th>Needed</th>
                  <th>Duration</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <QueueRow key={r.id} r={r} />
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}

function QueueRow({ r }: { r: QueueRequest }) {
  const [busy, setBusy] = useState(false);
  const advance = async (status: QueueRequest['status']) => {
    setBusy(true);
    try {
      await api.updateQueue(r.id, status);
    } finally {
      setBusy(false);
    }
  };

  return (
    <tr className="text-ink transition-colors hover:bg-surface-2 [&>td]:px-5 [&>td]:py-3.5">
      <td className="font-medium">{r.requester}</td>
      <td className="text-muted">{r.site}</td>
      <td className="text-muted">{r.type}</td>
      <td className="tnum text-muted">{shortDate(r.neededFrom)}</td>
      <td className="tnum text-muted">{r.durationDays}d</td>
      <td>
        <Badge tone={PRIORITY[r.priority]} className="capitalize">
          {r.priority}
        </Badge>
      </td>
      <td>
        <Badge tone={STATUS[r.status]} className="capitalize">
          {r.status}
        </Badge>
      </td>
      <td className="text-right">
        {r.status === 'pending' && (
          <Button size="sm" variant="secondary" loading={busy} onClick={() => advance('approved')}>
            Approve
          </Button>
        )}
        {r.status === 'approved' && (
          <Button size="sm" variant="primary" loading={busy} onClick={() => advance('fulfilled')}>
            Fulfill
          </Button>
        )}
        {r.status === 'fulfilled' && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-ok">
            <CheckCircle2 className="size-3.5" /> Done
          </span>
        )}
      </td>
    </tr>
  );
}
