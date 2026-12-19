import type { ReactNode } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-line bg-surface p-4 shadow-[var(--lens-shadow)] ${className}`}>
      {children}
    </div>
  );
}
