import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  children: ReactNode;
}

const VARIANTS = {
  primary: 'bg-[var(--lens-btn)] text-white hover:bg-[var(--lens-btn-press)] shadow-[var(--lens-shadow-btn)] disabled:opacity-50 disabled:shadow-none',
  secondary: 'bg-[var(--lens-soft)] text-accent hover:bg-[var(--lens-soft-press)] disabled:opacity-50',
  danger: 'bg-bad-soft text-bad border border-bad/30 hover:border-bad/60 disabled:opacity-50',
  ghost: 'text-muted hover:text-ink hover:bg-tint disabled:opacity-50',
};

export function Button({ variant = 'primary', children, className = '', ...rest }: Props) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-[transform,background,color,border-color,box-shadow] duration-200 disabled:cursor-not-allowed hover:-translate-y-px ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
