import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function Card({
  className,
  children,
  interactive = false,
  raised = true,
}: {
  className?: string;
  children: ReactNode;
  interactive?: boolean;
  raised?: boolean;
}) {
  return (
    <div
      className={cn(
        'card theme-fade',
        raised && 'card-raise',
        interactive &&
          'transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:border-line-strong hover:shadow-pop',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-start justify-between gap-4 px-5 pt-5', className)}>
      <div className="min-w-0">
        <h3 className="text-h3 text-ink">{title}</h3>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('p-5', className)}>{children}</div>;
}
