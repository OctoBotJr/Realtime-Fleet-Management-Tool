import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  leftIcon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, Props>(function Input(
  { label, hint, leftIcon, className, id, ...rest },
  ref,
) {
  const inputId = id || rest.name;
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-[13px] font-medium text-muted">
          {label}
        </label>
      )}
      <div className="relative">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint">
            {leftIcon}
          </span>
        )}
        <input
          id={inputId}
          ref={ref}
          className={cn(
            'h-11 w-full rounded-xl border border-line bg-surface-2 text-ink placeholder:text-faint',
            'px-3.5 text-[15px] outline-none transition duration-150 ease-out-soft',
            'focus:border-accent focus:bg-surface focus:shadow-focus',
            leftIcon && 'pl-10',
            className,
          )}
          {...rest}
        />
      </div>
      {hint && <span className="text-xs text-faint">{hint}</span>}
    </div>
  );
});
