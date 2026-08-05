import {
  BarChart3,
  LayoutDashboard,
  ListChecks,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from '@/lib/types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
  end?: boolean;
}

export const NAV: NavItem[] = [
  { to: '/dealer', label: 'Dashboard', icon: LayoutDashboard, roles: ['dealer'], end: true },
  { to: '/client', label: 'Dashboard', icon: LayoutDashboard, roles: ['client'], end: true },
  { to: '/financials', label: 'Financials', icon: BarChart3, roles: ['dealer', 'client'] },
  { to: '/forecast', label: 'Demand Forecast', icon: TrendingUp, roles: ['dealer'] },
  { to: '/queue', label: 'Request Queue', icon: ListChecks, roles: ['dealer'] },
];

export const navForRole = (role: Role) => NAV.filter((n) => n.roles.includes(role));

export const titleForPath = (path: string): string => {
  if (path.startsWith('/dealer')) return 'Fleet Overview';
  if (path.startsWith('/client')) return 'Equipment Marketplace';
  if (path.startsWith('/financials')) return 'Financials';
  if (path.startsWith('/forecast')) return 'Demand Forecast';
  if (path.startsWith('/queue')) return 'Request Queue';
  return 'AssetPulse';
};
