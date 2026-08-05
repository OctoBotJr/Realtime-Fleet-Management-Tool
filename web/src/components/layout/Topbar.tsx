import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { clockTime } from '@/lib/format';
import { LivePulse } from '@/components/ui/LivePulse';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';
import { titleForPath } from './navConfig';

function Clock() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="tnum text-[13px] text-muted">{clockTime(now)}</span>;
}

export function Topbar() {
  const loc = useLocation();
  return (
    <header className="glass sticky top-0 z-40 flex h-16 items-center gap-4 border-b border-line px-5 lg:px-8">
      <div className="min-w-0">
        <h1 className="truncate text-h2 text-ink">{titleForPath(loc.pathname)}</h1>
      </div>

      <div className="ml-auto flex items-center gap-3">
        <div className="hidden items-center gap-2.5 rounded-xl border border-line bg-surface-2 px-3 py-1.5 sm:flex">
          <LivePulse label="Live" />
          <span className="h-3.5 w-px bg-line" />
          <Clock />
        </div>
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
