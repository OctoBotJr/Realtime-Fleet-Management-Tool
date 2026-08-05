import { NavLink } from 'react-router-dom';
import { LifeBuoy } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Logo } from '@/components/ui/Logo';
import { useAuth } from '@/hooks/useAuth';
import { navForRole } from './navConfig';

export function Sidebar() {
  const { user } = useAuth();
  if (!user) return null;
  const items = navForRole(user.role);

  return (
    <aside className="sticky top-0 hidden h-svh shrink-0 flex-col border-r border-line bg-surface/60 theme-fade md:flex md:w-[70px] lg:w-64">
      {/* brand */}
      <div className="flex h-16 items-center px-4 lg:px-5">
        <Logo size={34} />
        <span className="ml-3 hidden flex-col leading-none lg:flex">
          <span className="text-[15px] font-semibold tracking-[-0.02em] text-ink">AssetPulse</span>
          <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-faint">
            Fleet Intelligence
          </span>
        </span>
      </div>

      {/* nav */}
      <nav className="flex flex-1 flex-col gap-1 px-3 pt-3 lg:px-4">
        <span className="mb-1 hidden px-2 text-eyebrow uppercase text-faint lg:block">Workspace</span>
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition duration-150 ease-out-soft',
                'justify-center lg:justify-start',
                isActive
                  ? 'bg-accent/10 text-accent'
                  : 'text-muted hover:bg-surface-2 hover:text-ink',
              )
            }
            title={item.label}
          >
            {({ isActive }) => (
              <>
                <span
                  className={cn(
                    'absolute left-0 h-5 w-1 rounded-r-full bg-accent transition-opacity duration-150',
                    isActive ? 'opacity-100' : 'opacity-0',
                  )}
                />
                <item.icon className="size-[18px] shrink-0" strokeWidth={2} />
                <span className="hidden lg:inline">{item.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* footer help card */}
      <div className="p-3 lg:p-4">
        <div className="hidden rounded-2xl border border-line bg-surface-2 p-4 lg:block">
          <LifeBuoy className="size-5 text-accent" />
          <p className="mt-2 text-[13px] font-medium text-ink">Fleet support</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            24/7 telemetry desk for critical faults and dispatch.
          </p>
          <button className="mt-3 text-[13px] font-medium text-accent hover:underline">
            Contact desk →
          </button>
        </div>
        <div className="flex justify-center lg:hidden">
          <LifeBuoy className="size-5 text-faint" />
        </div>
      </div>
    </aside>
  );
}
