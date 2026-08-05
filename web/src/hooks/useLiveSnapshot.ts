import { useSyncExternalStore } from 'react';
import { api, type Snapshot } from '@/lib/mockApi';

let cache: Snapshot = api.snapshot();

function subscribe(cb: () => void) {
  return api.subscribe(() => {
    cache = api.snapshot();
    cb();
  });
}
const getSnapshot = () => cache;

/**
 * Instant, synchronous access to live fleet state — no fetch latency. Use for
 * always-live surfaces (KPI header, geofence badges, scan feed). Backed by
 * useSyncExternalStore so React stays consistent under concurrent rendering.
 */
export function useLiveSnapshot(): Snapshot {
  return useSyncExternalStore(subscribe, getSnapshot);
}
