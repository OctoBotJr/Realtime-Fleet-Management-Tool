import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, LogOut, Settings, UserRound } from 'lucide-react';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';
import { useAuth } from '@/hooks/useAuth';

export function UserMenu() {
  const { user, signOut } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  if (!user) return null;
  const roleLabel = user.role === 'dealer' ? 'Fleet Owner' : 'Client';

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex items-center gap-2.5 rounded-xl border border-line bg-surface-2 py-1.5 pl-1.5 pr-2.5 transition duration-150 ease-out-soft hover:border-line-strong',
        )}
      >
        <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-[12px] font-semibold text-accent-ink">
          {initials(user.name)}
        </span>
        <span className="hidden flex-col items-start leading-none sm:flex">
          <span className="text-[13px] font-medium text-ink">{user.name}</span>
          <span className="text-[11px] text-faint">{roleLabel}</span>
        </span>
        <ChevronDown className={cn('size-4 text-faint transition-transform', open && 'rotate-180')} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="glass absolute right-0 z-50 mt-2 w-60 origin-top-right rounded-2xl border border-line-strong p-1.5 shadow-pop"
          >
            <div className="px-3 py-2.5">
              <p className="text-sm font-medium text-ink">{user.name}</p>
              <p className="truncate text-xs text-muted">{user.email}</p>
            </div>
            <div className="my-1 h-px bg-line" />
            <MenuRow icon={<UserRound className="size-4" />} label="Profile" />
            <MenuRow icon={<Settings className="size-4" />} label="Preferences" />
            <div className="my-1 h-px bg-line" />
            <button
              onClick={() => {
                signOut();
                nav('/login');
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-critical transition-colors hover:bg-critical/10"
            >
              <LogOut className="size-4" />
              Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MenuRow({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <button className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink">
      {icon}
      {label}
    </button>
  );
}
