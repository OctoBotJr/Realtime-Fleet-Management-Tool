import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Building2, HardHat, Lock, Mail, ShieldCheck, User2 } from 'lucide-react';
import type { Role } from '@/lib/types';
import { api } from '@/lib/mockApi';
import { cn } from '@/lib/cn';
import { useAuth } from '@/hooks/useAuth';
import { Logo } from '@/components/ui/Logo';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { ThemeToggle } from '@/components/layout/ThemeToggle';

type Mode = 'login' | 'signup';

const DEMO = [
  { label: 'Dealer', email: 'dealer@assetpulse.com', role: 'dealer' as Role },
  { label: 'Client', email: 'client@assetpulse.com', role: 'client' as Role },
];

export default function Login() {
  const nav = useNavigate();
  const { signIn } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState('');
  const [role, setRole] = useState<Role>('client');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const go = (r: Role) => nav(r === 'dealer' ? '/dealer' : '/client');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'signup') {
      if (password !== confirm) return setError('Passwords do not match.');
      if (password.length < 6) return setError('Password must be at least 6 characters.');
    }
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.signup({ email, password, name, role });
      signIn(res.token, res.user);
      go(res.user.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  const quick = async (demoEmail: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.login(demoEmail, 'cat1234');
      signIn(res.token, res.user);
      go(res.user.role);
    } catch {
      setError('Demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-svh bg-canvas">
      {/* ── Brand hero (always dark, product-style) ── */}
      <div
        className="relative hidden w-[46%] flex-col justify-between overflow-hidden p-12 lg:flex"
        style={{ backgroundColor: '#0a0a0c' }}
      >
        <div
          className="pointer-events-none absolute -right-32 -top-32 size-[460px] rounded-full opacity-40 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(10,132,255,0.5), transparent 62%)' }}
        />
        <div className="relative flex items-center gap-3">
          <Logo size={38} />
          <span className="text-[17px] font-semibold tracking-[-0.02em] text-white">AssetPulse</span>
        </div>

        <div className="relative">
          <PulseViz />
          <h2 className="mt-10 max-w-md text-[2.6rem] font-semibold leading-[1.05] tracking-[-0.03em] text-white">
            Fleet intelligence,
            <br />
            in real time.
          </h2>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/55">
            Live utilization, predictive diagnostics, and AI-guided reallocation across every site — in one calm view.
          </p>
        </div>

        <div className="relative flex items-center gap-6 text-[13px] text-white/45">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="size-4" /> SOC2-ready
          </span>
          <span>64 assets · 8 sites · live</span>
        </div>
      </div>

      {/* ── Auth panel ── */}
      <div className="relative flex flex-1 items-center justify-center px-6 py-10">
        <div className="absolute right-5 top-5">
          <ThemeToggle />
        </div>

        <div className="w-full max-w-[400px]">
          <div className="mb-8 lg:hidden">
            <Logo size={40} />
          </div>

          <h1 className="text-title text-ink">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
          <p className="mt-1.5 text-[15px] text-muted">
            {mode === 'login' ? 'Sign in to your fleet workspace.' : 'Start monitoring your fleet in minutes.'}
          </p>

          <div className="mt-6">
            <Segmented
              className="w-full [&>button]:flex-1"
              options={[
                { value: 'login', label: 'Sign in' },
                { value: 'signup', label: 'Create account' },
              ]}
              value={mode}
              onChange={(m) => {
                setMode(m);
                setError('');
              }}
            />
          </div>

          <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
            <AnimatePresence initial={false} mode="popLayout">
              {mode === 'signup' && (
                <motion.div
                  key="name"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Input
                    label="Full name"
                    name="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Avery Cole"
                    leftIcon={<User2 className="size-4" />}
                    autoComplete="name"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <Input
              label="Email"
              name="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              leftIcon={<Mail className="size-4" />}
              autoComplete="email"
            />
            <Input
              label="Password"
              name="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'At least 6 characters' : '••••••••'}
              leftIcon={<Lock className="size-4" />}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />

            <AnimatePresence initial={false} mode="popLayout">
              {mode === 'signup' && (
                <motion.div
                  key="signup-extra"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="flex flex-col gap-4"
                >
                  <Input
                    label="Confirm password"
                    name="confirm"
                    type="password"
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Repeat password"
                    leftIcon={<Lock className="size-4" />}
                    autoComplete="new-password"
                  />
                  <div>
                    <span className="text-[13px] font-medium text-muted">Account type</span>
                    <div className="mt-2 grid grid-cols-2 gap-2.5">
                      <RoleTile
                        active={role === 'dealer'}
                        onClick={() => setRole('dealer')}
                        icon={<Building2 className="size-4" />}
                        title="Dealer"
                        hint="Fleet owner"
                      />
                      <RoleTile
                        active={role === 'client'}
                        onClick={() => setRole('client')}
                        icon={<HardHat className="size-4" />}
                        title="Client"
                        hint="Renter"
                      />
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl bg-critical/10 px-3.5 py-2.5 text-[13px] font-medium text-critical"
              >
                {error}
              </motion.div>
            )}

            <Button type="submit" size="lg" loading={loading} className="mt-1 w-full">
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          {mode === 'login' && (
            <div className="mt-6">
              <div className="flex items-center gap-3">
                <span className="h-px flex-1 bg-line" />
                <span className="text-xs text-faint">or try a demo</span>
                <span className="h-px flex-1 bg-line" />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                {DEMO.map((d) => (
                  <button
                    key={d.role}
                    onClick={() => quick(d.email)}
                    disabled={loading}
                    className="group rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-left transition duration-150 ease-out-soft hover:border-line-strong hover:bg-surface disabled:opacity-60"
                  >
                    <p className="text-[13px] font-medium text-ink">{d.label}</p>
                    <p className="truncate text-[11px] text-faint">{d.email}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function RoleTile({
  active,
  onClick,
  icon,
  title,
  hint,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition duration-150 ease-out-soft',
        active
          ? 'border-accent bg-accent/[0.06] shadow-focus'
          : 'border-line bg-surface-2 hover:border-line-strong',
      )}
    >
      <span
        className={cn(
          'flex size-8 items-center justify-center rounded-lg',
          active ? 'bg-accent text-accent-ink' : 'bg-surface text-muted',
        )}
      >
        {icon}
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-[13px] font-medium text-ink">{title}</span>
        <span className="text-[11px] text-faint">{hint}</span>
      </span>
    </button>
  );
}

/** Subtle animated utilization bars — quiet "live product" texture. */
function PulseViz() {
  const bars = [42, 68, 55, 82, 61, 74, 48, 90, 66];
  return (
    <div className="flex h-24 items-end gap-2">
      {bars.map((h, i) => (
        <motion.span
          key={i}
          className="w-full flex-1 rounded-full"
          style={{ background: 'linear-gradient(to top, rgba(10,132,255,0.9), rgba(10,132,255,0.35))' }}
          initial={{ height: `${h * 0.5}%` }}
          animate={{ height: [`${h * 0.5}%`, `${h}%`, `${h * 0.65}%`] }}
          transition={{ duration: 2.4 + i * 0.15, repeat: Infinity, ease: 'easeInOut', delay: i * 0.1 }}
        />
      ))}
    </div>
  );
}
