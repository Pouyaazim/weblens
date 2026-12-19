import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  children: ReactNode;
}

const VARIANTS = {
  primary: 'bg-[image:var(--lens-gradient)] text-white hover:brightness-110 disabled:opacity-45 shadow-[0_10px_24px_rgba(107,77,255,0.28)]',
  secondary: 'bg-transparent text-[var(--lens-ink)] border border-[var(--lens-line)] hover:border-[var(--lens-teal)] hover:text-[var(--lens-teal)] disabled:opacity-45',
  danger: 'bg-[rgba(232,160,144,0.16)] text-[var(--lens-danger)] border border-[rgba(232,160,144,0.35)] hover:bg-[rgba(232,160,144,0.24)] disabled:opacity-45',
  ghost: 'text-[var(--lens-muted)] hover:text-[var(--lens-ink)] hover:bg-white/5 disabled:opacity-45',
};

export function Button({ variant = 'primary', children, className = '', ...rest }: Props) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-extrabold transition-[transform,background,color,border-color,filter] duration-200 disabled:cursor-not-allowed hover:-translate-y-px ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
