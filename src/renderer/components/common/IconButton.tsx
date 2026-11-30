import clsx from 'clsx';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  tone?: 'default' | 'accent' | 'danger';
  children: ReactNode;
}

export function IconButton({
  active,
  tone = 'default',
  className,
  children,
  ...rest
}: Props) {
  return (
    <button
      type="button"
      className={clsx(
        'no-drag inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors',
        'text-ink-soft hover:bg-surface-3 hover:text-ink',
        active && 'bg-surface-3 text-ink',
        tone === 'accent' && 'text-accent hover:bg-accent-dim',
        tone === 'danger' && 'hover:bg-danger-dim hover:text-danger',
        rest.disabled && 'cursor-not-allowed opacity-40',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
